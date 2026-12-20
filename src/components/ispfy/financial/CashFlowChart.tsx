import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { X } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { SpotlightCard } from '@/components/ui/aceternity';
import { formatMoney } from './financialFormatters';

interface DailyPoint {
  date: string;
  inflow: number;
  outflow: number;
}

interface CashFlowChartProps {
  data: DailyPoint[];
  loading: boolean;
  periodDays?: number;
  privacyMode?: boolean;
  selectedDateFilter?: string | null;
  onSelectDate?: (dateDdMm: string | null) => void;
}

type ChartMode = 'daily' | 'cumulative';

export const CashFlowChart: React.FC<CashFlowChartProps> = ({
  data,
  loading,
  periodDays = 30,
  privacyMode = false,
  selectedDateFilter = null,
  onSelectDate,
}) => {
  const [chartMode, setChartMode] = useState<ChartMode>('daily');

  const hasOutflow = useMemo(() => data.some((d) => d.outflow > 0), [data]);
  const totalInflow = useMemo(() => data.reduce((acc, d) => acc + d.inflow, 0), [data]);
  const daysCount = Math.max(data.length, 1);
  const dailyAverage = totalInflow / daysCount;

  const peakPoint = useMemo(
    () =>
      data.reduce(
        (best, cur) => (cur.inflow > best.inflow ? cur : best),
        data[0] || { date: '—', inflow: 0, outflow: 0 }
      ),
    [data]
  );

  const chartData = useMemo(() => {
    if (chartMode === 'daily') return data;
    let runningIn = 0;
    let runningOut = 0;
    return data.map((d) => {
      runningIn += d.inflow;
      runningOut += d.outflow;
      return {
        date: d.date,
        inflow: Number(runningIn.toFixed(2)),
        outflow: Number(runningOut.toFixed(2)),
      };
    });
  }, [data, chartMode]);

  if (loading && data.length === 0) {
    return (
      <SpotlightCard tone="emerald" className="p-5 space-y-3">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-[310px] w-full rounded-xl" />
      </SpotlightCard>
    );
  }

  return (
    <SpotlightCard tone="emerald" showTopBeam className="p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-foreground">
              {chartMode === 'cumulative'
                ? `Receita Acumulada (${periodDays} dias)`
                : hasOutflow
                  ? `Fluxo de Caixa (${periodDays} dias)`
                  : `Recebimentos Diários no Caixa (${periodDays} dias)`}
            </h3>
            {selectedDateFilter && onSelectDate && (
              <button
                type="button"
                onClick={() => onSelectDate(null)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition-colors"
              >
                Dia {selectedDateFilter}
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Total compensado:{' '}
            <strong className="text-emerald-600 dark:text-emerald-400">
              {formatMoney(totalInflow, privacyMode)}
            </strong>
            {onSelectDate && (
              <span className="hidden sm:inline text-muted-foreground/80">
                {' '}
                • Clique em um dia no gráfico para filtrar o extrato
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="text-[11px] bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25 tabular-nums"
          >
            Média/dia: {formatMoney(dailyAverage, privacyMode)}
          </Badge>
          {peakPoint.inflow > 0 && (
            <Badge
              variant="outline"
              className="text-[11px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 tabular-nums"
            >
              Pico ({peakPoint.date}): {formatMoney(peakPoint.inflow, privacyMode)}
            </Badge>
          )}
          <div className="inline-flex items-center p-0.5 rounded-lg border border-border/70 bg-background/70">
            <button
              type="button"
              onClick={() => setChartMode('daily')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                chartMode === 'daily'
                  ? 'bg-emerald-600 text-white'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Diário
            </button>
            <button
              type="button"
              onClick={() => setChartMode('cumulative')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                chartMode === 'cumulative'
                  ? 'bg-emerald-600 text-white'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Acumulado
            </button>
          </div>
        </div>
      </div>

      <div className="h-[300px] w-full pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={chartData}
            margin={{ top: 10, right: 20, left: 0, bottom: 0 }}
            onClick={(state) => {
              const clickedLabel = state?.activeLabel ? String(state.activeLabel) : null;
              if (clickedLabel && onSelectDate) {
                onSelectDate(selectedDateFilter === clickedLabel ? null : clickedLabel);
              }
            }}
          >
            <defs>
              <linearGradient id="colorInflow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="colorOutflow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#EF4444" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
            <XAxis
              dataKey="date"
              minTickGap={22}
              interval="preserveStartEnd"
              tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
              tickFormatter={(value) =>
                privacyMode
                  ? 'R$ ••'
                  : `R$ ${value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value}`
              }
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              formatter={(value: number) => [formatMoney(value, privacyMode), '']}
              contentStyle={{
                borderRadius: '12px',
                border: '1px solid hsl(var(--border))',
                backgroundColor: 'hsl(var(--card))',
                color: 'hsl(var(--card-foreground))',
              }}
            />
            <Legend verticalAlign="top" align="right" height={32} />
            {chartMode === 'daily' && dailyAverage > 0 && (
              <ReferenceLine
                y={dailyAverage}
                stroke="#3B82F6"
                strokeDasharray="4 4"
                strokeOpacity={0.7}
              />
            )}
            <Area
              type="monotone"
              dataKey="inflow"
              name={chartMode === 'cumulative' ? 'Acumulado (Recebido)' : 'Entradas (Recebido)'}
              stroke="#10B981"
              fillOpacity={1}
              fill="url(#colorInflow)"
              strokeWidth={2.5}
              activeDot={{ r: 5, className: 'cursor-pointer' }}
            />
            {hasOutflow && (
              <Area
                type="monotone"
                dataKey="outflow"
                name="Saídas"
                stroke="#EF4444"
                fillOpacity={1}
                fill="url(#colorOutflow)"
                strokeWidth={2.5}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </SpotlightCard>
  );
};
