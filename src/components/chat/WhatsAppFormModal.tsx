import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Check,
  ClipboardList,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageSquareText,
  Send,
} from '@/components/icons';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { toast } from 'sonner';
import {
  ALL_CHAT_FORM_FIELDS,
  CHAT_FORM_TEMPLATES,
  buildWhatsAppTextQuestionnaire,
  type ChatFormTemplateKey,
} from '@/config/chatFormTemplates';

interface WhatsAppFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chatId?: string | null;
  clientName?: string;
  onSendMessage: (text: string) => Promise<boolean>;
}

type SendMode = 'link' | 'text';

function createInviteToken(): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `avl_${randomPart}`;
}

export const WhatsAppFormModal: React.FC<WhatsAppFormModalProps> = ({
  open,
  onOpenChange,
  chatId,
  clientName,
  onSendMessage,
}) => {
  const [templateKey, setTemplateKey] = useState<ChatFormTemplateKey>('instalacao');
  const [sendMode, setSendMode] = useState<SendMode>('link');
  const [title, setTitle] = useState(CHAT_FORM_TEMPLATES[0].title);
  const [description, setDescription] = useState(CHAT_FORM_TEMPLATES[0].description);
  const [introMessage, setIntroMessage] = useState(CHAT_FORM_TEMPLATES[0].introMessage);
  const [selectedFieldKeys, setSelectedFieldKeys] = useState<string[]>(
    CHAT_FORM_TEMPLATES[0].defaultFieldKeys
  );
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    const tpl = CHAT_FORM_TEMPLATES.find((t) => t.key === templateKey) || CHAT_FORM_TEMPLATES[0];
    setTitle(tpl.title);
    setDescription(tpl.description);
    setIntroMessage(tpl.introMessage);
    setSelectedFieldKeys([...tpl.defaultFieldKeys]);
  }, [templateKey, open]);

  const activeTemplate = useMemo(
    () => CHAT_FORM_TEMPLATES.find((t) => t.key === templateKey) || CHAT_FORM_TEMPLATES[0],
    [templateKey]
  );

  const toggleField = (fieldKey: string) => {
    setSelectedFieldKeys((prev) =>
      prev.includes(fieldKey)
        ? prev.filter((k) => k !== fieldKey)
        : ALL_CHAT_FORM_FIELDS.map((f) => f.key).filter(
            (k) => k === fieldKey || prev.includes(k)
          )
    );
  };

  const textPreview = useMemo(
    () => buildWhatsAppTextQuestionnaire(title, selectedFieldKeys),
    [title, selectedFieldKeys]
  );

  const handleCopyPreview = () => {
    navigator.clipboard?.writeText(textPreview).catch(() => undefined);
    toast.success('Texto do formulário copiado!');
  };

  const handleSend = async () => {
    if (!chatId) {
      toast.error('Selecione uma conversa antes de enviar um formulário.');
      return;
    }
    if (selectedFieldKeys.length === 0) {
      toast.error('Selecione pelo menos um campo para o formulário.');
      return;
    }

    setSending(true);
    try {
      if (sendMode === 'text') {
        const ok = await onSendMessage(textPreview);
        if (ok) {
          toast.success('Formulário em texto enviado no WhatsApp!');
          onOpenChange(false);
        }
        return;
      }

      const token = createInviteToken();
      const fieldsPayload = ALL_CHAT_FORM_FIELDS.filter((f) =>
        selectedFieldKeys.includes(f.key)
      ).map((f) => ({
        key: f.key,
        label: f.label,
        placeholder: f.placeholder,
        type: f.type,
        required: Boolean(f.required),
        ...(f.minLength ? { minLength: f.minLength } : {}),
        ...(f.options ? { options: f.options } : {}),
        colSpan: f.colSpan || 2,
      }));

      const inviteTitle = title.trim() || activeTemplate.title;
      const inviteDescription = description.trim() || activeTemplate.description;
      const expiresAtMs = Date.now() + 7 * 24 * 60 * 60 * 1000;

      await Promise.all([
        setDoc(doc(db, 'chat_form_invites', token), {
          token,
          chatId,
          clientName: clientName || 'Cliente',
          templateKey,
          title: inviteTitle,
          description: inviteDescription,
          autoTag: activeTemplate.autoTag || null,
          fields: fieldsPayload,
          status: 'pending',
          createdAt: new Date(),
          createdAtMs: Date.now(),
          expiresAtMs,
        }),
        setDoc(doc(db, 'public_chat_forms', token), {
          token,
          templateKey,
          title: inviteTitle,
          description: inviteDescription,
          fields: fieldsPayload,
          status: 'pending',
          createdAtMs: Date.now(),
          expiresAtMs,
        }),
      ]);

      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'https://avl-telecom.web.app';
      const formUrl = `${origin}/formulario/${token}`;
      const messageBody = [
        `📋 *${title.trim() || activeTemplate.title}*`,
        '',
        introMessage.trim() || activeTemplate.introMessage,
        '',
        `👉 ${formUrl}`,
        '',
        '_Assim que você enviar, sua resposta aparece automaticamente aqui no nosso atendimento._',
      ].join('\n');

      const sent = await onSendMessage(messageBody);
      if (sent) {
        toast.success('Link do formulário enviado no WhatsApp!');
        onOpenChange(false);
      }
    } catch (err) {
      console.error('Erro ao enviar formulário WhatsApp:', err);
      toast.error('Não foi possível gerar/enviar o formulário.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <ClipboardList className="w-5 h-5 text-emerald-500" />
            Enviar Formulário no WhatsApp
          </DialogTitle>
          <DialogDescription className="text-xs">
            Envie um link interativo (com retorno automático direto para este chat) ou um
            questionário em texto para {clientName || 'o contato'}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* Tipo de Modelo */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">1. Modelo do Formulário</Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CHAT_FORM_TEMPLATES.map((tpl) => {
                const active = templateKey === tpl.key;
                return (
                  <button
                    key={tpl.key}
                    type="button"
                    onClick={() => setTemplateKey(tpl.key)}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      active
                        ? 'bg-primary/10 border-primary text-primary font-bold shadow-xs'
                        : 'bg-secondary/40 border-border/70 text-foreground hover:bg-secondary'
                    }`}
                  >
                    <p className="text-xs leading-tight">{tpl.shortTitle}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5 font-normal">
                      {tpl.defaultFieldKeys.length} campos
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Formato de Envio */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">2. Como deseja enviar no WhatsApp?</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSendMode('link')}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all ${
                  sendMode === 'link'
                    ? 'bg-emerald-500/10 border-emerald-500/50 text-foreground ring-1 ring-emerald-500/20'
                    : 'bg-secondary/40 border-border/70 text-muted-foreground hover:text-foreground'
                }`}
              >
                <Link2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold flex items-center gap-1.5 text-foreground">
                    Link de Formulário Interativo
                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-none text-[9px] h-4 px-1.5">
                      Recomendado
                    </Badge>
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Cliente preenche no celular (busca CEP auto) e a resposta cai direto no chat.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSendMode('text')}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all ${
                  sendMode === 'text'
                    ? 'bg-primary/10 border-primary/50 text-foreground ring-1 ring-primary/20'
                    : 'bg-secondary/40 border-border/70 text-muted-foreground hover:text-foreground'
                }`}
              >
                <MessageSquareText className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-foreground">Questionário em Texto</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Envia uma lista pronta para o cliente copiar e preencher no próprio WhatsApp.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Título e Campos */}
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Título exibido ao cliente</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            {sendMode === 'link' && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Mensagem de convite no WhatsApp</Label>
                <Textarea
                  value={introMessage}
                  onChange={(e) => setIntroMessage(e.target.value)}
                  rows={2}
                  className="text-xs resize-none"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  Campos incluídos ({selectedFieldKeys.length})
                </Label>
                {sendMode === 'link' && (
                  <span className="text-[10px] text-muted-foreground inline-flex items-center gap-1">
                    <ExternalLink className="w-3 h-3" />
                    CEP preenche Rua/Bairro automático
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl bg-secondary/35 border border-border/70">
                {ALL_CHAT_FORM_FIELDS.map((field) => {
                  const selected = selectedFieldKeys.includes(field.key);
                  return (
                    <button
                      key={field.key}
                      type="button"
                      onClick={() => toggleField(field.key)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                        selected
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground border-border hover:border-foreground/30'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3" />}
                      {field.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {sendMode === 'text' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Prévia da mensagem</Label>
                  <button
                    type="button"
                    onClick={handleCopyPreview}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                  >
                    <Copy className="w-3 h-3" />
                    Copiar
                  </button>
                </div>
                <pre className="p-3 rounded-xl bg-secondary/50 border border-border text-[11px] whitespace-pre-wrap font-sans max-h-40 overflow-y-auto">
                  {textPreview}
                </pre>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={sending}
              className="h-9 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => void handleSend()}
              disabled={sending || selectedFieldKeys.length === 0}
              className="h-9 text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              {sending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              {sendMode === 'link' ? 'Gerar Link e Enviar no WhatsApp' : 'Enviar Formulário em Texto'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
