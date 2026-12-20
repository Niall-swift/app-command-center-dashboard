import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle,
  Clock,
  Database,
  Download,
  Flame,
  MessageSquare,
  Pause,
  Play,
  QrCode,
  RefreshCcw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from '@/components/icons';
import PageTransition from '@/components/PageTransition';
import {
  AceternityPageHeader,
  AnimatedTabs,
  BentoGrid,
  BentoMetricCard,
  ShimmerBadge,
  SpotlightCard,
} from '@/components/ui/aceternity';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { BulkBlockedPanel } from '@/components/ispfy/bulk/BulkBlockedPanel';
import { BulkCampaignFreePanel } from '@/components/ispfy/bulk/BulkCampaignFreePanel';
import {
  BulkConfirmDialog,
  type BulkConfirmDispatchPayload,
} from '@/components/ispfy/bulk/BulkConfirmDialog';
import {
  BRL_BULK,
  buildAllOpenRecipients,
  buildBlockedRecipientEntries,
  buildBulkDataIndex,
  formatEtaDuration,
  getLocalTodayIso,
  groupInvoicesByDueDate,
  type BlockedContractEntry,
  type BulkIspfyDataset,
  type DueBucket,
  type DueDateScope,
  type EnrichedGroupedClients,
} from '@/components/ispfy/bulk/bulkDataUtils';
import { BulkIndividualAndLabPanel } from '@/components/ispfy/bulk/BulkIndividualAndLabPanel';
import {
  generateAIBillingMessage,
  generateAIBlockedMessage,
} from '@/services/gemini/geminiService';
import { ispfyService } from '@/services/ispfy/ispfyService';
import {
  calculateDaysRemaining,
  fillTemplate,
  formatCurrency,
  formatDate,
} from '@/services/whapi/messageTemplates';
import { whapiService } from '@/services/whapi/whapiService';
import type {
  WhapiBulkCadencePreset,
  WhapiBulkRecipient,
  WhapiSendLog,
  WhapiSendProgress,
} from '@/types/whapi';
import { spin } from '@/utils/spintax';
import { toast } from 'sonner';

type BulkTab = 'groups' | 'blocked' | 'individual' | 'campaign';
type BucketFilter = 'all' | DueBucket;

const EMPTY_DATASET: BulkIspfyDataset = {
  clientes: [],
  faturas: [],
  blockedContracts: [],
  allContracts: [],
  allContatos: [],
};

const LOCK_STORAGE_KEY = 'ispfy_blocked_sent_map';

export default function WhatsAppBulkSender() {
  const [activeTab, setActiveTab] = useState<BulkTab>('groups');
  const [dueScope, setDueScope] = useState<DueDateScope>('month');
  const [bucketFilter, setBucketFilter] = useState<BucketFilter>('all');

  const [loading, setLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [dataset, setDataset] = useState<BulkIspfyDataset>(EMPTY_DATASET);

  const [zapiConnected, setZapiConnected] = useState<boolean | null>(null);
  const [checkingZapi, setCheckingZapi] = useState(false);

  const [warmupMode, setWarmupMode] = useState(false);
  const [previewGroup, setPreviewGroup] = useState<EnrichedGroupedClients | null>(null);

  // Estado da sessão de disparo ao vivo
  const [sending, setSending] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState<WhapiSendProgress | null>(null);
  const [logs, setLogs] = useState<WhapiSendLog[]>([]);

  const pauseRequestedRef = useRef(false);
  const cancelRequestedRef = useRef(false);

  // Trava 24h de bloqueados
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [isSendingBlockedBulk, setIsSendingBlockedBulk] = useState(false);
  const [sentMap, setSentMap] = useState<Record<string, number>>(() => {
    try {
      const saved = window.localStorage.getItem(LOCK_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as Record<string, number>;
    } catch {
      // Ignora JSON inválido
    }
    return {};
  });

  const isDispatching = sending || isSendingBlockedBulk;

  // Protege fechamento acidental durante disparo
  useEffect(() => {
    if (!isDispatching) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDispatching]);

  const checkZapiConnection = async () => {
    setCheckingZapi(true);
    try {
      const st = await whapiService.getInstanceStatus();
      setZapiConnected(st.connected);
    } catch {
      setZapiConnected(false);
    } finally {
      setCheckingZapi(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    setLoadingMessage('Iniciando sincronização ISPFY...');
    try {
      setLoadingMessage('Buscando clientes ativos...');
      const clientes = await ispfyService.fetchAllClientesAtivos((total) => {
        setLoadingMessage(`Clientes ativos... (${total})`);
      });

      setLoadingMessage('Buscando faturas em aberto...');
      const faturas = await ispfyService.fetchAllFaturasAbertas((total) => {
        setLoadingMessage(`Faturas em aberto... (${total})`);
      });

      setLoadingMessage('Buscando contratos bloqueados...');
      const blockedContracts = await ispfyService.fetchAllContratosBloqueados((total) => {
        setLoadingMessage(`Contratos bloqueados... (${total})`);
      });

      setLoadingMessage('Mapeando contratos...');
      const allContracts = await ispfyService.fetchAllContratos((total) => {
        setLoadingMessage(`Contratos... (${total})`);
      });

      setLoadingMessage('Buscando agenda de contatos...');
      const allContatos = await ispfyService.fetchAllContatos((total) => {
        setLoadingMessage(`Contatos... (${total})`);
      });

      setDataset({ clientes, faturas, blockedContracts, allContracts, allContatos });
      toast.success(
        `Base ISPFY sincronizada: ${clientes.length} clientes, ${faturas.length} faturas, ${blockedContracts.length} bloqueados.`
      );
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Erro ao carregar dados do ISPFY.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  useEffect(() => {
    loadData();
    checkZapiConnection();
  }, []);

  // Índices em Map O(N) — sem loops quadráticos nem mutação de cliente
  const dataIndex = useMemo(() => buildBulkDataIndex(dataset), [dataset]);

  const allGroupedClients = useMemo(
    () =>
      dataset.clientes.length > 0
        ? groupInvoicesByDueDate(dataset, dataIndex, dueScope)
        : [],
    [dataset, dataIndex, dueScope]
  );

  const overdueGroupsAll = useMemo(
    () =>
      dataset.clientes.length > 0
        ? groupInvoicesByDueDate(dataset, dataIndex, 'overdue_all')
        : [],
    [dataset, dataIndex]
  );

  const visibleGroups = useMemo(() => {
    if (bucketFilter === 'all') return allGroupedClients;
    return allGroupedClients.filter((g) => g.bucket === bucketFilter);
  }, [allGroupedClients, bucketFilter]);

  const allOpenRecipients = useMemo(
    () => (dataset.clientes.length > 0 ? buildAllOpenRecipients(dataset, dataIndex) : []),
    [dataset, dataIndex]
  );

  const blockedEntries = useMemo(
    () => (dataset.blockedContracts.length > 0 ? buildBlockedRecipientEntries(dataset, dataIndex) : []),
    [dataset, dataIndex]
  );

  const kpiStats = useMemo(() => {
    const overdueAmount = overdueGroupsAll.reduce((s, g) => s + g.totalValor, 0);
    const overdueCount = overdueGroupsAll.reduce((s, g) => s + g.count, 0);

    const todayGroups = allGroupedClients.filter((g) => g.bucket === 'today');
    const todayAmount = todayGroups.reduce((s, g) => s + g.totalValor, 0);
    const todayCount = todayGroups.reduce((s, g) => s + g.count, 0);

    const upcomingGroups = allGroupedClients.filter((g) => g.bucket === 'upcoming');
    const upcomingAmount = upcomingGroups.reduce((s, g) => s + g.totalValor, 0);
    const upcomingCount = upcomingGroups.reduce((s, g) => s + g.count, 0);

    const blockedAmount = blockedEntries.reduce((s, b) => s + b.totalValor, 0);

    return {
      overdueAmount,
      overdueCount,
      todayAmount,
      todayCount,
      upcomingAmount,
      upcomingCount,
      blockedAmount,
    };
  }, [overdueGroupsAll, allGroupedClients, blockedEntries]);

  const isBlocked24h = (contractId?: string): boolean => {
    if (!contractId) return false;
    const lastSent = sentMap[String(contractId)];
    if (!lastSent) return false;
    return Date.now() - lastSent < 24 * 60 * 60 * 1000;
  };

  const persistSentLockMap = (nextMap: Record<string, number>) => {
    setSentMap(nextMap);
    try {
      window.localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {
      // Ignora erro de quota
    }
  };

  const saveSentTimestamp = (contractId?: string) => {
    if (!contractId) return;
    persistSentLockMap({ ...sentMap, [String(contractId)]: Date.now() });
  };

  const clear24hLock = (contractId?: string) => {
    if (!contractId) return;
    const next = { ...sentMap };
    delete next[String(contractId)];
    persistSentLockMap(next);
    toast.success('Trava de 24h liberada para este contrato.');
  };

  const resetRunControls = () => {
    pauseRequestedRef.current = false;
    cancelRequestedRef.current = false;
    setIsPaused(false);
  };

  const handleTogglePause = () => {
    const next = !pauseRequestedRef.current;
    pauseRequestedRef.current = next;
    setIsPaused(next);
    toast.info(next ? 'Campanha pausada com segurança.' : 'Campanha retomada!');
  };

  const handleCancelDispatch = () => {
    cancelRequestedRef.current = true;
    pauseRequestedRef.current = false;
    setIsPaused(false);
    toast.warning('Cancelando disparo após finalizar a operação atual...');
  };

  // Disparo confirmado pelo modal de grupos
  const handleConfirmGroupDispatch = async (payload: BulkConfirmDispatchPayload) => {
    const {
      group,
      recipients,
      cadencePreset,
      useAiPerClient,
      customTemplate,
      sendPixCleanBubble,
      sendEmailFirst,
    } = payload;

    setPreviewGroup(null);
    if (recipients.length === 0) return;

    resetRunControls();
    setSending(true);
    setProgress({ total: recipients.length, sent: 0, failed: 0, status: 'running' });
    setLogs([]);

    try {
      const groupLogs = await whapiService.sendBulkMessages(
        recipients,
        warmupMode ? 'warmup' : group.group,
        (prog) => setProgress(prog),
        (log) => setLogs((prev) => [...prev, log]),
        async (recipient) => {
          if (sendEmailFirst && !warmupMode && recipient.fatura?.id) {
            setProgress((prev) =>
              prev ? { ...prev, current: `Enviando e-mail ISPFY para ${recipient.nome}...` } : prev
            );
            await ispfyService.sendEmailFatura(recipient.fatura.id).catch(() => false);
            await new Promise((r) => setTimeout(r, 1500));
          }
          setProgress((prev) =>
            prev ? { ...prev, current: `Preparando WhatsApp para ${recipient.nome}...` } : prev
          );
        },
        async (recipient) => {
          if (warmupMode || !useAiPerClient) {
            const pixNote =
              sendPixCleanBubble && recipient.fatura.pixCopiaCola
                ? 'O código PIX Copia e Cola será enviado logo abaixo em mensagem separada.'
                : recipient.fatura.linkBoleto || 'Solicite a 2ª via pelo nosso atendimento';
            return spin(
              fillTemplate(customTemplate, {
                nome: recipient.nome,
                valor: formatCurrency(recipient.fatura.valor),
                data_vencimento: formatDate(recipient.fatura.dataVencimento),
                dias_atraso: String(recipient.fatura.diasAtraso),
                dias_restantes: String(calculateDaysRemaining(recipient.fatura.dataVencimento)),
                link_boleto: pixNote,
              })
            );
          }

          const pixNote =
            sendPixCleanBubble && recipient.fatura.pixCopiaCola
              ? 'O código PIX Copia e Cola será enviado logo abaixo em mensagem separada.'
              : recipient.fatura.linkBoleto || 'Solicite a 2ª via pelo nosso atendimento';

          return generateAIBillingMessage({
            nomeCliente: recipient.nome,
            valor: `R$ ${formatCurrency(recipient.fatura.valor)}`,
            dataVencimento: formatDate(recipient.fatura.dataVencimento),
            diasAtraso: recipient.fatura.diasAtraso,
            linkBoleto: pixNote,
          });
        },
        {
          cadencePreset,
          sendPixCleanBubble,
          shouldPause: () => pauseRequestedRef.current,
          shouldCancel: () => cancelRequestedRef.current,
        }
      );

      const sentOk = groupLogs.filter((l) => l.status === 'success').length;
      if (cancelRequestedRef.current) {
        toast.info(`Disparo interrompido. ${sentOk} mensagem(ns) enviada(s) antes do cancelamento.`);
      } else {
        toast.success(`Campanha concluída: ${sentOk} de ${groupLogs.length} enviada(s)!`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro durante o disparo em massa.');
    } finally {
      setSending(false);
      resetRunControls();
    }
  };

  // Disparo Comunicado Livre (IA + SpinTax)
  const handleStartFreeCampaign = async (payload: {
    recipients: WhapiBulkRecipient[];
    template: string;
    cadencePreset: WhapiBulkCadencePreset;
    campaignLabel: string;
  }) => {
    const { recipients, template, cadencePreset, campaignLabel } = payload;
    if (recipients.length === 0) return;

    resetRunControls();
    setSending(true);
    setProgress({ total: recipients.length, sent: 0, failed: 0, status: 'running' });
    setLogs([]);

    try {
      const resultLogs = await whapiService.sendBulkMessages(
        recipients,
        campaignLabel,
        (prog) => setProgress(prog),
        (log) => setLogs((prev) => [...prev, log]),
        undefined,
        async (recipient) => {
          const firstName = recipient.nome.trim().split(' ')[0] || recipient.nome;
          const replaced = template
            .replace(/\{\{\s*primeiro_nome\s*\}\}/gi, firstName)
            .replace(/\{\{\s*nome\s*\}\}/gi, recipient.nome);
          return spin(replaced);
        },
        {
          cadencePreset,
          sendPixCleanBubble: false,
          shouldPause: () => pauseRequestedRef.current,
          shouldCancel: () => cancelRequestedRef.current,
        }
      );

      const sentOk = resultLogs.filter((l) => l.status === 'success').length;
      toast.success(`Comunicado concluído: ${sentOk} de ${resultLogs.length} enviado(s)!`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro no disparo de comunicado.');
    } finally {
      setSending(false);
      resetRunControls();
    }
  };

  // Disparo individual de contrato bloqueado
  const handleResolveBlocked = async (entry: BlockedContractEntry) => {
    if (isBlocked24h(entry.contract.id) || !entry.primaryPhone) return;

    const totalFaturas = entry.faturasAtrasadas.length;
    const valorTotal = `R$ ${formatCurrency(entry.totalValor)}`;
    const dataVencimento = entry.oldestDueDate ? formatDate(entry.oldestDueDate) : 'em aberto';
    const oldestInv = entry.faturasAtrasadas[0];
    const pixCode = entry.recipient?.fatura.pixCopiaCola;
    const rawLink = oldestInv ? entry.recipient?.fatura.linkBoleto || '' : '';

    setResolvingId(entry.contract.id || null);
    try {
      const linkForAi = pixCode
        ? 'O código PIX Copia e Cola será enviado logo abaixo em mensagem separada.'
        : rawLink || undefined;

      let messageBody = await generateAIBlockedMessage({
        nomeCliente: entry.nomeCliente,
        dataVencimento,
        totalFaturas: totalFaturas || 1,
        valorTotal,
        linkBoleto: linkForAi,
      });

      if (!messageBody) {
        const faturasTexto =
          totalFaturas > 1
            ? `*${totalFaturas} faturas* em aberto totalizando *${valorTotal}* (mais antiga em *${dataVencimento}*)`
            : `1 fatura de *${valorTotal}* com vencimento em *${dataVencimento}*`;
        messageBody = `Olá ${entry.nomeCliente}, sua internet está temporariamente bloqueada por pendência financeira (${faturasTexto}). Responda esta mensagem para receber a segunda via e regularizar rapidamente.\n\n_Equipe AVL Telecom_`;
      }

      const result =
        pixCode && !warmupMode
          ? await whapiService.sendPixCleanText({
              to: entry.primaryPhone,
              pixCode,
              message: messageBody,
            })
          : await whapiService.sendMessage({
              to: entry.primaryPhone,
              body: messageBody,
              typing_time: Math.min(Math.floor(messageBody.length / 5) * 1000, 6000),
            });

      setLogs((prev) => [
        {
          timestamp: new Date().toISOString(),
          clienteId: entry.recipient?.clienteId || String(entry.contract.id_cliente || ''),
          clienteNome: entry.nomeCliente,
          telefone: entry.primaryPhone,
          status: result.sent ? 'success' : 'failed',
          error: result.error,
          messageId: result.id,
        },
        ...prev,
      ]);

      if (result.sent) {
        saveSentTimestamp(entry.contract.id);
        toast.success(`Notificação de desbloqueio enviada para ${entry.nomeCliente}!`);
      } else {
        throw new Error(result.error || 'Erro Z-API ao enviar');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao notificar bloqueado.');
    } finally {
      setResolvingId(null);
    }
  };

  // Disparo em lote de todos os bloqueados pendentes
  const handleSendAllBlocked = async (pendingEntries: BlockedContractEntry[]) => {
    const recipients = pendingEntries
      .map((e) => e.recipient)
      .filter((r): r is WhapiBulkRecipient => Boolean(r));

    if (recipients.length === 0) {
      toast.info('Nenhum cliente bloqueado elegível pendente.');
      return;
    }

    resetRunControls();
    setIsSendingBlockedBulk(true);
    setProgress({ total: recipients.length, sent: 0, failed: 0, status: 'running' });
    setLogs([]);

    try {
      const groupLogs = await whapiService.sendBulkMessages(
        recipients,
        'blocked_clients',
        (prog) => setProgress(prog),
        (log) => setLogs((prev) => [...prev, log]),
        async (recipient) => {
          setProgress((prev) =>
            prev ? { ...prev, current: `Gerando alerta IA para ${recipient.nome}...` } : prev
          );
        },
        async (recipient) => {
          const totalFaturasAtrasadas = recipient.fatura.totalFaturasAtrasadas || 1;
          const valorTotalFormat = `R$ ${formatCurrency(recipient.fatura.valor)}`;
          const pixCode = recipient.fatura.pixCopiaCola;
          const linkBoleto = pixCode
            ? 'O código PIX Copia e Cola será enviado logo abaixo em mensagem separada.'
            : recipient.fatura.linkBoleto || undefined;

          const overrideMsg = await generateAIBlockedMessage({
            nomeCliente: recipient.nome,
            dataVencimento: formatDate(recipient.fatura.dataVencimento),
            totalFaturas: totalFaturasAtrasadas,
            valorTotal: valorTotalFormat,
            linkBoleto,
          });

          if (overrideMsg) return overrideMsg;

          const faturasTexto =
            totalFaturasAtrasadas > 1
              ? `*${totalFaturasAtrasadas} faturas* em atraso somando *${valorTotalFormat}* (vencimento mais antigo *${formatDate(recipient.fatura.dataVencimento)}*)`
              : `1 fatura de *${valorTotalFormat}* com vencimento em *${formatDate(recipient.fatura.dataVencimento)}*`;

          return `Olá ${recipient.nome}, sua conexão foi bloqueada por pendência financeira (${faturasTexto}). Responda esta mensagem para reativar seu acesso.\n\n_Equipe AVL Telecom_`;
        },
        {
          cadencePreset: 'conservative',
          sendPixCleanBubble: !warmupMode,
          shouldPause: () => pauseRequestedRef.current,
          shouldCancel: () => cancelRequestedRef.current,
        }
      );

      const nextLocks = { ...sentMap };
      for (const l of groupLogs) {
        if (l.status === 'success') {
          const match = pendingEntries.find(
            (p) => String(p.contract.id_cliente) === String(l.clienteId)
          );
          if (match?.contract.id) {
            nextLocks[String(match.contract.id)] = Date.now();
          }
        }
      }
      persistSentLockMap(nextLocks);

      const ok = groupLogs.filter((l) => l.status === 'success').length;
      toast.success(`Lote de bloqueados finalizado: ${ok} de ${groupLogs.length} enviado(s).`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro no envio de bloqueados.');
    } finally {
      setIsSendingBlockedBulk(false);
      resetRunControls();
    }
  };

  const handleExportLogsCsv = () => {
    if (logs.length === 0) return;
    const header = ['Data/Hora', 'Cliente', 'Telefone', 'Status', 'Erro'];
    const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = logs.map((l) => [
      new Date(l.timestamp).toLocaleString('pt-BR'),
      l.clienteNome,
      l.telefone,
      l.status === 'success' ? 'Enviado' : 'Falha',
      l.error || '',
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(escapeCell).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `logs-disparo-whatsapp-${getLocalTodayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const progressPct =
    progress && progress.total > 0 ? Math.min(100, (progress.sent / progress.total) * 100) : 0;

  return (
    <PageTransition>
      <div className="space-y-5 text-foreground">
        {/* Cabeçalho Hero */}
        <AceternityPageHeader
          eyebrow={
            <span className="inline-flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
              <span>Central Z-API • Cobrança &amp; Comunicados Inteligentes</span>
            </span>
          }
          badge={
            <button type="button" onClick={checkZapiConnection} disabled={checkingZapi}>
              <ShimmerBadge
                pulse={Boolean(zapiConnected)}
                tone={zapiConnected === false ? 'rose' : 'emerald'}
              >
                {checkingZapi ? (
                  <RefreshCcw className="w-3 h-3 animate-spin" />
                ) : zapiConnected === false ? (
                  <WifiOff className="w-3 h-3" />
                ) : (
                  <Wifi className="w-3 h-3" />
                )}
                {checkingZapi
                  ? 'Verificando Z-API...'
                  : zapiConnected === true
                    ? 'WhatsApp Z-API Online'
                    : zapiConnected === false
                      ? 'Z-API Desconectada'
                      : 'Status Z-API'}
              </ShimmerBadge>
            </button>
          }
          icon={<Send className="w-6 h-6" />}
          title="Envio em Massa WhatsApp"
          subtitle="Agrupamento automático de faturas ISPFY, desbloqueio inteligente CA, redação humanizada por IA com PIX isolado e controle anti-ban com pausa/retomada."
          actions={
            <>
              <label className="flex items-center gap-2 rounded-xl border border-border/80 bg-card/70 px-3 py-2 text-xs font-medium cursor-pointer">
                <Flame
                  className={`w-3.5 h-3.5 ${warmupMode ? 'text-amber-500' : 'text-muted-foreground'}`}
                />
                <span>Modo Aquecimento</span>
                <Switch
                  id="warmup-switch"
                  checked={warmupMode}
                  onCheckedChange={setWarmupMode}
                />
              </label>

              <Button
                variant="outline"
                size="sm"
                onClick={loadData}
                disabled={loading || isDispatching}
                className="h-9 rounded-xl gap-1.5 text-xs"
              >
                <Database className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                {loading ? loadingMessage || 'Carregando...' : 'Atualizar ISPFY'}
              </Button>
            </>
          }
        />

        {/* Bento Grid KPIs Acionáveis */}
        <BentoGrid cols={4}>
          <BentoMetricCard
            tone="rose"
            label="Faturas Vencidas (Todas)"
            value={BRL_BULK.format(kpiStats.overdueAmount)}
            sublabel={`${kpiStats.overdueCount} cliente(s) com título vencido`}
            icon={<AlertCircle className="w-5 h-5" />}
            onClick={() => {
              setActiveTab('groups');
              setDueScope('overdue_all');
              setBucketFilter('overdue');
            }}
            footer={<span className="text-rose-600 dark:text-rose-400 font-semibold">Filtrar vencidas →</span>}
          />
          <BentoMetricCard
            tone="amber"
            label="Vencendo Hoje"
            value={BRL_BULK.format(kpiStats.todayAmount)}
            sublabel={`${kpiStats.todayCount} cliente(s) com vencimento hoje`}
            icon={<Clock className="w-5 h-5" />}
            onClick={() => {
              setActiveTab('groups');
              setDueScope('month');
              setBucketFilter('today');
            }}
            footer={<span className="text-amber-600 dark:text-amber-400 font-semibold">Cobrar hoje →</span>}
          />
          <BentoMetricCard
            tone="emerald"
            label="A Vencer (Mês)"
            value={BRL_BULK.format(kpiStats.upcomingAmount)}
            sublabel={`${kpiStats.upcomingCount} cliente(s) para lembrete preventivo`}
            icon={<CheckCircle className="w-5 h-5" />}
            onClick={() => {
              setActiveTab('groups');
              setDueScope('month');
              setBucketFilter('upcoming');
            }}
            footer={<span className="text-emerald-600 dark:text-emerald-400 font-semibold">Enviar lembrete →</span>}
          />
          <BentoMetricCard
            tone="violet"
            label="Bloqueados (Status CA)"
            value={blockedEntries.length}
            sublabel={`${BRL_BULK.format(kpiStats.blockedAmount)} em atraso vinculado`}
            icon={<ShieldAlert className="w-5 h-5" />}
            onClick={() => setActiveTab('blocked')}
            footer={<span className="text-violet-600 dark:text-violet-300 font-semibold">Gerenciar bloqueios →</span>}
          />
        </BentoGrid>

        {/* Painel de Progresso Ao Vivo + Pausa / Retomada / Cancelamento */}
        {progress && (
          <SpotlightCard tone={isPaused ? 'amber' : 'blue'} showTopBeam className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Clock
                    className={`h-4 w-4 text-primary ${
                      isDispatching && !isPaused ? 'animate-spin' : ''
                    }`}
                  />
                  <h3 className="text-sm font-bold text-foreground">
                    {progress.status === 'done'
                      ? 'Campanha Concluída'
                      : progress.status === 'cancelled'
                        ? 'Campanha Cancelada'
                        : isPaused
                          ? 'Campanha Pausada'
                          : 'Disparo Anti-Ban em Andamento'}
                  </h3>
                  <Badge variant="outline" className="text-[11px] tabular-nums">
                    {progress.sent} / {progress.total}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {progress.current || 'Processando fila...'}
                  {progress.etaSeconds && progress.etaSeconds > 0
                    ? ` • Tempo restante estimado: ${formatEtaDuration(progress.etaSeconds)}`
                    : ''}
                </p>
              </div>

              {isDispatching && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleTogglePause}
                    className="h-8 rounded-xl gap-1.5 text-xs"
                  >
                    {isPaused ? (
                      <>
                        <Play className="w-3.5 h-3.5 text-emerald-500" />
                        Retomar
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5 text-amber-500" />
                        Pausar
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={handleCancelDispatch}
                    className="h-8 rounded-xl gap-1.5 text-xs"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Cancelar
                  </Button>
                </div>
              )}
            </div>

            <Progress value={progressPct} className="h-2" />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-4 font-semibold">
                <span className="text-emerald-600 dark:text-emerald-400">
                  ✓ {Math.max(0, progress.sent - progress.failed)} enviadas
                </span>
                <span className="text-rose-600 dark:text-rose-400">
                  ✕ {progress.failed} falha(s)
                </span>
              </div>
              {isDispatching && (
                <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                  Mantenha esta aba aberta até o término.
                </span>
              )}
            </div>
          </SpotlightCard>
        )}

        {/* Abas Principais */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <AnimatedTabs
            layoutId="bulk-sender-main-tabs"
            activeTab={activeTab}
            onChange={setActiveTab}
            tabs={[
              {
                id: 'groups',
                label: 'Grupos por Vencimento',
                icon: <Users className="w-4 h-4" />,
                badge: allGroupedClients.reduce((s, g) => s + g.count, 0),
                badgeTone: 'default',
              },
              {
                id: 'blocked',
                label: 'Bloqueados (CA)',
                icon: <ShieldAlert className="w-4 h-4" />,
                badge: blockedEntries.filter((e) => e.recipient && !isBlocked24h(e.contract.id))
                  .length,
                badgeTone: 'danger',
              },
              {
                id: 'individual',
                label: 'Individual & Teste IA',
                icon: <Search className="w-4 h-4" />,
              },
              {
                id: 'campaign',
                label: 'Comunicado Livre',
                icon: <Sparkles className="w-4 h-4" />,
                badgeTone: 'success',
              },
            ]}
          />

          {activeTab === 'groups' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-border/70 bg-card/70">
                {(
                  [
                    { id: 'month', label: 'Mês Atual' },
                    { id: 'overdue_all', label: 'Todos Vencidos' },
                    { id: 'open_all', label: 'Tudo em Aberto' },
                  ] satisfies Array<{ id: DueDateScope; label: string }>
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setDueScope(s.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      dueScope === s.id
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-border/70 bg-card/70">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'overdue', label: 'Vencidos' },
                    { id: 'today', label: 'Hoje' },
                    { id: 'upcoming', label: 'A vencer' },
                  ] satisfies Array<{ id: BucketFilter; label: string }>
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBucketFilter(b.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      bucketFilter === b.id
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Tab 1: Grupos por Vencimento */}
        {activeTab === 'groups' && (
          <>
            {visibleGroups.length === 0 ? (
              <SpotlightCard tone="emerald" className="p-10 text-center space-y-2">
                <CheckCircle className="h-10 w-10 mx-auto text-muted-foreground opacity-60" />
                <h3 className="text-base font-bold text-foreground">
                  {loading ? 'Carregando base do ISPFY...' : 'Nenhum grupo para os filtros atuais'}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {loading
                    ? loadingMessage || 'Buscando clientes e faturas...'
                    : 'Ajuste o recorte acima (ex: "Todos Vencidos" ou "Tudo em Aberto") ou atualize o ISPFY.'}
                </p>
              </SpotlightCard>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {visibleGroups.map((group) => {
                  const tone =
                    group.bucket === 'overdue'
                      ? 'rose'
                      : group.bucket === 'today'
                        ? 'amber'
                        : 'emerald';
                  const pixCount = group.clients.filter((c) =>
                    Boolean(c.fatura.pixCopiaCola)
                  ).length;

                  return (
                    <SpotlightCard
                      key={group.group}
                      tone={tone}
                      showTopBeam
                      className="p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-base shrink-0">{group.icon}</span>
                            <h3 className="text-sm font-bold text-foreground leading-snug">
                              {group.label}
                            </h3>
                          </div>
                          <Badge variant="secondary" className="shrink-0 tabular-nums font-bold">
                            {group.count}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>
                            Total:{' '}
                            <strong className="text-foreground tabular-nums">
                              {BRL_BULK.format(group.totalValor)}
                            </strong>
                          </span>
                          {pixCount > 0 && (
                            <Badge
                              variant="outline"
                              className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 gap-1"
                            >
                              <QrCode className="w-2.5 h-2.5" />
                              {pixCount} PIX
                            </Badge>
                          )}
                        </div>
                      </div>

                      <Button
                        type="button"
                        onClick={() => setPreviewGroup(group)}
                        disabled={isDispatching || group.count === 0}
                        className="w-full rounded-xl gap-2"
                      >
                        <Send className="w-4 h-4" />
                        Revisar e Disparar ({group.count})
                      </Button>
                    </SpotlightCard>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Tab 2: Bloqueados (CA) */}
        {activeTab === 'blocked' && (
          <BulkBlockedPanel
            entries={blockedEntries}
            sentMap={sentMap}
            isBlocked24h={isBlocked24h}
            onClear24hLock={clear24hLock}
            resolvingId={resolvingId}
            isSendingBlockedBulk={isSendingBlockedBulk || sending}
            onResolveSingle={handleResolveBlocked}
            onSendAllPending={handleSendAllBlocked}
          />
        )}

        {/* Tab 3: Busca Individual & Teste IA */}
        {activeTab === 'individual' && (
          <BulkIndividualAndLabPanel
            allOpenRecipients={allOpenRecipients}
            warmupMode={warmupMode}
            onLogAppended={(log) => setLogs((prev) => [log, ...prev])}
          />
        )}

        {/* Tab 4: Comunicado Livre */}
        {activeTab === 'campaign' && (
          <BulkCampaignFreePanel
            clientesAtivos={dataset.clientes}
            dataIndex={dataIndex}
            disabledDispatch={isDispatching}
            onStartCampaign={handleStartFreeCampaign}
          />
        )}

        {/* Histórico / Logs de Envio com Exportar CSV */}
        {logs.length > 0 && (
          <SpotlightCard tone="blue" className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Logs da Sessão ({logs.length})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Registro em tempo real das mensagens enviadas e eventuais falhas.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleExportLogsCsv}
                  className="h-8 rounded-xl gap-1.5 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar CSV
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setLogs([])}
                  disabled={isDispatching}
                  className="h-8 rounded-xl gap-1 text-xs text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Limpar
                </Button>
              </div>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {[...logs]
                .slice(-50)
                .reverse()
                .map((log, index) => (
                  <div
                    key={`${log.timestamp}-${index}`}
                    className={`flex items-center justify-between p-3 rounded-xl border text-xs ${
                      log.status === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/25'
                        : 'bg-rose-500/10 border-rose-500/25'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {log.status === 'success' ? (
                        <CheckCircle className="h-4 w-4 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate">{log.clienteNome}</p>
                        <p className="text-[11px] text-muted-foreground font-mono">
                          {log.telefone} • {new Date(log.timestamp).toLocaleTimeString('pt-BR')}
                        </p>
                      </div>
                    </div>
                    {log.error && (
                      <span className="text-[11px] text-rose-600 dark:text-rose-400 font-medium ml-2">
                        {log.error}
                      </span>
                    )}
                  </div>
                ))}
            </div>
          </SpotlightCard>
        )}
      </div>

      {/* Modal Avançado de Confirmação / Revisão */}
      <BulkConfirmDialog
        group={previewGroup}
        warmupMode={warmupMode}
        zapiConnected={zapiConnected}
        onClose={() => setPreviewGroup(null)}
        onConfirm={handleConfirmGroupDispatch}
      />
    </PageTransition>
  );
}
