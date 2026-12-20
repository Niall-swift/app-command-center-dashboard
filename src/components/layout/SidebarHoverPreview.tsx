import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  EyeOff,
  Star,
  Zap,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { ROUTE_INFO } from '@/config/routeMetadata';
import { isRoutePrefetched } from '@/config/routePrefetch';
import type { SidebarNavItem } from '@/config/sidebarNav';

export interface HoveredSidebarPreviewTarget {
  item: SidebarNavItem;
  targetUrl: string;
  anchorTop: number;
  anchorRight: number;
}

interface SidebarHoverPreviewProps {
  target: HoveredSidebarPreviewTarget | null;
  isStarred: boolean;
  isCurrentRoute: boolean;
  totalUnreadCount: number;
  totalOffline: number;
  totalOutages: number;
  activeClientName?: string | null;
  onMouseEnterPreview: () => void;
  onMouseLeavePreview: () => void;
  onNavigate: (url: string) => void;
  onDisablePreview: () => void;
}

function ScreenBlueprint({
  url,
  totalUnreadCount,
  totalOffline,
  totalOutages,
  activeClientName,
}: {
  url: string;
  totalUnreadCount: number;
  totalOffline: number;
  totalOutages: number;
  activeClientName?: string | null;
}) {
  if (url === '/chat') {
    return (
      <div className="grid grid-cols-12 gap-1.5 h-full">
        {/* Lista de conversas */}
        <div className="col-span-4 rounded-lg border border-border/60 bg-background/80 p-1.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="h-2 w-10 rounded bg-muted-foreground/30" />
            {totalUnreadCount > 0 && (
              <span className="px-1 rounded bg-primary text-[8px] font-bold text-primary-foreground">
                {totalUnreadCount}
              </span>
            )}
          </div>
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className={`flex items-center gap-1.5 p-1 rounded ${
                row === 0 ? 'bg-primary/15 border border-primary/30' : 'bg-muted/40'
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-full bg-emerald-500/40 shrink-0" />
              <div className="flex-1 space-y-0.5 min-w-0">
                <span className="block h-1.5 w-3/4 rounded bg-foreground/45" />
                <span className="block h-1 w-1/2 rounded bg-muted-foreground/35" />
              </div>
            </div>
          ))}
        </div>

        {/* Thread de mensagens + Composer */}
        <div className="col-span-5 rounded-lg border border-border/60 bg-background/80 p-1.5 flex flex-col justify-between">
          <div className="flex items-center gap-1 pb-1 border-b border-border/50">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span className="h-1.5 w-14 rounded bg-foreground/60" />
          </div>
          <div className="space-y-1.5 my-1">
            <div className="w-4/5 rounded-lg bg-muted/70 px-1.5 py-1 space-y-0.5">
              <span className="block h-1.5 w-full rounded bg-foreground/40" />
              <span className="block h-1.5 w-2/3 rounded bg-foreground/30" />
            </div>
            <div className="ml-auto w-3/4 rounded-lg bg-emerald-500/20 border border-emerald-500/30 px-1.5 py-1 space-y-0.5">
              <span className="block h-1.5 w-full rounded bg-emerald-600/50 dark:bg-emerald-300/60" />
            </div>
            <div className="w-2/3 rounded-lg bg-muted/70 px-1.5 py-1">
              <span className="block h-1.5 w-5/6 rounded bg-foreground/35" />
            </div>
          </div>
          <div className="h-5 rounded-full border border-primary/35 bg-background px-2 flex items-center justify-between">
            <span className="h-1.5 w-14 rounded bg-muted-foreground/35" />
            <span className="w-3 h-3 rounded-full bg-primary" />
          </div>
        </div>

        {/* Painel SmartOLT + ISPFY */}
        <div className="col-span-3 rounded-lg border border-border/60 bg-background/80 p-1.5 space-y-1.5">
          <div className="rounded bg-blue-500/15 border border-blue-500/30 p-1 space-y-0.5">
            <span className="block text-[7px] font-bold text-blue-600 dark:text-blue-300 truncate">
              {activeClientName || 'ISPFY 360°'}
            </span>
            <span className="block h-1 w-full rounded bg-blue-500/30" />
          </div>
          <div className="rounded bg-emerald-500/12 border border-emerald-500/25 p-1 space-y-0.5">
            <span className="block text-[7px] font-bold text-emerald-600 dark:text-emerald-300">
              SmartOLT
            </span>
            <span className="block h-1.5 w-4/5 rounded bg-emerald-500/40" />
          </div>
          <div className="rounded bg-muted/50 p-1 space-y-1">
            <span className="block h-1.5 w-full rounded bg-foreground/30" />
            <span className="block h-1.5 w-2/3 rounded bg-foreground/20" />
          </div>
        </div>
      </div>
    );
  }

  if (url === '/ispfy/financeiro') {
    return (
      <div className="space-y-1.5 h-full flex flex-col justify-between">
        <div className="grid grid-cols-4 gap-1.5">
          {[
            'bg-emerald-500/15 border-emerald-500/30',
            'bg-cyan-500/15 border-cyan-500/30',
            'bg-blue-500/15 border-blue-500/30',
            'bg-rose-500/15 border-rose-500/30',
          ].map((cls, i) => (
            <div key={i} className={`rounded-md border p-1.5 space-y-1 ${cls}`}>
              <span className="block h-1 w-8 rounded bg-foreground/30" />
              <span className="block h-2 w-10 rounded bg-foreground/70" />
            </div>
          ))}
        </div>

        <div className="rounded-md border border-violet-500/30 bg-violet-500/10 px-2 py-1 flex items-center justify-between">
          <span className="text-[8px] font-bold text-violet-600 dark:text-violet-300">
            Copiloto CFO IA • Score &amp; Q&amp;A
          </span>
          <span className="h-2.5 w-8 rounded-full bg-violet-500/40" />
        </div>

        <div className="grid grid-cols-12 gap-1.5 flex-1">
          <div className="col-span-8 rounded-lg border border-border/60 bg-background/80 p-1.5 flex items-end gap-1">
            <svg viewBox="0 0 120 42" className="w-full h-11 overflow-visible">
              <defs>
                <linearGradient id="prevArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M0,34 Q18,22 32,26 T62,16 T92,20 T120,8 L120,42 L0,42 Z"
                fill="url(#prevArea)"
              />
              <path
                d="M0,34 Q18,22 32,26 T62,16 T92,20 T120,8"
                fill="none"
                stroke="#10B981"
                strokeWidth="2"
              />
            </svg>
          </div>
          <div className="col-span-4 rounded-lg border border-border/60 bg-background/80 p-1.5 space-y-1">
            {[72, 28].map((pct, i) => (
              <div key={i} className="space-y-0.5">
                <span className="block h-1.5 w-full rounded bg-foreground/35" />
                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (url === '/whatsapp/bulk') {
    return (
      <div className="space-y-1.5 h-full flex flex-col justify-between">
        <div className="grid grid-cols-4 gap-1.5">
          {[
            'bg-rose-500/15 border-rose-500/30',
            'bg-amber-500/15 border-amber-500/30',
            'bg-emerald-500/15 border-emerald-500/30',
            'bg-violet-500/15 border-violet-500/30',
          ].map((cls, i) => (
            <div key={i} className={`rounded-md border p-1.5 space-y-1 ${cls}`}>
              <span className="block h-1 w-8 rounded bg-foreground/30" />
              <span className="block h-2 w-10 rounded bg-foreground/70" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5 flex-1">
          {[
            'border-rose-500/35 bg-rose-500/10',
            'border-amber-500/35 bg-amber-500/10',
            'border-emerald-500/35 bg-emerald-500/10',
            'border-rose-500/35 bg-rose-500/10',
            'border-emerald-500/35 bg-emerald-500/10',
            'border-blue-500/35 bg-blue-500/10',
          ].map((cls, i) => (
            <div
              key={i}
              className={`rounded-md border p-1.5 flex flex-col justify-between ${cls}`}
            >
              <span className="h-1.5 w-4/5 rounded bg-foreground/45" />
              <span className="h-2.5 w-full rounded bg-foreground/20" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (url === '/' || url === '/analytics' || url === '/avlplay-analytics') {
    return (
      <div className="space-y-1.5 h-full flex flex-col justify-between">
        <div className="grid grid-cols-4 gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-md border border-border/70 bg-background/80 p-1.5 space-y-1"
            >
              <span className="block h-1 w-7 rounded bg-muted-foreground/40" />
              <span className="block h-2.5 w-10 rounded bg-primary/70" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-12 gap-1.5 flex-1">
          <div className="col-span-8 rounded-lg border border-border/70 bg-background/80 p-2 flex items-end gap-1.5">
            {[45, 70, 52, 88, 65, 95, 78, 84].map((h, idx) => (
              <div
                key={idx}
                className="flex-1 rounded-t bg-gradient-to-t from-primary/60 to-primary"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
          <div className="col-span-4 rounded-lg border border-border/70 bg-background/80 p-1.5 flex flex-col justify-between">
            <span className="text-[8px] font-bold text-muted-foreground">Status Rede</span>
            <div className="space-y-1">
              <div className="text-[9px] font-bold text-foreground">
                {totalOutages > 0 ? `${totalOutages} rompimento(s)` : 'Rede Estável'}
              </div>
              <div className="text-[8px] text-amber-600 dark:text-amber-300 tabular-nums">
                {totalOffline} desconectados
              </div>
            </div>
            <div className="h-1.5 rounded-full bg-emerald-500/30 overflow-hidden">
              <div
                className={`h-full rounded-full ${totalOutages > 0 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                style={{ width: totalOutages > 0 ? '45%' : '94%' }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (url === '/ispfy/regiao' || url === '/ispfy/inteligencia') {
    return (
      <div className="space-y-1.5 h-full flex flex-col justify-between">
        <div
          className={`rounded-md border px-2 py-1 flex items-center justify-between text-[8px] font-bold ${
            totalOutages > 0
              ? 'border-rose-500/35 bg-rose-500/15 text-rose-600 dark:text-rose-300'
              : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
          }`}
        >
          <span>
            {totalOutages > 0
              ? `${totalOutages} alerta(s) em massa ativo(s)`
              : 'Monitoramento por Bairro / CTO ativo'}
          </span>
          <span>{totalOffline} off</span>
        </div>
        <div className="space-y-1.5 flex-1">
          {[92, 76, 88, 54].map((pct, i) => (
            <div
              key={i}
              className="rounded-md border border-border/60 bg-background/80 p-1.5 space-y-1"
            >
              <div className="flex justify-between">
                <span className="h-1.5 w-20 rounded bg-foreground/45" />
                <span className="text-[8px] font-mono text-muted-foreground">{pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full ${pct < 65 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (url === '/network-map') {
    return (
      <div className="relative rounded-lg border border-border/70 bg-slate-950/90 h-full overflow-hidden p-2">
        <svg viewBox="0 0 280 120" className="w-full h-full">
          <g stroke="#334155" strokeWidth="1" strokeDasharray="3 3">
            <line x1="35" y1="28" x2="115" y2="54" />
            <line x1="115" y1="54" x2="195" y2="34" />
            <line x1="115" y1="54" x2="165" y2="92" />
            <line x1="195" y1="34" x2="245" y2="80" />
          </g>
          <circle cx="35" cy="28" r="6" fill="#10B981" />
          <circle cx="115" cy="54" r="8" fill="#3B82F6" />
          <circle cx="195" cy="34" r="6" fill="#10B981" />
          <circle cx="165" cy="92" r="6" fill={totalOutages > 0 ? '#EF4444' : '#F59E0B'} />
          <circle cx="245" cy="80" r="6" fill="#10B981" />
        </svg>
        <span className="absolute bottom-1.5 left-2 px-1.5 py-0.5 rounded bg-black/60 text-[8px] font-mono text-emerald-400">
          Topologia OLT • CTOs • GPS
        </span>
      </div>
    );
  }

  if (url === '/bots') {
    return (
      <div className="grid grid-cols-2 gap-1.5 h-full">
        {['Josué IA', 'Régua PIX', 'Carência D-1', 'Sentinela 24h'].map((name, i) => (
          <div
            key={name}
            className="rounded-lg border border-border/70 bg-background/80 p-2 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-bold text-foreground">{name}</span>
              <span
                className={`w-5 h-2.5 rounded-full ${
                  i !== 2 ? 'bg-emerald-500/80' : 'bg-primary/60'
                }`}
              />
            </div>
            <div className="space-y-1">
              <span className="block h-1 w-full rounded bg-muted-foreground/30" />
              <span className="block h-1 w-2/3 rounded bg-muted-foreground/20" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (url === '/ispfy/consulta' || url === '/ispfy/explorer') {
    return (
      <div className="space-y-1.5 h-full flex flex-col">
        <div className="h-6 rounded-lg border border-primary/35 bg-background/85 px-2 flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-primary/60" />
          <span className="h-1.5 w-32 rounded bg-muted-foreground/40" />
        </div>
        <div className="grid grid-cols-3 gap-1.5 flex-1">
          {['Cadastro & PPPoE', 'Faturas & PIX', 'SmartOLT & O.S.'].map((card) => (
            <div
              key={card}
              className="rounded-lg border border-border/70 bg-background/80 p-1.5 space-y-1.5"
            >
              <span className="block text-[8px] font-bold text-primary truncate">{card}</span>
              <span className="block h-1.5 w-full rounded bg-foreground/30" />
              <span className="block h-1.5 w-4/5 rounded bg-foreground/20" />
              <span className="block h-3 w-full rounded bg-primary/15" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (url === '/movies' || url === '/series' || url === '/rewards-management') {
    return (
      <div className="grid grid-cols-4 gap-1.5 h-full">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="rounded-lg border border-border/70 bg-gradient-to-b from-primary/20 via-background/80 to-background p-1.5 flex flex-col justify-end"
          >
            <span className="block h-1.5 w-full rounded bg-foreground/50 mb-1" />
            <span className="block h-1 w-2/3 rounded bg-muted-foreground/40" />
          </div>
        ))}
      </div>
    );
  }

  // Fallback estruturado elegante (Tickets, Nova OS, Carência, Auditoria, DICI, Configs...)
  return (
    <div className="space-y-1.5 h-full flex flex-col justify-between">
      <div className="flex items-center justify-between rounded-md border border-border/70 bg-background/85 px-2 py-1.5">
        <span className="h-2 w-24 rounded bg-primary/50" />
        <div className="flex gap-1">
          <span className="h-3 w-8 rounded bg-secondary" />
          <span className="h-3 w-10 rounded bg-primary/70" />
        </div>
      </div>
      <div className="rounded-lg border border-border/70 bg-background/80 p-2 space-y-1.5 flex-1">
        {[0, 1, 2, 3].map((r) => (
          <div
            key={r}
            className="flex items-center justify-between gap-2 pb-1 border-b border-border/40 last:border-0 last:pb-0"
          >
            <span className="h-1.5 w-28 rounded bg-foreground/45" />
            <span className="h-2 w-12 rounded-full bg-emerald-500/25" />
          </div>
        ))}
      </div>
    </div>
  );
}

export const SidebarHoverPreview: React.FC<SidebarHoverPreviewProps> = ({
  target,
  isStarred,
  isCurrentRoute,
  totalUnreadCount,
  totalOffline,
  totalOutages,
  activeClientName,
  onMouseEnterPreview,
  onMouseLeavePreview,
  onNavigate,
  onDisablePreview,
}) => {
  const [, setRenderTick] = useState(0);

  // Revalida o badge de módulo pronto após disparar prefetch no hover
  useEffect(() => {
    if (!target) return;
    if (isRoutePrefetched(target.item.url)) return;
    const t = window.setTimeout(() => setRenderTick((n) => n + 1), 350);
    return () => window.clearTimeout(t);
  }, [target]);

  if (typeof document === 'undefined') return null;

  const viewportH = window.innerHeight || 800;
  const viewportW = window.innerWidth || 1280;
  const cardWidth = 348;
  const leftPos = target
    ? Math.min(viewportW - cardWidth - 16, target.anchorRight + 10)
    : 0;
  const topPos = target
    ? Math.max(12, Math.min(viewportH - 320, target.anchorTop - 24))
    : 0;

  const routeMeta = target
    ? ROUTE_INFO[target.item.url] || {
        title: target.item.title,
        subtitle: 'Módulo do sistema AVL Telecom',
        category: 'Sistema',
      }
    : null;

  const Icon = target?.item.icon;
  const cached = target ? isRoutePrefetched(target.item.url) : false;

  return createPortal(
    <AnimatePresence>
      {target && routeMeta && Icon && (
        <motion.div
          key="sidebar-hover-preview-card"
          initial={{ opacity: 0, x: -6, scale: 0.97 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: -4, scale: 0.98 }}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          onMouseEnter={onMouseEnterPreview}
          onMouseLeave={onMouseLeavePreview}
          style={{
            position: 'fixed',
            top: topPos,
            left: leftPos,
            width: cardWidth,
            zIndex: 60,
          }}
          className="rounded-2xl border border-border/80 bg-popover/95 backdrop-blur-2xl shadow-[0_22px_54px_-16px_rgba(15,23,42,0.42)] dark:shadow-[0_26px_60px_-14px_rgba(0,0,0,0.78)] overflow-hidden select-none"
        >
          {/* Barra estilo janela desktop (clicável para navegar direto) */}
          <button
            type="button"
            onClick={() => onNavigate(target.targetUrl)}
            className="w-full text-left block group focus:outline-none"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border/60 bg-muted/45">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
                <span className="ml-1.5 text-[10px] font-mono text-muted-foreground truncate max-w-[140px]">
                  {target.item.url}
                </span>
              </div>
              <Badge
                variant="outline"
                className={`h-4 px-1.5 text-[9px] font-semibold gap-1 ${
                  cached
                    ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                    : 'bg-secondary text-muted-foreground border-border/70'
                }`}
              >
                <Zap className="w-2.5 h-2.5" />
                {cached ? 'Pronta' : 'Carregando'}
              </Badge>
            </div>

            {/* Miniatura fiel do layout da tela */}
            <div className="p-2.5 bg-muted/25">
              <div className="h-[146px] rounded-xl border border-border/65 bg-card/75 p-2.5 overflow-hidden group-hover:border-primary/45 transition-colors">
                <ScreenBlueprint
                  url={target.item.url}
                  totalUnreadCount={totalUnreadCount}
                  totalOffline={totalOffline}
                  totalOutages={totalOutages}
                  activeClientName={activeClientName}
                />
              </div>
            </div>

            {/* Título & Resumo */}
            <div className="px-3.5 pb-2.5 pt-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-primary/12 text-primary flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-bold text-foreground truncate">
                    {routeMeta.title}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isStarred && <Star className="w-3 h-3 fill-amber-400 text-amber-500" />}
                  {isCurrentRoute && (
                    <Badge className="h-4 px-1.5 text-[9px] bg-primary text-primary-foreground">
                      Aberta
                    </Badge>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground line-clamp-2 leading-snug">
                {routeMeta.subtitle}
              </p>
            </div>
          </button>

          {/* Rodapé com ação opcional rápida */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-t border-border/60 bg-muted/30 text-[10.5px]">
            <span className="text-muted-foreground">
              {routeMeta.category ? `${routeMeta.category} • ` : ''}Clique para abrir
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDisablePreview();
              }}
              className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground font-medium transition-colors"
              title="Desativar janelinhas de pré-visualização na sidebar"
            >
              <EyeOff className="w-3 h-3" />
              Desativar prévias
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
