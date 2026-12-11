import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  ShieldCheck,
  UserCheck,
  Wifi,
} from '@/components/icons';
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
import { isValidCpfOrCnpj } from '@/utils/cpfCnpjValidator';

interface PublicFormField {
  key: string;
  label: string;
  placeholder?: string;
  type: ChatFormFieldType;
  required?: boolean;
  minLength?: number;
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

const PERSONAL_KEYS = new Set(['nome', 'cpfCnpj', 'telefone', 'email']);
const ADDRESS_KEYS = new Set(['cep', 'rua', 'numero', 'bairro', 'cidade', 'referencia']);

function getMobileInputHints(field: PublicFormField): {
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  autoComplete?: string;
  autoCapitalize?: string;
  autoCorrect?: 'on' | 'off';
  spellCheck?: boolean;
  maxLength?: number;
} {
  switch (field.key) {
    case 'nome':
      return { autoComplete: 'name', autoCapitalize: 'words' };
    case 'cpfCnpj':
      return { inputMode: 'numeric', autoComplete: 'off' };
    case 'telefone':
      return { inputMode: 'tel', autoComplete: 'tel' };
    case 'email':
      return { inputMode: 'email', autoComplete: 'email', autoCapitalize: 'none', spellCheck: false };
    case 'cep':
      return { inputMode: 'numeric', autoComplete: 'postal-code', maxLength: 10 };
    case 'numero':
      return { inputMode: 'numeric', autoComplete: 'off' };
    case 'rua':
      return { autoComplete: 'street-address', autoCapitalize: 'words' };
    case 'bairro':
    case 'cidade':
    case 'referencia':
      return { autoCapitalize: 'words' };
    case 'wifiNome':
    case 'wifiSenha':
      return {
        autoComplete: 'off',
        autoCapitalize: 'none',
        autoCorrect: 'off',
        spellCheck: false,
      };
    default:
      return {};
  }
}

export default function PublicChatForm() {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lookingUpCep, setLookingUpCep] = useState(false);
  const [cepStatus, setCepStatus] = useState<'idle' | 'found' | 'not_found'>('idle');
  const [showWifiPassword, setShowWifiPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [formConfig, setFormConfig] = useState<PublicFormConfig | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submittedOk, setSubmittedOk] = useState(false);
  const cepAbortRef = useRef<AbortController | null>(null);
  const autoFilledAddressRef = useRef<{ rua?: string; bairro?: string; cidade?: string }>({});
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  const showValidationError = (message: string) => {
    setErrorMsg(message);
    window.requestAnimationFrame(() => {
      errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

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
        if (fetchErr instanceof Error && /expirado|inválido/i.test(fetchErr.message)) {
          throw fetchErr;
        }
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
        'Este formulário não foi encontrado ou o link já expirou. Solicite um novo link no nosso WhatsApp.'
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
      setCepStatus('idle');
      const digits = nextValue.replace(/\D/g, '');
      cepAbortRef.current?.abort();

      if (digits.length === 8) {
        const controller = new AbortController();
        cepAbortRef.current = controller;
        setLookingUpCep(true);
        try {
          const resp = await fetch(`https://viacep.com.br/ws/${digits}/json/`, {
            signal: controller.signal,
          });
          const cepData = (await resp.json().catch(() => null)) as
            | { logradouro?: string; bairro?: string; localidade?: string; uf?: string; erro?: boolean }
            | null;
          if (controller.signal.aborted) return;

          if (cepData && !cepData.erro) {
            const formattedCity = cepData.localidade
              ? cepData.uf
                ? `${cepData.localidade} - ${cepData.uf}`
                : cepData.localidade
              : '';
            const prevAuto = autoFilledAddressRef.current;
            setValues((prev) => {
              const canOverwriteRua = !prev.rua || prev.rua === prevAuto.rua;
              const canOverwriteBairro = !prev.bairro || prev.bairro === prevAuto.bairro;
              const canOverwriteCidade = !prev.cidade || prev.cidade === prevAuto.cidade;
              return {
                ...prev,
                ...(cepData.logradouro && canOverwriteRua ? { rua: cepData.logradouro } : {}),
                ...(cepData.bairro && canOverwriteBairro ? { bairro: cepData.bairro } : {}),
                ...(formattedCity && canOverwriteCidade ? { cidade: formattedCity } : {}),
              };
            });
            autoFilledAddressRef.current = {
              rua: cepData.logradouro || undefined,
              bairro: cepData.bairro || undefined,
              cidade: formattedCity || undefined,
            };
            setCepStatus('found');
          } else {
            setCepStatus('not_found');
          }
        } catch (err) {
          if (!(err instanceof DOMException && err.name === 'AbortError')) {
            setCepStatus('not_found');
          }
        } finally {
          if (!controller.signal.aborted) {
            setLookingUpCep(false);
          }
        }
      } else {
        setLookingUpCep(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !formConfig) return;

    const cleanValues: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) {
      cleanValues[k] = String(v || '').trim();
    }

    for (const field of formConfig.fields) {
      const val = cleanValues[field.key] || '';
      if (field.required && !val) {
        showValidationError(`Por favor, preencha o campo "${field.label}".`);
        return;
      }
      if (val && field.key === 'telefone') {
        const phoneDigits = val.replace(/\D/g, '');
        if (phoneDigits.length < 10) {
          showValidationError('Informe um WhatsApp/telefone válido com DDD.');
          return;
        }
      }
      if (val && field.key === 'cpfCnpj') {
        const docDigits = val.replace(/\D/g, '');
        if (docDigits.length === 11 || docDigits.length === 14) {
          if (!isValidCpfOrCnpj(docDigits)) {
            showValidationError('O CPF ou CNPJ informado parece inválido. Confira os dígitos.');
            return;
          }
        } else if (field.required) {
          showValidationError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.');
          return;
        }
      }
      if (val && field.key === 'cep') {
        const cepDigits = val.replace(/\D/g, '');
        if (cepDigits.length !== 8 && field.required) {
          showValidationError('Informe um CEP válido com 8 dígitos.');
          return;
        }
      }
      const minLen =
        typeof field.minLength === 'number'
          ? field.minLength
          : field.key === 'wifiSenha'
          ? 8
          : 0;
      if (val && minLen > 0 && val.length < minLen) {
        showValidationError(`O campo "${field.label}" deve ter no mínimo ${minLen} caracteres.`);
        return;
      }
    }
    if (cleanValues.wifiNome && (cleanValues.wifiSenha || '').length < 8) {
      showValidationError('Informe uma Senha do Wi-Fi com no mínimo 8 caracteres.');
      return;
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
            answers: cleanValues,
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
            const cleanAnswers: Record<string, string> = {};
            for (const f of formConfig.fields) {
              const v = String(values[f.key] || '').trim();
              if (v) cleanAnswers[f.key] = v;
            }
            const formSubmissionMeta = {
              formId: id,
              templateKey: formConfig.templateKey,
              title: formConfig.title,
              answers: cleanAnswers,
              submittedAtMs: Date.now(),
              ispfyStatus: 'pending' as const,
              ispfyClientId: null,
            };

            const msgDoc = await addDoc(collection(db, 'chat', chatId, 'mensagens'), {
              user: senderDisplay,
              content: [`✅ *Formulário Preenchido: ${formConfig.title}*`, '', ...summaryLines].join(
                '\n'
              ),
              timestamp: new Date(),
              isAdmin: false,
              source: 'whatsapp',
              zapiMessageId: null,
              messageType: 'form_submission',
              formSubmission: formSubmissionMeta,
            });
            const autoTag = String(inviteData.autoTag || '').trim();
            await setDoc(
              doc(db, 'chat', chatId),
              {
                lastMessage: `📋 Formulário recebido: ${senderDisplay}`,
                lastMessageTime: new Date(),
                unreadCount: increment(1),
                latestFormSubmission: {
                  ...formSubmissionMeta,
                  messageId: msgDoc.id,
                  ispfyRegisteredClientId: null,
                },
                ...(autoTag ? { tags: arrayUnion(autoTag) } : {}),
              },
              { merge: true }
            );
          }
          endpointHandled = true;
        } else {
          throw new Error(
            'Não foi possível concluir o envio agora. Verifique sua conexão e tente novamente ou fale no WhatsApp.'
          );
        }
      }

      if (endpointHandled) {
        setSubmittedOk(true);
      }
    } catch (err: unknown) {
      showValidationError(err instanceof Error ? err.message : 'Erro ao enviar formulário.');
    } finally {
      setSubmitting(false);
    }
  };

  const progressSummary = useMemo(() => {
    const fields = formConfig?.fields || [];
    const targetFields = fields.some((f) => f.required)
      ? fields.filter((f) => f.required)
      : fields;
    const total = targetFields.length;
    const filled = targetFields.filter((f) => String(values[f.key] || '').trim().length > 0).length;
    const percent = total > 0 ? Math.round((filled / total) * 100) : 0;
    return { total, filled, percent };
  }, [formConfig?.fields, values]);

  const groupedSections = useMemo(() => {
    const fields = formConfig?.fields || [];
    const personal = fields.filter((f) => PERSONAL_KEYS.has(f.key));
    const address = fields.filter((f) => ADDRESS_KEYS.has(f.key));
    const preferences = fields.filter(
      (f) => !PERSONAL_KEYS.has(f.key) && !ADDRESS_KEYS.has(f.key)
    );
    return [
      {
        id: 'personal',
        title: 'Seus Dados',
        icon: UserCheck,
        fields: personal,
      },
      {
        id: 'address',
        title: 'Endereço de Atendimento',
        icon: MapPin,
        fields: address,
      },
      {
        id: 'preferences',
        title: 'Plano & Detalhes',
        icon: Wifi,
        fields: preferences,
      },
    ].filter((sec) => sec.fields.length > 0);
  }, [formConfig?.fields]);

  const renderFieldControl = (field: PublicFormField) => {
    if (field.type === 'textarea') {
      return (
        <Textarea
          value={values[field.key] || ''}
          onChange={(e) => void handleFieldChange(field.key, e.target.value)}
          placeholder={field.placeholder}
          rows={3}
          required={field.required}
          className="rounded-xl border-slate-200/90 bg-white text-slate-900 placeholder:text-slate-400 text-[16px] sm:text-[14px] leading-snug shadow-[0_1px_2px_rgba(0,0,0,0.03)] focus-visible:ring-2 focus-visible:ring-[#0071E3]/30 focus-visible:border-[#0071E3] transition-all touch-manipulation"
        />
      );
    }

    if (field.type === 'select' && Array.isArray(field.options)) {
      // Chips táteis estilo iOS/Apple para Planos, Vencimentos e Horários
      if (field.options.length <= 6) {
        const selectedVal = values[field.key] || '';
        const isVencimento = field.key === 'vencimento';
        const isPlano = field.key === 'plano';
        return (
          <div
            className={`grid ${
              isVencimento
                ? 'grid-cols-5 gap-1.5 sm:gap-2'
                : field.options.length === 4
                ? 'grid-cols-2 gap-2'
                : 'grid-cols-1 sm:grid-cols-3 gap-2'
            }`}
          >
            {field.options.map((opt) => {
              const active = selectedVal === opt;
              const planoSpeed = isPlano ? opt.replace(/^Fibra\s+/i, '') : opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => void handleFieldChange(field.key, active ? '' : opt)}
                  className={`relative min-h-[48px] rounded-xl border text-center transition-all duration-150 select-none touch-manipulation active:scale-[0.98] ${
                    isVencimento ? 'px-1 py-2 sm:px-2.5 sm:py-2.5' : 'px-2.5 py-2.5 sm:px-3'
                  } ${
                    active
                      ? 'bg-[#2E3192] text-white border-[#2E3192] shadow-md shadow-[#2E3192]/20 font-semibold'
                      : 'bg-white text-slate-700 border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/80 font-medium'
                  }`}
                >
                  {isVencimento ? (
                    <span className="flex flex-col sm:flex-row items-center justify-center sm:gap-1.5 leading-none">
                      <CalendarDays
                        className={`hidden sm:inline-block w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-white/90' : 'text-[#2E3192]'
                        }`}
                      />
                      <span
                        className={`text-[10px] uppercase tracking-wide sm:hidden ${
                          active ? 'text-white/80' : 'text-[#86868B]'
                        }`}
                      >
                        Dia
                      </span>
                      <span className="text-[15px] sm:text-[13px] font-bold sm:font-semibold mt-0.5 sm:mt-0">
                        <span className="hidden sm:inline">Dia </span>
                        {opt}
                      </span>
                    </span>
                  ) : isPlano ? (
                    <span className="flex items-center justify-between gap-1.5 text-left px-0.5">
                      <span className="flex flex-col leading-tight min-w-0">
                        <span
                          className={`text-[10px] uppercase tracking-wider font-semibold ${
                            active ? 'text-white/80' : 'text-[#86868B]'
                          }`}
                        >
                          Fibra
                        </span>
                        <span className="text-[14px] sm:text-[13px] font-bold truncate">
                          {planoSpeed}
                        </span>
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-white text-[#2E3192] border-white'
                            : 'border-slate-300 bg-transparent'
                        }`}
                      >
                        {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center justify-center gap-1.5 text-[14px] sm:text-[13px] leading-tight">
                      <span>{opt}</span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        );
      }

      return (
        <select
          value={values[field.key] || ''}
          onChange={(e) => void handleFieldChange(field.key, e.target.value)}
          required={field.required}
          className="w-full h-12 sm:h-11 rounded-xl border border-slate-200/90 bg-white px-3.5 text-[16px] sm:text-[14px] text-slate-900 shadow-[0_1px_2px_rgba(0,0,0,0.03)] focus:outline-none focus:ring-2 focus:ring-[#0071E3]/30 focus:border-[#0071E3] transition-all touch-manipulation"
        >
          <option value="">{field.placeholder || 'Selecione...'}</option>
          {field.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }

    const mobileHints = getMobileInputHints(field);
    const isWifiPwd = field.key === 'wifiSenha';

    return (
      <div className="relative">
        <Input
          type={
            isWifiPwd
              ? showWifiPassword
                ? 'text'
                : 'password'
              : field.type === 'email'
              ? 'email'
              : field.type === 'tel'
              ? 'tel'
              : 'text'
          }
          value={values[field.key] || ''}
          onChange={(e) => void handleFieldChange(field.key, e.target.value)}
          placeholder={field.placeholder}
          required={field.required}
          minLength={field.minLength ?? (field.key === 'wifiSenha' ? 8 : undefined)}
          inputMode={mobileHints.inputMode}
          autoComplete={mobileHints.autoComplete}
          autoCapitalize={mobileHints.autoCapitalize}
          autoCorrect={mobileHints.autoCorrect}
          spellCheck={mobileHints.spellCheck}
          maxLength={mobileHints.maxLength}
          className={`h-12 sm:h-11 rounded-xl border-slate-200/90 bg-white px-3.5 ${
            isWifiPwd ? 'pr-11' : ''
          } text-[16px] sm:text-[14px] text-slate-900 placeholder:text-slate-400 shadow-[0_1px_2px_rgba(0,0,0,0.03)] focus-visible:ring-2 focus-visible:ring-[#0071E3]/30 focus-visible:border-[#0071E3] transition-all touch-manipulation`}
        />
        {isWifiPwd && (
          <button
            type="button"
            onClick={() => setShowWifiPassword((prev) => !prev)}
            aria-label={showWifiPassword ? 'Ocultar senha do Wi-Fi' : 'Mostrar senha do Wi-Fi'}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors touch-manipulation"
          >
            {showWifiPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      data-theme-lock="light"
      className="min-h-[100dvh] bg-[#F5F5F7] text-[#1D1D1F] relative overflow-x-hidden px-3 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:py-10 sm:px-4 flex flex-col items-center justify-start sm:justify-center"
    >
      {/* Brilho ambiente sutil estilo Apple */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[720px] h-[420px] rounded-full bg-[#2E3192]/[0.07] blur-3xl" />
        <div className="absolute -bottom-32 right-0 w-[420px] h-[420px] rounded-full bg-[#0071E3]/[0.06] blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[600px]"
      >
        {/* Cabeçalho com a Logo Oficial AVL Telecom */}
        <div className="flex flex-col items-center text-center mb-4 sm:mb-6">
          <div className="bg-white/95 backdrop-blur-xl px-5 py-2.5 sm:px-6 sm:py-3.5 rounded-2xl sm:rounded-3xl border border-black/[0.06] shadow-[0_8px_30px_rgba(0,0,0,0.05)] mb-2.5 sm:mb-3">
            <img
              src="/avl-logo.png"
              alt="AVL Telecom"
              className="h-11 sm:h-16 w-auto object-contain select-none"
            />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 border border-black/[0.06] text-[11px] font-medium text-[#6E6E73] shadow-sm">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Atendimento Oficial WhatsApp • AVL Telecom</span>
          </div>
        </div>

        {/* Cartão Principal Translúcido Estilo Apple */}
        <div className="rounded-[24px] sm:rounded-[28px] bg-white/[0.94] backdrop-blur-2xl border border-black/[0.07] shadow-[0_24px_60px_-15px_rgba(0,0,0,0.09)] overflow-hidden">
          {loading ? (
            <div className="px-6 py-16 text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-[#2E3192] mx-auto" />
              <p className="text-sm font-medium text-[#6E6E73]">
                Preparando seu formulário seguro...
              </p>
            </div>
          ) : submittedOk ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className="px-6 py-12 sm:px-10 text-center space-y-4"
            >
              <div className="w-16 h-16 rounded-full bg-emerald-500/[0.12] border border-emerald-500/25 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9 text-emerald-600" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold tracking-tight text-[#1D1D1F]">
                  Dados enviados com sucesso!
                </h2>
                <p className="text-sm text-[#6E6E73] leading-relaxed max-w-md mx-auto">
                  Recebemos suas informações diretamente no nosso atendimento pelo WhatsApp. Em
                  instantes nossa equipe dará continuidade por lá.
                </p>
              </div>
              {(values.nome || values.plano || values.vencimento || values.bairro || values.cidade) && (
                <div className="mx-auto max-w-sm rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/80 p-3.5 text-left text-xs space-y-1.5">
                  {values.nome && (
                    <p className="text-[#1D1D1F]">
                      <span className="text-[#6E6E73]">Titular:</span> <strong>{values.nome}</strong>
                    </p>
                  )}
                  {values.plano && (
                    <p className="text-[#1D1D1F]">
                      <span className="text-[#6E6E73]">Plano escolhido:</span>{' '}
                      <strong>{values.plano}</strong>
                    </p>
                  )}
                  {values.vencimento && (
                    <p className="text-[#1D1D1F]">
                      <span className="text-[#6E6E73]">Vencimento:</span>{' '}
                      <strong>Dia {values.vencimento}</strong>
                    </p>
                  )}
                  {(values.bairro || values.cidade) && (
                    <p className="text-[#1D1D1F]">
                      <span className="text-[#6E6E73]">Região:</span>{' '}
                      <strong>{[values.bairro, values.cidade].filter(Boolean).join(' • ')}</strong>
                    </p>
                  )}
                </div>
              )}
            </motion.div>
          ) : !formConfig ? (
            <div className="px-6 py-14 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/[0.12] flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6 text-amber-600" />
              </div>
              <h2 className="text-base font-bold text-[#1D1D1F]">Formulário indisponível</h2>
              <p className="text-xs text-[#6E6E73] leading-relaxed max-w-sm mx-auto">
                {errorMsg || 'Este link expirou ou não foi encontrado.'}
              </p>
            </div>
          ) : (
            <>
              <div className="px-4 pt-5 pb-4 sm:px-8 sm:pt-7 sm:pb-5 border-b border-black/[0.06] bg-gradient-to-b from-white to-[#FAFAFC] space-y-3">
                <div>
                  <h1 className="text-[19px] sm:text-2xl font-bold tracking-tight text-[#1D1D1F] leading-snug">
                    {formConfig.title}
                  </h1>
                  {formConfig.description && (
                    <p className="text-[13px] sm:text-sm text-[#6E6E73] mt-1 leading-relaxed">
                      {formConfig.description}
                    </p>
                  )}
                </div>

                {progressSummary.total > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                      <span>Progresso do preenchimento</span>
                      <span className="tabular-nums font-semibold text-[#1D1D1F]">
                        {progressSummary.filled} de {progressSummary.total} ({progressSummary.percent}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-black/[0.07] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#2E3192] transition-all duration-300"
                        style={{ width: `${progressSummary.percent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-3.5 sm:p-8 space-y-4 sm:space-y-5">
                {errorMsg && (
                  <div
                    ref={errorBannerRef}
                    role="alert"
                    className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200/80 text-xs font-medium text-rose-700 flex items-center gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {groupedSections.map((section) => {
                  const SectionIcon = section.icon;
                  return (
                    <div
                      key={section.id}
                      className="rounded-2xl bg-[#F5F5F7]/75 border border-black/[0.05] p-3.5 sm:p-5 space-y-3.5 sm:space-y-4"
                    >
                      <div className="flex items-center gap-2 pb-1.5 border-b border-black/[0.05]">
                        <span className="w-6 h-6 rounded-lg bg-[#2E3192]/10 text-[#2E3192] flex items-center justify-center shrink-0">
                          <SectionIcon className="w-3.5 h-3.5" />
                        </span>
                        <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#6E6E73]">
                          {section.title}
                        </h2>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                        {section.fields.map((field) => {
                          const isFullWidth =
                            field.colSpan === 2 ||
                            field.type === 'select' ||
                            field.type === 'textarea';
                          return (
                            <div
                              key={field.key}
                              className={`space-y-1.5 min-w-0 ${
                                isFullWidth ? 'sm:col-span-2' : 'sm:col-span-1'
                              }`}
                            >
                              <Label className="text-[12.5px] sm:text-[12px] font-semibold text-[#1D1D1F] flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                                <span className="inline-flex items-center gap-1">
                                  <span>{field.label}</span>
                                  {field.required && (
                                    <span className="text-rose-500 font-bold">*</span>
                                  )}
                                </span>
                                {field.key === 'cep' && lookingUpCep && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0071E3]">
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    Buscando CEP...
                                  </span>
                                )}
                                {field.key === 'cep' && !lookingUpCep && cepStatus === 'found' && (
                                  <span className="text-[11px] font-medium text-emerald-600">
                                    Endereço preenchido
                                  </span>
                                )}
                                {field.key === 'cep' && !lookingUpCep && cepStatus === 'not_found' && (
                                  <span className="text-[11px] font-medium text-amber-600">
                                    CEP não encontrado — informe manualmente
                                  </span>
                                )}
                                {(field.key === 'wifiSenha' || field.minLength) && (
                                  <span
                                    className={`text-[11px] font-medium ${
                                      String(values[field.key] || '').trim().length >=
                                      (field.minLength ?? 8)
                                        ? 'text-emerald-600'
                                        : String(values[field.key] || '').trim().length > 0
                                        ? 'text-amber-600'
                                        : 'text-[#86868B]'
                                    }`}
                                  >
                                    {String(values[field.key] || '').trim().length}/
                                    {field.minLength ?? 8}+ caracteres
                                  </span>
                                )}
                              </Label>
                              {renderFieldControl(field)}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                <div className="pt-1 space-y-2.5">
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-12 rounded-2xl bg-[#2E3192] hover:bg-[#232675] active:scale-[0.99] text-white font-semibold text-[15px] tracking-tight shadow-lg shadow-[#2E3192]/25 transition-all"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                        Enviando respostas...
                      </>
                    ) : (
                      'Enviar Respostas no WhatsApp'
                    )}
                  </Button>
                  <p className="text-center text-[11px] text-[#86868B]">
                    Seus dados são enviados com segurança diretamente para a equipe AVL Telecom.
                  </p>
                </div>
              </form>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
