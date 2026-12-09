import type { ChatFormSubmissionMeta, Message } from '@/types/dashboard';
import type { NewClientISPFYSeed } from '@/components/ispfy/explorer/NewClientISPFYDialog';

export function isFormSubmissionMessage(message: Pick<Message, 'messageType' | 'formSubmission' | 'content'>): boolean {
  if (message.messageType === 'form_submission' || Boolean(message.formSubmission)) {
    return true;
  }
  const text = String(message.content || '').trim();
  return /^✅\s*\*?Formulário Preenchido:/i.test(text);
}

export function extractFormSeedFromAnswers(
  answers?: Record<string, string> | null,
  fallback?: { nome?: string; telefone?: string }
): NewClientISPFYSeed {
  const a = answers || {};
  const cityRaw = String(a.cidade || '').trim();
  const ufMatch = cityRaw.match(/[-/]\s*([A-Za-z]{2})$/);

  return {
    nome: a.nome || fallback?.nome || '',
    cpfCnpj: a.cpfCnpj || a.cpf || '',
    telefone: a.telefone || fallback?.telefone || '',
    email: a.email || '',
    cep: a.cep || '',
    rua: a.rua || a.endereco || '',
    numero: a.numero || '',
    bairro: a.bairro || '',
    cidade: cityRaw,
    uf: ufMatch?.[1]?.toUpperCase() || '',
    referencia: a.referencia || '',
    complemento: a.complemento || a.referencia || '',
    plano: a.plano || '',
    vencimento: a.vencimento || '',
    wifiNome: a.wifiNome || '',
    wifiSenha: a.wifiSenha || '',
    melhorHorario: a.melhorHorario || '',
    observacao: a.observacoes || a.problema || '',
  };
}

const LABEL_TO_FIELD_KEY: Array<[RegExp, keyof NewClientISPFYSeed]> = [
  [/^nome completo/i, 'nome'],
  [/^cpf\s*(?:ou|\/)?\s*cnpj/i, 'cpfCnpj'],
  [/^(?:whatsapp|telefone)/i, 'telefone'],
  [/^e-?mail/i, 'email'],
  [/^cep/i, 'cep'],
  [/^rua|logradouro/i, 'rua'],
  [/^n[uú]mero/i, 'numero'],
  [/^bairro/i, 'bairro'],
  [/^cidade/i, 'cidade'],
  [/^ponto de refer[eê]ncia|refer[eê]ncia/i, 'referencia'],
  [/^plano de interesse/i, 'plano'],
  [/^vencimento/i, 'vencimento'],
  [/^nome da rede wi-?fi/i, 'wifiNome'],
  [/^senha do wi-?fi/i, 'wifiSenha'],
  [/^melhor hor[aá]rio/i, 'melhorHorario'],
  [/^observa[cç][õo]es|descri[cç][ãa]o do problema/i, 'observacao'],
];

export function extractFormSeedFromMessage(
  message: Pick<Message, 'formSubmission' | 'content'>,
  fallback?: { nome?: string; telefone?: string }
): NewClientISPFYSeed {
  if (message.formSubmission?.answers) {
    return extractFormSeedFromAnswers(message.formSubmission.answers, fallback);
  }

  const parsed: NewClientISPFYSeed = {
    nome: fallback?.nome || '',
    telefone: fallback?.telefone || '',
  };

  const lines = String(message.content || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const cleanLine = rawLine.trim();
    const match = cleanLine.match(/^\*?([^:*]+):\*?\s*(.+)$/);
    if (!match) continue;
    const rawLabel = match[1].trim();
    const rawValue = match[2].trim();
    if (!rawValue) continue;
    for (const [pattern, targetKey] of LABEL_TO_FIELD_KEY) {
      if (pattern.test(rawLabel)) {
        parsed[targetKey] = rawValue;
        break;
      }
    }
  }

  if (parsed.cidade) {
    const ufMatch = parsed.cidade.match(/[-/]\s*([A-Za-z]{2})$/);
    if (ufMatch?.[1]) parsed.uf = ufMatch[1].toUpperCase();
  }
  if (parsed.referencia && !parsed.complemento) {
    parsed.complemento = parsed.referencia;
  }

  return parsed;
}

export function extractFormSeedFromSubmissionMeta(
  meta?: ChatFormSubmissionMeta | null,
  fallback?: { nome?: string; telefone?: string }
): NewClientISPFYSeed {
  return extractFormSeedFromAnswers(meta?.answers, fallback);
}
