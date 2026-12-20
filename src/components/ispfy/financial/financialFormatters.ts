export const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function formatMoney(value: number, privacyMode = false): string {
  if (privacyMode) return 'R$ •••••';
  return BRL.format(Number.isFinite(value) ? value : 0);
}

export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatBrDate(iso?: string, fallback = 'Verificar fatura'): string {
  if (!iso) return fallback;
  const clean = String(iso).split(' ')[0];
  const parts = clean.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
