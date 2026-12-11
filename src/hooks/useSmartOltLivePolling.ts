import { useEffect, useRef } from 'react';
import {
  SMARTOLT_AUTO_REFRESH_MS,
  smartOltService,
} from '@/services/smartolt/smartOltService';
import type { SmartOltOnu } from '@/types/smartOlt';

interface UseSmartOltLivePollingOptions {
  onuExternalId?: string | null;
  enabled: boolean;
  intervalMs?: number;
  immediate?: boolean;
  onRefreshingChange?: (refreshing: boolean) => void;
  onLiveOnu: (liveOnu: SmartOltOnu) => void;
}

/**
 * Atualiza a telemetria SmartOLT (status e sinal RX) em intervalo fixo (padrão 10s),
 * pausando automaticamente em abas ocultas e evitando requisições concorrentes.
 */
export function useSmartOltLivePolling({
  onuExternalId,
  enabled,
  intervalMs = SMARTOLT_AUTO_REFRESH_MS,
  immediate = true,
  onRefreshingChange,
  onLiveOnu,
}: UseSmartOltLivePollingOptions): void {
  const onLiveOnuRef = useRef(onLiveOnu);
  onLiveOnuRef.current = onLiveOnu;
  const onRefreshingChangeRef = useRef(onRefreshingChange);
  onRefreshingChangeRef.current = onRefreshingChange;

  const inFlightRef = useRef(false);
  const lastFetchedAtRef = useRef(0);

  useEffect(() => {
    lastFetchedAtRef.current = 0;
  }, [onuExternalId]);

  useEffect(() => {
    const cleanId = String(onuExternalId || '').trim();
    if (!enabled || !cleanId) return;

    let cancelled = false;

    const runLiveFetch = async () => {
      if (cancelled || inFlightRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;

      inFlightRef.current = true;
      onRefreshingChangeRef.current?.(true);
      try {
        const liveOnu = await smartOltService.getOnuLive(cleanId);
        if (!cancelled && liveOnu) {
          lastFetchedAtRef.current = Date.now();
          onLiveOnuRef.current(liveOnu);
        }
      } finally {
        inFlightRef.current = false;
        if (!cancelled) {
          onRefreshingChangeRef.current?.(false);
        }
      }
    };

    if (immediate) {
      void runLiveFetch();
    }

    const intervalId = window.setInterval(() => {
      void runLiveFetch();
    }, intervalMs);

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined' || document.hidden) return;
      if (Date.now() - lastFetchedAtRef.current >= intervalMs) {
        void runLiveFetch();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      onRefreshingChangeRef.current?.(false);
    };
  }, [onuExternalId, enabled, intervalMs, immediate]);
}
