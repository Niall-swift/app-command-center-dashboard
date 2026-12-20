/**
 * Mapa centralizado de importações lazy por rota para pré-carregamento (prefetch)
 * no hover/foco da Sidebar, Busca Global (Ctrl+K) e aquecimento ocioso pós-login.
 */
const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {
  '/': () => import('@/pages/Dashboard'),
  '/chat': () => import('@/pages/Chat'),
  '/requests': () => import('@/pages/Requests'),
  '/analytics': () => import('@/pages/Analytics'),
  '/bots': () => import('@/pages/Bots'),
  '/settings': () => import('@/pages/Settings'),
  '/raffle': () => import('@/pages/Raffle'),
  '/paid-raffles': () => import('@/pages/PaidRaffles'),
  '/movies': () => import('@/pages/Movies'),
  '/series': () => import('@/pages/Series'),
  '/avlplay-analytics': () => import('@/pages/AVLPlayAnalytics'),
  '/technical-support': () => import('@/pages/TechnicalSupport'),
  '/network-map': () => import('@/pages/NetworkMap'),
  '/ispfy/consulta': () => import('@/pages/ISPFYConsulta'),
  '/ispfy/explorer': () => import('@/pages/ISPFYConsulta'),
  '/ispfy/web': () => import('@/components/ispfy/IspfyWebViewKeepAlive'),
  '/ispfy/auditoria': () => import('@/pages/ISPFYAuditoria'),
  '/ispfy/regiao': () => import('@/pages/ISPFYClientesRegiao'),
  '/ispfy/inteligencia': () => import('@/pages/ISPFYInteligencia'),
  '/ispfy/financeiro': () => import('@/pages/ISPFYFinanceiro'),
  '/ispfy/tickets': () => import('@/pages/ISPFYTickets'),
  '/ispfy/dici': () => import('@/pages/ISPFYDici'),
  '/ispfy/exportar-ativos': () => import('@/pages/ISPFYActiveClientsExport'),
  '/ispfy/vencimentos': () => import('@/pages/ISPFYVencimentos'),
  '/ispfy/nova-os': () => import('@/pages/ISPFYNovaOS'),
  '/ispfy/carencia': () => import('@/pages/ISPFYCarencia'),
  '/notifications': () => import('@/pages/Notifications'),
  '/whatsapp/bulk': () => import('@/pages/WhatsAppBulkSender'),
  '/rewards-management': () => import('@/pages/RewardsManagement'),
  '/redemption-orders': () => import('@/pages/RedemptionOrders'),
};

const prefetchedRoutes = new Set<string>();
const loadedRoutes = new Set<string>();

function resolveLoaderKey(url: string): string {
  const basePath = url.split('?')[0];
  return basePath.startsWith('/ispfy/cliente/') ? '/ispfy/cliente' : basePath;
}

export function isRoutePrefetched(url: string): boolean {
  return loadedRoutes.has(resolveLoaderKey(url));
}

export function prefetchRoute(url: string): Promise<void> {
  const loaderKey = resolveLoaderKey(url);
  if (prefetchedRoutes.has(loaderKey)) return Promise.resolve();

  const loader =
    loaderKey === '/ispfy/cliente'
      ? () => import('@/pages/ISPFYClientDetails')
      : ROUTE_LOADERS[loaderKey];

  if (!loader) return Promise.resolve();

  prefetchedRoutes.add(loaderKey);
  return loader()
    .then(() => {
      loadedRoutes.add(loaderKey);
    })
    .catch(() => {
      prefetchedRoutes.delete(loaderKey);
    });
}

// Mantém apenas as 2 rotas centrais no aquecimento ocioso; demais telas fazem prefetch instantâneo no hover/foco do menu.
const PRIORITY_ROUTES = [
  '/',
  '/chat',
];

let warmedUpOnce = false;

/**
 * Pré-carrega discretamente apenas as telas principais quando a aba está ociosa,
 * evitando competir com a pintura inicial e com rotas pesadas (Recharts/PDF/Massa).
 */
export function warmupPriorityRoutes(canAccessRoute: (url: string) => boolean): () => void {
  if (warmedUpOnce) return () => undefined;

  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (
    nav.connection?.saveData ||
    nav.connection?.effectiveType === '2g' ||
    nav.connection?.effectiveType === 'slow-2g'
  ) {
    return () => undefined;
  }

  warmedUpOnce = true;
  const targets = PRIORITY_ROUTES.filter((url) => canAccessRoute(url));
  const timers: number[] = [];

  const scheduleIdle = (fn: () => void, delayMs: number) => {
    const t = window.setTimeout(() => {
      const w = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (typeof w.requestIdleCallback === 'function') {
        w.requestIdleCallback(fn, { timeout: 3500 });
      } else {
        fn();
      }
    }, delayMs);
    timers.push(t);
  };

  targets.forEach((url, index) => {
    scheduleIdle(() => {
      void prefetchRoute(url);
    }, 3200 + index * 1200);
  });

  return () => {
    timers.forEach((t) => window.clearTimeout(t));
  };
}
