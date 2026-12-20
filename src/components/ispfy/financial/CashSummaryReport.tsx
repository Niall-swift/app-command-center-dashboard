import React, { useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  ArrowUpRight,
  CalendarDays,
  Download,
  Search,
  X,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { SpotlightCard } from '@/components/ui/aceternity';
import type { ISPFYCashMovementData } from '@/types/ispfy';
import { formatMoney, getLocalTodayIso } from './financialFormatters';

export type ExtratoScopeFilter = 'all' | 'today' | 'inflow' | 'outflow';

interface CashSummaryReportProps {
  movements: ISPFYCashMovementData[];
  loading: boolean;
  selectedCaixaId: string;
  onRefresh: () => void;
  periodDays?: number;
  privacyMode?: boolean;
  scope?: ExtratoScopeFilter;
  onScopeChange?: (scope: ExtratoScopeFilter) => void;
  selectedDateFilter?: string | null;
  onClearDateFilter?: () => void;
  onOpenClient?: (clienteId: string) => void;
}

function formatMovementDate(raw?: string): string {
  if (!raw) return '—';
  const [datePart, timePart] = String(raw).trim().split(' ');
  const parts = datePart.split('-');
  if (parts.length !== 3) return raw;
  const brDate = `${parts[2]}/${parts[1]}/${parts[0]}`;
  return timePart && timePart !== '00:00:00' ? `${brDate} ${timePart.slice(0, 5)}` : brDate;
}

function matchesDdMmDate(rawData?: string, ddMm?: string | null): boolean {
  if (!ddMm || !rawData) return true;
  const datePart = String(rawData).trim().split(' ')[0];
  const parts = datePart.split('-');
  if (parts.length !== 3) return false;
  return `${parts[2]}/${parts[1]}` === ddMm;
}

export const CashSummaryReport: React.FC<CashSummaryReportProps> = ({
  movements,
  loading,
  periodDays = 30,
  privacyMode = false,
  scope: controlledScope,
  onScopeChange,
  selectedDateFilter = null,
  onClearDateFilter,
  onOpenClient,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [internalScope, setInternalScope] = useState<ExtratoScopeFilter>('all');
  const [visibleLimit, setVisibleLimit] = useState(100);

  const activeScope = controlledScope ?? internalScope;
  const setActiveScope = (next: ExtratoScopeFilter) => {
    setInternalScope(next);
    onScopeChange?.(next);
    setVisibleLimit(100);
  };

  const todayIso = getLocalTodayIso();
  const hasOutflow = useMemo(() => movements.some((m) => m.tipo === 'S'), [movements]);
  const todayCount = useMemo(
    () => movements.filter((m) => String(m.data || '').startsWith(todayIso)).length,
    [movements, todayIso]
  );

  const filteredMovements = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return movements.filter((m) => {
      if (selectedDateFilter && !matchesDdMmDate(m.data, selectedDateFilter)) return false;
      if (activeScope === 'today' && !String(m.data || '').startsWith(todayIso)) return false;
      if (activeScope === 'inflow' && m.tipo !== 'E') return false;
      if (activeScope === 'outflow' && m.tipo !== 'S') return false;
      if (!q) return true;
      return (
        String(m.historico || '').toLowerCase().includes(q) ||
        String(m.documento || '').toLowerCase().includes(q) ||
        String(m.data || '').toLowerCase().includes(q) ||
        String(m.valor || '').includes(q)
      );
    });
  }, [movements, searchTerm, activeScope, todayIso, selectedDateFilter]);

  const totalVisible = useMemo(
    () =>
      filteredMovements.reduce(
        (sum, m) =>
          sum +
          (m.tipo === 'S' ? -1 : 1) * (parseFloat(String(m.valor || '0')) || 0),
        0
      ),
    [filteredMovements]
  );

  const visibleRows = filteredMovements.slice(0, visibleLimit);
  const remainingCount = Math.max(0, filteredMovements.length - visibleRows.length);

  const handleExportCsv = () => {
    const header = ['Data', 'Historico', 'Carteira/Doc', 'Tipo', 'Valor'];
    const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredMovements.map((m) => [
      formatMovementDate(m.data),
      m.historico || '',
      m.documento || '',
      m.tipo === 'E' ? 'Entrada' : 'Saida',
      String(m.valor || '0').replace('.', ','),
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(escapeCell).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `extrato-caixa-ispfy-${periodDays}d-${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && movements.length === 0) {
    return (
      <SpotlightCard id="extrato-caixa" tone="emerald" className="p-5 space-y-4">
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-[360px] w-full rounded-xl" />
      </SpotlightCard>
    );
  }

  return (
    <SpotlightCard id="extrato-caixa" tone="emerald" showTopBeam className="p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-foreground">
            Extrato de Recebimentos do Caixa (Últimos {periodDays} dias)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {filteredMovements.length} lançamento(s) • Subtotal:{' '}
            <strong className="text-emerald-600 dark:text-emerald-400">
              {formatMoney(totalVisible, privacyMode)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-60">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Buscar fatura, operador, doc..."
              className="pl-9 pr-8 h-9 text-xs rounded-xl"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                title="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={filteredMovements.length === 0}
            onClick={handleExportCsv}
            className="h-9 rounded-xl gap-1.5 text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </Button>
        </div>
      </div>

      {/* Filtros Rápidos + Chip de Dia Selecionado no Gráfico */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', label: `Todos (${movements.length})` },
            { id: 'today', label: `Hoje (${todayCount})` },
            ...(hasOutflow
              ? [
                  { id: 'inflow' as const, label: 'Entradas' },
                  { id: 'outflow' as const, label: 'Saídas' },
                ]
              : []),
          ] satisfies Array<{ id: ExtratoScopeFilter; label: string }>
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setActiveScope(pill.id)}
            className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
              activeScope === pill.id
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                : 'bg-background/60 text-muted-foreground border-border/70 hover:text-foreground'
            }`}
          >
            {pill.label}
          </button>
        ))}

        {selectedDateFilter && onClearDateFilter && (
          <button
            type="button"
            onClick={onClearDateFilter}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/15 text-primary border border-primary/35 hover:bg-primary/20 transition-colors"
          >
            <CalendarDays className="w-3 h-3" />
            Dia {selectedDateFilter}
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="overflow-x-auto max-h-[460px] overflow-y-auto rounded-xl border border-border/70">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 bg-muted/85 backdrop-blur-md border-b border-border/70 text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3.5 py-2.5">Data / Hora</th>
              <th className="px-3.5 py-2.5">Histórico / Operador</th>
              <th className="px-3.5 py-2.5">Tipo</th>
              <th className="px-3.5 py-2.5 text-right">Valor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {visibleRows.length > 0 ? (
              visibleRows.map((m) => (
                <tr key={m.id} className="hover:bg-muted/40 transition-colors">
                  <td className="px-3.5 py-3 text-muted-foreground font-mono whitespace-nowrap">
                    {formatMovementDate(m.data)}
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-semibold text-foreground line-clamp-2">
                        {m.historico}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground font-mono">
                        <span>Doc / Carteira: {m.documento || '—'}</span>
                        {m.id_cliente && onOpenClient && (
                          <button
                            type="button"
                            onClick={() => onOpenClient(String(m.id_cliente))}
                            className="inline-flex items-center gap-0.5 text-primary hover:underline font-sans font-semibold"
                          >
                            Ver cliente #{m.id_cliente}
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3.5 py-3">
                    {m.tipo === 'E' ? (
                      <Badge className="bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 gap-1 text-[10px]">
                        <ArrowUpCircle className="w-3 h-3" /> Entrada
                      </Badge>
                    ) : (
                      <Badge className="bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25 gap-1 text-[10px]">
                        <ArrowDownCircle className="w-3 h-3" /> Saída
                      </Badge>
                    )}
                  </td>
                  <td
                    className={`px-3.5 py-3 text-right font-black tabular-nums whitespace-nowrap ${
                      m.tipo === 'E'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {m.tipo === 'E' ? '+' : '-'}{' '}
                    {formatMoney(parseFloat(String(m.valor || '0')) || 0, privacyMode)}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground italic">
                  Nenhum recebimento encontrado para o filtro selecionado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {remainingCount > 0 && (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setVisibleLimit((prev) => prev + 100)}
            className="rounded-xl text-xs"
          >
            Mostrar mais lançamentos ({remainingCount} restante{remainingCount > 1 ? 's' : ''})
          </Button>
        </div>
      )}
    </SpotlightCard>
  );
};
