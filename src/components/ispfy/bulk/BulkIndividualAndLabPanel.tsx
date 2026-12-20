import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Clock,
  ExternalLink,
  Flame,
  Phone,
  QrCode,
  Search,
  Send,
  Sparkles,
  X,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { SpotlightCard } from '@/components/ui/aceternity';
import {
  generateAIBillingMessage,
  generateAIBlockedMessage,
} from '@/services/gemini/geminiService';
import { ispfyService } from '@/services/ispfy/ispfyService';
import {
  fillTemplate,
  formatCurrency,
  formatDate,
  getTemplateForGroup,
} from '@/services/whapi/messageTemplates';
import { whapiService } from '@/services/whapi/whapiService';
import type { WhapiBulkRecipient } from '@/types/whapi';
import { spin } from '@/utils/spintax';
import { toast } from 'sonner';
import { BRL_BULK } from './bulkDataUtils';

interface BulkIndividualAndLabPanelProps {
  allOpenRecipients: WhapiBulkRecipient[];
  warmupMode: boolean;
  onLogAppended: (log: {
    timestamp: string;
    clienteId: string;
    clienteNome: string;
    telefone: string;
    status: 'success' | 'failed';
    error?: string;
    messageId?: string;
  }) => void;
}

export const BulkIndividualAndLabPanel: React.FC<BulkIndividualAndLabPanelProps> = ({
  allOpenRecipients,
  warmupMode,
  onLogAppended,
}) => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClient, setSelectedClient] = useState<WhapiBulkRecipient | null>(null);
  const [selectedPhones, setSelectedPhones] = useState<string[]>([]);
  const [composerText, setComposerText] = useState('');
  const [sendPixBubble, setSendPixBubble] = useState(true);
  const [sendEmailToo, setSendEmailToo] = useState(false);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isSendingSingle, setIsSendingSingle] = useState(false);

  // Laboratório IA
  const [testPhoneNumber, setTestPhoneNumber] = useState('');
  const [isTestingAI, setIsTestingAI] = useState(false);
  const [lastTestPreview, setLastTestPreview] = useState<string | null>(null);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allOpenRecipients
      .filter(
        (c) =>
          c.nome.toLowerCase().includes(q) ||
          c.telefone.includes(q) ||
          c.allPhones?.some((p) => p.includes(q)) ||
          c.clienteId.includes(q)
      )
      .slice(0, 40);
  }, [allOpenRecipients, searchQuery]);

  const buildDefaultMessage = (client: WhapiBulkRecipient, usePixBubble: boolean) => {
    const hasPix = Boolean(client.fatura.pixCopiaCola);
    const linkInfo =
      usePixBubble && hasPix
        ? 'O código PIX Copia e Cola será enviado logo abaixo em mensagem separada.'
        : client.fatura.linkBoleto || 'Solicite a 2ª via pelo nosso atendimento';

    const templateGroup = warmupMode
      ? 'warmup'
      : client.fatura.diasAtraso > 0
        ? `vencidas_${client.fatura.diasAtraso}`
        : client.fatura.diasAtraso === 0
          ? 'vencendo_hoje'
          : 'vencendo_breve';

    return spin(
      fillTemplate(getTemplateForGroup(templateGroup), {
        nome: client.nome,
        valor: formatCurrency(client.fatura.valor),
        data_vencimento: formatDate(client.fatura.dataVencimento),
        dias_atraso: String(client.fatura.diasAtraso),
        dias_restantes: client.fatura.diasAtraso < 0 ? String(Math.abs(client.fatura.diasAtraso)) : '0',
        link_boleto: linkInfo,
      })
    );
  };

  const handleOpenComposer = (client: WhapiBulkRecipient) => {
    const phones = client.allPhones?.length ? client.allPhones : [client.telefone];
    const hasPix = Boolean(client.fatura.pixCopiaCola);
    setSelectedClient(client);
    setSelectedPhones(phones);
    setSendPixBubble(hasPix);
    setSendEmailToo(false);
    setComposerText(buildDefaultMessage(client, hasPix));
  };

  const handleGenerateAiForSingle = async () => {
    if (!selectedClient) return;
    setIsGeneratingAi(true);
    try {
      const hasPix = Boolean(selectedClient.fatura.pixCopiaCola);
      const linkBoleto =
        sendPixBubble && hasPix
          ? 'O código PIX Copia e Cola será enviado logo abaixo em mensagem separada.'
          : selectedClient.fatura.linkBoleto || 'Solicite a 2ª via pelo nosso atendimento';

      const aiMsg = await generateAIBillingMessage({
        nomeCliente: selectedClient.nome,
        valor: `R$ ${formatCurrency(selectedClient.fatura.valor)}`,
        dataVencimento: formatDate(selectedClient.fatura.dataVencimento),
        diasAtraso: selectedClient.fatura.diasAtraso,
        linkBoleto,
      });

      if (aiMsg) {
        setComposerText(aiMsg);
        toast.success('Mensagem personalizada pela IA pronta para revisar!');
      } else {
        toast.error('IA indisponível no momento. Modelo SpinTax mantido.');
      }
    } catch {
      toast.error('Erro ao gerar mensagem com IA.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleConfirmSingleSend = async () => {
    if (!selectedClient || selectedPhones.length === 0 || !composerText.trim()) return;
    setIsSendingSingle(true);

    try {
      if (sendEmailToo && !warmupMode && selectedClient.fatura.id) {
        await ispfyService.sendEmailFatura(selectedClient.fatura.id).catch(() => false);
      }

      let ok = 0;
      const pix = selectedClient.fatura.pixCopiaCola;

      for (let i = 0; i < selectedPhones.length; i++) {
        const phone = selectedPhones[i];
        let res;
        if (sendPixBubble && pix && !warmupMode) {
          const cleanBody = composerText
            .replace(pix, '')
            .replace(/👇\s*O seu código Pix Copia e Cola[^\n]*\n*/gi, '')
            .trim();
          res = await whapiService.sendPixCleanText({
            to: phone,
            pixCode: pix,
            message: cleanBody || composerText,
          });
        } else {
          res = await whapiService.sendMessage({
            to: phone,
            body: composerText,
            typing_time: Math.min(Math.floor(composerText.length / 5) * 1000, 6000),
          });
        }

        onLogAppended({
          timestamp: new Date().toISOString(),
          clienteId: selectedClient.clienteId,
          clienteNome: `${selectedClient.nome}${selectedPhones.length > 1 ? ` (${i + 1}/${selectedPhones.length})` : ''}`,
          telefone: phone,
          status: res.sent ? 'success' : 'failed',
          error: res.error,
          messageId: res.id,
        });

        if (res.sent) ok += 1;
        if (i < selectedPhones.length - 1) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }

      if (ok > 0) {
        toast.success(`${ok} de ${selectedPhones.length} envio(s) concluído(s) para ${selectedClient.nome}!`);
        setSelectedClient(null);
      } else {
        toast.error('Falha ao entregar mensagem no WhatsApp.');
      }
    } finally {
      setIsSendingSingle(false);
    }
  };

  const handleSendAITest = async (type: 'billing' | 'blocked') => {
    if (!testPhoneNumber.trim()) {
      toast.error('Informe seu WhatsApp com DDD para enviar o teste.');
      return;
    }
    setIsTestingAI(true);
    try {
      const messageBody =
        type === 'billing'
          ? await generateAIBillingMessage({
              nomeCliente: 'Cliente de Teste',
              valor: 'R$ 149,90',
              dataVencimento: formatDate(new Date().toISOString().split('T')[0]),
              diasAtraso: 5,
              linkBoleto: 'https://preview.avl-telecom.com/teste-boleto',
            })
          : await generateAIBlockedMessage({
              nomeCliente: 'Cliente de Teste',
              dataVencimento: formatDate(new Date().toISOString().split('T')[0]),
              totalFaturas: 2,
              valorTotal: 'R$ 299,80',
              linkBoleto: 'https://preview.avl-telecom.com/teste-bloqueio',
            });

      if (!messageBody) throw new Error('Falha ao gerar texto de teste com IA.');
      setLastTestPreview(messageBody);

      const res = await whapiService.sendMessage({
        to: testPhoneNumber,
        body: messageBody,
        typing_time: 2500,
      });

      if (res.sent) {
        toast.success('Mensagem de teste enviada para o seu WhatsApp!');
      } else {
        throw new Error(res.error || 'Erro Z-API ao enviar teste');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao testar IA.');
    } finally {
      setIsTestingAI(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Busca Individual com Composer Seguro */}
      <SpotlightCard tone="blue" showTopBeam className="lg:col-span-8 p-5 space-y-4">
        <div>
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <Search className="w-4 h-4 text-primary" />
            Envio Individual com Revisão Prévia
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Busque entre {allOpenRecipients.length} clientes com fatura em aberto (qualquer mês),
            revise o texto com IA e escolha os números antes de disparar.
          </p>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Digite nome, telefone ou ID do cliente..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-9 h-10 rounded-xl text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {searchResults.length > 0 && (
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            <p className="text-xs text-muted-foreground">
              Mostrando {searchResults.length} resultado(s) para "{searchQuery}"
            </p>
            {searchResults.map((client) => {
              const phoneCount = client.allPhones?.length || 1;
              return (
                <div
                  key={client.clienteId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-border/80 bg-background/70 dark:bg-white/[0.02] hover:border-primary/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/ispfy/cliente/${client.clienteId}`)}
                        className="font-bold text-sm text-foreground hover:text-primary inline-flex items-center gap-1 text-left"
                      >
                        <span className="truncate max-w-[260px]">{client.nome}</span>
                        <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                      </button>
                      {phoneCount > 1 && (
                        <Badge variant="secondary" className="text-[10px]">
                          {phoneCount} contatos
                        </Badge>
                      )}
                      {client.fatura.pixCopiaCola && (
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 gap-1"
                        >
                          <QrCode className="w-2.5 h-2.5" />
                          PIX
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{client.telefone}</span>
                      <span>
                        Fatura: <strong className="text-foreground">{BRL_BULK.format(client.fatura.valor)}</strong>
                      </span>
                      <span
                        className={
                          client.fatura.diasAtraso > 0
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }
                      >
                        Venc.: {formatDate(client.fatura.dataVencimento)}
                        {client.fatura.diasAtraso > 0
                          ? ` (${client.fatura.diasAtraso}d atraso)`
                          : ''}
                      </span>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    onClick={() => handleOpenComposer(client)}
                    className="h-9 rounded-xl gap-1.5 text-xs shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Preparar Mensagem
                  </Button>
                </div>
              );
            })}
          </div>
        )}

        {searchQuery && searchResults.length === 0 && (
          <div className="rounded-xl border border-border/70 bg-muted/20 p-8 text-center text-muted-foreground text-xs">
            <AlertCircle className="h-7 w-7 mx-auto mb-2 opacity-50" />
            Nenhum cliente com fatura em aberto encontrado para "{searchQuery}".
          </div>
        )}
      </SpotlightCard>

      {/* Laboratório IA */}
      <SpotlightCard tone="amber" showTopBeam className="lg:col-span-4 p-5 space-y-4">
        <div>
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-500" />
            Laboratório IA (Teste)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Valide o tom e formatação das mensagens geradas pela IA no seu próprio número antes do
            lote.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="lab-test-phone" className="text-xs">
            Seu WhatsApp (com DDD)
          </Label>
          <Input
            id="lab-test-phone"
            placeholder="Ex: 5522999999999"
            value={testPhoneNumber}
            onChange={(e) => setTestPhoneNumber(e.target.value)}
            className="h-9 rounded-xl text-xs"
          />
        </div>

        <div className="grid grid-cols-1 gap-2">
          <Button
            onClick={() => handleSendAITest('billing')}
            disabled={isTestingAI}
            variant="secondary"
            className="h-9 rounded-xl text-xs justify-start gap-2"
          >
            {isTestingAI ? (
              <Clock className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            Testar IA de Fatura Vencida
          </Button>
          <Button
            onClick={() => handleSendAITest('blocked')}
            disabled={isTestingAI}
            variant="secondary"
            className="h-9 rounded-xl text-xs justify-start gap-2"
          >
            {isTestingAI ? (
              <Clock className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5" />
            )}
            Testar IA de Bloqueio (CA)
          </Button>
        </div>

        {lastTestPreview && (
          <div className="rounded-xl border border-border/80 bg-muted/35 p-3 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Último teste enviado
            </span>
            <p className="text-xs whitespace-pre-wrap text-foreground/90 max-h-40 overflow-y-auto leading-relaxed">
              {lastTestPreview}
            </p>
          </div>
        )}
      </SpotlightCard>

      {/* Modal Composer Individual */}
      <Dialog open={!!selectedClient} onOpenChange={(o) => !o && setSelectedClient(null)}>
        <DialogContent className="max-w-lg bg-card border-border rounded-2xl">
          <DialogHeader>
            <DialogTitle>Enviar Mensagem para {selectedClient?.nome}</DialogTitle>
            <DialogDescription>
              Fatura de{' '}
              <strong>
                {selectedClient ? BRL_BULK.format(selectedClient.fatura.valor) : ''}
              </strong>{' '}
              • Vencimento:{' '}
              <strong>
                {selectedClient ? formatDate(selectedClient.fatura.dataVencimento) : ''}
              </strong>
            </DialogDescription>
          </DialogHeader>

          {selectedClient && (
            <div className="space-y-4 py-1">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-foreground block">
                  Números para envio:
                </span>
                <div className="flex flex-wrap gap-2">
                  {(selectedClient.allPhones?.length
                    ? selectedClient.allPhones
                    : [selectedClient.telefone]
                  ).map((ph) => {
                    const active = selectedPhones.includes(ph);
                    return (
                      <button
                        key={ph}
                        type="button"
                        onClick={() =>
                          setSelectedPhones((prev) =>
                            prev.includes(ph) ? prev.filter((x) => x !== ph) : [...prev, ph]
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                          active
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-semibold'
                            : 'bg-background text-muted-foreground border-border opacity-60'
                        }`}
                      >
                        <Phone className="w-3 h-3" />
                        {ph}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 p-3">
                {selectedClient.fatura.pixCopiaCola && (
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <Switch checked={sendPixBubble} onCheckedChange={setSendPixBubble} />
                    <span>Enviar PIX em bolha separada</span>
                  </label>
                )}
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <Switch checked={sendEmailToo} onCheckedChange={setSendEmailToo} />
                  <span>Disparar e-mail ISPFY também</span>
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Mensagem WhatsApp</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isGeneratingAi}
                    onClick={handleGenerateAiForSingle}
                    className="h-7 text-xs text-primary gap-1 font-bold"
                  >
                    {isGeneratingAi ? (
                      <Clock className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    Gerar com IA
                  </Button>
                </div>
                <textarea
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  className="w-full min-h-[150px] rounded-xl border border-input bg-background p-3 text-xs leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setSelectedClient(null)}
              disabled={isSendingSingle}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmSingleSend}
              disabled={isSendingSingle || selectedPhones.length === 0 || !composerText.trim()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
            >
              {isSendingSingle ? (
                <>
                  <Clock className="w-4 h-4 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Enviar ({selectedPhones.length})
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
