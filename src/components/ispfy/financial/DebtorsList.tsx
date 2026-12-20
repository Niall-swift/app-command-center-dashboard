import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  Phone,
  QrCode,
  RefreshCcw,
  Search,
  Send,
  Wand2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { generateIndividualDebtMessage } from '@/services/gemini/geminiService';
import { ispfyService } from '@/services/ispfy/ispfyService';
import { whapiService } from '@/services/whapi/whapiService';
import { toast } from 'sonner';
import { BRL, formatBrDate, formatMoney, getLocalTodayIso } from './financialFormatters';

export interface DebtorItem {
  nome: string;
  valor: number;
  id_cliente: string;
  qtdFaturas?: number;
  oldestDueDate?: string;
  maxDaysOverdue?: number;
  oldestFaturaId?: string;
  linkBoleto?: string;
  pix?: string;
}

interface DebtorsListProps {
  debtors: DebtorItem[];
  loading: boolean;
  privacyMode?: boolean;
}

type DebtTone = 'amigavel' | 'acordo' | 'firme';
type SortMode = 'valor' | 'atraso';

function computeDaysOverdue(dueIso?: string): number {
  if (!dueIso) return 0;
  const clean = dueIso.split(' ')[0];
  const todayIso = getLocalTodayIso();
  const d1 = new Date(`${clean}T12:00:00`).getTime();
  const d2 = new Date(`${todayIso}T12:00:00`).getTime();
  if (!Number.isFinite(d1) || !Number.isFinite(d2)) return 0;
  return Math.max(0, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
}

function loadChargedTodayMap(storageKey: string): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const DebtorsList: React.FC<DebtorsListProps> = ({
  debtors,
  loading,
  privacyMode = false,
}) => {
  const navigate = useNavigate();
  const todayKey = `avl_financeiro_charged_${getLocalTodayIso()}`;
  const [chargedToday, setChargedToday] = useState<Record<string, boolean>>(() =>
    loadChargedTodayMap(todayKey)
  );
  const [sortBy, setSortBy] = useState<SortMode>('valor');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDebtor, setSelectedDebtor] = useState<DebtorItem | null>(null);
  const [phones, setPhones] = useState<string[]>([]);
  const [selectedPhones, setSelectedPhones] = useState<string[]>([]);
  const [loadingPhones, setLoadingPhones] = useState(false);
  const [sending, setSending] = useState(false);
  const [messagePreview, setMessagePreview] = useState('');
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [tone, setTone] = useState<DebtTone>('amigavel');
  const [resolvedDaysOverdue, setResolvedDaysOverdue] = useState<number>(0);
  const [resolvedDueDate, setResolvedDueDate] = useState<string>('Verificar fatura');
  const [resolvedQtdFaturas, setResolvedQtdFaturas] = useState<number>(1);
  const [resolvedLinkBoleto, setResolvedLinkBoleto] = useState<string>('');
  const [resolvedPix, setResolvedPix] = useState<string>('');
  const [copiedPix, setCopiedPix] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const filteredAndSortedDebtors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? debtors.filter(
          (d) =>
            d.nome.toLowerCase().includes(q) || String(d.id_cliente || '').toLowerCase().includes(q)
        )
      : [...debtors];

    return list.sort((a, b) =>
      sortBy === 'atraso'
        ? (b.maxDaysOverdue ?? 0) - (a.maxDaysOverdue ?? 0) || b.valor - a.valor
        : b.valor - a.valor
    );
  }, [debtors, searchQuery, sortBy]);

  const totalListDebt = useMemo(
    () => debtors.reduce((sum, d) => sum + Number(d.valor || 0), 0),
    [debtors]
  );

  const chargedCount = useMemo(
    () => debtors.filter((d) => chargedToday[d.id_cliente]).length,
    [debtors, chargedToday]
  );

  const markAsChargedToday = (clienteId: string) => {
    setChargedToday((prev) => {
      const next = { ...prev, [clienteId]: true };
      try {
        window.localStorage.setItem(todayKey, JSON.stringify(next));
      } catch {
        // Ignora falha de quota em storage
      }
      return next;
    });
  };

  const handleOpenBilling = async (debtor: DebtorItem) => {
    setSelectedDebtor(debtor);
    setLoadingPhones(true);
    setPhones([]);
    setSelectedPhones([]);
    setTone('amigavel');
    setResolvedDaysOverdue(debtor.maxDaysOverdue ?? 0);
    setResolvedDueDate(formatBrDate(debtor.oldestDueDate));
    setResolvedQtdFaturas(debtor.qtdFaturas ?? 1);
    setResolvedLinkBoleto(debtor.linkBoleto || '');
    setResolvedPix(debtor.pix || '');

    try {
      const [clientData, clientInvoices] = await Promise.all([
        ispfyService.getClienteById(debtor.id_cliente),
        ispfyService.getFaturasByCliente(debtor.id_cliente).catch(() => []),
      ]);

      if (!clientData) {
        toast.error('Cliente não encontrado no sistema.');
        setSelectedDebtor(null);
        return;
      }

      const clientPhones = ispfyService.getClientPhones(clientData);
      setPhones(clientPhones);
      setSelectedPhones(clientPhones);

      const todayIso = getLocalTodayIso();
      const openInvoices = clientInvoices
        .filter((f) => {
          const st = String(f.status || '').toLowerCase();
          return (
            (st === 'aberto' || st === 'a' || st === 'pendente' || st === 'p') &&
            !f.data_pagamento
          );
        })
        .sort((a, b) =>
          String(a.data_vencimento || '').localeCompare(String(b.data_vencimento || ''))
        );

      const overdueInvoices = openInvoices.filter(
        (f) => String(f.data_vencimento || '').split(' ')[0] < todayIso
      );
      const targetInvoices = overdueInvoices.length > 0 ? overdueInvoices : openInvoices;
      const oldestInv = targetInvoices[0];

      const realDaysOverdue = oldestInv?.data_vencimento
        ? computeDaysOverdue(oldestInv.data_vencimento)
        : debtor.maxDaysOverdue ?? 0;
      const realDueBr = oldestInv?.data_vencimento
        ? formatBrDate(oldestInv.data_vencimento)
        : formatBrDate(debtor.oldestDueDate);
      const realCount = targetInvoices.length || debtor.qtdFaturas || 1;

      let realLink = String(
        oldestInv?.link_getwere ||
          oldestInv?.gateway_link ||
          oldestInv?.url_boleto ||
          debtor.linkBoleto ||
          ''
      ).trim();
      let realPix = oldestInv
        ? ispfyService.extractPixFromInvoiceRecord(oldestInv as Record<string, unknown>)
        : debtor.pix || '';

      if ((!realLink || !realPix) && (oldestInv?.id || debtor.oldestFaturaId)) {
        const fatId = String(oldestInv?.id || debtor.oldestFaturaId);
        const boletoData = await ispfyService
          .getBoletoPdf(fatId, clientData.cpf_cnpj)
          .catch(() => null);
        if (boletoData) {
          if (!realLink && boletoData.url) realLink = boletoData.url;
          if (!realPix && boletoData.pix) realPix = boletoData.pix;
        }
      }

      setResolvedDaysOverdue(realDaysOverdue);
      setResolvedDueDate(realDueBr);
      setResolvedQtdFaturas(realCount);
      setResolvedLinkBoleto(realLink);
      setResolvedPix(realPix);

      const primeiroNome = debtor.nome.trim().split(' ')[0] || debtor.nome;
      const fatLabel =
        realCount > 1
          ? `${realCount} faturas em aberto somando *${BRL.format(debtor.valor)}* (mais antiga vencida em *${realDueBr}*)`
          : `uma fatura no valor de *${BRL.format(debtor.valor)}* com vencimento em *${realDueBr}*`;

      const defaultMsg = [
        `Olá ${primeiroNome}! Tudo bem?`,
        `Passando só para lembrar que identificamos ${fatLabel}.`,
        realLink ? `Você pode acessar a segunda via aqui: ${realLink}` : '',
        realPix ? `PIX Copia e Cola:\n${realPix}` : '',
        'Se já efetuou o pagamento, pode desconsiderar esta mensagem. Qualquer dúvida estou à disposição!',
      ]
        .filter(Boolean)
        .join('\n\n');

      setMessagePreview(defaultMsg);
    } catch (error) {
      console.error(error);
      toast.error('Erro ao buscar contatos e faturas do cliente.');
      setSelectedDebtor(null);
    } finally {
      setLoadingPhones(false);
    }
  };

  const handleGenerateAIMessage = async (overrideTone?: DebtTone) => {
    if (!selectedDebtor) return;
    const activeTone = overrideTone ?? tone;
    if (overrideTone) setTone(overrideTone);

    setIsGeneratingAI(true);
    try {
      const msg = await generateIndividualDebtMessage({
        nomeCliente: selectedDebtor.nome,
        valorOriginal: BRL.format(selectedDebtor.valor),
        diasAtraso: resolvedDaysOverdue,
        dataVencimento: resolvedDueDate,
        qtdFaturas: resolvedQtdFaturas,
        tone: activeTone,
        linkBoleto: resolvedLinkBoleto || undefined,
        pixCopiaCola: resolvedPix || undefined,
      });

      if (msg) {
        setMessagePreview(msg);
        toast.success('Abordagem humanizada gerada com dados reais da fatura!');
      } else {
        toast.error('Não foi possível gerar a mensagem com IA agora.');
      }
    } catch (error) {
      console.error(error);
      toast.error('Erro ao chamar o serviço de IA.');
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const togglePhone = (phone: string) => {
    setSelectedPhones((prev) =>
      prev.includes(phone) ? prev.filter((p) => p !== phone) : [...prev, phone]
    );
  };

  const handleInsertPaymentToken = (type: 'pix' | 'link') => {
    const val = type === 'pix' ? resolvedPix : resolvedLinkBoleto;
    if (!val) return;
    if (messagePreview.includes(val)) {
      toast.info(type === 'pix' ? 'PIX já incluído na mensagem.' : 'Link já incluído na mensagem.');
      return;
    }
    const prefix = type === 'pix' ? 'PIX Copia e Cola:\n' : 'Link da fatura: ';
    setMessagePreview((prev) => `${prev.trim()}\n\n${prefix}${val}`);
  };

  const handleCopyPix = async () => {
    if (!resolvedPix) return;
    try {
      await navigator.clipboard.writeText(resolvedPix);
      setCopiedPix(true);
      toast.success('PIX Copia e Cola copiado!');
      window.setTimeout(() => setCopiedPix(false), 2000);
    } catch {
      toast.error('Falha ao copiar PIX.');
    }
  };

  const handleCopyMessage = async () => {
    if (!messagePreview.trim()) return;
    try {
      await navigator.clipboard.writeText(messagePreview);
      setCopiedMessage(true);
      toast.success('Mensagem copiada!');
      window.setTimeout(() => setCopiedMessage(false), 2000);
    } catch {
      toast.error('Falha ao copiar mensagem.');
    }
  };

  const handleSend = async () => {
    if (!selectedDebtor || selectedPhones.length === 0) return;

    setSending(true);
    let successCount = 0;

    try {
      for (const phone of selectedPhones) {
        const result = await whapiService.sendMessage({
          to: phone,
          body: messagePreview,
        });

        if (result.sent) successCount++;
      }

      if (successCount > 0) {
        markAsChargedToday(selectedDebtor.id_cliente);
        toast.success(`Mensagem enviada para ${successCount} número(s) de ${selectedDebtor.nome}`);
        setSelectedDebtor(null);
      } else {
        toast.error('Falha ao enviar mensagem. Verifique a conexão do WhatsApp.');
      }
    } catch (error) {
      console.error(error);
      toast.error('Erro ao processar envio.');
    } finally {
      setSending(false);
    }
  };

  if (loading && debtors.length === 0) {
    return <Skeleton className="h-[340px] w-full rounded-xl" />;
  }

  return (
    <>
      <Card
        id="inadimplentes-card"
        className="bg-card border-border shadow-sm h-full flex flex-col text-card-foreground"
      >
        <CardHeader className="space-y-3 pb-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base text-foreground flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                Principais Inadimplentes
              </CardTitle>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Top {debtors.length} •{' '}
                <strong className="text-rose-600 dark:text-rose-400">
                  {formatMoney(totalListDebt, privacyMode)}
                </strong>
                {chargedCount > 0 && (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    {' '}
                    • {chargedCount} cobrado(s) hoje
                  </span>
                )}
              </p>
            </div>

            {debtors.length > 1 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSortBy((prev) => (prev === 'valor' ? 'atraso' : 'valor'))}
                className="h-7 px-2.5 rounded-lg text-[11px] gap-1 shrink-0"
                title="Alternar ordenação entre Maior Valor e Maior Atraso"
              >
                <ArrowUpDown className="w-3 h-3" />
                {sortBy === 'valor' ? 'Valor' : 'Atraso'}
              </Button>
            )}
          </div>

          {debtors.length > 0 && (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar cliente inadimplente..."
                className="pl-8 pr-8 h-8 text-xs rounded-xl"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </CardHeader>

        <CardContent className="p-0 flex-1 overflow-hidden">
          <div className="max-h-[430px] overflow-y-auto">
            {filteredAndSortedDebtors.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground italic">
                {debtors.length === 0
                  ? 'Nenhuma inadimplência crítica encontrada.'
                  : 'Nenhum cliente corresponde ao filtro.'}
              </div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] text-muted-foreground uppercase bg-secondary/60 sticky top-0 z-10 border-b border-border/60">
                  <tr>
                    <th className="px-3.5 py-2.5">Cliente</th>
                    <th className="px-2 py-2.5 text-right">Dívida</th>
                    <th className="px-2.5 py-2.5 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAndSortedDebtors.map((d) => {
                    const days = d.maxDaysOverdue ?? 0;
                    const alreadyCharged = Boolean(chargedToday[d.id_cliente]);
                    const urgencyBadge =
                      days > 30
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                        : days >= 8
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                          : 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
                    return (
                      <tr
                        key={d.id_cliente}
                        className={`border-b border-border/60 hover:bg-secondary/40 transition-colors ${
                          alreadyCharged ? 'bg-emerald-500/[0.04]' : ''
                        }`}
                      >
                        <td className="px-3.5 py-2.5 max-w-[165px]">
                          <button
                            type="button"
                            onClick={() => navigate(`/ispfy/cliente/${d.id_cliente}`)}
                            className="font-semibold text-foreground hover:text-primary truncate block w-full text-left"
                            title={`${d.nome} (abrir ficha do cliente)`}
                          >
                            {d.nome}
                          </button>
                          <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                            {days > 0 && (
                              <Badge
                                variant="outline"
                                className={`h-4 px-1.5 text-[9px] font-bold ${urgencyBadge}`}
                              >
                                {days}d atraso
                              </Badge>
                            )}
                            {d.qtdFaturas && d.qtdFaturas > 1 && (
                              <span className="text-[10px] text-muted-foreground">
                                {d.qtdFaturas} fat.
                              </span>
                            )}
                            {alreadyCharged && (
                              <Badge
                                variant="outline"
                                className="h-4 px-1 text-[9px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-0.5"
                              >
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                Cobrado
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right text-rose-600 dark:text-rose-400 font-bold tabular-nums whitespace-nowrap">
                          {formatMoney(d.valor, privacyMode)}
                        </td>
                        <td className="px-2.5 py-2.5">
                          <div className="flex items-center justify-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:bg-emerald-500/10"
                              onClick={() => handleOpenBilling(d)}
                              title="Cobrar no WhatsApp com IA e PIX"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-foreground"
                              onClick={() => navigate(`/ispfy/cliente/${d.id_cliente}`)}
                              title="Abrir ficha 360° do cliente"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!selectedDebtor} onOpenChange={(open) => !open && setSelectedDebtor(null)}>
        <DialogContent className="max-w-lg bg-card border-border text-foreground rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-foreground">Cobrança Inteligente WhatsApp</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Assinante: <strong>{selectedDebtor?.nome}</strong> • Total vencido:{' '}
              <strong className="text-rose-600 dark:text-rose-400">
                {selectedDebtor ? BRL.format(selectedDebtor.valor) : ''}
              </strong>
            </DialogDescription>
          </DialogHeader>

          {loadingPhones ? (
            <div className="py-4 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <div className="space-y-4 py-1">
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-2 text-xs">
                <Badge variant="outline" className="text-[10px]">
                  {resolvedQtdFaturas} fatura{resolvedQtdFaturas > 1 ? 's' : ''}
                </Badge>
                <span className="text-muted-foreground">
                  Venc. mais antiga: <strong className="text-foreground">{resolvedDueDate}</strong>
                </span>
                {resolvedDaysOverdue > 0 && (
                  <Badge
                    variant="outline"
                    className="text-[10px] bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30"
                  >
                    {resolvedDaysOverdue} dia(s) em atraso
                  </Badge>
                )}
              </div>

              <div className="text-xs space-y-1.5">
                <span className="font-semibold text-foreground block">
                  Destinatários encontrados:
                </span>
                {phones.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {phones.map((phone) => {
                      const active = selectedPhones.includes(phone);
                      return (
                        <button
                          key={phone}
                          type="button"
                          onClick={() => togglePhone(phone)}
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                            active
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-semibold'
                              : 'bg-background text-muted-foreground border-border/70 opacity-60'
                          }`}
                        >
                          <Phone className="w-3 h-3" />
                          {phone}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-rose-500">Nenhum telefone válido encontrado.</p>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">Tom da abordagem IA:</span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'amigavel', label: 'Amigável' },
                        { id: 'acordo', label: 'Propor Acordo' },
                        { id: 'firme', label: 'Pré-Bloqueio' },
                      ] satisfies Array<{ id: DebtTone; label: string }>
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        disabled={isGeneratingAI}
                        onClick={() => handleGenerateAIMessage(t.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                          tone === t.id
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-secondary/70 text-foreground border-border/70 hover:bg-secondary'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {resolvedPix && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-[11px] gap-1 rounded-lg"
                          onClick={() => handleInsertPaymentToken('pix')}
                        >
                          <QrCode className="w-3 h-3 text-emerald-500" />
                          Inserir PIX
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-[11px] gap-1 rounded-lg"
                          onClick={handleCopyPix}
                        >
                          {copiedPix ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Copiar PIX
                        </Button>
                      </>
                    )}
                    {resolvedLinkBoleto && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-[11px] gap-1 rounded-lg"
                        onClick={() => handleInsertPaymentToken('link')}
                      >
                        <ExternalLink className="w-3 h-3 text-primary" />
                        Inserir Link
                      </Button>
                    )}
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-primary hover:bg-primary/10 gap-1 font-bold text-xs"
                    onClick={() => handleGenerateAIMessage()}
                    disabled={isGeneratingAI}
                  >
                    {isGeneratingAI ? (
                      <RefreshCcw className="w-3 h-3 animate-spin" />
                    ) : (
                      <Wand2 className="w-3 h-3" />
                    )}
                    Gerar com IA
                  </Button>
                </div>

                <textarea
                  className="w-full p-3 border rounded-xl text-xs bg-background text-foreground min-h-[150px] focus:outline-none focus:ring-2 focus:ring-primary border-input leading-relaxed"
                  value={messagePreview}
                  onChange={(e) => setMessagePreview(e.target.value)}
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 flex-wrap">
            <Button variant="outline" onClick={() => setSelectedDebtor(null)} disabled={sending}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleCopyMessage}
              disabled={loadingPhones || !messagePreview.trim()}
              className="gap-1.5"
            >
              {copiedMessage ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Copiar Texto
            </Button>
            <Button
              onClick={handleSend}
              disabled={sending || selectedPhones.length === 0 || loadingPhones}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
            >
              {sending ? (
                'Enviando...'
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Enviar WhatsApp ({selectedPhones.length})
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
