import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { useAuth } from '@/contexts/AuthContext';

export type ChatListWidth = 'compact' | 'normal' | 'wide';
export type ChatRightWidth = 'normal' | 'wide';
export type ChatWallpaperMode = 'pattern' | 'clean' | 'soft';
export type ChatFontSize = 'sm' | 'md' | 'lg';
export type ChatPresetId = 'default' | 'clean' | 'pro';

export interface ChatWorkspaceHeaderActions {
  cadastro: boolean;
  os: boolean;
  protocolo: boolean;
  search: boolean;
  markUnread: boolean;
  whatsappWeb: boolean;
}

export interface ChatWorkspaceComposerTools {
  privateNote: boolean;
  attach: boolean;
  emoji: boolean;
  slash: boolean;
  ai: boolean;
  form: boolean;
}

export interface ChatWorkspacePrefs {
  listWidth: ChatListWidth;
  rightWidth: ChatRightWidth;
  focusMode: boolean;
  openRightPanelByDefault: boolean;
  compactList: boolean;
  showListAvatars: boolean;
  showListTags: boolean;
  showTagFilterBar: boolean;
  compactBubbles: boolean;
  wallpaper: ChatWallpaperMode;
  fontSize: ChatFontSize;
  headerActions: ChatWorkspaceHeaderActions;
  composerTools: ChatWorkspaceComposerTools;
}

export const DEFAULT_CHAT_WORKSPACE_PREFS: ChatWorkspacePrefs = {
  listWidth: 'normal',
  rightWidth: 'normal',
  focusMode: false,
  openRightPanelByDefault: true,
  compactList: false,
  showListAvatars: true,
  showListTags: true,
  showTagFilterBar: true,
  compactBubbles: false,
  wallpaper: 'pattern',
  fontSize: 'md',
  headerActions: {
    cadastro: true,
    os: true,
    protocolo: true,
    search: true,
    markUnread: true,
    whatsappWeb: true,
  },
  composerTools: {
    privateNote: true,
    attach: true,
    emoji: true,
    slash: true,
    ai: true,
    form: true,
  },
};

export const CHAT_WORKSPACE_PRESETS: Record<
  ChatPresetId,
  { label: string; description: string; prefs: Partial<ChatWorkspacePrefs> }
> = {
  default: {
    label: 'Padrão AVL',
    description: 'Equilíbrio entre lista, conversa e ficha 360°.',
    prefs: DEFAULT_CHAT_WORKSPACE_PREFS,
  },
  clean: {
    label: 'Ultra Limpo',
    description: 'Fundo liso, lista compacta, menos botões e foco total nas mensagens.',
    prefs: {
      listWidth: 'compact',
      rightWidth: 'normal',
      focusMode: false,
      openRightPanelByDefault: false,
      compactList: true,
      showListAvatars: true,
      showListTags: false,
      showTagFilterBar: false,
      compactBubbles: true,
      wallpaper: 'clean',
      fontSize: 'md',
      headerActions: {
        cadastro: true,
        os: true,
        protocolo: false,
        search: true,
        markUnread: false,
        whatsappWeb: false,
      },
      composerTools: {
        privateNote: true,
        attach: true,
        emoji: false,
        slash: false,
        ai: true,
        form: true,
      },
    },
  },
  pro: {
    label: 'Operador Pro',
    description: 'Colunas amplas, ficha 360° larga e todos os atalhos à mão.',
    prefs: {
      listWidth: 'wide',
      rightWidth: 'wide',
      focusMode: false,
      openRightPanelByDefault: true,
      compactList: false,
      showListAvatars: true,
      showListTags: true,
      showTagFilterBar: true,
      compactBubbles: false,
      wallpaper: 'soft',
      fontSize: 'md',
      headerActions: { ...DEFAULT_CHAT_WORKSPACE_PREFS.headerActions },
      composerTools: { ...DEFAULT_CHAT_WORKSPACE_PREFS.composerTools },
    },
  },
};

function sanitizePrefs(raw: unknown): ChatWorkspacePrefs {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const listWidth =
    obj.listWidth === 'compact' || obj.listWidth === 'wide' ? obj.listWidth : 'normal';
  const rightWidth = obj.rightWidth === 'wide' ? 'wide' : 'normal';
  const wallpaper =
    obj.wallpaper === 'clean' || obj.wallpaper === 'soft' ? obj.wallpaper : 'pattern';
  const fontSize = obj.fontSize === 'sm' || obj.fontSize === 'lg' ? obj.fontSize : 'md';

  const rawHeader =
    obj.headerActions && typeof obj.headerActions === 'object'
      ? (obj.headerActions as Record<string, unknown>)
      : {};
  const rawTools =
    obj.composerTools && typeof obj.composerTools === 'object'
      ? (obj.composerTools as Record<string, unknown>)
      : {};

  return {
    listWidth,
    rightWidth,
    focusMode: Boolean(obj.focusMode),
    openRightPanelByDefault:
      typeof obj.openRightPanelByDefault === 'boolean'
        ? obj.openRightPanelByDefault
        : DEFAULT_CHAT_WORKSPACE_PREFS.openRightPanelByDefault,
    compactList: Boolean(obj.compactList),
    showListAvatars:
      typeof obj.showListAvatars === 'boolean' ? obj.showListAvatars : true,
    showListTags: typeof obj.showListTags === 'boolean' ? obj.showListTags : true,
    showTagFilterBar:
      typeof obj.showTagFilterBar === 'boolean' ? obj.showTagFilterBar : true,
    compactBubbles: Boolean(obj.compactBubbles),
    wallpaper,
    fontSize,
    headerActions: {
      cadastro:
        typeof rawHeader.cadastro === 'boolean' ? rawHeader.cadastro : true,
      os: typeof rawHeader.os === 'boolean' ? rawHeader.os : true,
      protocolo:
        typeof rawHeader.protocolo === 'boolean' ? rawHeader.protocolo : true,
      search: typeof rawHeader.search === 'boolean' ? rawHeader.search : true,
      markUnread:
        typeof rawHeader.markUnread === 'boolean' ? rawHeader.markUnread : true,
      whatsappWeb:
        typeof rawHeader.whatsappWeb === 'boolean' ? rawHeader.whatsappWeb : true,
    },
    composerTools: {
      privateNote:
        typeof rawTools.privateNote === 'boolean' ? rawTools.privateNote : true,
      attach: typeof rawTools.attach === 'boolean' ? rawTools.attach : true,
      emoji: typeof rawTools.emoji === 'boolean' ? rawTools.emoji : true,
      slash: typeof rawTools.slash === 'boolean' ? rawTools.slash : true,
      ai: typeof rawTools.ai === 'boolean' ? rawTools.ai : true,
      form: typeof rawTools.form === 'boolean' ? rawTools.form : true,
    },
  };
}

function getStorageKey(uid: string): string {
  return `avl_chat_workspace_prefs_v1_${uid}`;
}

function readLocalPrefs(uid: string): ChatWorkspacePrefs {
  try {
    const raw = localStorage.getItem(getStorageKey(uid));
    if (!raw) return DEFAULT_CHAT_WORKSPACE_PREFS;
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_CHAT_WORKSPACE_PREFS;
  }
}

function writeLocalPrefs(uid: string, prefs: ChatWorkspacePrefs): void {
  try {
    localStorage.setItem(getStorageKey(uid), JSON.stringify(prefs));
  } catch {
    // ignore storage quota
  }
}

export function useChatWorkspacePrefs() {
  const { user } = useAuth();
  const uid = user?.uid || 'default';
  const [prefs, setPrefsState] = useState<ChatWorkspacePrefs>(() => readLocalPrefs(uid));
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const local = readLocalPrefs(uid);
    setPrefsState(local);

    if (!user?.uid) return;
    const prefRef = doc(db, 'bot_config', `chat_workspace_prefs_${user.uid}`);
    const unsub = onSnapshot(
      prefRef,
      (snap) => {
        if (!snap.exists()) return;
        const next = sanitizePrefs(snap.data());
        setPrefsState(next);
        writeLocalPrefs(uid, next);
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

  const persistPrefs = useCallback(
    (next: ChatWorkspacePrefs) => {
      writeLocalPrefs(uid, next);
      if (!user?.uid) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        const prefRef = doc(db, 'bot_config', `chat_workspace_prefs_${user.uid}`);
        setDoc(prefRef, { ...next, updatedAt: Date.now() }, { merge: true }).catch(
          () => undefined
        );
      }, 300);
    },
    [uid, user?.uid]
  );

  const updatePrefs = useCallback(
    (updater: Partial<ChatWorkspacePrefs> | ((prev: ChatWorkspacePrefs) => ChatWorkspacePrefs)) => {
      setPrefsState((prev) => {
        const rawNext =
          typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        const next = sanitizePrefs(rawNext);
        persistPrefs(next);
        return next;
      });
    },
    [persistPrefs]
  );

  const applyPreset = useCallback(
    (presetId: ChatPresetId) => {
      const preset = CHAT_WORKSPACE_PRESETS[presetId];
      const next = sanitizePrefs({
        ...DEFAULT_CHAT_WORKSPACE_PREFS,
        ...preset.prefs,
      });
      setPrefsState(next);
      persistPrefs(next);
    },
    [persistPrefs]
  );

  const resetPrefs = useCallback(() => {
    setPrefsState(DEFAULT_CHAT_WORKSPACE_PREFS);
    persistPrefs(DEFAULT_CHAT_WORKSPACE_PREFS);
  }, [persistPrefs]);

  return {
    prefs,
    updatePrefs,
    applyPreset,
    resetPrefs,
  };
}
