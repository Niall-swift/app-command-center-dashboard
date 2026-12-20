import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpCircle,
  BrainCircuit,
  CalendarCheck2,
  Check,
  Copy,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  MessageSquare,
  PieChart,
  Receipt,
  RefreshCcw,
  Send,
  Sparkles,
  TrendingUp,
  Wallet,
} from '@/components/icons';
import { doc, getDoc } from 'firebase/firestore';
import { toast } from 'sonner';
import { db } from '@/config/firebase';
import PageTransition from '@/components/PageTransition';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AceternityPageHeader,
  AnimatedTabs,
  BentoGrid,
  BentoMetricCard,
  MovingBorderButton,
  ShimmerBadge,
} from '@/components/ui/aceternity';
import { CashFlowChart } from '@/components/ispfy/financial/CashFlowChart';
import {
  CashSummaryReport,
  type ExtratoScopeFilter,
} from '@/components/ispfy/financial/CashSummaryReport';
import { CaixaManager, type EnrichedCaixaAccount } from '@/components/ispfy/financial/CaixaManager';
import { DebtorsList } from '@/components/ispfy/financial/DebtorsList';
import { FinancialAiCopilotCard } from '@/components/ispfy/financial/FinancialAiCopilotCard';
import {
  BRL,
  formatBrDate,
  formatMoney,
} from '@/components/ispfy/financial/financialFormatters';
import { FormattedWhatsAppText } from '@/components/ispfy/financial/FormattedWhatsAppText';
import { FinancialWhatsAppReportsPanel } from '@/components/ispfy/financial/FinancialWhatsAppReportsPanel';
import { InvoiceActionQueuePanel } from '@/components/ispfy/explorer/InvoiceActionQueuePanel';
import { ispfyService } from '@/services/ispfy/ispfyService';
import {
  generateFinancialAnalysis,
  type FinancialAnalysisParams,
} from '@/services/gemini/geminiService';
import { whapiService } from '@/services/whapi/whapiService';

type FinanceTab = 'overview' | 'reports' | 'queue';
type PeriodDays = 7 | 15 | 30 | 60;

const PERIOD_OPTIONS: Array<{ days: PeriodDays; label: string }> = [
  { days: 7, label: '7d' },
  { days: 15, label: '15d' },
  { days: 30, label: '30d' },
  { days: 60, label: '60d' },
];

type DashboardBundle = Awaited<ReturnType<typeof ispfyService.getFinancialDashboardBundle>>;

function scrollToSection(id: string) {
  window.requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}

const ISPFYFinanceiro: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<FinanceTab>('overview');
  const [periodDays, setPeriodDays] = useState<PeriodDays>(30);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [privacyMode, setPrivacyMode] = useState(false);
  const [bundle, setBundle] = useState<DashboardBundle | null>(null);
  const [selectedCaixaId, setSelectedCaixaId] = useState<string>('ALL');
  const [extratoScope, setExtratoScope] = useState<ExtratoScopeFilter>('all');
  const [selectedDateFilter, setSelectedDateFilter] = useState<string | null>(null);
  const [aiReport, setAiReport] = useState<string | null>(null);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isSendingToWhatsapp, setIsSendingToWhatsapp] = useState(false);
  const [copiedAiReport, setCopiedAiReport] = useState(false);

  const summary = bundle?.summary ?? null;
  const fullSummary = bundle?.fullSummary ?? null;
  const cashAccounts: EnrichedCaixaAccount[] = useMemo(() => bundle?.accounts ?? [], [bundle]);
  const cashMovements = useMemo(() => bundle?.movements ?? [], [bundle]);
  const topDebtors = useMemo(() => bundle?.topDebtors ?? [], [bundle]);

  const selectedWalletLabel =
    selectedCaixaId === 'ALL'
      ? 'Todas as Carteiras'
      : cashAccounts.find((c) => String(c.id) === selectedCaixaId)?.descricao ||
        `Carteira #${selectedCaixaId}`;

  const paretoTop5SharePercent = useMemo(() => {
    const overdue = summary?.totalOverdue || 0;
    if (overdue <= 0 || topDebtors.length === 0) return 0;
    const top5Sum = topDebtors.slice(0, 5).reduce((s, d) => s + Number(d.valor || 0), 0);
    return Math.min(100, (top5Sum / overdue) * 100);
  }, [summary?.totalOverdue, topDebtors]);

  const todayVsAvgDelta = useMemo(() => {
    const todayRev = summary?.todayRevenue || 0;
    const dailyAvg = summary?.dailyAverage || 0;
    if (dailyAvg <= 0) return null;
    return ((todayRev - dailyAvg) / dailyAvg) * 100;
  }, [summary?.todayRevenue, summary?.dailyAverage]);

  const aiMetricsContext = useMemo<FinancialAnalysisParams | null>(() => {
    if (!summary || !fullSummary) return null;

    const totalAllWallets = cashAccounts.reduce(
      (sum, acc) => sum + (parseFloat(String(acc.saldo || '0')) || 0),
      0
    );

    const walletsBreakdown = cashAccounts.map((acc) => {
      const val = parseFloat(String(acc.saldo || '0')) || 0;
      const sharePercent = totalAllWallets > 0 ? Math.round((val / totalAllWallets) * 100) : 0;
      return {
        name: acc.descricao || `Carteira #${acc.id || '?'}`,
        total: BRL.format(val),
        sharePercent,
        count: acc.qtdPagamentos || 0,
        today: BRL.format(acc.recebidoHoje || 0),
      };
    });

    const peakPoint = (fullSummary.dailyData || []).reduce(
      (best, cur) => (cur.inflow > best.inflow ? cur : best),
      { date: '', inflow: 0 }
    );

    return {
      inflow: BRL.format(fullSummary.inflow || 0),
      outflow: BRL.format(fullSummary.outflow || 0),
      balance: BRL.format(fullSummary.balance || 0),
      debtTotal: BRL.format(summary.totalOverdue || 0),
      period: `últimos ${periodDays} dias`,
      selectedWallet: selectedWalletLabel,
      todayRevenue: BRL.format(summary.todayRevenue || 0),
      todayCount: summary.todayCount || 0,
      monthRevenue: BRL.format(summary.monthRevenue || 0),
      monthCount: summary.monthCount || 0,
      openDueThisMonth: BRL.format(summary.openDueThisMonth || 0),
      projectedMonthRevenue: BRL.format(summary.monthRunRateProjection || 0),
      monthCollectionRate: summary.monthCollectionRate,
      dailyAverage: BRL.format(summary.dailyAverage || 0),
      averageTicketPaid: BRL.format(summary.averageTicketPaid || 0),
      totalOpen: BRL.format(summary.totalOpen || 0),
      countOpen: summary.countOpen || 0,
      countOverdue: summary.countOverdue || 0,
      overdueClientsCount: summary.overdueClientsCount || 0,
      activeContractsCount: summary.activeContractsCount || 0,
      delinquencyRate: summary.delinquencyRate,
      peakDay:
        peakPoint.inflow > 0
          ? { date: peakPoint.date, value: BRL.format(peakPoint.inflow) }
          : undefined,
      walletsBreakdown,
      topDebtors: topDebtors.slice(0, 10).map((d) => ({
        nome: d.nome || 'Cliente',
        valor: BRL.format(Number(d.valor || 0)),
        qtdFaturas: d.qtdFaturas,
        maxDaysOverdue: d.maxDaysOverdue,
        oldestDueDate: formatBrDate(d.oldestDueDate, ''),
      })),
    };
  }, [summary, fullSummary, cashAccounts, periodDays, selectedWalletLabel, topDebtors]);

  const handleGenerateAIAnalysis = async () => {
    if (!aiMetricsContext) return;
    setIsGeneratingAi(true);
    try {
      const report = await generateFinancialAnalysis(aiMetricsContext);

      if (report) {
        setAiReport(report);
        setIsAiModalOpen(true);
      } else {
        toast.error('Não foi possível gerar a análise no momento.');
      }
    } catch (error) {
      console.error(error);
      toast.error('Erro ao gerar análise com IA.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const deliverTextToSavedWhatsapp = async (messageText: string) => {
    if (!messageText.trim()) return;
    setIsSendingToWhatsapp(true);
    try {
      let phonesToSend: string[] = [];
      const cfgSnap = await getDoc(doc(db, 'settings', 'financial_reports')).catch(() => null);
      const savedRecipients = cfgSnap?.exists() ? cfgSnap.data()?.recipients : [];
      if (Array.isArray(savedRecipients)) {
        phonesToSend = savedRecipients
          .filter((r: { enabled?: boolean; phone?: string }) => r?.enabled !== false && r?.phone)
          .map((r: { phone: string }) => String(r.phone));
      }
      if (phonesToSend.length === 0) {
        phonesToSend = ['5522992842742'];
      }

      let sentOk = 0;
      for (const phone of phonesToSend) {
        const result = await whapiService.sendMessage({
          to: phone,
          body: messageText,
        });
        if (result.sent) sentOk += 1;
      }

      if (sentOk > 0) {
        toast.success(`Relatório enviado para ${sentOk} contato(s) no WhatsApp!`);
      } else {
        toast.error('Não foi possível entregar a mensagem no WhatsApp.');
      }
    } catch (error) {
      console.error(error);
      toast.error('Erro ao enviar para WhatsApp.');
    } finally {
      setIsSendingToWhatsapp(false);
    }
  };

  const handleSendToWhatsapp = async () => {
    if (!aiReport) return;
    await deliverTextToSavedWhatsapp(aiReport);
  };

  const handleCopyAiReport = async () => {
    if (!aiReport) return;
    try {
      await navigator.clipboard.writeText(aiReport);
      setCopiedAiReport(true);
      toast.success('Análise copiada!');
      window.setTimeout(() => setCopiedAiReport(false), 2000);
    } catch {
      toast.error('Falha ao copiar texto.');
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const data = await ispfyService.getFinancialDashboardBundle(periodDays, selectedCaixaId);
      setBundle(data);
      setLastSyncedAt(new Date());
    } catch (error) {
      console.error('Falha ao carregar dados financeiros:', error);
      toast.error('Erro ao carregar dashboard financeiro do ISPFY.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCaixaId, periodDays]);

  const syncedTimeLabel = lastSyncedAt
    ? lastSyncedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null;

  const isRefetching = loading && Boolean(bundle);

  return (
    <PageTransition>
      <div className="space-y-5 text-foreground">
        {/* Aceternity Hero Header */}
        <AceternityPageHeader
          eyebrow={
            <span className="inline-flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-primary" />
              <span>Sistema ISPFY • Gestão Financeira &amp; Caixa</span>
            </span>
          }
          badge={
            <ShimmerBadge pulse={!loading} tone="emerald">
              {loading
                ? 'Sincronizando Caixa...'
                : `${selectedWalletLabel}${syncedTimeLabel ? ` • ${syncedTimeLabel}` : ''}`}
            </ShimmerBadge>
          }
          icon={<TrendingUp className="w-6 h-6" />}
          title="Financeiro, Caixa & Relatórios WhatsApp"
          subtitle="Valores reais das carteiras ISPFY, extrato de recebimentos, cobrança inteligente e fechamento automático no WhatsApp."
          actions={
            <>
              <MovingBorderButton
                size="sm"
                tone="violet"
                loading={isGeneratingAi}
                disabled={loading && !bundle}
                onClick={handleGenerateAIAnalysis}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Relatório WhatsApp IA
              </MovingBorderButton>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchData}
                disabled={loading}
                className="h-9 rounded-xl gap-1.5 text-xs"
              >
                <RefreshCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Sincronizar
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPrivacyMode((prev) => !prev)}
                className="h-9 rounded-xl gap-1.5 text-xs"
                title={privacyMode ? 'Mostrar valores financeiros' : 'Ocultar valores na tela'}
              >
                {privacyMode ? (
                  <Eye className="w-3.5 h-3.5 text-primary" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {privacyMode ? 'Mostrar' : 'Ocultar'}
                </span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 rounded-xl gap-1.5 text-xs"
                onClick={() =>
                  window.open(ispfyService.getIspfyWebPanelUrl(), '_blank', 'noopener,noreferrer')
                }
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Painel ISPFY
              </Button>
            </>
          }
        />

        {/* Bento Grid KPIs Interativos — 100% valores reais do ISPFY */}
        <div className={isRefetching ? 'opacity-70 transition-opacity' : 'transition-opacity'}>
          <BentoGrid cols={4}>
            <BentoMetricCard
              tone="emerald"
              label="Recebido no Mês"
              value={formatMoney(summary?.monthRevenue || 0, privacyMode)}
              sublabel={`${summary?.monthCount || 0} baixas • Previsto em aberto: ${formatMoney(summary?.openDueThisMonth || 0, privacyMode)}`}
              icon={<ArrowUpCircle className="w-5 h-5" />}
              badge={
                <Badge className="bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[10px] tabular-nums">
                  {(summary?.monthCollectionRate ?? 0).toFixed(0)}% do mês
                </Badge>
              }
              footer={
                <div className="space-y-1.5">
                  <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                      style={{
                        width: `${Math.min(100, Math.max(0, summary?.monthCollectionRate ?? 0))}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span>Projeção ritmo mês</span>
                    <strong className="text-foreground tabular-nums">
                      {formatMoney(summary?.monthRunRateProjection || 0, privacyMode)}
                    </strong>
                  </div>
                </div>
              }
            />

            <BentoMetricCard
              tone="cyan"
              label="Recebido Hoje"
              value={formatMoney(summary?.todayRevenue || 0, privacyMode)}
              sublabel={`${summary?.todayCount || 0} pgto(s) • Ticket médio: ${formatMoney(summary?.averageTicketPaid || 0, privacyMode)}`}
              icon={<CalendarCheck2 className="w-5 h-5" />}
              badge={
                <Badge className="bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25 text-[10px]">
                  Hoje
                </Badge>
              }
              onClick={() => {
                setActiveTab('overview');
                setSelectedDateFilter(null);
                setExtratoScope('today');
                scrollToSection('extrato-caixa');
              }}
              footer={
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={
                      todayVsAvgDelta !== null && todayVsAvgDelta >= 0
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-muted-foreground'
                    }
                  >
                    {todayVsAvgDelta !== null
                      ? `${todayVsAvgDelta >= 0 ? '+' : ''}${todayVsAvgDelta.toFixed(0)}% vs média/dia`
                      : 'Sem histórico no período'}
                  </span>
                  <span className="text-primary font-semibold">Ver baixas →</span>
                </div>
              }
            />

            <BentoMetricCard
              tone="blue"
              label={`Entradas (${periodDays} dias)`}
              value={formatMoney(fullSummary?.inflow || 0, privacyMode)}
              sublabel={`A receber total: ${formatMoney(summary?.totalOpen || 0, privacyMode)} (${summary?.countOpen || 0})`}
              icon={<Wallet className="w-5 h-5" />}
              badge={
                <Badge className="bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25 text-[10px]">
                  Caixa {periodDays}d
                </Badge>
              }
              onClick={() => {
                setActiveTab('overview');
                setSelectedDateFilter(null);
                setExtratoScope('all');
                scrollToSection('extrato-caixa');
              }}
              footer={
                <div className="flex items-center justify-between text-[11px]">
                  <span>
                    Média/dia:{' '}
                    <strong className="text-foreground tabular-nums">
                      {formatMoney(summary?.dailyAverage || 0, privacyMode)}
                    </strong>
                  </span>
                  <span className="text-primary font-semibold">Ver extrato →</span>
                </div>
              }
            />

            <BentoMetricCard
              tone="rose"
              label="Inadimplência Total"
              value={formatMoney(summary?.totalOverdue || 0, privacyMode)}
              sublabel={`${summary?.countOverdue || 0} título(s) em ${summary?.overdueClientsCount || 0} cliente(s)`}
              icon={<PieChart className="w-5 h-5" />}
              badge={
                <Badge className="bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25 text-[10px] tabular-nums">
                  {(summary?.delinquencyRate ?? 0).toFixed(1)}% da base
                </Badge>
              }
              onClick={() => {
                setActiveTab('overview');
                scrollToSection('inadimplentes-card');
              }}
              footer={
                <div className="flex items-center justify-between text-[11px]">
                  <span>Top 5 = {paretoTop5SharePercent.toFixed(0)}% da dívida</span>
                  <span className="text-rose-600 dark:text-rose-400 font-semibold">Cobrar →</span>
                </div>
              }
            />
          </BentoGrid>
        </div>

        {/* Abas Animadas + Filtros Rápidos de Carteira & Período */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <AnimatedTabs
            layoutId="financeiro-main-tabs"
            activeTab={activeTab}
            onChange={setActiveTab}
            tabs={[
              {
                id: 'overview',
                label: 'Caixa, Carteiras & Extrato',
                icon: <Wallet className="w-4 h-4" />,
              },
              {
                id: 'reports',
                label: 'Relatórios WhatsApp (D+5 & Mês)',
                icon: <MessageSquare className="w-4 h-4" />,
              },
              {
                id: 'queue',
                label: 'Fila de Pré-Baixas & Solicitações',
                icon: <Receipt className="w-4 h-4" />,
                badge: pendingQueueCount,
                badgeTone: 'warning',
              },
            ]}
          />

          {activeTab === 'overview' && (
            <div className="flex flex-wrap items-center gap-2">
              {cashAccounts.length > 1 && (
                <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-border/70 bg-card/70 max-w-full overflow-x-auto">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => setSelectedCaixaId('ALL')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      selectedCaixaId === 'ALL'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Todas
                  </button>
                  {cashAccounts.slice(0, 4).map((acc) => {
                    const idStr = String(acc.id || '');
                    const label = acc.descricao || `Carteira #${idStr}`;
                    return (
                      <button
                        key={idStr}
                        type="button"
                        disabled={loading}
                        onClick={() => setSelectedCaixaId(idStr)}
                        title={label}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap max-w-[140px] truncate transition-colors ${
                          selectedCaixaId === idStr
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-border/70 bg-card/70">
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    disabled={loading}
                    onClick={() => setPeriodDays(opt.days)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      periodDays === opt.days
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Mantém listener da fila ativo em background para atualizar badge */}
        <div className={activeTab === 'queue' ? 'block' : 'hidden'}>
          <InvoiceActionQueuePanel onPendingCountChange={setPendingQueueCount} />
        </div>

        {activeTab === 'reports' && <FinancialWhatsAppReportsPanel />}

        {activeTab === 'overview' && (
          <div
            className={`space-y-5 transition-opacity ${
              isRefetching ? 'opacity-70 pointer-events-none' : ''
            }`}
          >
            <FinancialAiCopilotCard
              metricsContext={aiMetricsContext}
              loadingMetrics={loading}
              walletLabel={selectedWalletLabel}
              periodDays={periodDays}
              privacyMode={privacyMode}
              paretoTop5SharePercent={paretoTop5SharePercent}
              monthCollectionRate={summary?.monthCollectionRate ?? 0}
              projectedMonthRevenueFormatted={BRL.format(summary?.monthRunRateProjection || 0)}
              dailyAverageFormatted={BRL.format(summary?.dailyAverage || 0)}
              onSendMessageToWhatsapp={deliverTextToSavedWhatsapp}
              isSendingWhatsapp={isSendingToWhatsapp}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 space-y-6">
                <CashFlowChart
                  data={fullSummary?.dailyData || []}
                  loading={loading}
                  periodDays={periodDays}
                  privacyMode={privacyMode}
                  selectedDateFilter={selectedDateFilter}
                  onSelectDate={(dateDdMm) => {
                    setSelectedDateFilter(dateDdMm);
                    if (dateDdMm) setExtratoScope('all');
                  }}
                />
                <CashSummaryReport
                  movements={cashMovements}
                  loading={loading}
                  selectedCaixaId={selectedCaixaId}
                  onRefresh={fetchData}
                  periodDays={periodDays}
                  privacyMode={privacyMode}
                  scope={extratoScope}
                  onScopeChange={setExtratoScope}
                  selectedDateFilter={selectedDateFilter}
                  onClearDateFilter={() => setSelectedDateFilter(null)}
                  onOpenClient={(cid) => navigate(`/ispfy/cliente/${cid}`)}
                />
              </div>

              <div className="lg:col-span-4 space-y-6">
                <CaixaManager
                  accounts={cashAccounts}
                  selectedId={selectedCaixaId}
                  onSelect={setSelectedCaixaId}
                  onRefresh={fetchData}
                  loading={loading}
                  periodDays={periodDays}
                  privacyMode={privacyMode}
                />
                <DebtorsList
                  debtors={topDebtors}
                  loading={loading}
                  privacyMode={privacyMode}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* AI Insights Modal */}
      <Dialog open={isAiModalOpen} onOpenChange={setIsAiModalOpen}>
        <DialogContent className="max-w-2xl bg-card border-border text-foreground rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl font-black text-foreground">
              <BrainCircuit className="h-6 w-6 text-primary" />
              Análise Estratégica CFO • AVL Telecom
            </DialogTitle>
          </DialogHeader>

          <div className="mt-2 p-5 bg-secondary/30 rounded-2xl font-sans text-sm text-foreground border border-border/80 shadow-inner overflow-y-auto max-h-[60vh]">
            {aiReport && <FormattedWhatsAppText text={aiReport} />}
          </div>

          <DialogFooter className="gap-2 mt-3 flex-wrap">
            <Button
              variant="ghost"
              onClick={() => setIsAiModalOpen(false)}
              className="font-semibold text-muted-foreground hover:text-foreground"
            >
              Fechar
            </Button>
            <Button
              variant="outline"
              onClick={handleCopyAiReport}
              className="gap-1.5 rounded-xl font-semibold"
            >
              {copiedAiReport ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              Copiar Texto
            </Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2 rounded-xl font-bold shadow-lg shadow-emerald-500/20"
              onClick={handleSendToWhatsapp}
              disabled={isSendingToWhatsapp}
            >
              {isSendingToWhatsapp ? (
                <RefreshCcw className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Enviar para WhatsApp Salvo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageTransition>
  );
};

export default ISPFYFinanceiro;
