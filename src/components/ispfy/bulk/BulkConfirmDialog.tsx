import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle,
  Clock,
  PlayCircle,
  QrCode,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  WifiOff,
  X,
} from '@/components/icons';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  fillTemplate,
  formatCurrency,
  formatDate,
  getTemplateForGroup,
} from '@/services/whapi/messageTemplates';
import { whapiService } from '@/services/whapi/whapiService';
import type { WhapiBulkCadencePreset, WhapiBulkRecipient } from '@/types/whapi';
import { spin } from '@/utils/spintax';
import { toast } from 'sonner';
import {
  BRL_BULK,
  formatEtaDuration,
  normalizeBrDigits,
  type EnrichedGroupedClients,
} from './bulkDataUtils';

export interface BulkConfirmDispatchPayload {
  group: EnrichedGroupedClients;
  recipients: WhapiBulkRecipient[];
  cadencePreset: WhapiBulkCadencePreset;
  useAiPerClient: boolean;
  customTemplate: string;
  sendPixCleanBubble: boolean;
  sendEmailFirst: boolean;
}

interface BulkConfirmDialogProps {
  group: EnrichedGroupedClients | null;
  warmupMode: boolean;
  zapiConnected: boolean | null;
  onClose: () => void;
  onConfirm: (payload: BulkConfirmDispatchPayload) => void;
}

const CADENCE_AVG_SEC: Record<WhapiBulkCadencePreset, number> = {
  conservative: 110,
  balanced: 55,
  fast: 20,
};

export const BulkConfirmDialog: React.FC<BulkConfirmDialogProps> = ({
  group,
  warmupMode,
  zapiConnected,
  onClose,
  onConfirm,
}) => {
  const [clientsList, setClientsList] = useState<WhapiBulkRecipient[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchFilter, setSearchFilter] = useState('');
  const [resumeMessage, setResumeMessage] = useState<string | null>(null);
  const [resettingProgress, setResettingProgress] = useState(false);

  const [validatingPhones, setValidatingPhones] = useState(false);
  const [phoneValidityMap, setPhoneValidityMap] = useState<Record<string, boolean>>({});

  const [cadencePreset, setCadencePreset] = useState<WhapiBulkCadencePreset>('conservative');
  const [useAiPerClient, setUseAiPerClient] = useState(true);
  const [sendPixCleanBubble, setSendPixCleanBubble] = useState(true);
  const [sendEmailFirst, setSendEmailFirst] = useState(false);
  const [editableTemplate, setEditableTemplate] = useState('');

  useEffect(() => {
    if (!group) return;
    let active = true;

    const initDialog = async () => {
      let nextList = [...group.clients];
      let nextResume: string | null = null;

      try {
        const lastClientId = await whapiService.getLastProgress(group.group);
        if (lastClientId) {
          const idx = group.clients.findIndex(
            (c) => String(c.clienteId) === String(lastClientId)
          );
          if (idx !== -1) {
            if (idx < group.clients.length - 1) {
              nextList = group.clients.slice(idx + 1);
              nextResume = `Retomando de onde parou: ${idx + 1} cliente(s) deste vencimento já processados anteriormente.`;
            } else {
              nextList = [];
              nextResume =
                'Todos os clientes deste grupo já foram processados na sessão anterior.';
            }
          }
        }
      } catch (e) {
        console.error('Erro ao verificar progresso:', e);
      }

      if (!active) return;

      setClientsList(nextList);
      setSelectedIds(new Set(nextList.map((c) => c.clienteId)));
      setResumeMessage(nextResume);
      setSearchFilter('');
      setPhoneValidityMap({});
      setUseAiPerClient(!warmupMode);
      setSendPixCleanBubble(!warmupMode);
      setSendEmailFirst(false);
      const templateKey = warmupMode
        ? 'warmup'
        : group.diasAtraso > 0
          ? `vencidas_${group.diasAtraso}`
          : group.diasAtraso === 0
            ? 'vencendo_hoje'
            : 'vencendo_breve';
      setEditableTemplate(getTemplateForGroup(templateKey).body);
    };

    initDialog();
    return () => {
      active = false;
    };
  }, [group, warmupMode]);

  const handleResetGroupProgress = async () => {
    if (!group) return;
    setResettingProgress(true);
    try {
      await whapiService.clearProgress(group.group);
      setClientsList([...group.clients]);
      setSelectedIds(new Set(group.clients.map((c) => c.clienteId)));
      setResumeMessage(null);
      toast.success('Progresso reiniciado! Lista completa restaurada.');
    } finally {
      setResettingProgress(false);
    }
  };

  const visibleClients = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return clientsList;
    return clientsList.filter(
      (c) => c.nome.toLowerCase().includes(q) || c.telefone.includes(q)
    );
  }, [clientsList, searchFilter]);

  const selectedClients = useMemo(
    () => clientsList.filter((c) => selectedIds.has(c.clienteId)),
    [clientsList, selectedIds]
  );

  const selectedAmount = useMemo(
    () => selectedClients.reduce((sum, c) => sum + (c.fatura.valor || 0), 0),
    [selectedClients]
  );

  const selectedPixCount = useMemo(
    () => selectedClients.filter((c) => Boolean(c.fatura.pixCopiaCola)).length,
    [selectedClients]
  );

  const previewExampleText = useMemo(() => {
    const target = selectedClients[0] || clientsList[0];
    if (!target) return 'Nenhum destinatário selecionado para pré-visualizar.';
    const pixInfo =
      sendPixCleanBubble && target.fatura.pixCopiaCola
        ? 'O código PIX Copia e Cola será enviado em bolha separada logo abaixo.'
        : target.fatura.linkBoleto || 'https://seu-provedor.com/fatura/...';
    const fallbackKey = warmupMode
      ? 'warmup'
      : (group?.diasAtraso ?? 0) > 0
        ? `vencidas_${group?.diasAtraso}`
        : group?.diasAtraso === 0
          ? 'vencendo_hoje'
          : 'vencendo_breve';
    return spin(
      fillTemplate(editableTemplate || getTemplateForGroup(fallbackKey), {
        nome: target.nome,
        valor: formatCurrency(target.fatura.valor),
        data_vencimento: formatDate(target.fatura.dataVencimento),
        dias_atraso: String(target.fatura.diasAtraso),
        dias_restantes: target.fatura.diasAtraso < 0 ? String(Math.abs(target.fatura.diasAtraso)) : '0',
        link_boleto: pixInfo,
      })
    );
  }, [selectedClients, clientsList, editableTemplate, sendPixCleanBubble, warmupMode, group]);

  const handleValidatePhones = async () => {
    if (clientsList.length === 0) return;
    setValidatingPhones(true);
    try {
      const phones = clientsList.map((c) => c.telefone).filter(Boolean);
      const res = await whapiService.checkPhonesBatch(phones);
      const nextMap: Record<string, boolean> = {};
      for (const item of res) {
        nextMap[normalizeBrDigits(item.phone)] = item.exists;
      }
      setPhoneValidityMap(nextMap);
      const invalidCount = res.filter((r) => !r.exists).length;
      toast.success(
        `${res.length} telefone(s) validados: ${res.length - invalidCount} ativos no WhatsApp, ${invalidCount} sem WhatsApp.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao validar telefones na Z-API.');
    } finally {
      setValidatingPhones(false);
    }
  };

  const handleRemoveInvalidPhones = () => {
    const kept = clientsList.filter(
      (c) => phoneValidityMap[normalizeBrDigits(c.telefone)] !== false
    );
    const removed = clientsList.length - kept.length;
    setClientsList(kept);
    setSelectedIds(new Set(kept.map((c) => c.clienteId)));
    toast.success(`${removed} contato(s) sem WhatsApp removidos da fila.`);
  };

  const toggleAllVisible = () => {
    const allSelected =
      visibleClients.length > 0 && visibleClients.every((c) => selectedIds.has(c.clienteId));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const c of visibleClients) {
        if (allSelected) next.delete(c.clienteId);
        else next.add(c.clienteId);
      }
      return next;
    });
  };

  const etaSeconds = Math.max(0, (selectedClients.length - 1) * CADENCE_AVG_SEC[cadencePreset]);

  return (
    <Dialog open={!!group} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] flex flex-col bg-card border-border text-foreground rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 text-lg">
            <span>Configurar Disparo em Massa</span>
            <Badge variant="secondary" className="text-xs">
              {selectedClients.length} selecionado(s) • {BRL_BULK.format(selectedAmount)}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            Grupo: <strong className="text-foreground">{group?.label}</strong>
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {zapiConnected === false && (
            <Alert variant="destructive">
              <WifiOff className="h-4 w-4" />
              <AlertTitle>Z-API Desconectada</AlertTitle>
              <AlertDescription className="text-xs">
                A instância WhatsApp parece desconectada no momento. Reconecte antes de iniciar a
                campanha para evitar falhas.
              </AlertDescription>
            </Alert>
          )}

          {resumeMessage && (
            <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2 text-xs">
                <PlayCircle className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-foreground">Sessão anterior detectada</p>
                  <p className="text-muted-foreground">{resumeMessage}</p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={resettingProgress}
                onClick={handleResetGroupProgress}
                className="h-8 text-xs rounded-lg gap-1 shrink-0"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${resettingProgress ? 'animate-spin' : ''}`} />
                Reiniciar do Zero
              </Button>
            </div>
          )}

          {/* Controles de Cadência & Inteligência */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-border/80 bg-muted/25 p-3.5">
            <div className="space-y-2">
              <Label className="text-xs font-bold">Cadência Anti-Ban (Estimativa: {formatEtaDuration(etaSeconds)})</Label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'conservative', label: 'Segura', hint: '45-120s' },
                    { id: 'balanced', label: 'Moderada', hint: '25-65s' },
                    { id: 'fast', label: 'Rápida', hint: '10-22s' },
                  ] satisfies Array<{ id: WhapiBulkCadencePreset; label: string; hint: string }>
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setCadencePreset(preset.id)}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      cadencePreset === preset.id
                        ? 'border-primary bg-primary/15 text-foreground'
                        : 'border-border/70 bg-background/60 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <p className="text-xs font-bold">{preset.label}</p>
                    <p className="text-[10px] opacity-80">{preset.hint}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-1.5 font-medium">
                  <Sparkles className="w-3.5 h-3.5 text-violet-500" />
                  Gerar variação única com IA por cliente
                </span>
                <Switch
                  checked={useAiPerClient && !warmupMode}
                  disabled={warmupMode}
                  onCheckedChange={setUseAiPerClient}
                />
              </label>

              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-1.5 font-medium">
                  <QrCode className="w-3.5 h-3.5 text-emerald-500" />
                  PIX Copia e Cola em bolha separada ({selectedPixCount})
                </span>
                <Switch
                  checked={sendPixCleanBubble && !warmupMode}
                  disabled={warmupMode}
                  onCheckedChange={setSendPixCleanBubble}
                />
              </label>

              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-muted-foreground">Disparar e-mail ISPFY antes (+2s/cliente)</span>
                <Switch
                  checked={sendEmailFirst && !warmupMode}
                  disabled={warmupMode}
                  onCheckedChange={setSendEmailFirst}
                />
              </label>
            </div>
          </div>

          {/* Lista de Destinatários com Checkboxes & Validação Z-API */}
          <div className="rounded-xl border border-border/80 overflow-hidden">
            <div className="bg-muted/40 p-2.5 border-b border-border/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={toggleAllVisible}
                  className="h-7 px-2 text-xs font-semibold"
                >
                  {visibleClients.length > 0 &&
                  visibleClients.every((c) => selectedIds.has(c.clienteId))
                    ? 'Desmarcar visíveis'
                    : 'Marcar visíveis'}
                </Button>
                <div className="relative w-48 sm:w-56">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground pointer-events-none" />
                  <Input
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Filtrar lista..."
                    className="h-7 pl-7 pr-7 text-xs rounded-lg"
                  />
                  {searchFilter && (
                    <button
                      type="button"
                      onClick={() => setSearchFilter('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1 rounded-lg"
                  disabled={validatingPhones || clientsList.length === 0}
                  onClick={handleValidatePhones}
                >
                  {validatingPhones ? (
                    <Clock className="h-3 w-3 animate-spin" />
                  ) : (
                    <CheckCircle className="h-3 w-3 text-emerald-500" />
                  )}
                  Validar WhatsApp
                </Button>
                {Object.values(phoneValidityMap).some((v) => v === false) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    className="h-7 text-xs rounded-lg"
                    onClick={handleRemoveInvalidPhones}
                  >
                    Remover Inválidos
                  </Button>
                )}
              </div>
            </div>

            <div className="max-h-[220px] overflow-y-auto divide-y divide-border/60">
              {visibleClients.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  {clientsList.length === 0
                    ? 'Fila vazia para este grupo.'
                    : 'Nenhum destinatário corresponde ao filtro.'}
                </div>
              ) : (
                visibleClients.map((client) => {
                  const checked = selectedIds.has(client.clienteId);
                  const validity = phoneValidityMap[normalizeBrDigits(client.telefone)];
                  return (
                    <label
                      key={client.clienteId}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-muted/40 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(client.clienteId)) next.delete(client.clienteId);
                              else next.add(client.clienteId);
                              return next;
                            })
                          }
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-foreground truncate max-w-[220px]">
                              {client.nome}
                            </span>
                            {validity === true && (
                              <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30 text-[9px] h-4 px-1">
                                WA OK
                              </Badge>
                            )}
                            {validity === false && (
                              <Badge variant="destructive" className="text-[9px] h-4 px-1">
                                Inválido
                              </Badge>
                            )}
                          </div>
                          <span className="text-[11px] text-muted-foreground">
                            {client.telefone}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="font-bold text-foreground tabular-nums">
                          {BRL_BULK.format(client.fatura.valor)}
                        </p>
                        <p
                          className={`text-[10px] ${
                            client.fatura.diasAtraso > 0
                              ? 'text-rose-500'
                              : 'text-emerald-500'
                          }`}
                        >
                          Vence: {formatDate(client.fatura.dataVencimento)}
                        </p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* Modelo da Mensagem (Editável quando não usar IA por cliente, ou preview de fallback) */}
          <div className="rounded-xl border border-border/80 bg-muted/30 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {useAiPerClient && !warmupMode
                  ? 'Modelo de fallback (IA gerará texto exclusivo por cliente)'
                  : 'Template SpinTax Customizável (editável para todo o lote)'}
              </span>
              {useAiPerClient && !warmupMode && (
                <Badge variant="outline" className="text-[10px] text-violet-600 dark:text-violet-300 border-violet-500/30">
                  IA Ativa
                </Badge>
              )}
            </div>

            {(!useAiPerClient || warmupMode) && (
              <textarea
                value={editableTemplate}
                onChange={(e) => setEditableTemplate(e.target.value)}
                className="w-full min-h-[110px] rounded-xl border border-input bg-background p-2.5 text-xs leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
            )}

            <div className="rounded-lg border border-border/60 bg-background/70 p-2.5">
              <span className="text-[10px] text-muted-foreground block mb-1">
                Prévia renderizada (1º destinatário):
              </span>
              <pre className="whitespace-pre-wrap text-xs font-sans text-foreground/90 leading-relaxed max-h-28 overflow-y-auto">
                {previewExampleText}
              </pre>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 pt-2 border-t border-border/60">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            onClick={() => {
              if (!group || selectedClients.length === 0) return;
              onConfirm({
                group,
                recipients: selectedClients,
                cadencePreset,
                useAiPerClient: useAiPerClient && !warmupMode,
                customTemplate: editableTemplate,
                sendPixCleanBubble: sendPixCleanBubble && !warmupMode,
                sendEmailFirst: sendEmailFirst && !warmupMode,
              });
            }}
            disabled={selectedClients.length === 0}
            className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Send className="h-4 w-4" />
            {selectedClients.length === 0
              ? 'Selecione destinatários'
              : `Iniciar Disparo (${selectedClients.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
