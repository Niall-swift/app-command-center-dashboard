import React, { useEffect, useState } from 'react';
import {
  Bot,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RefreshCcw,
  Send,
  Sparkles,
  TrendingUp,
  Zap,
} from '@/components/icons';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { MovingBorderButton, SpotlightCard } from '@/components/ui/aceternity';
import {
  askFinancialCopilot,
  generateFinancialCopilotBrief,
  type FinancialAnalysisParams,
  type FinancialCopilotBrief,
} from '@/services/gemini/geminiService';
import { FormattedWhatsAppText } from './FormattedWhatsAppText';

interface FinancialAiCopilotCardProps {
  metricsContext: FinancialAnalysisParams | null;
  loadingMetrics: boolean;
  walletLabel: string;
  periodDays: number;
  privacyMode?: boolean;
  paretoTop5SharePercent: number;
  monthCollectionRate: number;
  projectedMonthRevenueFormatted: string;
  dailyAverageFormatted: string;
  onSendMessageToWhatsapp: (text: string) => Promise<void>;
  isSendingWhatsapp: boolean;
}

interface QaTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const QUICK_PROMPTS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Recuperar hoje',
    prompt:
      'Quais clientes exatos devemos priorizar para cobrar hoje e quanto isso recupera do saldo vencido?',
  },
  {
    label: 'Projeção do mês',
    prompt:
      'Avalie nosso ritmo diário de entradas frente ao que falta entrar este mês e aponte os principais riscos.',
  },
  {
    label: 'Carteiras & PIX',
    prompt:
      'Analise a divisão das entradas entre as carteiras bancárias e o que vale ajustar na cobrança.',
  },
  {
    label: 'Resumo p/ sócios',
    prompt:
      'Gere um resumo executivo curto e direto, pronto para enviar no WhatsApp dos sócios com os números de hoje e do mês.',
  },
];

const HEALTH_STYLE: Record<
  FinancialCopilotBrief['healthStatus'],
  { label: string; badgeClass: string }
> = {
  saudavel: {
    label: 'Saúde Sólida',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  atencao: {
    label: 'Ponto de Atenção',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  critico: {
    label: 'Alerta Financeiro',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  },
};

const PRIORITY_BADGE: Record<'alta' | 'media' | 'oportunidade', string> = {
  alta: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25',
  media: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25',
  oportunidade:
    'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
};

export const FinancialAiCopilotCard: React.FC<FinancialAiCopilotCardProps> = ({
  metricsContext,
  loadingMetrics,
  walletLabel,
  periodDays,
  privacyMode = false,
  paretoTop5SharePercent,
  monthCollectionRate,
  projectedMonthRevenueFormatted,
  dailyAverageFormatted,
  onSendMessageToWhatsapp,
  isSendingWhatsapp,
}) => {
  const cacheKey = `${walletLabel}::${periodDays}`;
  const [briefByContext, setBriefByContext] = useState<
    Record<string, FinancialCopilotBrief>
  >({});
  const [turnsByContext, setTurnsByContext] = useState<Record<string, QaTurn[]>>({});
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [askingQa, setAskingQa] = useState(false);
  const [questionInput, setQuestionInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const brief = briefByContext[cacheKey] || null;
  const turns = turnsByContext[cacheKey] || [];
  const hasInteractiveContent = Boolean(brief) || turns.length > 0 || loadingBrief || askingQa;

  useEffect(() => {
    setQuestionInput('');
  }, [cacheKey]);

  const handleGenerateBrief = async () => {
    if (!metricsContext) return;
    setIsExpanded(true);
    setLoadingBrief(true);
    try {
      const result = await generateFinancialCopilotBrief(metricsContext);
      if (result) {
        setBriefByContext((prev) => ({ ...prev, [cacheKey]: result }));
        toast.success('Diagnóstico CFO atualizado com dados reais do ISPFY!');
      } else {
        toast.error('Não foi possível gerar o diagnóstico estruturado agora.');
      }
    } catch (error) {
      console.error(error);
      toast.error('Erro ao consultar Copiloto Financeiro IA.');
    } finally {
      setLoadingBrief(false);
    }
  };

  const handleAskQuestion = async (rawQuestion?: string) => {
    const q = (rawQuestion ?? questionInput).trim();
    if (!q || !metricsContext || askingQa) return;

    const userTurn: QaTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: q,
    };
    const nextHistory = [...turns, userTurn];
    setTurnsByContext((prev) => ({ ...prev, [cacheKey]: nextHistory }));
    setIsExpanded(true);
    if (!rawQuestion) setQuestionInput('');

    setAskingQa(true);
    try {
      const reply = await askFinancialCopilot({
        question: q,
        metricsContext,
        history: nextHistory.map((t) => ({ role: t.role, content: t.content })),
      });

      const assistantTurn: QaTurn = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content:
          reply ||
          'Não consegui formular a resposta agora. Tente novamente em instantes ou sincronize o caixa.',
      };
      setTurnsByContext((prev) => ({
        ...prev,
        [cacheKey]: [...(prev[cacheKey] || nextHistory), assistantTurn],
      }));
    } catch (error) {
      console.error(error);
      toast.error('Erro ao consultar o CFO IA.');
    } finally {
      setAskingQa(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success('Texto copiado!');
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error('Falha ao copiar para a área de transferência.');
    }
  };

  const healthMeta = brief ? HEALTH_STYLE[brief.healthStatus] : null;

  return (
    <SpotlightCard tone="violet" showTopBeam className="p-4 sm:p-5 space-y-3.5">
      {/* Cabeçalho + Telemetria Executiva em Linha */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center shrink-0 text-violet-600 dark:text-violet-300">
            <BrainCircuit className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-foreground">
                Copiloto Financeiro IA
              </h3>
              {brief && healthMeta ? (
                <Badge variant="outline" className={`text-[10px] font-bold ${healthMeta.badgeClass}`}>
                  Score {brief.healthScore}/100 • {healthMeta.label}
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="text-[10px] bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25"
                >
                  {walletLabel} • {periodDays}d
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
              {brief
                ? brief.headline
                : `Média diária: ${privacyMode ? 'R$ •••••' : dailyAverageFormatted} • Meta mês: ${monthCollectionRate.toFixed(0)}% • Top 5 concentram ${paretoTop5SharePercent.toFixed(0)}% da dívida`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-1.5 mr-1">
            <span className="px-2.5 py-1 rounded-lg border border-border/70 bg-background/60 text-[11px] text-muted-foreground tabular-nums">
              Projeção mês:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {privacyMode ? 'R$ •••••' : projectedMonthRevenueFormatted}
              </strong>
            </span>
          </div>

          <MovingBorderButton
            size="sm"
            tone="violet"
            loading={loadingBrief}
            disabled={loadingMetrics || !metricsContext}
            onClick={handleGenerateBrief}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {brief ? 'Atualizar Diagnóstico' : 'Diagnóstico CFO IA'}
          </MovingBorderButton>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 px-2.5 rounded-xl text-xs gap-1 text-muted-foreground hover:text-foreground"
            onClick={() => setIsExpanded((prev) => !prev)}
          >
            {isExpanded ? (
              <>
                Recolher
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Perguntar
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Área Expansível (mantém acima-da-dobra limpo até o operador acionar) */}
      {(isExpanded || hasInteractiveContent) && isExpanded && (
        <div className="space-y-3.5 pt-2 border-t border-border/60">
          {/* Métricas de Pulso Detalhadas */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-border/70 bg-background/60 dark:bg-white/[0.02] px-3 py-2">
              <p className="text-[11px] text-muted-foreground">Média Diária ({periodDays}d)</p>
              <p className="text-sm font-black text-foreground tabular-nums mt-0.5">
                {loadingMetrics ? '...' : privacyMode ? 'R$ •••••' : dailyAverageFormatted}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-background/60 dark:bg-white/[0.02] px-3 py-2">
              <p className="text-[11px] text-muted-foreground">Projeção Ritmo do Mês</p>
              <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                {loadingMetrics ? '...' : privacyMode ? 'R$ •••••' : projectedMonthRevenueFormatted}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-background/60 dark:bg-white/[0.02] px-3 py-2">
              <p className="text-[11px] text-muted-foreground">Recebido vs Previsto Mês</p>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-sm font-black text-foreground tabular-nums">
                  {loadingMetrics ? '...' : `${monthCollectionRate.toFixed(1)}%`}
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, monthCollectionRate))}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-border/70 bg-background/60 dark:bg-white/[0.02] px-3 py-2">
              <p className="text-[11px] text-muted-foreground">Pareto Top 5 Inadimplência</p>
              <p className="text-sm font-black text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
                {loadingMetrics ? '...' : `${paretoTop5SharePercent.toFixed(1)}% do total`}
              </p>
            </div>
          </div>

          {loadingBrief && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-24 w-full rounded-xl" />
              ))}
            </div>
          )}

          {!loadingBrief && brief && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {brief.insights.map((ins, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-border/80 bg-background/70 dark:bg-white/[0.03] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground line-clamp-1">
                        {ins.title}
                      </span>
                      <Badge
                        variant="outline"
                        className={`text-[10px] shrink-0 ${PRIORITY_BADGE[ins.priority] || PRIORITY_BADGE.media}`}
                      >
                        {ins.impactLabel}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{ins.detail}</p>
                  </div>
                ))}
              </div>

              {brief.recommendedActions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-muted-foreground inline-flex items-center gap-1 mr-1">
                    <Zap className="w-3.5 h-3.5 text-amber-500" />
                    Simular com IA:
                  </span>
                  {brief.recommendedActions.map((act, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={askingQa || !metricsContext}
                      onClick={() => handleAskQuestion(act.promptSeed)}
                      title={act.reason}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 transition-colors disabled:opacity-50"
                    >
                      <TrendingUp className="w-3 h-3" />
                      {act.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Barra Interativa "Pergunte ao CFO IA" */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground font-medium mr-1 inline-flex items-center gap-1">
                <Bot className="w-3.5 h-3.5 text-primary" />
                Sugestões:
              </span>
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  disabled={loadingMetrics || !metricsContext || askingQa}
                  onClick={() => handleAskQuestion(qp.prompt)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-secondary/70 hover:bg-secondary text-foreground border border-border/70 transition-colors disabled:opacity-50"
                >
                  {qp.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskQuestion();
              }}
              className="flex items-center gap-2"
            >
              <Input
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                disabled={loadingMetrics || !metricsContext || askingQa}
                placeholder="Pergunte ao CFO IA (ex: Quanto falta por dia para bater R$ 90 mil? Quem cobrar hoje?)..."
                className="h-9 rounded-xl text-xs bg-background/80 border-border/80"
              />
              <Button
                type="submit"
                size="sm"
                disabled={loadingMetrics || !metricsContext || askingQa || !questionInput.trim()}
                className="h-9 px-4 rounded-xl gap-1.5 font-semibold shrink-0"
              >
                {askingQa ? (
                  <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Perguntar
              </Button>
            </form>

            {(turns.length > 0 || askingQa) && (
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3 space-y-2.5 max-h-[300px] overflow-y-auto">
                {turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`rounded-xl p-3 text-xs leading-relaxed ${
                      turn.role === 'user'
                        ? 'bg-primary/10 border border-primary/20 text-foreground ml-6'
                        : 'bg-card border border-border/80 text-foreground mr-2 space-y-2'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[11px] uppercase tracking-wider text-muted-foreground">
                        {turn.role === 'user' ? 'Você' : 'Diretor Financeiro IA'}
                      </span>
                      {turn.role === 'assistant' && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11px] gap-1"
                            onClick={() => handleCopy(turn.id, turn.content)}
                          >
                            {copiedId === turn.id ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            Copiar
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isSendingWhatsapp}
                            className="h-6 px-2 text-[11px] gap-1 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                            onClick={() => onSendMessageToWhatsapp(turn.content)}
                          >
                            <Send className="w-3 h-3" />
                            WhatsApp
                          </Button>
                        </div>
                      )}
                    </div>
                    <FormattedWhatsAppText text={turn.content} />
                  </div>
                ))}
                {askingQa && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground px-2 py-1">
                    <RefreshCcw className="w-3.5 h-3.5 animate-spin text-violet-500" />
                    Analisando números do caixa em tempo real...
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </SpotlightCard>
  );
};
