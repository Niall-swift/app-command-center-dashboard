import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle,
  Clock,
  ExternalLink,
  PlayCircle,
  RotateCcw,
  Search,
  Send,
  X,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SpotlightCard } from '@/components/ui/aceternity';
import { formatDate } from '@/services/whapi/messageTemplates';
import { BRL_BULK, type BlockedContractEntry } from './bulkDataUtils';

interface BulkBlockedPanelProps {
  entries: BlockedContractEntry[];
  sentMap: Record<string, number>;
  isBlocked24h: (contractId?: string) => boolean;
  onClear24hLock: (contractId?: string) => void;
  resolvingId: string | null;
  isSendingBlockedBulk: boolean;
  onResolveSingle: (entry: BlockedContractEntry) => void;
  onSendAllPending: (pendingEntries: BlockedContractEntry[]) => void;
}

type BlockedFilter = 'all' | 'pending' | 'notified';

export const BulkBlockedPanel: React.FC<BulkBlockedPanelProps> = ({
  entries,
  isBlocked24h,
  onClear24hLock,
  resolvingId,
  isSendingBlockedBulk,
  onResolveSingle,
  onSendAllPending,
}) => {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<BlockedFilter>('all');

  const pendingEntries = useMemo(
    () => entries.filter((e) => e.recipient && !isBlocked24h(e.contract.id)),
    [entries, isBlocked24h]
  );

  const notifiedCount = useMemo(
    () => entries.filter((e) => isBlocked24h(e.contract.id)).length,
    [entries, isBlocked24h]
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      const blocked = isBlocked24h(e.contract.id);
      if (filter === 'pending' && (blocked || !e.recipient)) return false;
      if (filter === 'notified' && !blocked) return false;
      if (!q) return true;
      return (
        e.nomeCliente.toLowerCase().includes(q) ||
        e.primaryPhone.includes(q) ||
        String(e.contract.id || '').includes(q)
      );
    });
  }, [entries, filter, search, isBlocked24h]);

  return (
    <SpotlightCard tone="rose" showTopBeam className="p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-rose-500" />
            Clientes Bloqueados / Cancelamento Automático ({entries.length})
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Contratos com status <strong>CA</strong> resolvidos via cliente e contrato no ISPFY.
            Proteção automática de 24h entre notificações.
          </p>
        </div>

        <Button
          onClick={() => onSendAllPending(pendingEntries)}
          disabled={isSendingBlockedBulk || pendingEntries.length === 0}
          className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl gap-2 shrink-0"
        >
          {isSendingBlockedBulk ? (
            <>
              <Clock className="w-4 h-4 animate-spin" />
              Processando lote...
            </>
          ) : (
            <>
              <PlayCircle className="w-4 h-4" />
              Notificar Pendentes ({pendingEntries.length})
            </>
          )}
        </Button>
      </div>

      {/* Barra de busca e filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar bloqueado, contrato, fone..."
            className="pl-8 pr-8 h-9 text-xs rounded-xl"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Todos (${entries.length})` },
              { id: 'pending', label: `Prontos p/ envio (${pendingEntries.length})` },
              { id: 'notified', label: `Já notificados 24h (${notifiedCount})` },
            ] satisfies Array<{ id: BlockedFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                filter === tab.id
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35'
                  : 'bg-background/60 text-muted-foreground border-border/70 hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-border/70 bg-muted/20 p-8 text-center text-xs text-muted-foreground">
          {entries.length === 0
            ? 'Nenhum contrato bloqueado (CA) localizado no momento.'
            : 'Nenhum contrato bloqueado corresponde aos filtros atuais.'}
        </div>
      ) : (
        <div className="max-h-[460px] overflow-y-auto pr-1 space-y-2.5">
          {filteredEntries.map((entry) => {
            const { contract } = entry;
            const locked24h = isBlocked24h(contract.id);
            const isResolving = resolvingId === contract.id;
            const cid = String(contract.id_cliente || '');

            return (
              <div
                key={String(contract.id || cid)}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-border/80 bg-background/70 dark:bg-white/[0.02] hover:border-rose-500/35 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => cid && navigate(`/ispfy/cliente/${cid}`)}
                      className="font-bold text-sm text-foreground hover:text-primary inline-flex items-center gap-1 text-left"
                    >
                      <span className="truncate max-w-[260px]">{entry.nomeCliente}</span>
                      {cid && <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />}
                    </button>
                    <Badge variant="outline" className="text-[10px]">
                      Contrato #{contract.id}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="text-[10px] bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30"
                    >
                      {contract.status_internet || 'CA'}
                    </Badge>
                    {locked24h && (
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                      >
                        Notificado &lt;24h
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{entry.primaryPhone || 'Sem telefone WhatsApp'}</span>
                    {entry.faturasAtrasadas.length > 0 ? (
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                        {entry.faturasAtrasadas.length} fatura
                        {entry.faturasAtrasadas.length > 1 ? 's' : ''} vencida(s) •{' '}
                        {BRL_BULK.format(entry.totalValor)} (desde{' '}
                        {formatDate(entry.oldestDueDate)})
                      </span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400">
                        Sem fatura em aberto vencida vinculada
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {locked24h && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                      onClick={() => onClear24hLock(contract.id)}
                      title="Liberar trava de 24h para permitir novo envio"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Liberar
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant={locked24h ? 'outline' : 'default'}
                    disabled={
                      isResolving || locked24h || !entry.primaryPhone || isSendingBlockedBulk
                    }
                    onClick={() => onResolveSingle(entry)}
                    className={
                      locked24h
                        ? 'h-8 rounded-lg text-xs opacity-60'
                        : 'h-8 rounded-lg text-xs bg-rose-600 hover:bg-rose-700 text-white gap-1.5'
                    }
                  >
                    {isResolving ? (
                      <Clock className="w-3.5 h-3.5 animate-spin" />
                    ) : locked24h ? (
                      <CheckCircle className="w-3.5 h-3.5" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    {locked24h ? 'Enviado' : 'Cobrar Desbloqueio'}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SpotlightCard>
  );
};
