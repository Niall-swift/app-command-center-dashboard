import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ChevronDown,
  MessageSquare,
  PanelLeftOpen,
  Pin,
  PinOff,
  Radio,
  Search,
  SlidersHorizontal,
  Star,
  X,
  Zap,
} from '@/components/icons';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { Badge } from '@/components/ui/badge';
import { useNetworkMonitor } from '@/contexts/NetworkMonitorContext';
import { useChatNotifications } from '@/contexts/ChatNotificationContext';
import { useActiveChatClient } from '@/contexts/ActiveChatClientContext';
import { useAuth } from '@/contexts/AuthContext';
import { useUiPreferences, WORKSPACE_MODES } from '@/contexts/UiPreferencesContext';
import { getRoleDisplayLabel } from '@/config/permissions';
import { prefetchRoute } from '@/config/routePrefetch';
import {
  SIDEBAR_NAV_GROUPS,
  type SidebarGroupAccent,
  type SidebarNavItem,
} from '@/config/sidebarNav';
import {
  SidebarHoverPreview,
  type HoveredSidebarPreviewTarget,
} from './SidebarHoverPreview';

const STORAGE_KEY_GROUPS = 'avl_sidebar_groups_v2';
const SIDEBAR_AUTO_CLOSE_MS = 15_000;

function loadInitialGroups(): Record<string, boolean> {
  const defaults = Object.fromEntries(SIDEBAR_NAV_GROUPS.map((g) => [g.id, g.defaultOpen]));
  try {
    const raw = localStorage.getItem(STORAGE_KEY_GROUPS);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

const GROUP_ACCENT_STYLES: Record<
  SidebarGroupAccent,
  { dot: string; icon: string }
> = {
  blue: { dot: 'bg-blue-500', icon: 'text-blue-500' },
  emerald: { dot: 'bg-emerald-500', icon: 'text-emerald-500' },
  amber: { dot: 'bg-amber-500', icon: 'text-amber-500' },
  violet: { dot: 'bg-violet-500', icon: 'text-violet-500' },
  slate: { dot: 'bg-slate-400', icon: 'text-slate-400' },
};

interface AppSidebarProps {
  onOpenGlobalSearch?: () => void;
  onOpenPersonalizeSidebar?: () => void;
}

function AppSidebarComponent({
  onOpenGlobalSearch,
  onOpenPersonalizeSidebar,
}: AppSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { resolvedTheme } = useTheme();
  const { dadosRegiao, rompimentosEmMassa } = useNetworkMonitor();
  const { totalUnreadCount } = useChatNotifications();
  const { activeIspfyClient } = useActiveChatClient();
  const { user, panelProfile, canAccessRoute } = useAuth();
  const { preferences, updatePreferences, toggleFavoriteRoute } = useUiPreferences();
  const { state, open, setOpen, openMobile, setOpenMobile, isMobile, toggleSidebar } =
    useSidebar();

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(loadInitialGroups);
  const [menuQuery, setMenuQuery] = useState('');
  const [isHovered, setIsHovered] = useState(false);
  const autoCloseTimerRef = useRef<number | null>(null);
  const [previewTarget, setPreviewTarget] = useState<HoveredSidebarPreviewTarget | null>(null);

  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const previewOpenRef = useRef(false);

  useEffect(() => {
    previewOpenRef.current = Boolean(previewTarget);
  }, [previewTarget]);

  const clearPreviewTimers = useCallback(() => {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  const dismissPreviewNow = useCallback(() => {
    clearPreviewTimers();
    setPreviewTarget(null);
  }, [clearPreviewTimers]);

  const schedulePreviewOpen = useCallback(
    (item: SidebarNavItem, targetUrl: string, element: HTMLElement) => {
      void prefetchRoute(item.url);
      if (isMobile || !preferences.sidebarHoverPreview) return;

      clearPreviewTimers();
      const rect = element.getBoundingClientRect();
      const delayMs = previewOpenRef.current ? 55 : 170;

      hoverOpenTimerRef.current = window.setTimeout(() => {
        setPreviewTarget({
          item,
          targetUrl,
          anchorTop: rect.top,
          anchorRight: rect.right,
        });
      }, delayMs);
    },
    [isMobile, preferences.sidebarHoverPreview, clearPreviewTimers]
  );

  const schedulePreviewClose = useCallback(() => {
    clearPreviewTimers();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setPreviewTarget(null);
    }, 140);
  }, [clearPreviewTimers]);

  const cancelPreviewClose = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    dismissPreviewNow();
  }, [location.pathname, isMobile, preferences.sidebarHoverPreview, dismissPreviewNow]);

  useEffect(() => clearPreviewTimers, [clearPreviewTimers]);

  const isSidebarOpen = isMobile ? openMobile : open;
  const isMiniRail =
    !isMobile && state === 'collapsed' && preferences.sidebarCollapseMode === 'icon';
  const isPinned = preferences.sidebarPinned;
  const isDarkSidebar =
    resolvedTheme === 'dark' || preferences.sidebarStyle === 'obsidian';
  const isCompactDensity = preferences.sidebarDensity === 'compact';

  // Limpa hover quando a sidebar recolhe
  useEffect(() => {
    if (!isSidebarOpen) {
      setIsHovered(false);
    }
  }, [isSidebarOpen]);

  // Fecha/recolhe automaticamente após 15s sem interação quando não fixada (zero re-render no scroll/clique)
  const scheduleAutoClose = useCallback(() => {
    if (autoCloseTimerRef.current !== null) {
      window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    if (!isSidebarOpen || isPinned || (!isMobile && isHovered)) {
      return;
    }
    autoCloseTimerRef.current = window.setTimeout(() => {
      if (isMobile) {
        setOpenMobile(false);
      } else {
        setOpen(false);
      }
    }, SIDEBAR_AUTO_CLOSE_MS);
  }, [isSidebarOpen, isPinned, isHovered, isMobile, setOpen, setOpenMobile]);

  useEffect(() => {
    scheduleAutoClose();
    return () => {
      if (autoCloseTimerRef.current !== null) {
        window.clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }
    };
  }, [scheduleAutoClose]);

  const togglePinned = () => {
    updatePreferences({ sidebarPinned: !isPinned });
  };

  // Garante que o grupo da rota atual esteja aberto apenas quando a rota muda
  useEffect(() => {
    const activeGroup = SIDEBAR_NAV_GROUPS.find((g) =>
      g.items.some(
        (item) =>
          item.url === location.pathname ||
          Boolean(item.matchPrefixes?.some((prefix) => location.pathname.startsWith(prefix)))
      )
    );
    if (activeGroup) {
      setOpenGroups((prev) =>
        prev[activeGroup.id] ? prev : { ...prev, [activeGroup.id]: true }
      );
    }
  }, [location.pathname]);

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem(STORAGE_KEY_GROUPS, JSON.stringify(next));
      } catch {
        // noop
      }
      return next;
    });
  };

  const totalOffline = dadosRegiao?.totals.desconectados ?? 0;
  const totalOutages = rompimentosEmMassa.length;
  const userInitial = (panelProfile?.name || user?.displayName || user?.email || 'A')
    .charAt(0)
    .toUpperCase();

  const allNavItemsByUrl = useMemo(() => {
    const lookup: Record<string, SidebarNavItem> = {};
    for (const g of SIDEBAR_NAV_GROUPS) {
      for (const item of g.items) {
        lookup[item.url] = item;
      }
    }
    return lookup;
  }, []);

  const favoriteSet = useMemo(
    () => new Set(preferences.favoriteRoutes || []),
    [preferences.favoriteRoutes]
  );

  const favoriteItems = useMemo(() => {
    const list: SidebarNavItem[] = [];
    for (const url of preferences.favoriteRoutes || []) {
      const item = allNavItemsByUrl[url];
      if (item && canAccessRoute(item.url)) {
        list.push(item);
      }
    }
    return list;
  }, [preferences.favoriteRoutes, allNavItemsByUrl, canAccessRoute]);

  const activeModeConfig = useMemo(
    () =>
      WORKSPACE_MODES.find((m) => m.id === preferences.workspaceMode) ||
      WORKSPACE_MODES[0],
    [preferences.workspaceMode]
  );

  const activeModeRouteSet = useMemo(
    () => (activeModeConfig.routes ? new Set(activeModeConfig.routes) : null),
    [activeModeConfig]
  );

  const hiddenGroupSet = useMemo(
    () => new Set(preferences.hiddenSidebarGroups || []),
    [preferences.hiddenSidebarGroups]
  );

  const normalizedMenuQuery = menuQuery.trim().toLowerCase();

  // Paleta responsiva ao tema real da sidebar (permite estilo Obsidian escuro mesmo com app claro)
  const textPrimary = isDarkSidebar ? 'text-slate-100' : 'text-slate-900';
  const textMuted = isDarkSidebar ? 'text-slate-400' : 'text-slate-500';
  const textNavIdle = isDarkSidebar
    ? 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
    : 'text-slate-700 hover:bg-black/[0.045] hover:text-slate-950';
  const surfaceSoft = isDarkSidebar
    ? 'bg-white/[0.05] border-white/[0.08]'
    : 'bg-black/[0.035] border-black/[0.06]';
  const groupHeaderClass = isDarkSidebar
    ? 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.05]'
    : 'text-slate-500 hover:text-slate-900 hover:bg-black/[0.04]';

  const renderBadge = (item: SidebarNavItem, compactDotOnly = false) => {
    if (!preferences.sidebarShowBadges) return null;

    if (compactDotOnly) {
      if (item.badgeKey === 'chat_unread' && totalUnreadCount > 0) {
        return (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-primary ring-2 ring-[hsl(var(--sidebar-background))]" />
        );
      }
      if (item.badgeKey === 'region_offline' && totalOutages > 0) {
        return (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500 animate-pulse ring-2 ring-[hsl(var(--sidebar-background))]" />
        );
      }
      return null;
    }

    if (item.badgeKey === 'explorer_360') {
      return (
        <Badge
          variant="outline"
          className="relative z-10 h-4 px-1.5 text-[9px] font-bold bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30"
        >
          360°
        </Badge>
      );
    }

    if (item.badgeKey === 'ispfy_web') {
      return (
        <Badge
          variant="outline"
          className="relative z-10 h-4 px-1.5 text-[9px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30"
        >
          WEB
        </Badge>
      );
    }

    if (item.badgeKey === 'chat_unread' && totalUnreadCount > 0) {
      return (
        <Badge className="relative z-10 h-5 min-w-[20px] px-1.5 text-[10px] bg-primary text-primary-foreground border-none justify-center tabular-nums">
          {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
        </Badge>
      );
    }

    if (item.badgeKey === 'region_offline') {
      if (totalOutages > 0) {
        return (
          <Badge className="relative z-10 h-5 px-1.5 text-[10px] bg-rose-600 text-white border-none animate-pulse">
            {totalOutages} ROMP.
          </Badge>
        );
      }
      if (totalOffline > 0) {
        return (
          <Badge
            variant="secondary"
            className="relative z-10 h-5 px-1.5 text-[10px] bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 tabular-nums"
          >
            {totalOffline}
          </Badge>
        );
      }
    }

    if (item.badgeKey === 'new_intel') {
      return (
        <Badge
          variant="outline"
          className="relative z-10 h-4 px-1.5 text-[9px] font-bold bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30"
        >
          IA
        </Badge>
      );
    }

    return null;
  };

  const renderNavItem = (item: SidebarNavItem, scopeKey: 'fav' | 'group') => {
    const isActive =
      location.pathname === item.url ||
      Boolean(
        item.matchPrefixes?.some((prefix) => location.pathname.startsWith(prefix))
      );
    const Icon = item.icon;
    const isStarred = favoriteSet.has(item.url);
    const isNovaOsFromChat =
      item.url === '/ispfy/nova-os' &&
      location.pathname === '/chat' &&
      Boolean(activeIspfyClient?.id);
    const targetUrl = isNovaOsFromChat
      ? `/ispfy/nova-os?clienteId=${activeIspfyClient!.id}`
      : item.url;
    const linkState = isNovaOsFromChat
      ? { preselectedClient: activeIspfyClient }
      : undefined;

    const activeStyle = preferences.sidebarActiveStyle;
    const activeTextClass =
      activeStyle === 'gradient'
        ? 'text-primary-foreground font-semibold'
        : isDarkSidebar
        ? 'text-white font-semibold'
        : 'text-slate-950 font-semibold';

    const activeIconClass =
      activeStyle === 'gradient' ? 'text-primary-foreground' : 'text-primary';

    const activeSurfaceClass =
      activeStyle === 'gradient'
        ? 'bg-gradient-to-r from-primary to-primary/80 shadow-md shadow-primary/25 border border-primary/40'
        : activeStyle === 'outline'
        ? 'bg-primary/[0.07] border border-primary/55 shadow-xs'
        : activeStyle === 'soft'
        ? 'bg-primary/14 border border-transparent'
        : 'bg-primary/12 border border-primary/25';

    const rowPaddingClass = isMiniRail
      ? 'justify-center px-0 py-0 h-9 w-9 mx-auto rounded-xl'
      : isCompactDensity
      ? 'justify-between gap-2 px-2.5 py-2 pr-9 min-h-[44px] md:min-h-[34px] h-auto rounded-xl text-[12.5px]'
      : 'justify-between gap-2 px-3 py-2.5 pr-9 min-h-[44px] md:min-h-[38px] h-auto rounded-xl text-[13px]';

    return (
      <SidebarMenuItem key={`${scopeKey}-${item.url}`}>
        <div className="group/nav relative flex items-center">
          <SidebarMenuButton
            asChild
            tooltip={
              isMiniRail && !preferences.sidebarHoverPreview ? item.title : undefined
            }
            className="flex-1"
          >
            <Link
              to={targetUrl}
              state={linkState}
              onClick={dismissPreviewNow}
              onMouseEnter={(e) => schedulePreviewOpen(item, targetUrl, e.currentTarget)}
              onMouseLeave={schedulePreviewClose}
              onFocus={(e) => schedulePreviewOpen(item, targetUrl, e.currentTarget)}
              onBlur={schedulePreviewClose}
              className={`group relative flex items-center font-medium transition-all duration-150 ${rowPaddingClass} ${
                isActive ? activeTextClass : textNavIdle
              }`}
            >
              {isActive && scopeKey === 'group' && (
                <motion.span
                  layoutId="sidebar-active-item"
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  className={`pointer-events-none absolute inset-0 rounded-xl ${activeSurfaceClass}`}
                />
              )}
              {isActive && scopeKey === 'fav' && (
                <span
                  className={`pointer-events-none absolute inset-0 rounded-xl ${activeSurfaceClass}`}
                />
              )}
              {isActive &&
                scopeKey === 'group' &&
                activeStyle === 'beam' &&
                !isMiniRail && (
                  <motion.span
                    layoutId="sidebar-active-beam"
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 w-[3.5px] h-5 rounded-full bg-primary shadow-[0_0_8px_hsl(var(--primary)/0.65)]"
                  />
                )}

              <span
                className={`relative z-10 flex items-center min-w-0 transition-transform duration-150 ${
                  isMiniRail
                    ? 'justify-center'
                    : 'gap-2.5 group-hover:translate-x-0.5'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isActive ? activeIconClass : textMuted
                  }`}
                />
                {!isMiniRail && <span className="truncate">{item.title}</span>}
              </span>

              {isMiniRail ? renderBadge(item, true) : renderBadge(item, false)}
            </Link>
          </SidebarMenuButton>

          {!isMiniRail && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleFavoriteRoute(item.url);
              }}
              title={isStarred ? 'Remover dos favoritos' : 'Fixar nos favoritos'}
              aria-label={
                isStarred
                  ? `Remover ${item.title} dos favoritos`
                  : `Fixar ${item.title} nos favoritos`
              }
              className={`absolute right-1.5 z-20 h-7 w-7 rounded-md flex items-center justify-center transition-all touch-manipulation ${
                isStarred
                  ? 'text-amber-500 opacity-95 hover:opacity-100 hover:bg-amber-500/10'
                  : 'text-muted-foreground opacity-55 md:opacity-0 md:group-hover/nav:opacity-75 hover:!opacity-100 hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Star
                className={`w-3 h-3 ${
                  isStarred ? 'fill-amber-400 text-amber-500' : ''
                }`}
              />
            </button>
          )}
        </div>
      </SidebarMenuItem>
    );
  };

  const sidebarVariant =
    preferences.sidebarStyle === 'floating' ? 'floating' : 'sidebar';

  return (
    <Sidebar
      variant={sidebarVariant}
      collapsible={preferences.sidebarCollapseMode}
      className={sidebarVariant === 'floating' ? '' : 'border-r-0'}
    >
      <div
        className="relative flex h-full w-full flex-col overflow-hidden rounded-[inherit]"
        onMouseEnter={() => {
          if (!isMobile) setIsHovered(true);
        }}
        onMouseLeave={() => {
          if (!isMobile) setIsHovered(false);
          schedulePreviewClose();
        }}
        onPointerDown={scheduleAutoClose}
        onWheel={() => {
          scheduleAutoClose();
          dismissPreviewNow();
        }}
        onTouchStart={scheduleAutoClose}
        onKeyDown={scheduleAutoClose}
      >
        {/* Aura superior sutil (omitida no estilo minimal) */}
        {preferences.sidebarStyle !== 'minimal' && (
          <div
            className="absolute top-0 left-0 right-0 h-40 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse 90% 100% at 50% 0%, hsl(var(--primary) / 0.14) 0%, transparent 72%)',
            }}
          />
        )}

        {/* Header */}
        <SidebarHeader
          className={`relative z-10 ${
            isMiniRail ? 'p-2.5 items-center space-y-2' : 'p-3.5 pb-2.5 space-y-2.5'
          }`}
        >
          {isMiniRail ? (
            <div className="flex flex-col items-center gap-2 w-full">
              <button
                type="button"
                onClick={toggleSidebar}
                title="Expandir barra lateral (Ctrl+B)"
                className="relative w-9 h-9 rounded-xl flex items-center justify-center shadow-sm bg-gradient-to-br from-primary to-primary/80 text-primary-foreground hover:opacity-95 transition-all"
              >
                <Zap className="w-4 h-4" />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[hsl(var(--sidebar-background))] ${
                    totalOutages > 0 ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={toggleSidebar}
                title="Expandir menu lateral"
                aria-label="Expandir menu lateral"
                className={`h-8 w-9 rounded-lg flex items-center justify-center transition-colors ${textMuted} hover:bg-primary/10 hover:text-primary`}
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
              </button>
              {onOpenGlobalSearch && (
                <button
                  type="button"
                  onClick={onOpenGlobalSearch}
                  title="Busca Global (Ctrl+K)"
                  aria-label="Busca Global"
                  className={`h-8 w-8 rounded-lg flex items-center justify-center border transition-colors ${surfaceSoft} ${textMuted} hover:text-primary`}
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm bg-gradient-to-br from-primary to-primary/75 text-primary-foreground ring-1 ring-white/20">
                    <Zap className="w-4 h-4" />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[hsl(var(--sidebar-background))] ${
                        totalOutages > 0 ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h2
                        className={`text-[13.5px] font-bold leading-none tracking-tight truncate ${textPrimary}`}
                      >
                        AVL Control
                      </h2>
                      <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-md bg-primary/15 text-primary">
                        NOC
                      </span>
                    </div>
                    <p className={`text-[10px] font-medium mt-1 truncate ${textMuted}`}>
                      {isPinned ? 'Menu fixado' : 'Auto-recolhe em 15s'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {onOpenPersonalizeSidebar && (
                    <button
                      type="button"
                      data-avl-menu-click="true"
                      onClick={onOpenPersonalizeSidebar}
                      title="Personalizar estilo e itens da Sidebar"
                      aria-label="Personalizar barra lateral"
                      className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors border border-transparent ${textMuted} hover:bg-primary/10 hover:text-primary`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    data-avl-menu-click="true"
                    onClick={togglePinned}
                    title={
                      isPinned
                        ? 'Menu fixado (clique para auto-recolher em 15s)'
                        : 'Auto-recolhimento em 15s ativo (clique para fixar)'
                    }
                    aria-label={isPinned ? 'Desfixar menu lateral' : 'Fixar menu lateral'}
                    className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors border ${
                      isPinned
                        ? 'bg-primary/15 text-primary border-primary/30'
                        : `${textMuted} border-transparent hover:bg-primary/10 hover:text-primary`
                    }`}
                  >
                    {isPinned ? (
                      <PinOff className="w-3.5 h-3.5" />
                    ) : (
                      <Pin className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Filtro instantâneo de menu + Botão Busca Global Ctrl+K */}
              {preferences.sidebarShowSearch && (
                <div
                  className={`flex items-center gap-1.5 px-2.5 h-9 rounded-xl border transition-colors ${surfaceSoft} focus-within:border-primary/50`}
                >
                  <Search className={`w-3.5 h-3.5 shrink-0 ${textMuted}`} />
                  <input
                    type="text"
                    value={menuQuery}
                    onChange={(e) => setMenuQuery(e.target.value)}
                    placeholder="Filtrar menus..."
                    aria-label="Filtrar módulos do menu"
                    className={`w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-muted-foreground/75 ${textPrimary}`}
                    style={{
                      backgroundColor: 'transparent',
                      border: 'none',
                      boxShadow: 'none',
                    }}
                  />
                  {menuQuery ? (
                    <button
                      type="button"
                      onClick={() => setMenuQuery('')}
                      title="Limpar filtro"
                      aria-label="Limpar filtro do menu"
                      className={`h-7 w-7 rounded-md flex items-center justify-center ${textMuted} hover:text-foreground`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  ) : (
                    onOpenGlobalSearch && (
                      <button
                        type="button"
                        onClick={onOpenGlobalSearch}
                        title="Busca Global de Clientes e Telas (Ctrl+K)"
                        className={`shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded-md transition-colors ${
                          isDarkSidebar
                            ? 'bg-white/10 text-slate-200 hover:bg-primary hover:text-primary-foreground'
                            : 'bg-slate-200/80 text-slate-700 hover:bg-primary hover:text-primary-foreground'
                        }`}
                      >
                        ⌘K
                      </button>
                    )
                  )}
                </div>
              )}

              {/* Seletor de Modo de Trabalho */}
              {preferences.sidebarShowWorkspaceModes && (
                <div
                  className={`grid grid-cols-4 gap-0.5 p-0.5 rounded-xl border ${surfaceSoft}`}
                  role="group"
                  aria-label="Modo de trabalho do menu"
                >
                  {WORKSPACE_MODES.map((mode) => {
                    const selected = preferences.workspaceMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        data-avl-menu-click="true"
                        onClick={() => updatePreferences({ workspaceMode: mode.id })}
                        title={`${mode.label} — ${mode.description}`}
                        className={`py-1 rounded-lg text-[10px] font-semibold transition-all ${
                          selected
                            ? isDarkSidebar
                              ? 'bg-white/15 text-white shadow-sm'
                              : 'bg-card text-foreground shadow-sm'
                            : `${textMuted} hover:text-foreground`
                        }`}
                      >
                        {mode.shortLabel}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </SidebarHeader>

        {/* Content */}
        <SidebarContent
          className={`relative z-10 py-1 space-y-1 ${
            isMiniRail ? 'px-1.5 overflow-y-auto items-center' : 'px-2.5'
          }`}
        >
          {/* Seção Favoritos fixados pelo usuário */}
          {favoriteItems.length > 0 && !normalizedMenuQuery && (
            <SidebarGroup
              className={`${
                isMiniRail
                  ? 'py-1 px-0 pb-2 border-b border-border/40 items-center'
                  : 'py-1 pb-2 border-b border-border/40'
              }`}
            >
              {!isMiniRail && (
                <div className="flex items-center justify-between px-2 py-1 text-[10px] font-bold tracking-wider uppercase text-amber-500">
                  <span className="flex items-center gap-1.5">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                    Favoritos
                  </span>
                  <span className={`text-[10px] font-medium tabular-nums ${textMuted}`}>
                    {favoriteItems.length}
                  </span>
                </div>
              )}
              <SidebarGroupContent className={isMiniRail ? 'mt-0' : 'mt-1'}>
                <SidebarMenu className={isMiniRail ? 'space-y-1.5 items-center' : 'space-y-0.5'}>
                  {favoriteItems.map((item) => renderNavItem(item, 'fav'))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          {SIDEBAR_NAV_GROUPS.map((group) => {
            if (!normalizedMenuQuery && hiddenGroupSet.has(group.id)) {
              return null;
            }

            const visibleItems = group.items.filter((item) => {
              if (!canAccessRoute(item.url)) return false;
              if (!normalizedMenuQuery && activeModeRouteSet && !activeModeRouteSet.has(item.url)) {
                return false;
              }
              if (normalizedMenuQuery) {
                return (
                  item.title.toLowerCase().includes(normalizedMenuQuery) ||
                  group.label.toLowerCase().includes(normalizedMenuQuery)
                );
              }
              return true;
            });

            if (visibleItems.length === 0) return null;

            const isOpen =
              Boolean(normalizedMenuQuery) ||
              Boolean(activeModeRouteSet) ||
              openGroups[group.id] !== false;
            const groupHasActive = visibleItems.some(
              (i) =>
                i.url === location.pathname ||
                Boolean(i.matchPrefixes?.some((prefix) => location.pathname.startsWith(prefix)))
            );
            const GroupIcon = group.icon;
            const accentStyle = GROUP_ACCENT_STYLES[group.accent];

            return (
              <SidebarGroup
                key={group.id}
                className={isMiniRail ? 'py-1 px-0 items-center' : 'py-1'}
              >
                {!isMiniRail && !preferences.sidebarFlatList && (
                  <button
                    type="button"
                    data-avl-menu-click="true"
                    onClick={() => toggleGroup(group.id)}
                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-[10.5px] font-bold tracking-wider uppercase transition-colors ${groupHeaderClass}`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${accentStyle.dot}`} />
                      <GroupIcon className={`w-3 h-3 shrink-0 opacity-80 ${accentStyle.icon}`} />
                      <span className="truncate">{group.label}</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-0' : '-rotate-90'
                      } ${groupHasActive ? 'text-primary' : ''}`}
                    />
                  </button>
                )}

                {(isOpen || isMiniRail || preferences.sidebarFlatList) && (
                  <SidebarGroupContent className={isMiniRail || preferences.sidebarFlatList ? 'mt-0' : 'mt-1'}>
                    <SidebarMenu
                      className={isMiniRail ? 'space-y-1 items-center' : 'space-y-0.5'}
                    >
                      {visibleItems.map((item) => renderNavItem(item, 'group'))}
                    </SidebarMenu>
                  </SidebarGroupContent>
                )}
              </SidebarGroup>
            );
          })}

          {!isMiniRail && activeModeRouteSet && !normalizedMenuQuery && (
            <div className="px-2 pt-1 pb-2">
              <button
                type="button"
                onClick={() => updatePreferences({ workspaceMode: 'all' })}
                className={`w-full py-1.5 px-2.5 rounded-xl text-[11px] font-medium border border-dashed border-border/70 transition-colors ${textMuted} hover:text-foreground hover:bg-primary/5`}
              >
                Ver todos os módulos
              </button>
            </div>
          )}
        </SidebarContent>

        {/* Footer */}
        <SidebarFooter
          className={`relative z-10 ${
            isMiniRail ? 'p-2 items-center space-y-1.5' : 'p-3 pt-2 space-y-2'
          }`}
        >
          {isMiniRail ? (
            <>
              {onOpenPersonalizeSidebar && (
                <button
                  type="button"
                  onClick={onOpenPersonalizeSidebar}
                  title="Personalizar Sidebar"
                  aria-label="Personalizar Sidebar"
                  className={`h-8 w-8 rounded-xl flex items-center justify-center transition-colors ${textMuted} hover:bg-primary/10 hover:text-primary`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
              )}
              {panelProfile?.photoUrl || user?.photoURL ? (
                <img
                  src={panelProfile?.photoUrl || user?.photoURL || ''}
                  alt={panelProfile?.name || user?.displayName || 'Usuário'}
                  title={panelProfile?.name || user?.displayName || 'Operador NOC'}
                  className="w-8 h-8 rounded-full object-cover ring-2 ring-primary/40"
                />
              ) : (
                <div
                  title={panelProfile?.name || user?.displayName || 'Operador NOC'}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-primary text-primary-foreground"
                >
                  {userInitial}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Mini barra de status ao vivo NOC & Chat */}
              {preferences.sidebarShowStatusCard && (
                <div
                  className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border text-[10.5px] ${surfaceSoft}`}
                >
                  <Link
                    to="/ispfy/regiao"
                    className="flex items-center gap-1.5 min-w-0 hover:opacity-85 transition-opacity"
                  >
                    {totalOutages > 0 ? (
                      <>
                        <AlertTriangle className="w-3 h-3 text-rose-500 shrink-0 animate-pulse" />
                        <span className="font-semibold text-rose-500 truncate">
                          {totalOutages} rompimento{totalOutages > 1 ? 's' : ''}
                        </span>
                      </>
                    ) : (
                      <>
                        <Radio className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span className={`font-medium truncate ${textMuted}`}>
                          Rede estável
                        </span>
                      </>
                    )}
                  </Link>
                  <Link
                    to="/chat"
                    className="flex items-center gap-1 shrink-0 font-semibold text-primary hover:underline"
                    title="Abrir Chat ao Vivo"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span className="tabular-nums">{totalUnreadCount}</span>
                  </Link>
                </div>
              )}

              {/* Card do operador + atalho rápido Personalizar */}
              {!preferences.sidebarHideUserCard && (
              <div
                className={`flex items-center gap-2.5 p-2 rounded-xl border ${surfaceSoft}`}
              >
                {panelProfile?.photoUrl || user?.photoURL ? (
                  <img
                    src={panelProfile?.photoUrl || user?.photoURL || ''}
                    alt={panelProfile?.name || user?.displayName || 'Usuário'}
                    className="w-8 h-8 rounded-full object-cover ring-2 ring-primary/35 shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-primary text-primary-foreground shrink-0">
                    {userInitial}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className={`text-xs font-semibold truncate ${textPrimary}`}>
                      {panelProfile?.name || user?.displayName || 'Operador NOC'}
                    </p>
                    <Badge
                      variant="outline"
                      className={`h-4 px-1 text-[9px] font-bold shrink-0 ${
                        panelProfile?.role === 'creator'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                          : panelProfile?.role === 'admin'
                          ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30'
                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {getRoleDisplayLabel(panelProfile?.role)}
                    </Badge>
                  </div>
                  <p className={`text-[10px] truncate ${textMuted}`}>
                    {user?.email || 'AVL Telecom'}
                  </p>
                </div>
              </div>
              )}
            </>
          )}
        </SidebarFooter>
      </div>
      {!isMobile && preferences.sidebarHoverPreview && (
        <SidebarHoverPreview
          target={previewTarget}
          isStarred={previewTarget ? favoriteSet.has(previewTarget.item.url) : false}
          isCurrentRoute={
            previewTarget
              ? location.pathname === previewTarget.item.url ||
                Boolean(
                  previewTarget.item.matchPrefixes?.some((p) =>
                    location.pathname.startsWith(p)
                  )
                )
              : false
          }
          totalUnreadCount={totalUnreadCount}
          totalOffline={totalOffline}
          totalOutages={totalOutages}
          activeClientName={activeIspfyClient?.nome || activeIspfyClient?.nome_razao || null}
          onMouseEnterPreview={cancelPreviewClose}
          onMouseLeavePreview={schedulePreviewClose}
          onNavigate={(url) => {
            dismissPreviewNow();
            navigate(url);
          }}
          onDisablePreview={() => {
            updatePreferences({ sidebarHoverPreview: false });
            dismissPreviewNow();
            toast.info(
              'Janelinhas de prévia desativadas. Você pode reativar em Personalizar → Barra Lateral.'
            );
          }}
        />
      )}
    </Sidebar>
  );
}

export const AppSidebar = React.memo(AppSidebarComponent);
