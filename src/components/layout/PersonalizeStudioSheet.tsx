import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'framer-motion';
import { useTheme } from 'next-themes';
import {
  AlertTriangle,
  Bell,
  Bold,
  Check,
  Contrast,
  Eye,
  EyeOff,
  Home,
  Image as ImageIcon,
  Lock,
  Monitor,
  Moon,
  MousePointerClick,
  Palette,
  PanelLeft,
  Play,
  RotateCcw,
  Siren,
  Sparkles,
  Square,
  Sun,
  Volume2,
  VolumeX,
} from '@/components/icons';
import { toast } from 'sonner';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ACCENT_PRESETS,
  WORKSPACE_MODES,
  normalizeHexColor,
  resolveAccentTokens,
  type AccentPresetId,
  type AutoLockMinutes,
  type BuiltInAccentPresetId,
  type CursorSizeMode,
  type CursorStyleMode,
  type DensityMode,
  type FontScaleMode,
  type HeaderStyleMode,
  type NotificationPositionMode,
  type NotificationStyleMode,
  type RadiusMode,
  type SidebarActiveStyleMode,
  type SidebarCollapseMode,
  type SidebarItemDensity,
  type SidebarStyleMode,
  type SidebarWidthMode,
  type SplashBgPreset,
  useUiPreferences,
} from '@/contexts/UiPreferencesContext';
import { SIDEBAR_NAV_GROUPS } from '@/config/sidebarNav';
import { PAGE_TRANSITION_OPTIONS } from '@/config/pageTransitions';
import {
  ERROR_SOUND_OPTIONS,
  MENU_CLICK_SOUND_OPTIONS,
  NOTIFICATION_SOUND_OPTIONS,
  OUTAGE_SIREN_OPTIONS,
  playErrorPreset,
  playMenuClickPreset,
  playNotificationPreset,
  playOutageSirenPreset,
  type NotificationSoundId,
  type OutageSirenSoundId,
} from '@/utils/soundEngine';
import { useAuth } from '@/contexts/AuthContext';
import { SCREEN_PERMISSIONS } from '@/config/permissions';
import {
  Ps5UserSplashScreen,
  SPLASH_BG_IMAGE_URL,
} from '@/components/auth/Ps5UserSplashScreen';

export type StudioSectionId = 'all' | 'visual' | 'sidebar' | 'sounds' | 'workflow';

interface PersonalizeStudioSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSection?: StudioSectionId;
}

const QUICK_PROFILES = [
  {
    id: 'apple-minimal',
    label: 'Apple Minimal',
    subtitle: 'Limpo e equilibrado',
    theme: 'light' as const,
    patch: {
      accent: 'blue' as AccentPresetId,
      darkSurface: 'default' as const,
      density: 'comfortable' as DensityMode,
      fontScale: 'md' as FontScaleMode,
      radius: 'round' as RadiusMode,
      canvasPattern: 'clean' as const,
      showHeaderSubtitle: false,
      leanMode: false,
      headerStyle: 'glass' as HeaderStyleMode,
      headerCompact: false,
      headerShowIcon: true,
      sidebarStyle: 'glass' as SidebarStyleMode,
      sidebarActiveStyle: 'beam' as SidebarActiveStyleMode,
      sidebarFlatList: false,
      sidebarHideUserCard: false,
    },
  },
  {
    id: 'linear-dark',
    label: 'Linear Dark',
    subtitle: 'Escuro sutil e moderno',
    theme: 'dark' as const,
    patch: {
      accent: 'violet' as AccentPresetId,
      darkSurface: 'default' as const,
      density: 'comfortable' as DensityMode,
      fontScale: 'md' as FontScaleMode,
      radius: 'soft' as RadiusMode,
      canvasPattern: 'clean' as const,
      showHeaderSubtitle: false,
      leanMode: false,
      headerStyle: 'floating' as HeaderStyleMode,
      headerCompact: false,
      headerShowIcon: true,
      sidebarStyle: 'floating' as SidebarStyleMode,
      sidebarActiveStyle: 'gradient' as SidebarActiveStyleMode,
      sidebarFlatList: false,
      sidebarHideUserCard: false,
    },
  },
  {
    id: 'oled-noc',
    label: 'OLED Foco',
    subtitle: 'Preto puro + compacto',
    theme: 'dark' as const,
    patch: {
      accent: 'emerald' as AccentPresetId,
      darkSurface: 'oled' as const,
      density: 'compact' as DensityMode,
      fontScale: 'sm' as FontScaleMode,
      radius: 'soft' as RadiusMode,
      canvasPattern: 'clean' as const,
      showHeaderSubtitle: false,
      leanMode: false,
      headerStyle: 'modern' as HeaderStyleMode,
      headerCompact: true,
      headerShowIcon: true,
      sidebarStyle: 'obsidian' as SidebarStyleMode,
      sidebarActiveStyle: 'outline' as SidebarActiveStyleMode,
      sidebarDensity: 'compact' as SidebarItemDensity,
      sidebarFlatList: false,
      sidebarHideUserCard: false,
    },
  },
  {
    id: 'easy-read',
    label: 'Leitura Fácil',
    subtitle: 'Textos e botões maiores',
    theme: 'light' as const,
    patch: {
      accent: 'blue' as AccentPresetId,
      darkSurface: 'default' as const,
      density: 'spacious' as DensityMode,
      fontScale: 'lg' as FontScaleMode,
      radius: 'round' as RadiusMode,
      canvasPattern: 'clean' as const,
      showHeaderSubtitle: true,
      leanMode: false,
      headerStyle: 'modern' as HeaderStyleMode,
      headerCompact: false,
      headerShowIcon: true,
      sidebarStyle: 'modern' as SidebarStyleMode,
      sidebarWidth: 'wide' as SidebarWidthMode,
      sidebarActiveStyle: 'gradient' as SidebarActiveStyleMode,
      sidebarDensity: 'comfortable' as SidebarItemDensity,
      sidebarFlatList: false,
      sidebarHideUserCard: false,
    },
  },
  {
    id: 'sistema-enxuto',
    label: 'Sistema Enxuto',
    subtitle: 'Direto ao ponto, zero ruído',
    theme: 'light' as const,
    patch: {
      accent: 'graphite' as AccentPresetId,
      darkSurface: 'default' as const,
      density: 'compact' as DensityMode,
      fontScale: 'sm' as FontScaleMode,
      radius: 'soft' as RadiusMode,
      canvasPattern: 'clean' as const,
      showHeaderSubtitle: false,
      headerCompactStatus: true,
      leanMode: true,
      headerStyle: 'minimal' as HeaderStyleMode,
      headerCompact: true,
      headerShowIcon: false,
      sidebarStyle: 'minimal' as SidebarStyleMode,
      sidebarWidth: 'compact' as SidebarWidthMode,
      sidebarActiveStyle: 'soft' as SidebarActiveStyleMode,
      sidebarDensity: 'compact' as SidebarItemDensity,
      sidebarShowWorkspaceModes: false,
      sidebarShowStatusCard: false,
      sidebarShowBadges: false,
      sidebarFlatList: true,
      sidebarHoverPreview: false,
    },
  },
];

const HEADER_STYLE_OPTIONS: Array<{
  id: HeaderStyleMode;
  label: string;
  subtitle: string;
}> = [
  { id: 'modern', label: 'Moderno', subtitle: 'Translúcido padrão' },
  { id: 'glass', label: 'Glass Apple', subtitle: 'Vidro com brilho suave' },
  { id: 'floating', label: 'Flutuante', subtitle: 'Barra suspensa em ilha' },
  { id: 'minimal', label: 'Minimalista', subtitle: 'Plano e discreto' },
];

const AUTO_LOCK_OPTIONS: Array<{ value: AutoLockMinutes; label: string }> = [
  { value: 2, label: '2m' },
  { value: 5, label: '5m' },
  { value: 10, label: '10m' },
  { value: 15, label: '15m' },
  { value: 30, label: '30m' },
  { value: 0, label: 'Off' },
];

const SIDEBAR_STYLE_OPTIONS: Array<{
  id: SidebarStyleMode;
  label: string;
  subtitle: string;
}> = [
  { id: 'modern', label: 'Moderno', subtitle: 'Aura sutil e borda limpa' },
  { id: 'glass', label: 'Vidro Glass', subtitle: 'Translúcido estilo macOS' },
  { id: 'floating', label: 'Flutuante', subtitle: 'Cartão destacado com sombra' },
  { id: 'obsidian', label: 'Obsidian', subtitle: 'Barra escura contrastante' },
  { id: 'minimal', label: 'Minimalista', subtitle: 'Visual plano sem excessos' },
];

const SIDEBAR_ACTIVE_OPTIONS: Array<{
  id: SidebarActiveStyleMode;
  label: string;
}> = [
  { id: 'beam', label: 'Barra + Pill' },
  { id: 'gradient', label: 'Degradê' },
  { id: 'soft', label: 'Suave' },
  { id: 'outline', label: 'Contorno' },
];

const SIDEBAR_WIDTH_OPTIONS: Array<{
  id: SidebarWidthMode;
  label: string;
}> = [
  { id: 'compact', label: 'Estreita' },
  { id: 'default', label: 'Padrão' },
  { id: 'wide', label: 'Ampla' },
];

const SIDEBAR_COLLAPSE_OPTIONS: Array<{
  id: SidebarCollapseMode;
  label: string;
  subtitle: string;
}> = [
  { id: 'icon', label: 'Mini Ícones (Dock)', subtitle: 'Mantém barra fina com ícones' },
  { id: 'offcanvas', label: 'Ocultar Total', subtitle: 'Esconde a barra inteira' },
];

const NOTIFICATION_STYLE_OPTIONS: Array<{
  id: NotificationStyleMode;
  label: string;
  subtitle: string;
}> = [
  { id: 'modern', label: 'Moderno', subtitle: 'Cores ricas padrão' },
  { id: 'glass', label: 'Glass Apple', subtitle: 'Vidro translúcido blur' },
  { id: 'solid', label: 'Alto Contraste', subtitle: 'Faixa lateral NOC' },
  { id: 'minimal', label: 'Minimalista', subtitle: 'Compacto e discreto' },
  { id: 'pill', label: 'Pílula', subtitle: 'Flutuante arredondado' },
];

const NOTIFICATION_POSITION_OPTIONS: Array<{
  id: NotificationPositionMode;
  label: string;
}> = [
  { id: 'top-right', label: 'Topo Dir.' },
  { id: 'top-center', label: 'Topo Centro' },
  { id: 'bottom-right', label: 'Base Dir.' },
  { id: 'bottom-center', label: 'Base Centro' },
];

export const PersonalizeStudioSheet: React.FC<PersonalizeStudioSheetProps> = ({
  open,
  onOpenChange,
  initialSection = 'all',
}) => {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { user, panelProfile, canAccessRoute } = useAuth();
  const { preferences, updatePreferences, resetPreferences } = useUiPreferences();
  const [activeSection, setActiveSection] = useState<StudioSectionId>(initialSection);
  const [customUrlDraft, setCustomUrlDraft] = useState(preferences.splashCustomBgUrl);
  const [customColorDraft, setCustomColorDraft] = useState(preferences.customAccentColor);
  const [showEntryPreview, setShowEntryPreview] = useState(false);
  const [playingSirenPreview, setPlayingSirenPreview] = useState<OutageSirenSoundId | null>(null);
  const sirenPreviewStopRef = useRef<(() => void) | null>(null);
  const sirenPreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopSirenPreview = useCallback(() => {
    if (sirenPreviewTimerRef.current) {
      clearTimeout(sirenPreviewTimerRef.current);
      sirenPreviewTimerRef.current = null;
    }
    if (sirenPreviewStopRef.current) {
      sirenPreviewStopRef.current();
      sirenPreviewStopRef.current = null;
    }
    setPlayingSirenPreview(null);
  }, []);

  const previewSirenSound = useCallback(
    (soundId: OutageSirenSoundId, cycles = 1) => {
      stopSirenPreview();
      if (soundId === 'none' || preferences.sirenVolume <= 0) return;
      const handle = playOutageSirenPreset(soundId, {
        cycles,
        volumePercent: preferences.sirenVolume,
      });
      if (handle.durationMs <= 0) return;
      sirenPreviewStopRef.current = handle.stop;
      setPlayingSirenPreview(soundId);
      sirenPreviewTimerRef.current = setTimeout(() => {
        sirenPreviewStopRef.current = null;
        sirenPreviewTimerRef.current = null;
        setPlayingSirenPreview(null);
      }, handle.durationMs);
    },
    [preferences.sirenVolume, stopSirenPreview]
  );

  useEffect(() => {
    if (open) {
      setActiveSection(initialSection);
    } else {
      stopSirenPreview();
    }
    return () => {
      stopSirenPreview();
    };
  }, [open, initialSection, stopSirenPreview]);

  const handleTestNotificationSample = (
    overrideStyle?: NotificationStyleMode,
    overrideSound?: NotificationSoundId
  ) => {
    const soundId = overrideSound ?? preferences.notificationSound;
    playNotificationPreset(soundId, preferences.notificationVolume);
    const activeStyle =
      NOTIFICATION_STYLE_OPTIONS.find(
        (s) => s.id === (overrideStyle ?? preferences.notificationStyle)
      )?.label || 'Moderno';
    toast.info('Prévia de Notificação AVL', {
      description: `Estilo "${activeStyle}" aplicado em tempo real.`,
      duration: 3500,
    });
  };

  useEffect(() => {
    setCustomUrlDraft(preferences.splashCustomBgUrl);
  }, [preferences.splashCustomBgUrl]);

  useEffect(() => {
    setCustomColorDraft(preferences.customAccentColor);
  }, [preferences.customAccentColor]);

  const allowedScreens = useMemo(
    () => SCREEN_PERMISSIONS.filter((s) => canAccessRoute(s.path)),
    [canAccessRoute]
  );

  const activeThemeMode =
    theme === 'dark' && preferences.darkSurface === 'oled'
      ? 'oled'
      : theme === 'dark'
      ? 'dark'
      : theme === 'light'
      ? 'light'
      : 'system';

  const handleSelectThemeMode = (mode: 'light' | 'dark' | 'oled' | 'system') => {
    if (mode === 'oled') {
      setTheme('dark');
      updatePreferences({ darkSurface: 'oled' });
    } else if (mode === 'dark') {
      setTheme('dark');
      updatePreferences({ darkSurface: 'default' });
    } else if (mode === 'light') {
      setTheme('light');
      updatePreferences({ darkSurface: 'default' });
    } else {
      setTheme('system');
      updatePreferences({ darkSurface: 'default' });
    }
  };

  const handleSaveCustomSplashUrl = () => {
    const trimmed = customUrlDraft.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
      toast.warning('Cole uma URL válida começando com https://');
      return;
    }
    updatePreferences({ splashBgPreset: 'custom', splashCustomBgUrl: trimmed });
    toast.success('Imagem de fundo da tela de entrada atualizada!');
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-[420px] p-0 flex flex-col bg-card/96 backdrop-blur-lg border-l border-border/70"
        >
          <SheetHeader className="px-5 pt-5 pb-3 border-b border-border/60 text-left space-y-3">
            <div className="flex items-center justify-between gap-2 pr-7">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </span>
                <div>
                  <SheetTitle className="text-base font-bold tracking-tight">
                    Personalizar Interface
                  </SheetTitle>
                  <SheetDescription className="text-[11px] mt-0.5">
                    Tudo é aplicado ao vivo e salvo no seu login.
                  </SheetDescription>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  resetPreferences();
                  setTheme('system');
                  setCustomUrlDraft('');
                  toast.success('Visual padrão minimalista restaurado!');
                }}
                className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                title="Restaurar padrão"
              >
                <RotateCcw className="w-3 h-3" />
                Padrão
              </Button>
            </div>

            <div
              className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-secondary/60 border border-border/60"
              role="tablist"
              aria-label="Seções de personalização"
            >
              {(
                [
                  { id: 'all', label: 'Tudo' },
                  { id: 'visual', label: 'Visual' },
                  { id: 'sidebar', label: 'Sidebar' },
                  { id: 'sounds', label: 'Sons' },
                  { id: 'workflow', label: 'Topo/Fluxo' },
                ] as Array<{ id: StudioSectionId; label: string }>
              ).map((tab) => {
                const selected = activeSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveSection(tab.id)}
                    className={`py-1 rounded-lg text-[11px] font-semibold transition-all ${
                      selected
                        ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
            {(activeSection === 'all' || activeSection === 'visual') && (
              <>
            {/* 1. Estilos prontos em 1 clique */}
            <section className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                Estilos Prontos (1 clique)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {QUICK_PROFILES.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setTheme(preset.theme);
                      updatePreferences(preset.patch);
                    }}
                    className="p-2.5 rounded-xl border border-border/70 bg-background/60 hover:border-primary/50 hover:bg-primary/[0.04] text-left transition-all"
                  >
                    <p className="text-xs font-bold text-foreground">{preset.label}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">{preset.subtitle}</p>
                  </button>
                ))}
              </div>
            </section>

            {/* 2. Tema & Superfície */}
            <section className="space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Tema &amp; Superfície
              </p>
              <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-secondary/60 border border-border/60">
                {(
                  [
                    { id: 'light', label: 'Claro', icon: Sun },
                    { id: 'dark', label: 'Escuro', icon: Moon },
                    { id: 'oled', label: 'OLED', icon: Contrast },
                    { id: 'system', label: 'Auto', icon: Monitor },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = activeThemeMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectThemeMode(item.id)}
                      className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg text-[11px] font-semibold transition-all ${
                        active
                          ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Cor de Destaque */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">Cor de destaque</span>
                  {preferences.accent === 'custom' && (
                    <span className="text-[10px] font-mono font-semibold text-primary">
                      {preferences.customAccentColor}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {(
                    Object.values(ACCENT_PRESETS) as Array<
                      (typeof ACCENT_PRESETS)[BuiltInAccentPresetId]
                    >
                  ).map((preset) => {
                      const active = preferences.accent === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => updatePreferences({ accent: preset.id })}
                          title={preset.label}
                          className={`group flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-all ${
                            active
                              ? 'border-primary bg-primary/10'
                              : 'border-transparent hover:bg-secondary/70'
                          }`}
                        >
                          <span
                            className="w-7 h-7 rounded-full flex items-center justify-center shadow-sm ring-1 ring-black/10 dark:ring-white/15"
                            style={{ backgroundColor: preset.swatch }}
                          >
                            {active && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                          </span>
                          <span className="text-[10px] font-medium text-muted-foreground group-hover:text-foreground truncate max-w-full">
                            {preset.label}
                          </span>
                        </button>
                      );
                    }
                  )}
                </div>

                {/* Seletor livre para escolher qualquer cor */}
                <div
                  className={`flex items-center justify-between gap-2.5 p-2 rounded-xl border transition-all ${
                    preferences.accent === 'custom'
                      ? 'border-primary bg-primary/[0.06]'
                      : 'border-border/70 bg-secondary/40'
                  }`}
                >
                  <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                    <span className="relative w-8 h-8 rounded-full shrink-0 flex items-center justify-center overflow-hidden shadow-sm ring-2 ring-black/10 dark:ring-white/20">
                      <span
                        className="absolute inset-0"
                        style={{
                          background:
                            preferences.accent === 'custom'
                              ? preferences.customAccentColor
                              : 'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
                        }}
                      />
                      <input
                        type="color"
                        value={preferences.customAccentColor}
                        onChange={(e) => {
                          const hex = normalizeHexColor(e.target.value);
                          setCustomColorDraft(hex);
                          updatePreferences({ accent: 'custom', customAccentColor: hex });
                        }}
                        aria-label="Escolher qualquer cor personalizada"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      {preferences.accent === 'custom' && (
                        <Check
                          className="relative w-3.5 h-3.5 drop-shadow pointer-events-none"
                          style={{
                            color: `hsl(${
                              resolveAccentTokens(
                                'custom',
                                preferences.customAccentColor,
                                resolvedTheme === 'dark'
                              ).foregroundHsl
                            })`,
                          }}
                        />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-foreground leading-tight">
                        Qualquer cor
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        Clique no círculo para abrir o seletor
                      </p>
                    </div>
                  </label>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Input
                      value={customColorDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCustomColorDraft(raw);
                        if (/^#[0-9a-f]{6}$/i.test(raw.trim())) {
                          const hex = normalizeHexColor(raw);
                          updatePreferences({ accent: 'custom', customAccentColor: hex });
                        }
                      }}
                      onBlur={() => {
                        const trimmed = customColorDraft.trim();
                        if (/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(trimmed)) {
                          const hex = normalizeHexColor(trimmed);
                          setCustomColorDraft(hex);
                          updatePreferences({ accent: 'custom', customAccentColor: hex });
                        } else {
                          setCustomColorDraft(preferences.customAccentColor);
                        }
                      }}
                      maxLength={7}
                      placeholder="#3B82F6"
                      aria-label="Código hexadecimal da cor personalizada"
                      className="h-7 w-[84px] px-2 text-[11px] font-mono uppercase bg-background text-center"
                    />
                  </div>
                </div>
              </div>

              {/* Fundo do painel */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <p className="text-xs font-medium text-foreground">Fundo da tela</p>
                  <p className="text-[11px] text-muted-foreground">
                    Liso minimalista ou com pontos sutis
                  </p>
                </div>
                <div className="inline-flex p-0.5 rounded-lg bg-secondary/70 border border-border/60">
                  {(
                    [
                      { id: 'clean', label: 'Liso' },
                      { id: 'dots', label: 'Grade' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePreferences({ canvasPattern: opt.id })}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                        preferences.canvasPattern === opt.id
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* 3. Conforto, Densidade & Bordas */}
            <section className="space-y-3.5 pt-2 border-t border-border/60">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Conforto &amp; Legibilidade
              </p>

              {/* Densidade */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-foreground">Espaçamento</span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-secondary/60 border border-border/60">
                  {(
                    [
                      { id: 'compact', label: 'Compacto' },
                      { id: 'comfortable', label: 'Confortável' },
                      { id: 'spacious', label: 'Espaçoso' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePreferences({ density: opt.id })}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                        preferences.density === opt.id
                          ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tamanho do texto */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-foreground">Tamanho da fonte</p>
                  <p className="text-[11px] text-muted-foreground">Escala global do sistema</p>
                </div>
                <div className="inline-flex p-0.5 rounded-lg bg-secondary/70 border border-border/60">
                  {(
                    [
                      { id: 'sm', label: 'A-' },
                      { id: 'md', label: 'A' },
                      { id: 'lg', label: 'A+' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePreferences({ fontScale: opt.id })}
                      className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${
                        preferences.fontScale === opt.id
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Texto em negrito no sistema */}
              <div
                onClick={() => updatePreferences({ boldText: !preferences.boldText })}
                className="flex items-center justify-between gap-3 p-2 -mx-2 rounded-xl hover:bg-secondary/50 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      preferences.boldText
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-secondary text-muted-foreground'
                    }`}
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground">Texto em negrito</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Deixa textos e rótulos mais fortes em todo o sistema
                    </p>
                  </div>
                </div>
                <Switch
                  checked={preferences.boldText}
                  onCheckedChange={(checked) => updatePreferences({ boldText: checked })}
                  onClick={(e) => e.stopPropagation()}
                  aria-label="Ativar texto em negrito no sistema"
                />
              </div>

              {/* Arredondamento */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-foreground">Cantos dos cards</p>
                  <p className="text-[11px] text-muted-foreground">Estilo das bordas e botões</p>
                </div>
                <div className="inline-flex p-0.5 rounded-lg bg-secondary/70 border border-border/60">
                  {(
                    [
                      { id: 'sharp', label: 'Reto' },
                      { id: 'soft', label: 'Suave' },
                      { id: 'round', label: 'Redondo' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePreferences({ radius: opt.id })}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                        preferences.radius === opt.id
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* 6. Cursor do Mouse Personalizável (Desktop) */}
            <section className="space-y-3 pt-2 border-t border-border/60">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <MousePointerClick className="w-3.5 h-3.5 text-primary" />
                  Cursor do Mouse
                </p>
                {preferences.cursorStyle !== 'system' && (
                  <button
                    type="button"
                    onClick={() => updatePreferences({ cursorStyle: 'system' })}
                    className="text-[10px] font-semibold text-primary hover:underline"
                  >
                    Usar padrão
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'system', label: 'Padrão do Sistema', desc: 'Cursor nativo do SO' },
                    { id: 'halo', label: 'Anel macOS', desc: 'Ponto + aro magnético' },
                    { id: 'arrow', label: 'Seta AVL', desc: 'Ponteiro vetorial colorido' },
                    { id: 'spotlight', label: 'Holo Neon', desc: 'Aura luminosa no ponteiro' },
                    { id: 'crosshair', label: 'Mira NOC', desc: 'Retículo técnico de precisão' },
                    { id: 'retro', label: 'Clássica Contrast', desc: 'Preto/branco alto contraste' },
                  ] as Array<{ id: CursorStyleMode; label: string; desc: string }>
                ).map((item) => {
                  const active = preferences.cursorStyle === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updatePreferences({ cursorStyle: item.id })}
                      className={`p-2 rounded-xl border text-left transition-all ${
                        active
                          ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                          : 'border-border/70 bg-background/60 hover:border-primary/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold text-foreground">{item.label}</span>
                        {active && <Check className="w-3 h-3 text-primary shrink-0" />}
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{item.desc}</p>
                    </button>
                  );
                })}
              </div>

              {preferences.cursorStyle !== 'system' && (
                <div className="space-y-3 rounded-xl border border-border/70 bg-background/50 p-3">
                  {/* Tamanho do cursor */}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Tamanho</span>
                    <div className="inline-flex p-0.5 rounded-lg bg-secondary/70 border border-border/60">
                      {(
                        [
                          { id: 'sm', label: 'Compacto' },
                          { id: 'md', label: 'Normal' },
                          { id: 'lg', label: 'Grande' },
                        ] as Array<{ id: CursorSizeMode; label: string }>
                      ).map((sz) => (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() => updatePreferences({ cursorSize: sz.id })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                            preferences.cursorSize === sz.id
                              ? 'bg-card text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Cor do cursor */}
                  {preferences.cursorStyle !== 'retro' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-foreground">Cor do ponteiro</span>
                        <div className="inline-flex p-0.5 rounded-lg bg-secondary/70 border border-border/60">
                          <button
                            type="button"
                            onClick={() => updatePreferences({ cursorColorMode: 'accent' })}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all ${
                              preferences.cursorColorMode === 'accent'
                                ? 'bg-card text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            Cor do tema
                          </button>
                          <button
                            type="button"
                            onClick={() => updatePreferences({ cursorColorMode: 'custom' })}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all ${
                              preferences.cursorColorMode === 'custom'
                                ? 'bg-card text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            Exclusiva
                          </button>
                        </div>
                      </div>

                      {preferences.cursorColorMode === 'custom' && (
                        <div className="flex items-center gap-2 pt-0.5">
                          <input
                            type="color"
                            aria-label="Escolher cor do cursor"
                            value={normalizeHexColor(preferences.cursorCustomColor)}
                            onChange={(e) =>
                              updatePreferences({
                                cursorColorMode: 'custom',
                                cursorCustomColor: e.target.value.toUpperCase(),
                              })
                            }
                            className="h-8 w-10 rounded-lg border border-border cursor-pointer bg-transparent p-0.5"
                          />
                          <Input
                            value={preferences.cursorCustomColor}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              if (/^#?[0-9a-f]{0,6}$/i.test(raw)) {
                                updatePreferences({
                                  cursorColorMode: 'custom',
                                  cursorCustomColor: raw.startsWith('#') ? raw : `#${raw}`,
                                });
                              }
                            }}
                            maxLength={7}
                            className="h-8 w-24 font-mono text-xs uppercase"
                            placeholder="#3B82F6"
                          />
                          <div className="flex items-center gap-1 ml-auto">
                            {['#3B82F6', '#10B981', '#F43F5E', '#F59E0B', '#06B6D4'].map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                aria-label={`Usar cor ${hex}`}
                                onClick={() =>
                                  updatePreferences({
                                    cursorColorMode: 'custom',
                                    cursorCustomColor: hex,
                                  })
                                }
                                className="w-5 h-5 rounded-full border border-white/40 shadow-sm transition-transform hover:scale-110"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Anel seguidor & Onda no clique */}
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-foreground">Anel / aura seguidora</p>
                      <p className="text-[10px] text-muted-foreground">Acompanha o ponteiro com suavidade</p>
                    </div>
                    <Switch
                      checked={preferences.cursorTrail}
                      onCheckedChange={(checked) => updatePreferences({ cursorTrail: checked })}
                      aria-label="Ativar anel seguidor do cursor"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-foreground">Efeito de onda ao clicar</p>
                      <p className="text-[10px] text-muted-foreground">Pulso visual discreto nos cliques</p>
                    </div>
                    <Switch
                      checked={preferences.cursorClickEffect}
                      onCheckedChange={(checked) => updatePreferences({ cursorClickEffect: checked })}
                      aria-label="Ativar efeito ao clicar com o cursor"
                    />
                  </div>

                  {/* Mini área de teste imediato */}
                  <div className="rounded-lg border border-dashed border-border/80 bg-muted/30 p-2.5 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-muted-foreground">
                      Passe o mouse e clique para testar aqui
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => toast.success('Cursor personalizado ativo!')}
                      className="h-7 px-2.5 text-[10px] font-semibold"
                    >
                      Testar clique
                    </Button>
                  </div>
                </div>
              )}
            </section>
              </>
            )}

            {/* Barra Lateral (Sidebar) */}
            {(activeSection === 'all' || activeSection === 'sidebar') && (
              <section
                className={`space-y-4 ${
                  activeSection === 'all' ? 'pt-2 border-t border-border/60' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <PanelLeft className="w-3.5 h-3.5 text-primary" />
                    Barra Lateral (Sidebar)
                  </p>
                  <span className="text-[10px] font-medium text-muted-foreground">
                    Ao vivo
                  </span>
                </div>

                {/* Mini Prévia Visual da Sidebar */}
                {(() => {
                  const previewDark =
                    resolvedTheme === 'dark' || preferences.sidebarStyle === 'obsidian';
                  const swatch = resolveAccentTokens(
                    preferences.accent,
                    preferences.customAccentColor,
                    resolvedTheme === 'dark'
                  ).swatch;
                  const barWidthClass =
                    preferences.sidebarWidth === 'compact'
                      ? 'w-[86px]'
                      : preferences.sidebarWidth === 'wide'
                      ? 'w-[122px]'
                      : 'w-[104px]';
                  const barSurfaceClass =
                    preferences.sidebarStyle === 'obsidian'
                      ? 'bg-slate-950 border-white/10 text-slate-100'
                      : preferences.sidebarStyle === 'glass'
                      ? previewDark
                        ? 'bg-slate-900/70 backdrop-blur-md border-white/15 text-slate-100'
                        : 'bg-white/75 backdrop-blur-md border-slate-200 text-slate-900'
                      : preferences.sidebarStyle === 'floating'
                      ? previewDark
                        ? 'bg-slate-900 rounded-lg border-white/15 shadow-lg m-1.5 text-slate-100'
                        : 'bg-white rounded-lg border-slate-200 shadow-lg m-1.5 text-slate-900'
                      : preferences.sidebarStyle === 'minimal'
                      ? previewDark
                        ? 'bg-black/40 border-white/10 text-slate-200'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                      : previewDark
                      ? 'bg-slate-900/95 border-white/10 text-slate-100'
                      : 'bg-slate-50/95 border-slate-200 text-slate-900';

                  return (
                    <div
                      className={`relative h-28 rounded-xl border overflow-hidden flex ${
                        previewDark
                          ? 'bg-slate-950/60 border-border/70'
                          : 'bg-slate-100/80 border-border/80'
                      }`}
                    >
                      <div
                        className={`${barWidthClass} border-r p-2 flex flex-col justify-between transition-all duration-200 shrink-0 ${barSurfaceClass}`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-3.5 h-3.5 rounded-md shrink-0"
                              style={{ backgroundColor: swatch }}
                            />
                            <span className="h-1.5 w-10 rounded-full bg-current opacity-50" />
                          </div>
                          {preferences.sidebarShowSearch && (
                            <div className="h-3 rounded-md bg-current opacity-10" />
                          )}
                          <div className="space-y-1 pt-0.5">
                            <div
                              className="relative h-4 rounded-md px-1.5 flex items-center gap-1.5"
                              style={
                                preferences.sidebarActiveStyle === 'gradient'
                                  ? {
                                      background: `linear-gradient(90deg, ${swatch}, ${swatch}cc)`,
                                      color: '#fff',
                                    }
                                  : preferences.sidebarActiveStyle === 'outline'
                                  ? {
                                      border: `1px solid ${swatch}`,
                                      backgroundColor: `${swatch}14`,
                                    }
                                  : {
                                      backgroundColor: `${swatch}22`,
                                    }
                              }
                            >
                              {preferences.sidebarActiveStyle === 'beam' && (
                                <span
                                  className="absolute left-0 top-1 bottom-1 w-[2.5px] rounded-full"
                                  style={{ backgroundColor: swatch }}
                                />
                              )}
                              <span
                                className="w-2 h-2 rounded-sm shrink-0"
                                style={{
                                  backgroundColor:
                                    preferences.sidebarActiveStyle === 'gradient'
                                      ? '#ffffff'
                                      : swatch,
                                }}
                              />
                              <span className="h-1.5 w-9 rounded-full bg-current opacity-85" />
                            </div>
                            <div className="h-3 px-1.5 flex items-center gap-1.5 opacity-45">
                              <span className="w-2 h-2 rounded-sm bg-current" />
                              <span className="h-1.5 w-8 rounded-full bg-current" />
                            </div>
                            <div className="h-3 px-1.5 flex items-center gap-1.5 opacity-45">
                              <span className="w-2 h-2 rounded-sm bg-current" />
                              <span className="h-1.5 w-6 rounded-full bg-current" />
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 opacity-60">
                          <span className="w-3 h-3 rounded-full bg-current" />
                          <span className="h-1.5 w-8 rounded-full bg-current" />
                        </div>
                      </div>
                      <div className="flex-1 p-2.5 flex flex-col justify-between">
                        <div className="flex items-center justify-between">
                          <span className="h-2 w-16 rounded-full bg-foreground/15" />
                          <span className="h-3 w-8 rounded-md bg-foreground/10" />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="h-10 rounded-lg bg-background/60 border border-border/50" />
                          <div className="h-10 rounded-lg bg-background/60 border border-border/50" />
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Estilo visual da Sidebar */}
                <div className="space-y-2">
                  <span className="text-xs font-medium text-foreground">Visual da Sidebar</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SIDEBAR_STYLE_OPTIONS.map((opt) => {
                      const active = preferences.sidebarStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePreferences({ sidebarStyle: opt.id })}
                          className={`p-2 rounded-xl border text-left transition-all ${
                            active
                              ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                              : 'border-border/70 bg-background/60 hover:border-primary/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-foreground">
                              {opt.label}
                            </span>
                            {active && <Check className="w-3 h-3 text-primary shrink-0" />}
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                            {opt.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Indicador de item ativo */}
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-foreground">Destaque do item ativo</span>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-secondary/60 border border-border/60">
                    {SIDEBAR_ACTIVE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updatePreferences({ sidebarActiveStyle: opt.id })}
                        className={`py-1.5 px-1 rounded-lg text-[10px] font-semibold transition-all ${
                          preferences.sidebarActiveStyle === opt.id
                            ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Largura e Espaçamento dos itens */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-foreground">Largura</span>
                    <div className="grid grid-cols-3 gap-0.5 p-1 rounded-xl bg-secondary/60 border border-border/60">
                      {SIDEBAR_WIDTH_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePreferences({ sidebarWidth: opt.id })}
                          className={`py-1 rounded-lg text-[10px] font-semibold transition-all ${
                            preferences.sidebarWidth === opt.id
                              ? 'bg-card text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-foreground">Itens</span>
                    <div className="grid grid-cols-2 gap-0.5 p-1 rounded-xl bg-secondary/60 border border-border/60">
                      {(
                        [
                          { id: 'compact', label: 'Compacto' },
                          { id: 'comfortable', label: 'Padrão' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePreferences({ sidebarDensity: opt.id })}
                          className={`py-1 rounded-lg text-[10px] font-semibold transition-all ${
                            preferences.sidebarDensity === opt.id
                              ? 'bg-card text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Modo ao recolher */}
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-foreground">
                    Ao recolher no PC (Ctrl+B)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SIDEBAR_COLLAPSE_OPTIONS.map((opt) => {
                      const active = preferences.sidebarCollapseMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePreferences({ sidebarCollapseMode: opt.id })}
                          className={`p-2 rounded-xl border text-left transition-all ${
                            active
                              ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                              : 'border-border/70 bg-background/60 hover:border-primary/40'
                          }`}
                        >
                          <span className="text-[11px] font-bold text-foreground block">
                            {opt.label}
                          </span>
                          <span className="text-[10px] text-muted-foreground block mt-0.5 truncate">
                            {opt.subtitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Elementos da Sidebar */}
                <div className="space-y-2 pt-1">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-medium text-foreground">Manter menu sempre aberto</p>
                      <p className="text-[11px] text-muted-foreground">
                        Se desativado, recolhe após 15s sem uso
                      </p>
                    </div>
                    <Switch
                      checked={preferences.sidebarPinned}
                      onCheckedChange={(checked) => updatePreferences({ sidebarPinned: checked })}
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-medium text-foreground">Filtro rápido &amp; Busca (⌘K)</p>
                      <p className="text-[11px] text-muted-foreground">
                        Caixa de filtro instantâneo no topo da barra
                      </p>
                    </div>
                    <Switch
                      checked={preferences.sidebarShowSearch}
                      onCheckedChange={(checked) =>
                        updatePreferences({ sidebarShowSearch: checked })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-medium text-foreground">Abas de Modo de Trabalho</p>
                      <p className="text-[11px] text-muted-foreground">
                        Todos / Chat / NOC / Financeiro
                      </p>
                    </div>
                    <Switch
                      checked={preferences.sidebarShowWorkspaceModes}
                      onCheckedChange={(checked) =>
                        updatePreferences({ sidebarShowWorkspaceModes: checked })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-medium text-foreground">Status ao vivo NOC &amp; Chat</p>
                      <p className="text-[11px] text-muted-foreground">
                        Indicador de rede e não lidas no rodapé
                      </p>
                    </div>
                    <Switch
                      checked={preferences.sidebarShowStatusCard}
                      onCheckedChange={(checked) =>
                        updatePreferences({ sidebarShowStatusCard: checked })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-medium text-foreground">Badges e contadores</p>
                      <p className="text-[11px] text-muted-foreground">
                        Tags 360°, WEB, IA e alertas nos menus
                      </p>
                    </div>
                    <Switch
                      checked={preferences.sidebarShowBadges}
                      onCheckedChange={(checked) =>
                        updatePreferences({ sidebarShowBadges: checked })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-medium text-foreground">
                        Lista direta (sem títulos de grupo)
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Deixa a barra lateral mais curta e enxuta
                      </p>
                    </div>
                    <Switch
                      checked={preferences.sidebarFlatList}
                      onCheckedChange={(checked) =>
                        updatePreferences({ sidebarFlatList: checked })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-medium text-foreground">
                        Ocultar perfil no rodapé
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Ganha mais altura útil para os menus
                      </p>
                    </div>
                    <Switch
                      checked={preferences.sidebarHideUserCard}
                      onCheckedChange={(checked) =>
                        updatePreferences({ sidebarHideUserCard: checked })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-medium text-foreground">
                        Pré-visualização de tela no hover
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Opcional — abre uma miniatura da tela ao passar o mouse no menu
                      </p>
                    </div>
                    <Switch
                      checked={preferences.sidebarHoverPreview}
                      onCheckedChange={(checked) =>
                        updatePreferences({ sidebarHoverPreview: checked })
                      }
                    />
                  </label>
                </div>

                {/* Grupos visíveis */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">
                      Grupos exibidos na Sidebar
                    </span>
                    {preferences.hiddenSidebarGroups.length > 0 && (
                      <button
                        type="button"
                        onClick={() => updatePreferences({ hiddenSidebarGroups: [] })}
                        className="text-[10px] font-semibold text-primary hover:underline"
                      >
                        Mostrar todos
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SIDEBAR_NAV_GROUPS.map((group) => {
                      const isHidden = preferences.hiddenSidebarGroups.includes(group.id);
                      const GroupIcon = group.icon;
                      return (
                        <button
                          key={group.id}
                          type="button"
                          onClick={() => {
                            const nextHidden = isHidden
                              ? preferences.hiddenSidebarGroups.filter((id) => id !== group.id)
                              : [...preferences.hiddenSidebarGroups, group.id];
                            updatePreferences({ hiddenSidebarGroups: nextHidden });
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-all ${
                            isHidden
                              ? 'border-border/60 bg-secondary/40 text-muted-foreground opacity-65'
                              : 'border-primary/35 bg-primary/10 text-foreground'
                          }`}
                        >
                          <GroupIcon className="w-3 h-3 text-primary shrink-0" />
                          <span>{group.label}</span>
                          {isHidden ? (
                            <EyeOff className="w-3 h-3 opacity-70" />
                          ) : (
                            <Eye className="w-3 h-3 text-primary" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* 4. Notificações, Sons & Sirene de Rompimento */}
            {(activeSection === 'all' || activeSection === 'sounds') && (
            <section
              className={`space-y-4 ${
                activeSection === 'all' ? 'pt-2 border-t border-border/60' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-primary" />
                  Notificações, Sons &amp; Sirene
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleTestNotificationSample()}
                  className="h-6 px-2 text-[11px] text-primary hover:bg-primary/10 gap-1"
                >
                  <Play className="w-3 h-3" />
                  Testar aviso
                </Button>
              </div>

              {/* Estilo visual da notificação */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-foreground">Estilo da notificação</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {NOTIFICATION_STYLE_OPTIONS.map((opt) => {
                    const active = preferences.notificationStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updatePreferences({ notificationStyle: opt.id });
                          setTimeout(() => {
                            toast.info(`Estilo ${opt.label}`, {
                              description: opt.subtitle,
                              duration: 2400,
                            });
                          }, 60);
                        }}
                        className={`p-2 rounded-xl border text-left transition-all ${
                          active
                            ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                            : 'border-border/70 bg-background/60 hover:border-primary/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-foreground">
                            {opt.label}
                          </span>
                          {active && <Check className="w-3 h-3 text-primary shrink-0" />}
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                          {opt.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Posição da notificação */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-foreground">Posição na tela</span>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-secondary/60 border border-border/60">
                  {NOTIFICATION_POSITION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePreferences({ notificationPosition: opt.id })}
                      className={`py-1.5 px-1 rounded-lg text-[10px] font-semibold transition-all ${
                        preferences.notificationPosition === opt.id
                          ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Som da notificação + volume */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    Som de notificação (Chat e avisos)
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground tabular-nums">
                    {preferences.notificationSound === 'none'
                      ? 'Mudo'
                      : `${preferences.notificationVolume}%`}
                  </span>
                </div>

                {preferences.notificationSound !== 'none' && (
                  <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-secondary/50 border border-border/50">
                    {preferences.notificationVolume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-primary shrink-0" />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={preferences.notificationVolume}
                      onChange={(e) =>
                        updatePreferences({ notificationVolume: Number(e.target.value) })
                      }
                      onMouseUp={() =>
                        playNotificationPreset(
                          preferences.notificationSound,
                          preferences.notificationVolume
                        )
                      }
                      onTouchEnd={() =>
                        playNotificationPreset(
                          preferences.notificationSound,
                          preferences.notificationVolume
                        )
                      }
                      aria-label="Volume do som de notificação"
                      className="w-full h-1.5 accent-primary cursor-pointer"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {NOTIFICATION_SOUND_OPTIONS.map((opt) => {
                    const active = preferences.notificationSound === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updatePreferences({ notificationSound: opt.id });
                          playNotificationPreset(opt.id, preferences.notificationVolume);
                        }}
                        className={`p-2 rounded-xl border text-left transition-all ${
                          active
                            ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                            : 'border-border/70 bg-background/60 hover:border-primary/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-foreground truncate">
                            {opt.label}
                          </span>
                          {opt.id === 'none' ? (
                            <VolumeX className="w-3 h-3 text-muted-foreground shrink-0" />
                          ) : active ? (
                            <Check className="w-3 h-3 text-primary shrink-0" />
                          ) : (
                            <Play className="w-2.5 h-2.5 text-muted-foreground/70 shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                          {opt.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Som da Sirene de Rompimento */}
              <div className="space-y-2 pt-3 border-t border-border/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Siren className="w-3.5 h-3.5 text-rose-500" />
                    Sirene de Rompimento (NOC)
                  </span>
                  {playingSirenPreview ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={stopSirenPreview}
                      className="h-6 px-2 text-[10px] gap-1"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                      Parar
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={
                        preferences.outageSirenSound === 'none' || preferences.sirenVolume === 0
                      }
                      onClick={() => previewSirenSound(preferences.outageSirenSound, 2)}
                      className="h-6 px-2 text-[10px] text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 gap-1"
                    >
                      <Play className="w-2.5 h-2.5" />
                      Testar sirene
                    </Button>
                  )}
                </div>

                {preferences.outageSirenSound !== 'none' && (
                  <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-rose-500/5 border border-rose-500/20">
                    {preferences.sirenVolume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={preferences.sirenVolume}
                      onChange={(e) => updatePreferences({ sirenVolume: Number(e.target.value) })}
                      aria-label="Volume da sirene de rompimento"
                      className="w-full h-1.5 accent-rose-500 cursor-pointer"
                    />
                    <span className="text-[10px] font-mono text-muted-foreground tabular-nums w-8 text-right">
                      {preferences.sirenVolume}%
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {OUTAGE_SIREN_OPTIONS.map((opt) => {
                    const active = preferences.outageSirenSound === opt.id;
                    const isPlayingThis = playingSirenPreview === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updatePreferences({ outageSirenSound: opt.id });
                          if (isPlayingThis) {
                            stopSirenPreview();
                          } else if (opt.id === 'none') {
                            stopSirenPreview();
                          } else {
                            previewSirenSound(opt.id, 1);
                          }
                        }}
                        className={`p-2 rounded-xl border text-left transition-all ${
                          active
                            ? 'border-rose-500/70 bg-rose-500/10 ring-1 ring-rose-500/30'
                            : 'border-border/70 bg-background/60 hover:border-rose-500/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-foreground truncate">
                            {opt.label}
                          </span>
                          {opt.id === 'none' ? (
                            <VolumeX className="w-3 h-3 text-muted-foreground shrink-0" />
                          ) : isPlayingThis ? (
                            <Square className="w-2.5 h-2.5 text-rose-500 fill-current shrink-0 animate-pulse" />
                          ) : active ? (
                            <Check className="w-3 h-3 text-rose-500 shrink-0" />
                          ) : (
                            <Play className="w-2.5 h-2.5 text-muted-foreground/70 shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                          {opt.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Som de Erros e Falhas */}
              <div className="space-y-2 pt-3 border-t border-border/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    Som de Erros (Avisos de falha)
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      playErrorPreset(preferences.errorSound, preferences.errorVolume);
                      toast.error('Exemplo de alerta de erro', {
                        description: 'Som de erro configurado reproduzido com sucesso.',
                        duration: 2400,
                      });
                    }}
                    className="h-6 px-2 text-[10px] text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 gap-1"
                  >
                    <Play className="w-2.5 h-2.5" />
                    Testar erro
                  </Button>
                </div>

                {preferences.errorSound !== 'none' && (
                  <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-amber-500/5 border border-amber-500/20">
                    {preferences.errorVolume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={preferences.errorVolume}
                      onChange={(e) =>
                        updatePreferences({ errorVolume: Number(e.target.value) })
                      }
                      onMouseUp={() =>
                        playErrorPreset(preferences.errorSound, preferences.errorVolume)
                      }
                      onTouchEnd={() =>
                        playErrorPreset(preferences.errorSound, preferences.errorVolume)
                      }
                      aria-label="Volume do som de erro"
                      className="w-full h-1.5 accent-amber-500 cursor-pointer"
                    />
                    <span className="text-[10px] font-mono text-muted-foreground tabular-nums w-8 text-right">
                      {preferences.errorVolume}%
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {ERROR_SOUND_OPTIONS.map((opt) => {
                    const active = preferences.errorSound === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updatePreferences({ errorSound: opt.id });
                          playErrorPreset(opt.id, preferences.errorVolume);
                        }}
                        className={`p-2 rounded-xl border text-left transition-all ${
                          active
                            ? 'border-amber-500/70 bg-amber-500/10 ring-1 ring-amber-500/30'
                            : 'border-border/70 bg-background/60 hover:border-amber-500/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-foreground truncate">
                            {opt.label}
                          </span>
                          {opt.id === 'none' ? (
                            <VolumeX className="w-3 h-3 text-muted-foreground shrink-0" />
                          ) : active ? (
                            <Check className="w-3 h-3 text-amber-500 shrink-0" />
                          ) : (
                            <Play className="w-2.5 h-2.5 text-muted-foreground/70 shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                          {opt.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Som de Clique / Teques nos Menus */}
              <div className="space-y-2 pt-3 border-t border-border/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <MousePointerClick className="w-3.5 h-3.5 text-primary" />
                    Teques nos Menus (Cliques e Abas)
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={
                      preferences.menuClickSound === 'none' || preferences.menuClickVolume === 0
                    }
                    onClick={() =>
                      playMenuClickPreset(preferences.menuClickSound, preferences.menuClickVolume)
                    }
                    className="h-6 px-2 text-[10px] text-primary hover:bg-primary/10 gap-1"
                  >
                    <Play className="w-2.5 h-2.5" />
                    Testar clique
                  </Button>
                </div>

                {preferences.menuClickSound !== 'none' && (
                  <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-secondary/50 border border-border/50">
                    {preferences.menuClickVolume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-primary shrink-0" />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={preferences.menuClickVolume}
                      onChange={(e) =>
                        updatePreferences({ menuClickVolume: Number(e.target.value) })
                      }
                      onMouseUp={() =>
                        playMenuClickPreset(preferences.menuClickSound, preferences.menuClickVolume)
                      }
                      onTouchEnd={() =>
                        playMenuClickPreset(preferences.menuClickSound, preferences.menuClickVolume)
                      }
                      aria-label="Volume do som de clique nos menus"
                      className="w-full h-1.5 accent-primary cursor-pointer"
                    />
                    <span className="text-[10px] font-mono text-muted-foreground tabular-nums w-8 text-right">
                      {preferences.menuClickVolume}%
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {MENU_CLICK_SOUND_OPTIONS.map((opt) => {
                    const active = preferences.menuClickSound === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updatePreferences({ menuClickSound: opt.id });
                          playMenuClickPreset(opt.id, preferences.menuClickVolume);
                        }}
                        className={`p-2 rounded-xl border text-left transition-all ${
                          active
                            ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                            : 'border-border/70 bg-background/60 hover:border-primary/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-foreground truncate">
                            {opt.label}
                          </span>
                          {opt.id === 'none' ? (
                            <VolumeX className="w-3 h-3 text-muted-foreground shrink-0" />
                          ) : active ? (
                            <Check className="w-3 h-3 text-primary shrink-0" />
                          ) : (
                            <Play className="w-2.5 h-2.5 text-muted-foreground/70 shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                          {opt.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
            )}

            {/* 4. Tela Inicial & Simplicidade */}
            {(activeSection === 'all' || activeSection === 'workflow') && (
              <>
            <section
              className={`space-y-3.5 ${
                activeSection === 'all' ? 'pt-2 border-t border-border/60' : ''
              }`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-primary" />
                Fluxo de Trabalho
              </p>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-foreground">
                  Tela inicial ao abrir o sistema
                </span>
                <Select
                  value={preferences.defaultHomeRoute}
                  onValueChange={(val) => updatePreferences({ defaultHomeRoute: val })}
                >
                  <SelectTrigger className="h-9 text-xs rounded-xl bg-background">
                    <SelectValue placeholder="Escolha a tela inicial" />
                  </SelectTrigger>
                  <SelectContent>
                    {allowedScreens.map((screen) => (
                      <SelectItem key={screen.path} value={screen.path} className="text-xs">
                        {screen.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-foreground">Modo de trabalho da Sidebar</span>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-secondary/60 border border-border/60">
                  {WORKSPACE_MODES.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => updatePreferences({ workspaceMode: mode.id })}
                      title={mode.description}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                        preferences.workspaceMode === mode.id
                          ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {mode.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="space-y-2 pb-2 border-b border-border/50">
                  <span className="text-xs font-semibold text-foreground block">
                    Estilo do Cabeçalho (Topo)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {HEADER_STYLE_OPTIONS.map((opt) => {
                      const active = preferences.headerStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePreferences({ headerStyle: opt.id })}
                          className={`p-2 rounded-xl border text-left transition-all ${
                            active
                              ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                              : 'border-border/70 bg-background/60 hover:border-primary/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-foreground">
                              {opt.label}
                            </span>
                            {active && <Check className="w-3 h-3 text-primary shrink-0" />}
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                            {opt.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-foreground">
                      Modo Enxuto (Interface Limpa)
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Cabeçalho mais fino, menos sombras e foco no conteúdo
                    </p>
                  </div>
                  <Switch
                    checked={preferences.leanMode}
                    onCheckedChange={(checked) =>
                      updatePreferences({ leanMode: checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-foreground">Cabeçalho fino (Compacto)</p>
                    <p className="text-[11px] text-muted-foreground">
                      Reduz altura da barra superior sem ativar o modo enxuto
                    </p>
                  </div>
                  <Switch
                    checked={preferences.headerCompact}
                    onCheckedChange={(checked) =>
                      updatePreferences({ headerCompact: checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-foreground">Ícone da tela no topo</p>
                    <p className="text-[11px] text-muted-foreground">
                      Exibe o crachá do módulo ao lado do título
                    </p>
                  </div>
                  <Switch
                    checked={preferences.headerShowIcon}
                    onCheckedChange={(checked) =>
                      updatePreferences({ headerShowIcon: checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-foreground">Busca rápida (⌘K) no topo</p>
                    <p className="text-[11px] text-muted-foreground">
                      Mantém ou oculta a barra de pesquisa superior
                    </p>
                  </div>
                  <Switch
                    checked={preferences.headerShowSearch}
                    onCheckedChange={(checked) =>
                      updatePreferences({ headerShowSearch: checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-foreground">Botão Claro/Escuro no topo</p>
                    <p className="text-[11px] text-muted-foreground">
                      Atalho rápido de tema ao lado do perfil
                    </p>
                  </div>
                  <Switch
                    checked={preferences.headerShowThemeToggle}
                    onCheckedChange={(checked) =>
                      updatePreferences({ headerShowThemeToggle: checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-foreground">Topo silencioso (Status unificado)</p>
                    <p className="text-[11px] text-muted-foreground">
                      Junta Rede + WhatsApp em 1 indicador discreto
                    </p>
                  </div>
                  <Switch
                    checked={preferences.headerCompactStatus}
                    onCheckedChange={(checked) =>
                      updatePreferences({ headerCompactStatus: checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-foreground">Subtítulo no topo</p>
                    <p className="text-[11px] text-muted-foreground">
                      Ocultar deixa o cabeçalho mais limpo
                    </p>
                  </div>
                  <Switch
                    checked={preferences.showHeaderSubtitle}
                    onCheckedChange={(checked) =>
                      updatePreferences({ showHeaderSubtitle: checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-foreground">Botão flutuante Nova O.S.</p>
                    <p className="text-[11px] text-muted-foreground">
                      Atalho verde no canto inferior direito
                    </p>
                  </div>
                  <Switch
                    checked={preferences.showQuickOsFab}
                    onCheckedChange={(checked) => updatePreferences({ showQuickOsFab: checked })}
                  />
                </label>

                <div className="space-y-1.5 pt-1">
                  <span className="text-xs font-medium text-foreground">
                    Animação na troca de tela
                  </span>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                    {PAGE_TRANSITION_OPTIONS.map((opt) => {
                      const active = preferences.pageTransitionStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePreferences({ pageTransitionStyle: opt.id })}
                          title={opt.subtitle}
                          className={`p-2 rounded-xl border text-left transition-all ${
                            active
                              ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                              : 'border-border/70 bg-background/60 hover:border-primary/40'
                          }`}
                        >
                          <span className="text-[11px] font-bold text-foreground block truncate">
                            {opt.label}
                          </span>
                          <span className="text-[9.5px] text-muted-foreground block mt-0.5 truncate">
                            {opt.subtitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-foreground">Reduzir animações</p>
                    <p className="text-[11px] text-muted-foreground">
                      Transições instantâneas para máxima leveza
                    </p>
                  </div>
                  <Switch
                    checked={preferences.reducedMotion}
                    onCheckedChange={(checked) => updatePreferences({ reducedMotion: checked })}
                  />
                </label>
              </div>
            </section>

            {/* 5. Tela de Entrada & Bloqueio PIN */}
            <section className="space-y-3.5 pt-2 border-t border-border/60 pb-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-primary" />
                  Tela de Entrada &amp; PIN
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowEntryPreview(true)}
                  className="h-6 px-2 text-[11px] text-primary hover:bg-primary/10 gap-1"
                >
                  <ImageIcon className="w-3 h-3" />
                  Visualizar
                </Button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground">
                    Bloqueio automático sem mexer
                  </span>
                  {!panelProfile?.hasPin && (
                    <span className="text-[10px] text-amber-500 font-medium">Requer PIN ativo</span>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-1 p-1 rounded-xl bg-secondary/60 border border-border/60">
                  {AUTO_LOCK_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => updatePreferences({ autoLockMinutes: opt.value })}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                        preferences.autoLockMinutes === opt.value
                          ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-foreground">Fundo da tela de entrada</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: 'picsum',
                        label: 'Foto Blur Padrão',
                        style: {
                          backgroundImage: `linear-gradient(rgba(8,10,16,0.45), rgba(8,10,16,0.65)), url('${SPLASH_BG_IMAGE_URL}')`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        },
                      },
                      {
                        id: 'obsidian',
                        label: 'Escuro Puro',
                        style: {
                          background: 'radial-gradient(circle at 50% 35%, #181a20 0%, #07080a 100%)',
                        },
                      },
                      {
                        id: 'accent',
                        label: 'Aura da Cor',
                        style: {
                          background: `radial-gradient(circle at 50% 30%, ${
                            resolveAccentTokens(
                              preferences.accent,
                              preferences.customAccentColor,
                              true
                            ).swatch
                          }44 0%, #090b10 78%)`,
                        },
                      },
                      {
                        id: 'custom',
                        label: 'URL Própria',
                        style: preferences.splashCustomBgUrl
                          ? {
                              backgroundImage: `linear-gradient(rgba(8,10,16,0.45), rgba(8,10,16,0.65)), url('${preferences.splashCustomBgUrl}')`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                            }
                          : {
                              background: 'linear-gradient(135deg, #1f2937 0%, #0f172a 100%)',
                            },
                      },
                    ] as Array<{
                      id: SplashBgPreset;
                      label: string;
                      style: React.CSSProperties;
                    }>
                  ).map((bg) => {
                    const active = preferences.splashBgPreset === bg.id;
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => updatePreferences({ splashBgPreset: bg.id })}
                        className={`relative h-14 rounded-xl overflow-hidden border text-left p-2 flex items-end transition-all ${
                          active
                            ? 'border-primary ring-2 ring-primary/30'
                            : 'border-border/70 hover:border-primary/40'
                        }`}
                        style={bg.style}
                      >
                        <span className="text-[11px] font-semibold text-white drop-shadow">
                          {bg.label}
                        </span>
                        {active && (
                          <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {preferences.splashBgPreset === 'custom' && (
                  <div className="flex gap-1.5 pt-1">
                    <Input
                      value={customUrlDraft}
                      onChange={(e) => setCustomUrlDraft(e.target.value)}
                      placeholder="https://... (URL da imagem de fundo)"
                      className="h-8 text-xs bg-background"
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveCustomSplashUrl}
                      className="h-8 px-3 text-xs shrink-0"
                    >
                      Aplicar
                    </Button>
                  </div>
                )}
              </div>
            </section>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showEntryPreview && (
              <Ps5UserSplashScreen
                user={{
                  name: panelProfile?.name || user?.displayName || user?.email,
                  email: panelProfile?.email || user?.email,
                  photoUrl: panelProfile?.photoUrl || user?.photoURL || '',
                  role: panelProfile?.role,
                  jobTitle: panelProfile?.jobTitle,
                }}
                requirePin
                previewMode
                onVerifyPin={async () => ({ success: true, valid: true, hasPin: true })}
                onPinVerified={() => {
                  toast.success('Prévia desbloqueada!');
                  setShowEntryPreview(false);
                }}
                onDismiss={() => setShowEntryPreview(false)}
              />
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};
