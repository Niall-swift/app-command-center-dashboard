export type ChatClassificationTagId =
  | 'nosso_cliente'
  | 'nao_cliente'
  | 'pedido_instalacao'
  | 'cliente_devendo'
  | 'suporte'
  | 'financeiro'
  | 'urgente'
  | 'resolvido';

export interface ChatClassificationTag {
  id: ChatClassificationTagId;
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
  filterActiveClass: string;
  exclusiveWith?: ChatClassificationTagId[];
  group: 'status' | 'atendimento';
}

export const CHAT_CLASSIFICATION_TAGS: readonly ChatClassificationTag[] = [
  {
    id: 'nosso_cliente',
    label: 'Nosso Cliente',
    shortLabel: 'Cliente',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
    dotClass: 'bg-emerald-500',
    filterActiveClass:
      'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-500/50',
    exclusiveWith: ['nao_cliente'],
    group: 'status',
  },
  {
    id: 'nao_cliente',
    label: 'Não é Cliente',
    shortLabel: 'Não Cliente',
    badgeClass:
      'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/40',
    dotClass: 'bg-slate-500',
    filterActiveClass:
      'bg-slate-500/20 text-slate-800 dark:text-slate-200 border-slate-500/50',
    exclusiveWith: ['nosso_cliente'],
    group: 'status',
  },
  {
    id: 'pedido_instalacao',
    label: 'Pedido de Instalação',
    shortLabel: 'Instalação',
    badgeClass:
      'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40',
    dotClass: 'bg-sky-500',
    filterActiveClass:
      'bg-sky-500/20 text-sky-800 dark:text-sky-200 border-sky-500/50',
    group: 'status',
  },
  {
    id: 'cliente_devendo',
    label: 'Cliente Devendo',
    shortLabel: 'Devendo',
    badgeClass:
      'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/45',
    dotClass: 'bg-rose-500',
    filterActiveClass:
      'bg-rose-500/20 text-rose-800 dark:text-rose-200 border-rose-500/55',
    group: 'status',
  },
  {
    id: 'suporte',
    label: 'Suporte',
    shortLabel: 'Suporte',
    badgeClass:
      'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/40',
    dotClass: 'bg-violet-500',
    filterActiveClass:
      'bg-violet-500/20 text-violet-800 dark:text-violet-200 border-violet-500/50',
    group: 'atendimento',
  },
  {
    id: 'financeiro',
    label: 'Financeiro',
    shortLabel: 'Financeiro',
    badgeClass:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40',
    dotClass: 'bg-amber-500',
    filterActiveClass:
      'bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-500/50',
    group: 'atendimento',
  },
  {
    id: 'urgente',
    label: 'Urgente',
    shortLabel: 'Urgente',
    badgeClass:
      'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/45',
    dotClass: 'bg-fuchsia-500',
    filterActiveClass:
      'bg-fuchsia-500/20 text-fuchsia-800 dark:text-fuchsia-200 border-fuchsia-500/55',
    group: 'atendimento',
  },
  {
    id: 'resolvido',
    label: 'Resolvido',
    shortLabel: 'Resolvido',
    badgeClass:
      'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/40',
    dotClass: 'bg-teal-500',
    filterActiveClass:
      'bg-teal-500/20 text-teal-800 dark:text-teal-200 border-teal-500/50',
    group: 'atendimento',
  },
] as const;

const TAG_MAP = new Map<string, ChatClassificationTag>(
  CHAT_CLASSIFICATION_TAGS.map((tag) => [tag.id, tag])
);

const LEGACY_TAG_ALIAS: Record<string, ChatClassificationTagId> = {
  vendas: 'pedido_instalacao',
};

export function getChatTagMeta(tagId: string): ChatClassificationTag | undefined {
  const normalized = LEGACY_TAG_ALIAS[tagId] ?? tagId;
  return TAG_MAP.get(normalized);
}

export function normalizeChatTags(tags?: string[] | null): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const id = LEGACY_TAG_ALIAS[raw] ?? raw;
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}
