import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { Radio, AlertCircle, CheckCircle2 } from '@/components/icons';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { db } from '@/config/firebase';

interface PresenceDebugEvent {
  atMs?: number;
  status?: string;
  rawPhone?: string;
  chatLid?: string | null;
  matchedChatId?: string | null;
  matchMethod?: string;
  nameHint?: string | null;
}

interface PresenceDebugSnapshot {
  lastReceivedAtMs?: number;
  lastStatus?: string;
  lastRawPhone?: string;
  lastChatLid?: string | null;
  lastMatchedChatId?: string | null;
  lastMatchMethod?: string;
  lastNameHint?: string | null;
  recentEvents?: PresenceDebugEvent[];
}

function formatDebugTime(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  try {
    return new Date(ms).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function ZapiPresenceDebugCard() {
  const [data, setData] = useState<PresenceDebugSnapshot | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const ref = doc(db, 'settings', 'zapi_presence_debug');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        setErrorMsg(null);
        setData(snap.exists() ? (snap.data() as PresenceDebugSnapshot) : null);
      },
      (err) => {
        setErrorMsg(err?.message || 'Erro ao ler telemetria Z-API');
      }
    );
    return () => unsub();
  }, []);

  const recent = Array.isArray(data?.recentEvents) ? data.recentEvents : [];

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-600" />
            Telemetria Z-API (Digitando / Presença)
          </span>
          {data?.lastStatus && (
            <Badge variant="outline" className="text-[11px] font-mono">
              {data.lastStatus}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {errorMsg ? (
          <div className="flex items-center gap-2 text-red-600">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : !data ? (
          <p className="text-muted-foreground leading-relaxed">
            Nenhum evento <code className="font-mono">PresenceChatCallback</code> recebido ainda após esta atualização.
            Se você digitar em um aparelho e nada aparecer aqui, a Z-API / privacidade do WhatsApp não emitiu evento.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border bg-muted/30 p-2.5">
              <div>
                <span className="text-muted-foreground">Último horário:</span>{' '}
                <strong>{formatDebugTime(data.lastReceivedAtMs)}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Match:</span>{' '}
                <strong className={data.lastMatchedChatId ? 'text-emerald-600' : 'text-amber-600'}>
                  {data.lastMatchMethod || '—'}
                </strong>
              </div>
              <div className="col-span-2 truncate">
                <span className="text-muted-foreground">Origem Z-API:</span>{' '}
                <code className="font-mono">{data.lastRawPhone || '—'}</code>
                {data.lastChatLid ? (
                  <span className="text-muted-foreground"> · LID {data.lastChatLid}</span>
                ) : null}
              </div>
              <div className="col-span-2 flex items-center gap-1.5 truncate">
                {data.lastMatchedChatId ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                )}
                <span className="text-muted-foreground">Chat vinculado:</span>{' '}
                <code className="font-mono">{data.lastMatchedChatId || 'não encontrado'}</code>
              </div>
            </div>

            {recent.length > 0 && (
              <div className="space-y-1">
                <p className="font-medium text-muted-foreground">Últimos eventos recebidos:</p>
                <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                  {recent.map((ev, idx) => (
                    <div
                      key={`${ev.atMs || idx}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded bg-muted/40 px-2 py-1 font-mono text-[11px]"
                    >
                      <span className="truncate">
                        {formatDebugTime(ev.atMs)} · {ev.status} · {ev.rawPhone || '—'}
                      </span>
                      <span
                        className={
                          ev.matchedChatId ? 'text-emerald-600 shrink-0' : 'text-amber-600 shrink-0'
                        }
                      >
                        {ev.matchedChatId ? `→ ${ev.matchedChatId}` : 'unmatched'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
