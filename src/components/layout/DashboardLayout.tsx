
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from './AppSidebar';
import { UserMenu } from '../auth/UserMenu';
import { useTheme } from 'next-themes';
import {
  Sun,
  Moon,
  Search,
  ChevronRight,
  MonitorDown,
  Palette,
  Compass,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useLocation } from 'react-router-dom';
import { GlobalNetworkAlertPill } from './GlobalNetworkAlertPill';
import { ZapiHealthPill } from './ZapiHealthPill';
import { SystemHealthPill } from './SystemHealthPill';
import { MobileBottomDock } from './MobileBottomDock';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import {
  SIDEBAR_WIDTH_VALUES,
  useUiPreferences,
  type HeaderStyleMode,
} from '@/contexts/UiPreferencesContext';
import { SIDEBAR_NAV_GROUPS } from '@/config/sidebarNav';
import type { StudioSectionId } from './PersonalizeStudioSheet';
import { useAuth } from '@/contexts/AuthContext';

const LazyChatKeepAlive = lazy(() => import('@/pages/Chat'));

const LazyIspfyWebviewKeepAliveLayer = lazy(() =>
  import('@/components/ispfy/IspfyWebViewKeepAlive').then((module) => ({
    default: module.IspfyWebviewKeepAliveLayer,
  }))
);

const loadGlobalCommandPalette = () =>
  import('./GlobalCommandPalette').then((module) => ({
    default: module.GlobalCommandPalette,
  }));

const LazyGlobalCommandPalette = lazy(loadGlobalCommandPalette);

const loadPersonalizeStudio = () =>
  import('./PersonalizeStudioSheet').then((module) => ({
    default: module.PersonalizeStudioSheet,
  }));

const LazyPersonalizeStudioSheet = lazy(loadPersonalizeStudio);

interface DashboardLayoutProps {
  children: React.ReactNode;
}

const ROUTE_INFO: Record<string, { title: string; subtitle: string; category?: string }> = {
  '/': { title: 'Dashboard de Controle', subtitle: 'Visão geral operacional e métricas em tempo real', category: 'Geral' },
  '/chat': { title: 'Chat de Atendimento', subtitle: 'Atendimento 360°, WhatsApp ao vivo, IA Copiloto e histórico', category: 'Comunicação' },
  '/whatsapp/bulk': { title: 'Envio em Massa WhatsApp', subtitle: 'Disparo de mensagens em lote, validador Z-API e comunicados', category: 'Comunicação' },
  '/notifications': { title: 'Notificações Push', subtitle: 'Envio de alertas e notificações para o aplicativo móvel', category: 'Comunicação' },
  '/requests': { title: 'Solicitações de Usuários', subtitle: 'Gerencie e aprove solicitações pendentes', category: 'Operação' },
  '/technical-support': { title: 'Suporte Técnico', subtitle: 'Chamados e diagnósticos de suporte técnico', category: 'Operação' },
  '/network-map': { title: 'Mapa da Rede', subtitle: 'Topologia geográfica, CTOs, SmartOLT e alertas de rompimento', category: 'Rede' },
  '/analytics': { title: 'Gráficos & BI', subtitle: 'Métricas analíticas e inteligência de dados', category: 'Analytics' },
  '/bots': { title: 'Central de Automações & Bot', subtitle: 'Bot WhatsApp, Josué IA, Régua PIX, Carência e Sentinela 24h', category: 'Automação' },
  '/raffle': { title: 'Sorteios PreMix', subtitle: 'Gerenciamento de sorteios gratuitos e premiados', category: 'Engajamento' },
  '/paid-raffles': { title: 'Sorteios Pagos', subtitle: 'Campanhas de bilhetes e sorteios pagos', category: 'Engajamento' },
  '/movies': { title: 'Catálogo de Filmes', subtitle: 'Gestão de filmes e acervo do AVL Play', category: 'AVL Play' },
  '/series': { title: 'Catálogo de Séries', subtitle: 'Episódios e temporadas do AVL Play', category: 'AVL Play' },
  '/avlplay-analytics': { title: 'Métricas AVL Play', subtitle: 'Audiência e usuários ativos assistindo agora', category: 'AVL Play' },
  '/rewards-management': { title: 'Gestão de Prêmios', subtitle: 'Catálogo de recompensas disponíveis no app', category: 'Fidelidade' },
  '/redemption-orders': { title: 'Pedidos de Resgate', subtitle: 'Aprovação e entrega de recompensas resgatadas', category: 'Fidelidade' },
  '/settings': { title: 'Configurações do Sistema', subtitle: 'Parâmetros de sistema e integrações externas', category: 'Sistema' },
  '/ispfy/nova-os': { title: 'Nova Ordem de Serviço', subtitle: 'Abertura rápida de chamados técnicos no ISPFY', category: 'ISPFY' },
  '/ispfy/consulta': { title: 'ISPFY Explorer 360°', subtitle: 'Central completa de clientes, contratos, faturas, PIX, PPPoE, RADIUS, SmartOLT e O.S.', category: 'ISPFY' },
  '/ispfy/explorer': { title: 'ISPFY Explorer 360°', subtitle: 'Central completa de clientes, contratos, faturas, PIX, PPPoE, RADIUS, SmartOLT e O.S.', category: 'ISPFY' },
  '/ispfy/web': { title: 'ISPFY Web', subtitle: 'Painel oficial ISPFY integrado ao AVL Control Desktop', category: 'ISPFY' },
  '/ispfy/auditoria': { title: 'Auditoria de Clientes', subtitle: 'Conferência e validação da base cadastral', category: 'ISPFY' },
  '/ispfy/regiao': { title: 'Clientes por Bairro e Rua', subtitle: 'Segmentação geográfica por bairro/rua e monitoramento de conexão', category: 'ISPFY' },
  '/ispfy/inteligencia': { title: 'Central de Inteligência & CTO', subtitle: 'Viabilidade por CTO, sinal óptico preventivo, upgrade Turbo e CSAT', category: 'ISPFY' },
  '/ispfy/financeiro': { title: 'Financeiro & Caixa', subtitle: 'Fluxo de caixa, inadimplência e contas correntes', category: 'ISPFY' },
  '/ispfy/tickets': { title: 'Chamados & Tickets', subtitle: 'Gestão de O.S., técnico a caminho e pesquisa CSAT', category: 'ISPFY' },
  '/ispfy/carencia': { title: 'Robô de Carência', subtitle: 'Liberações temporárias e avisos automáticos D-1', category: 'ISPFY' },
  '/ispfy/dici': { title: 'Relatório DICI Anatel', subtitle: 'Geração e exportação regulatória de dados', category: 'ISPFY' },
  '/ispfy/exportar-ativos': { title: 'Exportar Clientes Ativos', subtitle: 'Exportação segmentada para campanhas e cobrança', category: 'ISPFY' },
  '/ispfy/vencimentos': { title: 'Vencimentos em Massa', subtitle: 'Ajuste e controle de datas de vencimento', category: 'ISPFY' },
};

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const location = useLocation();
  const { preferences } = useUiPreferences();
  const { canAccessRoute } = useAuth();
  const [paletteMounted, setPaletteMounted] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [studioMounted, setStudioMounted] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioSection, setStudioSection] = useState<StudioSectionId>('all');
  const { canInstall, promptInstall } = usePwaInstall();

  const isChatRoute = location.pathname === '/chat';
  const canAccessChat = canAccessRoute('/chat');
  const [chatEverVisited, setChatEverVisited] = useState(() => isChatRoute && canAccessChat);

  const isIspfyWebRoute = location.pathname === '/ispfy/web';
  const canAccessIspfyWeb = canAccessRoute('/ispfy/web');
  const [ispfyWebEverVisited, setIspfyWebEverVisited] = useState(
    () => isIspfyWebRoute && canAccessIspfyWeb
  );

  useEffect(() => {
    if (isChatRoute && canAccessChat) {
      setChatEverVisited(true);
    }
  }, [isChatRoute, canAccessChat]);

  useEffect(() => {
    if (isIspfyWebRoute && canAccessIspfyWeb) {
      setIspfyWebEverVisited(true);
    }
  }, [isIspfyWebRoute, canAccessIspfyWeb]);

  const openCommandPalette = useCallback(() => {
    setPaletteMounted(true);
    setCommandOpen(true);
  }, []);

  const preloadCommandPalette = useCallback(() => {
    void loadGlobalCommandPalette();
  }, []);

  const openPersonalizeStudio = useCallback((section: StudioSectionId = 'all') => {
    setStudioSection(section);
    setStudioMounted(true);
    setStudioOpen(true);
  }, []);

  const preloadPersonalizeStudio = useCallback(() => {
    void loadPersonalizeStudio();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteMounted(true);
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const currentInfo = ROUTE_INFO[location.pathname] || {
    title: location.pathname.startsWith('/ispfy/cliente/') ? 'Ficha do Cliente ISPFY' : 'Command Center',
    subtitle: 'Painel de controle centralizado AVL Telecom',
    category: location.pathname.startsWith('/ispfy/') ? 'ISPFY' : 'AVL',
  };

  const isDark = resolvedTheme === 'dark';

  const sidebarWidthCss =
    SIDEBAR_WIDTH_VALUES[preferences.sidebarWidth] || SIDEBAR_WIDTH_VALUES.default;

  const CurrentRouteIcon = useMemo(() => {
    for (const group of SIDEBAR_NAV_GROUPS) {
      for (const item of group.items) {
        if (
          item.url === location.pathname ||
          item.matchPrefixes?.some((p) => location.pathname.startsWith(p))
        ) {
          return item.icon;
        }
      }
    }
    return Compass;
  }, [location.pathname]);

  const isCompactHeader = preferences.headerCompact || preferences.leanMode;
  const headerPaddingClass = isCompactHeader ? 'py-1.5 px-3.5 md:px-5' : 'py-2.5 px-4 md:px-6';
  const headerBtnSizeClass = isCompactHeader ? 'h-8' : 'h-9';
  const headerIconBtnClass = isCompactHeader ? 'h-8 w-8' : 'h-9 w-9';

  const headerSurfaceByStyle: Record<HeaderStyleMode, string> = {
    modern:
      'sticky top-0 z-30 shrink-0 bg-background/80 backdrop-blur-xl border-b border-border/55',
    glass:
      'sticky top-0 z-30 shrink-0 bg-white/65 dark:bg-slate-950/65 backdrop-blur-2xl border-b border-black/[0.07] dark:border-white/[0.08] shadow-[0_6px_24px_-16px_rgba(15,23,42,0.2)]',
    floating:
      'sticky top-2.5 z-30 shrink-0 mx-3 md:mx-5 mt-2.5 rounded-2xl bg-card/88 backdrop-blur-2xl border border-border/75 shadow-[0_12px_32px_-14px_rgba(15,23,42,0.2)] dark:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.68)]',
    minimal:
      'sticky top-0 z-30 shrink-0 bg-background border-b border-border/50',
  };

  return (
    <SidebarProvider
      style={
        {
          '--sidebar-width': sidebarWidthCss,
          '--sidebar-width-icon': '3.75rem',
        } as React.CSSProperties
      }
    >
      <div
        className={`flex w-full bg-background text-foreground transition-colors duration-200 antialiased ${
          isIspfyWebRoute ? 'h-screen overflow-hidden' : 'min-h-screen'
        }`}
      >
        <AppSidebar
          onOpenGlobalSearch={openCommandPalette}
          onOpenPersonalizeSidebar={() => openPersonalizeStudio('sidebar')}
        />
        <main
          className={`flex-1 flex flex-col min-w-0 avl-canvas-bg ${
            isIspfyWebRoute ? 'h-screen min-h-0 overflow-hidden' : ''
          }`}
        >
          <header
            data-avl-header="true"
            className={`${headerSurfaceByStyle[preferences.headerStyle]} ${headerPaddingClass} flex items-center justify-between gap-3 transition-all duration-200`}
          >
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <SidebarTrigger
                className={`text-muted-foreground hover:text-foreground hover:bg-secondary/80 rounded-xl transition-colors ${headerIconBtnClass}`}
              />

              {preferences.headerShowIcon &&
                !preferences.leanMode &&
                preferences.headerStyle !== 'minimal' && (
                  <div
                    className={`hidden sm:flex items-center justify-center shrink-0 rounded-xl bg-primary/12 text-primary border border-primary/20 ${
                      isCompactHeader ? 'w-8 h-8' : 'w-9 h-9'
                    }`}
                  >
                    <CurrentRouteIcon className="w-4 h-4" />
                  </div>
                )}

              <div className="min-w-0">
                {!preferences.leanMode && !preferences.headerCompact && (
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-muted-foreground tracking-wide uppercase">
                    <span className="text-primary font-bold">AVL</span>
                    {currentInfo.category && (
                      <>
                        <ChevronRight className="w-3 h-3 opacity-50 shrink-0" />
                        <span className="truncate">{currentInfo.category}</span>
                      </>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <h1
                    className={`font-bold text-foreground tracking-tight truncate leading-tight ${
                      isCompactHeader ? 'text-[14.5px] md:text-[15.5px]' : 'text-[15px] md:text-[17px]'
                    }`}
                  >
                    {currentInfo.title}
                  </h1>
                </div>
                {!preferences.leanMode && preferences.showHeaderSubtitle && (
                  <p className="text-xs text-muted-foreground truncate hidden xl:block mt-0.5 font-normal">
                    {currentInfo.subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Busca Global Ctrl+K (lazy-loaded) */}
              {preferences.headerShowSearch && (
                <>
                  <button
                    type="button"
                    data-avl-menu-click="true"
                    onClick={openCommandPalette}
                    onMouseEnter={preloadCommandPalette}
                    onFocus={preloadCommandPalette}
                    className={`hidden sm:flex items-center gap-2 ${headerBtnSizeClass} px-3 rounded-xl border border-border/70 bg-secondary/45 hover:bg-secondary/80 text-muted-foreground hover:text-foreground transition-all text-xs ${
                      preferences.leanMode ? 'min-w-[140px] lg:min-w-[175px]' : 'min-w-[175px] lg:min-w-[220px]'
                    } justify-between`}
                    title="Busca Global de Clientes e Módulos (Ctrl+K)"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Search className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {preferences.leanMode ? 'Buscar...' : 'Buscar cliente ou tela...'}
                      </span>
                    </span>
                    <kbd className="pointer-events-none hidden md:inline-flex h-5 select-none items-center gap-0.5 rounded-md border border-border/70 bg-background/80 px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
                      ⌘K
                    </kbd>
                  </button>
                  <Button
                    variant="outline"
                    size="icon"
                    data-avl-menu-click="true"
                    onClick={openCommandPalette}
                    onMouseEnter={preloadCommandPalette}
                    className={`sm:hidden ${headerIconBtnClass} rounded-xl border-border/70`}
                    title="Buscar (Ctrl+K)"
                  >
                    <Search className="w-4 h-4" />
                  </Button>
                </>
              )}

              {/* Saúde do Sistema: Pílula unificada silenciosa (padrão) ou pílulas separadas */}
              {preferences.headerCompactStatus ? (
                <SystemHealthPill />
              ) : (
                <>
                  <ZapiHealthPill />
                  <GlobalNetworkAlertPill />
                </>
              )}

              {/* Instalar como App no PC / Celular (1 clique) */}
              {canInstall && (
                <Button
                  variant="outline"
                  size="sm"
                  data-avl-menu-click="true"
                  onClick={() => {
                    promptInstall().catch(() => undefined);
                  }}
                  className={`${headerBtnSizeClass} px-2.5 sm:px-3 rounded-xl border-primary/35 bg-primary/10 hover:bg-primary/20 text-primary gap-1.5 transition-all font-semibold text-xs`}
                  title="Instalar AVL NOC como aplicativo no computador ou celular"
                >
                  <MonitorDown className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">Instalar App</span>
                </Button>
              )}

              {/* Estúdio Personalizar (aparência, sidebar, header, fonte, sons e PIN) */}
              <Button
                variant="outline"
                size="sm"
                data-avl-menu-click="true"
                onClick={() => openPersonalizeStudio('all')}
                onMouseEnter={preloadPersonalizeStudio}
                onFocus={preloadPersonalizeStudio}
                className={`${headerBtnSizeClass} px-2.5 rounded-xl border-border/70 bg-background/70 hover:bg-secondary/80 text-foreground gap-1.5 transition-all text-xs font-medium`}
                title="Personalizar cores, barra lateral, cabeçalho, sons e bloqueio"
              >
                <Palette className="w-4 h-4 text-primary shrink-0" />
                {!preferences.leanMode && (
                  <span className="hidden 2xl:inline">Personalizar</span>
                )}
              </Button>

              {/* Alternância rápida Claro / Escuro */}
              {preferences.headerShowThemeToggle && (
                <Button
                  variant="outline"
                  size="icon"
                  data-avl-menu-click="true"
                  onClick={() => setTheme(isDark ? 'light' : 'dark')}
                  className={`${headerIconBtnClass} rounded-xl border-border/70 bg-background/70 hover:bg-secondary/80 text-foreground transition-all`}
                  title={`Mudar para modo ${isDark ? 'claro' : 'escuro'}`}
                >
                  {isDark ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-primary" />
                  )}
                </Button>
              )}

              <UserMenu onOpenPersonalize={() => openPersonalizeStudio('workflow')} />
            </div>
          </header>

          <div
            className={
              isIspfyWebRoute
                ? 'flex-1 min-h-0 p-2 sm:p-3 flex flex-col min-w-0 overflow-hidden'
                : 'flex-1 p-3.5 sm:p-4 md:p-[var(--avl-main-pad)] pb-24 md:pb-[var(--avl-main-pad)] min-w-0 overflow-x-hidden'
            }
          >
            {ispfyWebEverVisited && canAccessIspfyWeb && (
              <Suspense fallback={null}>
                <LazyIspfyWebviewKeepAliveLayer />
              </Suspense>
            )}
            {chatEverVisited && canAccessChat && (
              <div className={isChatRoute ? 'block' : 'hidden'} aria-hidden={!isChatRoute}>
                <Suspense
                  fallback={
                    <div className="min-h-[50vh] flex items-center justify-center">
                      <div className="text-center space-y-2">
                        <div className="animate-spin rounded-full h-7 w-7 border-2 border-primary border-t-transparent mx-auto" />
                        <p className="text-xs text-muted-foreground font-medium">
                          Carregando Chat...
                        </p>
                      </div>
                    </div>
                  }
                >
                  <LazyChatKeepAlive isRouteActive={isChatRoute} />
                </Suspense>
              </div>
            )}
            {children}
          </div>
        </main>
        <MobileBottomDock onOpenSearch={openCommandPalette} />
        {paletteMounted && (
          <Suspense fallback={null}>
            <LazyGlobalCommandPalette
              open={commandOpen}
              onOpenChange={setCommandOpen}
              disableShortcut
            />
          </Suspense>
        )}
        {studioMounted && (
          <Suspense fallback={null}>
            <LazyPersonalizeStudioSheet
              open={studioOpen}
              onOpenChange={setStudioOpen}
              initialSection={studioSection}
            />
          </Suspense>
        )}
      </div>
    </SidebarProvider>
  );
}
