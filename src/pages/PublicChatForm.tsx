import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { CheckCircle2, ClipboardList, Loader2, AlertTriangle, Wifi } from 'lucide-react';
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDoc,
  increment,
  setDoc,
} from 'firebase/firestore';
import { auth, db } from '@/config/firebase';
import {
  PUBLIC_CHAT_FORM_ENDPOINT,
  type ChatFormFieldType,
} from '@/config/chatFormTemplates';

interface PublicFormField {
  key: string;
  label: string;
  placeholder?: string;
  type: ChatFormFieldType;
  required?: boolean;
  options?: string[];
  colSpan?: 1 | 2;
}

interface PublicFormConfig {
  token: string;
  templateKey: string;
  title: string;
  description: string;
  clientName?: string;
  status: string;
  fields: PublicFormField[];
}

export default function PublicChatForm() {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lookingUpCep, setLookingUpCep] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [formConfig, setFormConfig] = useState<PublicFormConfig | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submittedOk, setSubmittedOk] = useState(false);

  useEffect(() => {
    if (!id) {
      setErrorMsg('Link de formulário inválido.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);

    const loadForm = async (): Promise<PublicFormConfig> => {
      try {
        const resp = await fetch(`${PUBLIC_CHAT_FORM_ENDPOINT}?id=${encodeURIComponent(id)}`);
        const data = (await resp.json().catch(() => null)) as
          | { ok?: boolean; form?: PublicFormConfig; error?: string }
          | null;
        if (resp.ok && data?.ok && data.form) {
          return data.form;
        }
        if (resp.status === 400 || resp.status === 410) {
          throw new Error(data?.error || 'Formulário expirado ou inválido.');
        }
      } catch (fetchErr) {
        if (
          fetchErr instanceof Error &&
          /expirado|inválido/i.test(fetchErr.message)
        ) {
          throw fetchErr;
        }
        // Fallback para leitura pública via Firestore quando publicChatForm ainda não estiver publicado
      }

      const publicSnap = await getDoc(doc(db, 'public_chat_forms', id)).catch(() => null);
      if (publicSnap?.exists()) {
        const d = publicSnap.data();
        if (typeof d.expiresAtMs === 'number' && Date.now() > d.expiresAtMs) {
          throw new Error('Este link de formulário expirou.');
        }
        return {
          token: id,
          templateKey: String(d.templateKey || 'personalizado'),
          title: String(d.title || 'Formulário AVL Telecom'),
          description: String(d.description || ''),
          status: String(d.status || 'pending'),
          fields: Array.isArray(d.fields) ? (d.fields as PublicFormField[]) : [],
        };
      }

      const inviteSnap = await getDoc(doc(db, 'chat_form_invites', id)).catch(() => null);
      if (inviteSnap?.exists()) {
        const d = inviteSnap.data();
        if (typeof d.expiresAtMs === 'number' && Date.now() > d.expiresAtMs) {
          throw new Error('Este link de formulário expirou.');
        }
        return {
          token: id,
          templateKey: String(d.templateKey || 'personalizado'),
          title: String(d.title || 'Formulário AVL Telecom'),
          description: String(d.description || ''),
          clientName: String(d.clientName || ''),
          status: String(d.status || 'pending'),
          fields: Array.isArray(d.fields) ? (d.fields as PublicFormField[]) : [],
        };
      }

      throw new Error(
        'Formulário não encontrado ou o endpoint publicChatForm ainda não foi publicado no Firebase Functions.'
      );
    };

    loadForm()
      .then((loaded) => {
        if (cancelled) return;
        setFormConfig(loaded);
        const initial: Record<string, string> = {};
        for (const f of loaded.fields || []) {
          if (f.key === 'nome' && loaded.clientName && loaded.clientName !== 'Cliente WhatsApp') {
            initial[f.key] = loaded.clientName;
          } else {
            initial[f.key] = '';
          }
        }
        setValues(initial);
        if (loaded.status === 'submitted') {
          setSubmittedOk(true);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar formulário.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleFieldChange = async (key: string, nextValue: string) => {
    setValues((prev) => ({ ...prev, [key]: nextValue }));

    if (key === 'cep') {
      const digits = nextValue.replace(/\D/g, '');
      if (digits.length === 8) {
        setLookingUpCep(true);
        try {
          const resp = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
          const cepData = (await resp.json().catch(() => null)) as
            | { logradouro?: string; bairro?: string; erro?: boolean }
            | null;
          if (cepData && !cepData.erro) {
            setValues((prev) => ({
              ...prev,
              ...(cepData.logradouro && !prev.rua ? { rua: cepData.logradouro } : {}),
              ...(cepData.bairro && !prev.bairro ? { bairro: cepData.bairro } : {}),
            }));
          }
        } catch {
          // ignore ViaCEP offline error
        } finally {
          setLookingUpCep(false);
        }
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !formConfig) return;

    for (const field of formConfig.fields) {
      if (field.required && !String(values[field.key] || '').trim()) {
        setErrorMsg(`Por favor, preencha o campo "${field.label}".`);
        return;
      }
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      let endpointHandled = false;
      try {
        const resp = await fetch(PUBLIC_CHAT_FORM_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id,
            answers: values,
          }),
        });
        const data = (await resp.json().catch(() => null)) as
          | { ok?: boolean; error?: string }
          | null;
        if (resp.ok && data?.ok) {
          endpointHandled = true;
        } else if (resp.status === 400 || resp.status === 410) {
          throw new Error(data?.error || 'Não foi possível enviar suas respostas.');
        }
      } catch (postErr) {
        if (postErr instanceof Error && /obrigatório|expir/i.test(postErr.message)) {
          throw postErr;
        }
      }

      if (!endpointHandled) {
        // Fallback autenticado para testes locais no painel antes do deploy de publicChatForm
        if (auth.currentUser) {
          const inviteSnap = await getDoc(doc(db, 'chat_form_invites', id));
          const inviteData = inviteSnap.exists() ? inviteSnap.data() : {};
          const chatId = String(inviteData.chatId || '').trim();
          const summaryLines = formConfig.fields
            .map((f) => {
              const v = String(values[f.key] || '').trim();
              return v ? `*${f.label}:* ${v}` : '';
            })
            .filter(Boolean);
          const senderDisplay =
            String(values.nome || inviteData.clientName || 'Cliente').trim() || 'Cliente';

          await Promise.all([
            setDoc(
              doc(db, 'chat_form_invites', id),
              { status: 'submitted', answers: values, submittedAtMs: Date.now() },
              { merge: true }
            ),
            setDoc(
              doc(db, 'public_chat_forms', id),
              { status: 'submitted', submittedAtMs: Date.now() },
              { merge: true }
            ),
          ]);

          if (chatId) {
            await addDoc(collection(db, 'chat', chatId, 'mensagens'), {
              user: senderDisplay,
              content: [`✅ *Formulário Preenchido: ${formConfig.title}*`, '', ...summaryLines].join(
                '\n'
              ),
              timestamp: new Date(),
              isAdmin: false,
              source: 'whatsapp',
              zapiMessageId: null,
            });
            const autoTag = String(inviteData.autoTag || '').trim();
            await setDoc(
              doc(db, 'chat', chatId),
              {
                lastMessage: `📋 Formulário recebido: ${senderDisplay}`,
                lastMessageTime: new Date(),
                unreadCount: increment(1),
                ...(autoTag ? { tags: arrayUnion(autoTag) } : {}),
              },
              { merge: true }
            );
          }
          endpointHandled = true;
        } else {
          throw new Error(
            'Não foi possível concluir o envio porque a Cloud Function "publicChatForm" ainda não foi publicada no Firebase.'
          );
        }
      }

      if (endpointHandled) {
        setSubmittedOk(true);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao enviar formulário.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-center gap-2 mb-5">
          <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
            <Wifi className="w-5 h-5" />
          </span>
          <div className="text-left">
            <p className="text-sm font-black tracking-tight text-white">AVL Telecom</p>
            <p className="text-[11px] text-slate-400">Atendimento Digital WhatsApp</p>
          </div>
        </div>

        <Card className="bg-slate-900/90 border-slate-800 text-slate-100 shadow-2xl">
          {loading ? (
            <CardContent className="p-10 text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-400 mx-auto" />
              <p className="text-sm text-slate-300">Carregando formulário seguro...</p>
            </CardContent>
          ) : submittedOk ? (
            <CardContent className="p-8 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
              <h2 className="text-lg font-bold text-white">Formulário enviado com sucesso!</h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Suas informações já chegaram no nosso atendimento pelo WhatsApp. Em instantes nossa
                equipe dá continuidade por lá!
              </p>
            </CardContent>
          ) : !formConfig ? (
            <CardContent className="p-8 text-center space-y-3">
              <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
              <h2 className="text-base font-bold text-white">Formulário indisponível</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                {errorMsg || 'Este link expirou ou não foi encontrado.'}
              </p>
            </CardContent>
          ) : (
            <>
              <CardHeader className="border-b border-slate-800 pb-4">
                <CardTitle className="text-base sm:text-lg flex items-center gap-2 text-white">
                  <ClipboardList className="w-5 h-5 text-emerald-400 shrink-0" />
                  {formConfig.title}
                </CardTitle>
                <CardDescription className="text-xs text-slate-400">
                  {formConfig.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-5">
                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {formConfig.fields.map((field) => {
                      const colClass = field.colSpan === 1 ? 'sm:col-span-1' : 'sm:col-span-2';
                      return (
                        <div key={field.key} className={`space-y-1.5 ${colClass}`}>
                          <Label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                            <span>{field.label}</span>
                            {field.required && <span className="text-rose-400">*</span>}
                            {field.key === 'cep' && lookingUpCep && (
                              <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />
                            )}
                          </Label>

                          {field.type === 'textarea' ? (
                            <Textarea
                              value={values[field.key] || ''}
                              onChange={(e) => void handleFieldChange(field.key, e.target.value)}
                              placeholder={field.placeholder}
                              rows={3}
                              required={field.required}
                              className="bg-slate-950/70 border-slate-700 text-slate-100 placeholder:text-slate-500 text-sm"
                            />
                          ) : field.type === 'select' && Array.isArray(field.options) ? (
                            <select
                              value={values[field.key] || ''}
                              onChange={(e) => void handleFieldChange(field.key, e.target.value)}
                              required={field.required}
                              className="w-full h-10 rounded-md border border-slate-700 bg-slate-950/70 px-3 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">{field.placeholder || 'Selecione...'}</option>
                              {field.options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Input
                              type={
                                field.type === 'email'
                                  ? 'email'
                                  : field.type === 'tel'
                                  ? 'tel'
                                  : 'text'
                              }
                              value={values[field.key] || ''}
                              onChange={(e) => void handleFieldChange(field.key, e.target.value)}
                              placeholder={field.placeholder}
                              required={field.required}
                              className="h-10 bg-slate-950/70 border-slate-700 text-slate-100 placeholder:text-slate-500 text-sm"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/20"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                        Enviando...
                      </>
                    ) : (
                      'Enviar Respostas no WhatsApp'
                    )}
                  </Button>
                </form>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
