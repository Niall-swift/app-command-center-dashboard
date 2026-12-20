import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { useTheme } from 'next-themes';
import { db } from '@/config/firebase';
import { useAuth } from '@/contexts/AuthContext';
import type { PageTransitionStyle } from '@/config/pageTransitions';
import {
  playConfiguredMenuClickSound,
  syncRuntimeSoundSettings,
  type ErrorSoundId,
  type MenuClickSoundId,
  type NotificationSoundId,
  type OutageSirenSoundId,
} from '@/utils/soundEngine';

export type BuiltInAccentPresetId = 'blue' | 'emerald' | 'violet' | 'amber' | 'rose' | 'graphite';
export type AccentPresetId = BuiltInAccentPresetId | 'custom';
export type DarkSurfaceMode = 'default' | 'oled';
export type DensityMode = 'compact' | 'comfortable' | 'spacious';
export type FontScaleMode = 'sm' | 'md' | 'lg';
export type RadiusMode = 'sharp' | 'soft' | 'round';
export type CanvasPatternMode = 'clean' | 'dots';
export type SplashBgPreset = 'picsum' | 'obsidian' | 'accent' | 'custom';
export type AutoLockMinutes = 0 | 2 | 5 | 10 | 15 | 30;
export type WorkspaceMode = 'all' | 'atendimento' | 'noc' | 'financeiro';
export type NotificationStyleMode = 'modern' | 'glass' | 'solid' | 'minimal' | 'pill';
export type NotificationPositionMode = 'top-right' | 'top-center' | 'bottom-right' | 'bottom-center';
export type SidebarStyleMode = 'modern' | 'glass' | 'floating' | 'obsidian' | 'minimal';
export type SidebarActiveStyleMode = 'beam' | 'gradient' | 'soft' | 'outline';
export type SidebarWidthMode = 'compact' | 'default' | 'wide';
export type SidebarCollapseMode = 'icon' | 'offcanvas';
export type SidebarItemDensity = 'compact' | 'comfortable';
export type HeaderStyleMode = 'modern' | 'glass' | 'floating' | 'minimal';
export type CursorStyleMode = 'system' | 'halo' | 'arrow' | 'spotlight' | 'crosshair' | 'retro';
export type CursorSizeMode = 'sm' | 'md' | 'lg';
export type CursorColorMode = 'accent' | 'custom';

export const SIDEBAR_WIDTH_VALUES: Record<SidebarWidthMode, string> = {
  compact: '14.5rem',
  default: '16.5rem',
  wide: '18.5rem',
};

export interface WorkspaceModeConfig {
  id: WorkspaceMode;
  label: string;
  shortLabel: string;
  description: string;
  /** null = exibe todos os grupos do sistema */
  routes: string[] | null;
}

export const WORKSPACE_MODES: WorkspaceModeConfig[] = [
  {
    id: 'all',
    label: 'Completo',
    shortLabel: 'Todos',
    description: 'Todos os módulos da AVL',
    routes: null,
  },
  {
    id: 'atendimento',
    label: 'Atendimento',
    shortLabel: 'Chat',
    description: 'Chat, Ficha 360°, ISPFY Web, Nova O.S. e Bots',
    routes: [
      '/',
      '/chat',
      '/ispfy/consulta',
      '/ispfy/web',
      '/ispfy/nova-os',
      '/ispfy/tickets',
      '/ispfy/carencia',
      '/whatsapp/bulk',
      '/bots',
      '/requests',
    ],
  },
  {
    id: 'noc',
    label: 'NOC & Rede',
    shortLabel: 'NOC',
    description: 'Bairros/Quedas, CTO, Mapa, ISPFY Web e O.S.',
    routes: [
      '/',
      '/ispfy/regiao',
      '/ispfy/inteligencia',
      '/network-map',
      '/ispfy/nova-os',
      '/ispfy/tickets',
      '/technical-support',
      '/ispfy/consulta',
      '/ispfy/web',
      '/chat',
    ],
  },
  {
    id: 'financeiro',
    label: 'Financeiro',
    shortLabel: 'Fin.',
    description: 'Caixa, ISPFY Web, Vencimentos, Carência e DICI',
    routes: [
      '/',
      '/ispfy/financeiro',
      '/ispfy/consulta',
      '/ispfy/web',
      '/ispfy/vencimentos',
      '/ispfy/carencia',
      '/ispfy/auditoria',
      '/ispfy/dici',
      '/ispfy/exportar-ativos',
      '/whatsapp/bulk',
    ],
  },
];

export interface UiPreferences {
  accent: AccentPresetId;
  customAccentColor: string;
  boldText: boolean;
  darkSurface: DarkSurfaceMode;
  density: DensityMode;
  fontScale: FontScaleMode;
  radius: RadiusMode;
  canvasPattern: CanvasPatternMode;
  showHeaderSubtitle: boolean;
  headerStyle: HeaderStyleMode;
  headerCompact: boolean;
  headerShowIcon: boolean;
  headerShowSearch: boolean;
  headerShowThemeToggle: boolean;
  showQuickOsFab: boolean;
  headerCompactStatus: boolean;
  reducedMotion: boolean;
  pageTransitionStyle: PageTransitionStyle;
  defaultHomeRoute: string;
  workspaceMode: WorkspaceMode;
  favoriteRoutes: string[];
  autoLockMinutes: AutoLockMinutes;
  splashBgPreset: SplashBgPreset;
  splashCustomBgUrl: string;
  notificationSound: NotificationSoundId;
  notificationVolume: number;
  notificationStyle: NotificationStyleMode;
  notificationPosition: NotificationPositionMode;
  errorSound: ErrorSoundId;
  errorVolume: number;
  menuClickSound: MenuClickSoundId;
  menuClickVolume: number;
  outageSirenSound: OutageSirenSoundId;
  sirenVolume: number;
  leanMode: boolean;
  sidebarStyle: SidebarStyleMode;
  sidebarActiveStyle: SidebarActiveStyleMode;
  sidebarWidth: SidebarWidthMode;
  sidebarCollapseMode: SidebarCollapseMode;
  sidebarDensity: SidebarItemDensity;
  sidebarPinned: boolean;
  sidebarShowSearch: boolean;
  sidebarShowWorkspaceModes: boolean;
  sidebarShowBadges: boolean;
  sidebarShowStatusCard: boolean;
  sidebarFlatList: boolean;
  sidebarHideUserCard: boolean;
  sidebarHoverPreview: boolean;
  sidebarHoverPreviewDefaultOffV2?: boolean;
  hiddenSidebarGroups: string[];
  cursorStyle: CursorStyleMode;
  cursorSize: CursorSizeMode;
  cursorColorMode: CursorColorMode;
  cursorCustomColor: string;
  cursorClickEffect: boolean;
  cursorTrail: boolean;
}

export interface AccentPresetConfig {
  id: BuiltInAccentPresetId;
  label: string;
  swatch: string;
  lightPrimary: string;
  lightForeground: string;
  darkPrimary: string;
  darkForeground: string;
}

export const ACCENT_PRESETS: Record<BuiltInAccentPresetId, AccentPresetConfig> = {
  blue: {
    id: 'blue',
    label: 'Azul',
    swatch: '#3B82F6',
    lightPrimary: '221 83% 53%',
    lightForeground: '210 40% 98%',
    darkPrimary: '217 91% 60%',
    darkForeground: '0 0% 100%',
  },
  emerald: {
    id: 'emerald',
    label: 'Esmeralda',
    swatch: '#10B981',
    lightPrimary: '160 84% 36%',
    lightForeground: '0 0% 100%',
    darkPrimary: '158 76% 46%',
    darkForeground: '160 80% 6%',
  },
  violet: {
    id: 'violet',
    label: 'Violeta',
    swatch: '#8B5CF6',
    lightPrimary: '258 84% 58%',
    lightForeground: '0 0% 100%',
    darkPrimary: '255 92% 70%',
    darkForeground: '0 0% 100%',
  },
  amber: {
    id: 'amber',
    label: 'Âmbar',
    swatch: '#F59E0B',
    lightPrimary: '32 95% 44%',
    lightForeground: '0 0% 100%',
    darkPrimary: '38 92% 55%',
    darkForeground: '24 45% 8%',
  },
  rose: {
    id: 'rose',
    label: 'Rosa',
    swatch: '#F43F5E',
    lightPrimary: '346 77% 50%',
    lightForeground: '0 0% 100%',
    darkPrimary: '349 89% 64%',
    darkForeground: '0 0% 100%',
  },
  graphite: {
    id: 'graphite',
    label: 'Grafite',
    swatch: '#64748B',
    lightPrimary: '222 24% 20%',
    lightForeground: '0 0% 100%',
    darkPrimary: '210 20% 88%',
    darkForeground: '222 30% 10%',
  },
};

export const RADIUS_VALUES: Record<RadiusMode, string> = {
  sharp: '0.4rem',
  soft: '0.75rem',
  round: '1.1rem',
};

export function normalizeHexColor(raw: unknown, fallback = '#3B82F6'): string {
  const cleaned = String(raw || '').trim();
  const shortMatch = cleaned.match(/^#?([0-9a-f]{3})$/i);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const fullMatch = cleaned.match(/^#?([0-9a-f]{6})$/i);
  if (fullMatch) {
    return `#${fullMatch[1]}`.toUpperCase();
  }
  return fallback.toUpperCase();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHexColor(hex);
  const num = parseInt(safe.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function hexToHslString(hex: string): string {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

function getContrastingForegroundHsl(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.36 ? '222 47% 11%' : '0 0% 100%';
}

export function resolveAccentTokens(
  accent: AccentPresetId,
  customHex: string,
  isDark: boolean
): { swatch: string; primaryHsl: string; foregroundHsl: string } {
  if (accent === 'custom') {
    const swatch = normalizeHexColor(customHex);
    return {
      swatch,
      primaryHsl: hexToHslString(swatch),
      foregroundHsl: getContrastingForegroundHsl(swatch),
    };
  }
  const preset = ACCENT_PRESETS[accent] || ACCENT_PRESETS.blue;
  return {
    swatch: preset.swatch,
    primaryHsl: isDark ? preset.darkPrimary : preset.lightPrimary,
    foregroundHsl: isDark ? preset.darkForeground : preset.lightForeground,
  };
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  accent: 'blue',
  customAccentColor: '#3B82F6',
  boldText: false,
  darkSurface: 'default',
  density: 'comfortable',
  fontScale: 'md',
  radius: 'soft',
  canvasPattern: 'clean',
  showHeaderSubtitle: false,
  headerStyle: 'modern',
  headerCompact: false,
  headerShowIcon: true,
  headerShowSearch: true,
  headerShowThemeToggle: true,
  showQuickOsFab: true,
  headerCompactStatus: true,
  reducedMotion: false,
  pageTransitionStyle: 'apple',
  defaultHomeRoute: '/',
  workspaceMode: 'all',
  favoriteRoutes: [],
  autoLockMinutes: 10,
  splashBgPreset: 'picsum',
  splashCustomBgUrl: '',
  notificationSound: 'tri-chime',
  notificationVolume: 75,
  notificationStyle: 'modern',
  notificationPosition: 'top-right',
  errorSound: 'descending-chime',
  errorVolume: 70,
  menuClickSound: 'apple-pop',
  menuClickVolume: 45,
  outageSirenSound: 'noc-classic',
  sirenVolume: 90,
  leanMode: false,
  sidebarStyle: 'modern',
  sidebarActiveStyle: 'beam',
  sidebarWidth: 'default',
  sidebarCollapseMode: 'icon',
  sidebarDensity: 'comfortable',
  sidebarPinned: true,
  sidebarShowSearch: true,
  sidebarShowWorkspaceModes: true,
  sidebarShowBadges: true,
  sidebarShowStatusCard: true,
  sidebarFlatList: false,
  sidebarHideUserCard: false,
  sidebarHoverPreview: false,
  sidebarHoverPreviewDefaultOffV2: true,
  hiddenSidebarGroups: [],
  cursorStyle: 'system',
  cursorSize: 'md',
  cursorColorMode: 'accent',
  cursorCustomColor: '#3B82F6',
  cursorClickEffect: true,
  cursorTrail: true,
};

const STORAGE_PREFIX = 'avl_ui_preferences_v1_';
const VALID_ACCENTS = new Set<AccentPresetId>([
  ...(Object.keys(ACCENT_PRESETS) as BuiltInAccentPresetId[]),
  'custom',
]);
const VALID_SURFACES = new Set<DarkSurfaceMode>(['default', 'oled']);
const VALID_DENSITIES = new Set<DensityMode>(['compact', 'comfortable', 'spacious']);
const VALID_SCALES = new Set<FontScaleMode>(['sm', 'md', 'lg']);
const VALID_RADII = new Set<RadiusMode>(['sharp', 'soft', 'round']);
const VALID_PATTERNS = new Set<CanvasPatternMode>(['clean', 'dots']);
const VALID_SPLASH_BGS = new Set<SplashBgPreset>(['picsum', 'obsidian', 'accent', 'custom']);
const VALID_LOCKS = new Set<AutoLockMinutes>([0, 2, 5, 10, 15, 30]);
const VALID_MODES = new Set<WorkspaceMode>(['all', 'atendimento', 'noc', 'financeiro']);
const VALID_NOTIF_SOUNDS = new Set<NotificationSoundId>([
  'tri-chime',
  'glass-ping',
  'whatsapp-pop',
  'soft-bell',
  'digital-ping',
  'subtle-tap',
  'none',
]);
const VALID_NOTIF_STYLES = new Set<NotificationStyleMode>([
  'modern',
  'glass',
  'solid',
  'minimal',
  'pill',
]);
const VALID_NOTIF_POSITIONS = new Set<NotificationPositionMode>([
  'top-right',
  'top-center',
  'bottom-right',
  'bottom-center',
]);
const VALID_ERROR_SOUNDS = new Set<ErrorSoundId>([
  'descending-chime',
  'soft-thud',
  'double-buzz',
  'system-bonk',
  'retro-fail',
  'none',
]);
const VALID_MENU_CLICK_SOUNDS = new Set<MenuClickSoundId>([
  'apple-pop',
  'mechanical-tick',
  'glass-tap',
  'marimba-blip',
  'soft-click',
  'none',
]);
const VALID_SIREN_SOUNDS = new Set<OutageSirenSoundId>([
  'noc-classic',
  'police-wail',
  'radar-sonar',
  'industrial-klaxon',
  'chime-urgent',
  'nuclear-pulse',
  'none',
]);
const VALID_SIDEBAR_STYLES = new Set<SidebarStyleMode>([
  'modern',
  'glass',
  'floating',
  'obsidian',
  'minimal',
]);
const VALID_SIDEBAR_ACTIVE_STYLES = new Set<SidebarActiveStyleMode>([
  'beam',
  'gradient',
  'soft',
  'outline',
]);
const VALID_SIDEBAR_WIDTHS = new Set<SidebarWidthMode>(['compact', 'default', 'wide']);
const VALID_SIDEBAR_COLLAPSE = new Set<SidebarCollapseMode>(['icon', 'offcanvas']);
const VALID_SIDEBAR_DENSITIES = new Set<SidebarItemDensity>(['compact', 'comfortable']);
const VALID_HEADER_STYLES = new Set<HeaderStyleMode>(['modern', 'glass', 'floating', 'minimal']);
const VALID_CURSOR_STYLES = new Set<CursorStyleMode>([
  'system',
  'halo',
  'arrow',
  'spotlight',
  'crosshair',
  'retro',
]);
const VALID_PAGE_TRANSITION_STYLES = new Set<PageTransitionStyle>([
  'apple',
  'slide',
  'zoom',
  'fade',
  'none',
]);
const VALID_CURSOR_SIZES = new Set<CursorSizeMode>(['sm', 'md', 'lg']);
const VALID_CURSOR_COLOR_MODES = new Set<CursorColorMode>(['accent', 'custom']);
const VALID_GROUP_IDS = new Set(['noc', 'atendimento', 'ispfy_financeiro', 'engajamento', 'sistema']);

function clampPercent(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function sanitizePreferences(raw: unknown): UiPreferences {
  if (!raw || typeof raw !== 'object') return DEFAULT_UI_PREFERENCES;
  const obj = raw as Partial<UiPreferences>;
  const hasHoverPreviewDefaultOffV2 = obj.sidebarHoverPreviewDefaultOffV2 === true;

  const rawCustomUrl = typeof obj.splashCustomBgUrl === 'string' ? obj.splashCustomBgUrl.trim() : '';
  const safeCustomUrl = /^https?:\/\//i.test(rawCustomUrl) ? rawCustomUrl.slice(0, 1024) : '';
  const rawHome = typeof obj.defaultHomeRoute === 'string' ? obj.defaultHomeRoute.trim() : '/';
  const safeHome = rawHome.startsWith('/') ? rawHome : '/';
  const safeFavorites = Array.isArray(obj.favoriteRoutes)
    ? Array.from(
        new Set(
          obj.favoriteRoutes
            .filter((item): item is string => typeof item === 'string' && item.startsWith('/'))
            .map((item) => item.trim())
        )
      ).slice(0, 12)
    : DEFAULT_UI_PREFERENCES.favoriteRoutes;

  return {
    accent:
      typeof obj.accent === 'string' && VALID_ACCENTS.has(obj.accent as AccentPresetId)
        ? (obj.accent as AccentPresetId)
        : DEFAULT_UI_PREFERENCES.accent,
    customAccentColor: normalizeHexColor(
      obj.customAccentColor,
      DEFAULT_UI_PREFERENCES.customAccentColor
    ),
    boldText:
      typeof obj.boldText === 'boolean' ? obj.boldText : DEFAULT_UI_PREFERENCES.boldText,
    darkSurface:
      typeof obj.darkSurface === 'string' && VALID_SURFACES.has(obj.darkSurface as DarkSurfaceMode)
        ? (obj.darkSurface as DarkSurfaceMode)
        : DEFAULT_UI_PREFERENCES.darkSurface,
    density:
      typeof obj.density === 'string' && VALID_DENSITIES.has(obj.density as DensityMode)
        ? (obj.density as DensityMode)
        : DEFAULT_UI_PREFERENCES.density,
    fontScale:
      typeof obj.fontScale === 'string' && VALID_SCALES.has(obj.fontScale as FontScaleMode)
        ? (obj.fontScale as FontScaleMode)
        : DEFAULT_UI_PREFERENCES.fontScale,
    radius:
      typeof obj.radius === 'string' && VALID_RADII.has(obj.radius as RadiusMode)
        ? (obj.radius as RadiusMode)
        : DEFAULT_UI_PREFERENCES.radius,
    canvasPattern:
      typeof obj.canvasPattern === 'string' &&
      VALID_PATTERNS.has(obj.canvasPattern as CanvasPatternMode)
        ? (obj.canvasPattern as CanvasPatternMode)
        : DEFAULT_UI_PREFERENCES.canvasPattern,
    showHeaderSubtitle:
      typeof obj.showHeaderSubtitle === 'boolean'
        ? obj.showHeaderSubtitle
        : DEFAULT_UI_PREFERENCES.showHeaderSubtitle,
    headerStyle:
      typeof obj.headerStyle === 'string' &&
      VALID_HEADER_STYLES.has(obj.headerStyle as HeaderStyleMode)
        ? (obj.headerStyle as HeaderStyleMode)
        : DEFAULT_UI_PREFERENCES.headerStyle,
    headerCompact:
      typeof obj.headerCompact === 'boolean'
        ? obj.headerCompact
        : DEFAULT_UI_PREFERENCES.headerCompact,
    headerShowIcon:
      typeof obj.headerShowIcon === 'boolean'
        ? obj.headerShowIcon
        : DEFAULT_UI_PREFERENCES.headerShowIcon,
    headerShowSearch:
      typeof obj.headerShowSearch === 'boolean'
        ? obj.headerShowSearch
        : DEFAULT_UI_PREFERENCES.headerShowSearch,
    headerShowThemeToggle:
      typeof obj.headerShowThemeToggle === 'boolean'
        ? obj.headerShowThemeToggle
        : DEFAULT_UI_PREFERENCES.headerShowThemeToggle,
    showQuickOsFab:
      typeof obj.showQuickOsFab === 'boolean'
        ? obj.showQuickOsFab
        : DEFAULT_UI_PREFERENCES.showQuickOsFab,
    headerCompactStatus:
      typeof obj.headerCompactStatus === 'boolean'
        ? obj.headerCompactStatus
        : DEFAULT_UI_PREFERENCES.headerCompactStatus,
    reducedMotion:
      typeof obj.reducedMotion === 'boolean'
        ? obj.reducedMotion
        : DEFAULT_UI_PREFERENCES.reducedMotion,
    pageTransitionStyle:
      typeof obj.pageTransitionStyle === 'string' &&
      VALID_PAGE_TRANSITION_STYLES.has(obj.pageTransitionStyle as PageTransitionStyle)
        ? (obj.pageTransitionStyle as PageTransitionStyle)
        : DEFAULT_UI_PREFERENCES.pageTransitionStyle,
    defaultHomeRoute: safeHome,
    workspaceMode:
      typeof obj.workspaceMode === 'string' && VALID_MODES.has(obj.workspaceMode as WorkspaceMode)
        ? (obj.workspaceMode as WorkspaceMode)
        : DEFAULT_UI_PREFERENCES.workspaceMode,
    favoriteRoutes: safeFavorites,
    autoLockMinutes:
      typeof obj.autoLockMinutes === 'number' &&
      VALID_LOCKS.has(obj.autoLockMinutes as AutoLockMinutes)
        ? (obj.autoLockMinutes as AutoLockMinutes)
        : DEFAULT_UI_PREFERENCES.autoLockMinutes,
    splashBgPreset:
      typeof obj.splashBgPreset === 'string' &&
      VALID_SPLASH_BGS.has(obj.splashBgPreset as SplashBgPreset)
        ? (obj.splashBgPreset as SplashBgPreset)
        : DEFAULT_UI_PREFERENCES.splashBgPreset,
    splashCustomBgUrl: safeCustomUrl,
    notificationSound:
      typeof obj.notificationSound === 'string' &&
      VALID_NOTIF_SOUNDS.has(obj.notificationSound as NotificationSoundId)
        ? (obj.notificationSound as NotificationSoundId)
        : DEFAULT_UI_PREFERENCES.notificationSound,
    notificationVolume: clampPercent(
      obj.notificationVolume,
      DEFAULT_UI_PREFERENCES.notificationVolume
    ),
    notificationStyle:
      typeof obj.notificationStyle === 'string' &&
      VALID_NOTIF_STYLES.has(obj.notificationStyle as NotificationStyleMode)
        ? (obj.notificationStyle as NotificationStyleMode)
        : DEFAULT_UI_PREFERENCES.notificationStyle,
    notificationPosition:
      typeof obj.notificationPosition === 'string' &&
      VALID_NOTIF_POSITIONS.has(obj.notificationPosition as NotificationPositionMode)
        ? (obj.notificationPosition as NotificationPositionMode)
        : DEFAULT_UI_PREFERENCES.notificationPosition,
    errorSound:
      typeof obj.errorSound === 'string' &&
      VALID_ERROR_SOUNDS.has(obj.errorSound as ErrorSoundId)
        ? (obj.errorSound as ErrorSoundId)
        : DEFAULT_UI_PREFERENCES.errorSound,
    errorVolume: clampPercent(obj.errorVolume, DEFAULT_UI_PREFERENCES.errorVolume),
    menuClickSound:
      typeof obj.menuClickSound === 'string' &&
      VALID_MENU_CLICK_SOUNDS.has(obj.menuClickSound as MenuClickSoundId)
        ? (obj.menuClickSound as MenuClickSoundId)
        : DEFAULT_UI_PREFERENCES.menuClickSound,
    menuClickVolume: clampPercent(obj.menuClickVolume, DEFAULT_UI_PREFERENCES.menuClickVolume),
    outageSirenSound:
      typeof obj.outageSirenSound === 'string' &&
      VALID_SIREN_SOUNDS.has(obj.outageSirenSound as OutageSirenSoundId)
        ? (obj.outageSirenSound as OutageSirenSoundId)
        : DEFAULT_UI_PREFERENCES.outageSirenSound,
    sirenVolume: clampPercent(obj.sirenVolume, DEFAULT_UI_PREFERENCES.sirenVolume),
    leanMode:
      typeof obj.leanMode === 'boolean' ? obj.leanMode : DEFAULT_UI_PREFERENCES.leanMode,
    sidebarStyle:
      typeof obj.sidebarStyle === 'string' &&
      VALID_SIDEBAR_STYLES.has(obj.sidebarStyle as SidebarStyleMode)
        ? (obj.sidebarStyle as SidebarStyleMode)
        : DEFAULT_UI_PREFERENCES.sidebarStyle,
    sidebarActiveStyle:
      typeof obj.sidebarActiveStyle === 'string' &&
      VALID_SIDEBAR_ACTIVE_STYLES.has(obj.sidebarActiveStyle as SidebarActiveStyleMode)
        ? (obj.sidebarActiveStyle as SidebarActiveStyleMode)
        : DEFAULT_UI_PREFERENCES.sidebarActiveStyle,
    sidebarWidth:
      typeof obj.sidebarWidth === 'string' &&
      VALID_SIDEBAR_WIDTHS.has(obj.sidebarWidth as SidebarWidthMode)
        ? (obj.sidebarWidth as SidebarWidthMode)
        : DEFAULT_UI_PREFERENCES.sidebarWidth,
    sidebarCollapseMode:
      typeof obj.sidebarCollapseMode === 'string' &&
      VALID_SIDEBAR_COLLAPSE.has(obj.sidebarCollapseMode as SidebarCollapseMode)
        ? (obj.sidebarCollapseMode as SidebarCollapseMode)
        : DEFAULT_UI_PREFERENCES.sidebarCollapseMode,
    sidebarDensity:
      typeof obj.sidebarDensity === 'string' &&
      VALID_SIDEBAR_DENSITIES.has(obj.sidebarDensity as SidebarItemDensity)
        ? (obj.sidebarDensity as SidebarItemDensity)
        : DEFAULT_UI_PREFERENCES.sidebarDensity,
    sidebarPinned:
      typeof obj.sidebarPinned === 'boolean'
        ? obj.sidebarPinned
        : DEFAULT_UI_PREFERENCES.sidebarPinned,
    sidebarShowSearch:
      typeof obj.sidebarShowSearch === 'boolean'
        ? obj.sidebarShowSearch
        : DEFAULT_UI_PREFERENCES.sidebarShowSearch,
    sidebarShowWorkspaceModes:
      typeof obj.sidebarShowWorkspaceModes === 'boolean'
        ? obj.sidebarShowWorkspaceModes
        : DEFAULT_UI_PREFERENCES.sidebarShowWorkspaceModes,
    sidebarShowBadges:
      typeof obj.sidebarShowBadges === 'boolean'
        ? obj.sidebarShowBadges
        : DEFAULT_UI_PREFERENCES.sidebarShowBadges,
    sidebarShowStatusCard:
      typeof obj.sidebarShowStatusCard === 'boolean'
        ? obj.sidebarShowStatusCard
        : DEFAULT_UI_PREFERENCES.sidebarShowStatusCard,
    sidebarFlatList:
      typeof obj.sidebarFlatList === 'boolean'
        ? obj.sidebarFlatList
        : DEFAULT_UI_PREFERENCES.sidebarFlatList,
    sidebarHideUserCard:
      typeof obj.sidebarHideUserCard === 'boolean'
        ? obj.sidebarHideUserCard
        : DEFAULT_UI_PREFERENCES.sidebarHideUserCard,
    sidebarHoverPreview:
      hasHoverPreviewDefaultOffV2 && typeof obj.sidebarHoverPreview === 'boolean'
        ? obj.sidebarHoverPreview
        : DEFAULT_UI_PREFERENCES.sidebarHoverPreview,
    sidebarHoverPreviewDefaultOffV2: true,
    hiddenSidebarGroups: Array.isArray(obj.hiddenSidebarGroups)
      ? Array.from(
          new Set(
            obj.hiddenSidebarGroups.filter(
              (item): item is string => typeof item === 'string' && VALID_GROUP_IDS.has(item)
            )
          )
        )
      : DEFAULT_UI_PREFERENCES.hiddenSidebarGroups,
    cursorStyle:
      typeof obj.cursorStyle === 'string' &&
      VALID_CURSOR_STYLES.has(obj.cursorStyle as CursorStyleMode)
        ? (obj.cursorStyle as CursorStyleMode)
        : DEFAULT_UI_PREFERENCES.cursorStyle,
    cursorSize:
      typeof obj.cursorSize === 'string' && VALID_CURSOR_SIZES.has(obj.cursorSize as CursorSizeMode)
        ? (obj.cursorSize as CursorSizeMode)
        : DEFAULT_UI_PREFERENCES.cursorSize,
    cursorColorMode:
      typeof obj.cursorColorMode === 'string' &&
      VALID_CURSOR_COLOR_MODES.has(obj.cursorColorMode as CursorColorMode)
        ? (obj.cursorColorMode as CursorColorMode)
        : DEFAULT_UI_PREFERENCES.cursorColorMode,
    cursorCustomColor: normalizeHexColor(
      obj.cursorCustomColor,
      DEFAULT_UI_PREFERENCES.cursorCustomColor
    ),
    cursorClickEffect:
      typeof obj.cursorClickEffect === 'boolean'
        ? obj.cursorClickEffect
        : DEFAULT_UI_PREFERENCES.cursorClickEffect,
    cursorTrail:
      typeof obj.cursorTrail === 'boolean' ? obj.cursorTrail : DEFAULT_UI_PREFERENCES.cursorTrail,
  };
}

function readLocalPreferences(uid: string): UiPreferences {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return DEFAULT_UI_PREFERENCES;
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_UI_PREFERENCES;
  }
}

function writeLocalPreferences(uid: string, prefs: UiPreferences): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(prefs));
  } catch {
    // noop
  }
}

interface UiPreferencesContextValue {
  preferences: UiPreferences;
  updatePreferences: (patch: Partial<UiPreferences>) => void;
  toggleFavoriteRoute: (route: string) => void;
  resetPreferences: () => void;
}

const UiPreferencesContext = createContext<UiPreferencesContextValue | undefined>(undefined);

// eslint-disable-next-line react-refresh/only-export-components
export function useUiPreferences(): UiPreferencesContextValue {
  const ctx = useContext(UiPreferencesContext);
  if (!ctx) {
    throw new Error('useUiPreferences deve ser usado dentro de UiPreferencesProvider');
  }
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useOptionalUiPreferences(): UiPreferencesContextValue | undefined {
  return useContext(UiPreferencesContext);
}

export const UiPreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, panelProfile, pinUnlocked, lockScreen } = useAuth();
  const { resolvedTheme } = useTheme();
  const uid = user?.uid || 'guest';

  const [preferences, setPreferences] = useState<UiPreferences>(() => readLocalPreferences(uid));
  const prefsRef = useRef(preferences);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    prefsRef.current = preferences;
  }, [preferences]);

  // Carrega do localStorage imediatamente e sincroniza na nuvem (Firestore) por usuário
  useEffect(() => {
    const local = readLocalPreferences(uid);
    setPreferences(local);

    if (!user?.uid) return;

    const docRef = doc(db, 'bot_config', `ui_preferences_${user.uid}`);
    const unsub = onSnapshot(
      docRef,
      (snap) => {
        if (!snap.exists()) return;
        const remote = sanitizePreferences(snap.data());
        setPreferences(remote);
        writeLocalPreferences(uid, remote);
      },
      () => undefined
    );

    return () => {
      unsub();
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [uid, user?.uid]);

  // Aplica tokens de tema, cor principal, superfície OLED, densidade, fonte e animações no <html>
  useEffect(() => {
    const root = document.documentElement;
    const isDark = resolvedTheme === 'dark';
    const { primaryHsl, foregroundHsl: primaryFgHsl } = resolveAccentTokens(
      preferences.accent,
      preferences.customAccentColor,
      isDark
    );

    root.style.setProperty('--primary', primaryHsl);
    root.style.setProperty('--primary-foreground', primaryFgHsl);
    root.style.setProperty('--ring', primaryHsl);
    root.style.setProperty('--sidebar-primary', primaryHsl);
    root.style.setProperty('--sidebar-primary-foreground', primaryFgHsl);
    root.style.setProperty('--sidebar-ring', primaryHsl);
    root.style.setProperty('--radius', RADIUS_VALUES[preferences.radius] || RADIUS_VALUES.soft);

    root.dataset.surface = preferences.darkSurface;
    root.dataset.density = preferences.density;
    root.dataset.fontScale = preferences.fontScale;
    root.dataset.boldText = preferences.boldText ? 'true' : 'false';
    root.dataset.canvasPattern = preferences.canvasPattern;
    root.dataset.reducedMotion = preferences.reducedMotion ? 'true' : 'false';
    root.dataset.notificationStyle = preferences.notificationStyle;
    root.dataset.sidebarStyle = preferences.sidebarStyle;
    root.dataset.headerStyle = preferences.headerStyle;
    root.dataset.leanMode = preferences.leanMode ? 'true' : 'false';
    root.dataset.cursorStyle = preferences.cursorStyle;

    syncRuntimeSoundSettings({
      errorSound: preferences.errorSound,
      errorVolume: preferences.errorVolume,
      menuClickSound: preferences.menuClickSound,
      menuClickVolume: preferences.menuClickVolume,
    });
  }, [preferences, resolvedTheme]);

  // Teque tátil discreto ao clicar em menus, abas e opções de navegação
  useEffect(() => {
    if (preferences.menuClickSound === 'none' || preferences.menuClickVolume <= 0) {
      return;
    }

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-no-menu-sound="true"], input, textarea, select')) {
        return;
      }
      const interactive = target.closest(
        '[data-sidebar="menu-button"], [data-sidebar="trigger"], [data-avl-menu-click="true"], [role="menuitem"], [role="tab"], [role="option"], nav a, nav button'
      );
      if (!interactive) return;
      if ((interactive as HTMLButtonElement).disabled) return;
      playConfiguredMenuClickSound();
    };

    document.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, { capture: true });
    };
  }, [preferences.menuClickSound, preferences.menuClickVolume]);

  // Bloqueio automático configurável por inatividade (usa o tempo escolhido pelo usuário no Estúdio)
  const shouldAutoLock = Boolean(
    user &&
      panelProfile?.active &&
      panelProfile?.hasPin &&
      pinUnlocked &&
      preferences.autoLockMinutes > 0
  );

  useEffect(() => {
    if (!shouldAutoLock) return;

    const inactivityMs = preferences.autoLockMinutes * 60 * 1000;
    let lastActivityAt = Date.now();
    let timerId: number | null = null;

    const markActivity = () => {
      lastActivityAt = Date.now();
    };

    const scheduleCheck = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      const elapsed = Date.now() - lastActivityAt;
      if (elapsed >= inactivityMs) {
        lockScreen();
        return;
      }
      timerId = window.setTimeout(() => {
        if (Date.now() - lastActivityAt >= inactivityMs) {
          lockScreen();
        } else {
          scheduleCheck();
        }
      }, Math.max(1000, inactivityMs - elapsed));
    };

    const handleVisibilityOrFocus = () => {
      if (!document.hidden && Date.now() - lastActivityAt >= inactivityMs) {
        lockScreen();
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'pointermove',
      'keydown',
      'wheel',
      'touchstart',
    ];

    activityEvents.forEach((evt) => {
      window.addEventListener(evt, markActivity, { passive: true });
    });
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    scheduleCheck();

    return () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, markActivity);
      });
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [shouldAutoLock, preferences.autoLockMinutes, lockScreen]);

  const persistRemote = useCallback(
    (next: UiPreferences) => {
      writeLocalPreferences(uid, next);
      if (!user?.uid) return;

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        setDoc(
          doc(db, 'bot_config', `ui_preferences_${user.uid}`),
          {
            ...next,
            updatedAt: Date.now(),
          },
          { merge: true }
        ).catch(() => undefined);
      }, 300);
    },
    [uid, user?.uid]
  );

  const updatePreferences = useCallback(
    (patch: Partial<UiPreferences>) => {
      const next = sanitizePreferences({
        ...prefsRef.current,
        ...patch,
        sidebarHoverPreviewDefaultOffV2: true,
      });
      setPreferences(next);
      persistRemote(next);
    },
    [persistRemote]
  );

  const toggleFavoriteRoute = useCallback(
    (route: string) => {
      const clean = route.trim();
      if (!clean.startsWith('/')) return;
      const current = prefsRef.current.favoriteRoutes || [];
      const exists = current.includes(clean);
      const nextFavorites = exists
        ? current.filter((item) => item !== clean)
        : [...current, clean].slice(0, 12);
      const next = sanitizePreferences({
        ...prefsRef.current,
        favoriteRoutes: nextFavorites,
      });
      setPreferences(next);
      persistRemote(next);
    },
    [persistRemote]
  );

  const resetPreferences = useCallback(() => {
    setPreferences(DEFAULT_UI_PREFERENCES);
    persistRemote(DEFAULT_UI_PREFERENCES);
  }, [persistRemote]);

  const value = useMemo<UiPreferencesContextValue>(
    () => ({
      preferences,
      updatePreferences,
      toggleFavoriteRoute,
      resetPreferences,
    }),
    [preferences, updatePreferences, toggleFavoriteRoute, resetPreferences]
  );

  return <UiPreferencesContext.Provider value={value}>{children}</UiPreferencesContext.Provider>;
};
