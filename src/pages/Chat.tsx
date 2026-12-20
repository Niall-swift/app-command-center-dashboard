import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import {
  Search,
  Bell,
  Bug,
  Phone,
  X,
  MessageSquare,
  Bot,
  Zap,
  Loader2,
  ArrowLeft,
  PanelRight,
  PanelRightClose,
  Plus,
  Download,
  ExternalLink,
  UploadCloud,
  ChevronUp,
  ChevronDown,
  ArrowDown,
  MailWarning,
  ClipboardList,
  Pencil,
  RefreshCw,
  Check,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  Mic,
  MoreVertical,
} from '@/components/icons';
import { motion, AnimatePresence } from 'framer-motion';
import PredefinedMessages from '@/components/PredefinedMessages';
import AttendantCard from '@/components/AttendantCard';
import ClientInfoCard from '@/components/ClientInfoCard';
import PageTransition from '@/components/PageTransition';
import NotificationSettings from '@/components/NotificationSettings';
import DebugPanel from '@/components/DebugPanel';
import { ZapiPresenceDebugCard } from '@/components/chat/ZapiPresenceDebugCard';
import { ChatConversationItem } from '@/components/chat/ChatConversationItem';
import { ChatMessageBubble } from '@/components/chat/ChatMessageBubble';
import {
  ChatComposer,
  type ChatComposerHandle,
  type GroupMentionCandidate,
} from '@/components/chat/ChatComposer';
import { EditIspfyClientModal } from '@/components/chat/EditIspfyClientModal';
import { WhatsAppFormModal } from '@/components/chat/WhatsAppFormModal';
import {
  NewClientISPFYDialog,
  type NewClientISPFYSeed,
  type NewClientFormSubmissionContext,
} from '@/components/ispfy/explorer/NewClientISPFYDialog';
import {
  extractFormSeedFromMessage,
  extractFormSeedFromSubmissionMeta,
  isFormSubmissionMessage,
} from '@/utils/chatFormIspfyHelper';
import { ChatWorkspaceCustomizerDialog } from '@/components/chat/ChatWorkspaceCustomizerDialog';
import { useChatWorkspacePrefs } from '@/hooks/useChatWorkspacePrefs';
import {
  CHAT_CLASSIFICATION_TAGS,
  normalizeChatTags,
  type ChatClassificationTagId,
} from '@/config/chatTags';
import { getOntStatusMeta } from '@/utils/smartOltUi';
import { StatusHelpTooltip } from '@/components/ui/status-help-tooltip';
import {
  getActiveChatPresenceActivity,
  getChatPresenceExplanation,
  getOntStatusExplanation,
} from '@/utils/connectionStatusMeta';
import type { StagedMediaFile } from '@/components/chat/ChatMediaStagingBar';
import { useToast } from '@/hooks/use-toast';
import { useNotifications } from '@/hooks/use-notifications';
import type { Message, Client, ChatMediaPayload, ReplyToSnapshot } from '@/types/dashboard';
import type { SmartOltOnu } from '@/types/smartOlt';
import { db, storage } from '@/config/firebase';
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
  addDoc,
  getDoc,
  getDocs,
  doc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { isSameDay } from 'date-fns';
import { aiService } from '@/services/ai/aiService';
import { whapiService } from '@/services/whapi/whapiService';
import { ispfyService } from '@/services/ispfy/ispfyService';
import {
  SMARTOLT_AUTO_REFRESH_MS,
  mergeSmartOltLiveOnu,
  smartOltService,
} from '@/services/smartolt/smartOltService';
import { useSmartOltLivePolling } from '@/hooks/useSmartOltLivePolling';
import { useActiveChatClient } from '@/contexts/ActiveChatClientContext';
import { useAuth } from '@/contexts/AuthContext';
import { obterNomeClienteISPFY } from '@/utils/ispfyFormatters';
import { compressImage } from '@/utils/compressImage';

const MAX_IMAGE_AUDIO_BYTES = 16 * 1024 * 1024; // 16MB
const MAX_VIDEO_DOC_BYTES = 64 * 1024 * 1024; // 64MB

function detectMediaTypeFromFile(
  file: File
): 'image' | 'video' | 'audio' | 'document' {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (mime.startsWith('image/') || /\.(jpe?g|png|gif|webp|bmp)$/i.test(name)) {
    return 'image';
  }
  if (mime.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi|3gp)$/i.test(name)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || /\.(mp3|ogg|opus|wav|m4a|aac)$/i.test(name)) {
    return 'audio';
  }
  return 'document';
}

function formatLastMessageLabel(text: string, media?: ChatMediaPayload, isPrivate?: boolean): string {
  const cleanText = text.trim();
  if (isPrivate) return `📝 Nota: ${cleanText || media?.name || 'Anexo'}`;
  if (cleanText) return cleanText;
  if (!media) return '';
  if (media.type === 'image') return '📎 Foto';
  if (media.type === 'video') return '🎥 Vídeo';
  if (media.type === 'audio') return '🎵 Áudio';
  return `📄 ${media.name || 'Documento'}`;
}

function isAvatarImageUrl(avatar?: string): boolean {
  return Boolean(avatar && /^https?:\/\//i.test(avatar.trim()));
}

function isGenericChatName(name?: string): boolean {
  const trimmed = String(name || '').trim();
  if (!trimmed || trimmed.includes('@lid')) return true;
  if (/^[\d\s()+-]{6,}$/.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return (
    lower === 'cliente sem nome' ||
    lower === 'cliente whatsapp' ||
    lower === 'sem nome' ||
    lower === 'cliente'
  );
}

const ARCHIVE_DIRECTORY_CACHE_TTL_MS = 5 * 60 * 1000;

function parseFirestoreTimestampDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const maybeTs = value as { toDate?: () => Date; seconds?: number };
  if (typeof maybeTs.toDate === 'function') {
    const d = maybeTs.toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
    const d = new Date(maybeTs.seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function isVisibleChatDocument(id: string, data: Record<string, unknown>): boolean {
  const isGroupDoc = Boolean(data.isGroup) || id.endsWith('-group') || id.includes('@g.us');
  return isGroupDoc || id.length <= 15;
}

function normalizeSearchText(value: unknown): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function mapChatDocumentToClient(
  id: string,
  data: Record<string, unknown>,
  ispfyFallbackName?: string
): Client {
  const isGroupDoc = Boolean(data.isGroup) || id.endsWith('-group') || id.includes('@g.us');
  const ispfyName = String(data.ispfy_name || ispfyFallbackName || '').trim();
  const rawName = String(data.name || '').trim();
  const whatsappName = data.whatsappName ? String(data.whatsappName).trim() : '';

  let resolvedName = rawName;
  if (!resolvedName || isGenericChatName(resolvedName)) {
    resolvedName =
      (ispfyName && !isGenericChatName(ispfyName) ? ispfyName : '') ||
      (whatsappName && !isGenericChatName(whatsappName) ? whatsappName : '') ||
      rawName ||
      (isGroupDoc ? 'Grupo WhatsApp' : 'Cliente sem nome');
  }

  const lastMessageTime =
    parseFirestoreTimestampDate(data.lastMessageTime) ||
    parseFirestoreTimestampDate(data.updatedAt) ||
    parseFirestoreTimestampDate(data.createdAt) ||
    new Date(0);

  return {
    id,
    name: resolvedName,
    avatar: String(data.avatar || resolvedName.charAt(0) || (isGroupDoc ? 'G' : 'C')),
    lastMessage: String(data.lastMessage || 'Nenhuma mensagem'),
    lastMessageTime,
    unreadCount: Number(data.unreadCount || 0),
    isOnline: Boolean(data.isOnline) && !isGroupDoc,
    phone: data.phone ? String(data.phone) : id,
    source: data.source === 'app' ? 'app' : 'whatsapp',
    tags: normalizeChatTags(Array.isArray(data.tags) ? (data.tags as string[]) : undefined),
    aiEnabled: Boolean(data.aiEnabled) && !isGroupDoc,
    protocol: data.protocol ? String(data.protocol) : undefined,
    customNameLocked: Boolean(data.customNameLocked),
    whatsappName: whatsappName || undefined,
    ispfyName: ispfyName || undefined,
    isGroup: isGroupDoc,
    ispfyClientId:
      data.ispfy_id || data.ispfyClientId ? String(data.ispfy_id || data.ispfyClientId) : null,
    latestFormSubmission: (data.latestFormSubmission as Client['latestFormSubmission']) || null,
    presenceStatus: data.presenceStatus ? String(data.presenceStatus) : undefined,
    presenceUpdatedAtMs:
      typeof data.presenceUpdatedAtMs === 'number' ? data.presenceUpdatedAtMs : undefined,
    presenceExpiresAtMs:
      typeof data.presenceExpiresAtMs === 'number' ? data.presenceExpiresAtMs : undefined,
    presenceParticipantName:
      typeof data.presenceParticipantName === 'string' ? data.presenceParticipantName : null,
  };
}

function matchesClientSearchQuery(client: Client, qNorm: string, qDigits: string): boolean {
  if (!qNorm) return true;
  const textCandidates = [
    client.name,
    client.whatsappName,
    client.ispfyName,
    client.id,
    client.phone,
    client.protocol,
    client.email,
    client.cpf,
  ];
  if (textCandidates.some((field) => field && normalizeSearchText(field).includes(qNorm))) {
    return true;
  }
  if (qDigits.length >= 3) {
    const idDigits = client.id.replace(/\D/g, '');
    const phoneDigits = String(client.phone || '').replace(/\D/g, '');
    if (idDigits.includes(qDigits) || phoneDigits.includes(qDigits)) {
      return true;
    }
    if (qDigits.length >= 8) {
      const qTail8 = qDigits.slice(-8);
      if (idDigits.endsWith(qTail8) || phoneDigits.endsWith(qTail8)) {
        return true;
      }
    }
  }
  return false;
}

function registerMentionAlias(
  target: Record<string, string>,
  rawKey: string | null | undefined,
  name: string,
  overwrite = false
): void {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed || !name) return;
  const assign = (k: string) => {
    if (k && (overwrite || !target[k])) target[k] = name;
  };
  assign(trimmed);
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return;
  assign(digits);
  if (trimmed.toLowerCase().endsWith('@lid')) {
    assign(`${digits}@lid`);
    return;
  }
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    const local = digits.slice(2);
    assign(local);
    if (digits.length === 13 && local[2] === '9') {
      const no9 = `55${local.slice(0, 2)}${local.slice(3)}`;
      assign(no9);
      assign(no9.slice(2));
    } else if (digits.length === 12) {
      const with9 = `55${local.slice(0, 2)}9${local.slice(2)}`;
      assign(with9);
      assign(with9.slice(2));
    }
  }
}

const CHAT_SELECTED_STORAGE_KEY = 'avl_chat_last_selected_id';

interface ChatProps {
  isRouteActive?: boolean;
}

export default function Chat({ isRouteActive = true }: ChatProps = {}) {
  const navigate = useNavigate();
  const { canAccessRoute } = useAuth();
  const {
    activeIspfyClient,
    resolvingIspfy,
    setActiveChat,
    reportActiveChatIspfyClient,
    getCachedIspfyClient,
    clearActiveChat,
  } = useActiveChatClient();
  const [clients, setClients] = useState<Client[]>([]);
  const [clientLimit, setClientLimit] = useState(80);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [selectedOnt, setSelectedOnt] = useState<SmartOltOnu | null>(null);
  const [editingContactName, setEditingContactName] = useState(false);
  const [contactNameDraft, setContactNameDraft] = useState('');
  const [savingContactName, setSavingContactName] = useState(false);
  const [syncingContactWa, setSyncingContactWa] = useState(false);
  const [syncingGroups, setSyncingGroups] = useState(false);
  const hasAutoSyncedGroupsRef = useRef(false);
  const handleOntResolved = useCallback((onu: SmartOltOnu | null) => {
    setSelectedOnt(onu);
  }, []);
  useEffect(() => {
    setSelectedOnt(null);
    setEditingContactName(false);
    if (selectedClient?.id && typeof window !== 'undefined') {
      try {
        sessionStorage.setItem(CHAT_SELECTED_STORAGE_KEY, selectedClient.id);
      } catch {
        // ignora quota de storage
      }
    }
  }, [selectedClient?.id]);
  const [loading, setLoading] = useState(true);
  const [archiveDirectory, setArchiveDirectory] = useState<Client[]>([]);
  const archiveDirectoryRef = useRef<Client[]>([]);
  archiveDirectoryRef.current = archiveDirectory;
  const [searchingArchive, setSearchingArchive] = useState(false);
  const archiveLoadedAtRef = useRef(0);
  const archiveFetchPromiseRef = useRef<Promise<Client[]> | null>(null);
  const [clientMessages, setClientMessages] = useState<Record<string, Message[]>>({});
  const [messageLimit, setMessageLimit] = useState(30);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [presenceNowMs, setPresenceNowMs] = useState(() => Date.now());
  const [showNotificationSettings, setShowNotificationSettings] = useState(false);
  const [showDebugPanel, setShowDebugPanel] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(null);

  // Staging & upload de mídia (Foto, Vídeo, Áudio, Documento)
  const [stagedMedia, setStagedMedia] = useState<StagedMediaFile | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Nova conversa WhatsApp
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatName, setNewChatName] = useState('');

  // Estados de atendimento / UI
  const [replyingTo, setReplyingTo] = useState<ReplyToSnapshot | null>(null);
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [activeSearchIndex, setActiveSearchIndex] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [chatFilter, setChatFilter] = useState<
    'all' | 'unread' | 'groups' | 'ai' | ChatClassificationTagId
  >('all');
  const {
    prefs: workspacePrefs,
    updatePrefs: updateWorkspacePrefs,
    applyPreset: applyWorkspacePreset,
    resetPrefs: resetWorkspacePrefs,
  } = useChatWorkspacePrefs();
  const [showWorkspaceCustomizer, setShowWorkspaceCustomizer] = useState(false);

  const [suggestingAi, setSuggestingAi] = useState(false);
  const [showClientInfo, setShowClientInfo] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 1280 && workspacePrefs.openRightPanelByDefault
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth < 1280) return;
    setShowClientInfo(workspacePrefs.openRightPanelByDefault);
  }, [workspacePrefs.openRightPanelByDefault]);
  const [showEditIspfyModal, setShowEditIspfyModal] = useState(false);
  const [showNewIspfyModal, setShowNewIspfyModal] = useState(false);
  const [newIspfySeed, setNewIspfySeed] = useState<NewClientISPFYSeed | null>(null);
  const [newIspfyFormContext, setNewIspfyFormContext] =
    useState<NewClientFormSubmissionContext | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [groupParticipantsByChatId, setGroupParticipantsByChatId] = useState<
    Record<string, GroupMentionCandidate[]>
  >({});
  const [loadingGroupParticipants, setLoadingGroupParticipants] = useState(false);

  // Sincroniza o cliente selecionado no Chat com o contexto global (FAB de O.S., Sidebar e botão O.S.)
  useEffect(() => {
    if (!selectedClient || selectedClient.isGroup) {
      setActiveChat(null);
      return;
    }
    setActiveChat({
      chatId: selectedClient.id,
      chatName: selectedClient.name,
      chatPhone: selectedClient.phone,
    });
  }, [selectedClient, setActiveChat]);

  useEffect(() => {
    return () => {
      clearActiveChat();
    };
  }, [clearActiveChat]);

  // Fallback de resolução do cliente ISPFY quando a ficha lateral (ClientInfoCard) está oculta
  useEffect(() => {
    if (!selectedClient || selectedClient.isGroup || showClientInfo) return;
    const chatId = selectedClient.id;
    const cached = getCachedIspfyClient(chatId);
    if (cached) {
      reportActiveChatIspfyClient(chatId, cached, false);
      return;
    }

    let cancelled = false;
    reportActiveChatIspfyClient(chatId, null, true);

    const resolveInBackground = async () => {
      try {
        let client = null;
        const snap = await getDoc(doc(db, 'chat', chatId)).catch(() => null);
        const savedId = snap?.exists()
          ? String(snap.data()?.ispfy_id || snap.data()?.ixc_id || '').trim()
          : '';
        if (savedId) {
          client = await ispfyService.getClienteById(savedId).catch(() => null);
        }
        if (!client) {
          const phone = selectedClient.phone || chatId;
          if (phone) {
            client = await ispfyService.getClienteByPhone(phone).catch(() => null);
          }
        }
        if (!cancelled) {
          reportActiveChatIspfyClient(chatId, client, false);
        }
      } catch {
        if (!cancelled) {
          reportActiveChatIspfyClient(chatId, null, false);
        }
      }
    };

    void resolveInBackground();
    return () => {
      cancelled = true;
    };
  }, [selectedClient, showClientInfo, getCachedIspfyClient, reportActiveChatIspfyClient]);

  const fallbackClientId = selectedClient?.id;
  const fallbackClientName = selectedClient?.name;
  const fallbackIsGroup = Boolean(selectedClient?.isGroup);

  // Fallback de resolução SmartOLT quando a ficha lateral (ClientInfoCard) está oculta
  useEffect(() => {
    if (!isRouteActive || !fallbackClientId || fallbackIsGroup || showClientInfo) return;

    let cancelled = false;
    const chatId = fallbackClientId;

    const resolveOntFallback = async () => {
      try {
        const snap = await getDoc(doc(db, 'chat', chatId)).catch(() => null);
        const snapData = snap?.exists() ? snap.data() : null;
        const savedOnuId = snapData?.smartolt_onu_id ? String(snapData.smartolt_onu_id) : undefined;
        const savedSn = snapData?.smartolt_sn ? String(snapData.smartolt_sn) : undefined;

        const fullNames = Array.from(
          new Set(
            [
              activeIspfyClient ? obterNomeClienteISPFY(activeIspfyClient) : '',
              fallbackClientName || '',
            ]
              .map((n) => String(n || '').trim())
              .filter((n) => n.length >= 3 && n.includes(' '))
          )
        );

        if (!savedOnuId && !savedSn && fullNames.length === 0) return;

        const res = await smartOltService.findClientOnu({
          onuId: savedOnuId,
          sn: savedSn,
          fullNames,
          live: true,
        });
        if (!cancelled && res.onu) {
          setSelectedOnt(res.onu);
        }
      } catch {
        // non-fatal
      }
    };

    void resolveOntFallback();
    return () => {
      cancelled = true;
    };
  }, [
    isRouteActive,
    fallbackClientId,
    fallbackClientName,
    fallbackIsGroup,
    showClientInfo,
    activeIspfyClient,
  ]);

  // Polling de 10s no cabeçalho do Chat quando a ficha lateral está recolhida
  const fallbackPollingOnuId =
    isRouteActive && selectedClient && !selectedClient.isGroup && !showClientInfo
      ? selectedOnt?.unique_external_id || selectedOnt?.id || null
      : null;

  useSmartOltLivePolling({
    onuExternalId: fallbackPollingOnuId,
    enabled: Boolean(fallbackPollingOnuId),
    intervalMs: SMARTOLT_AUTO_REFRESH_MS,
    immediate: false,
    onLiveOnu: (liveOnu) => {
      setSelectedOnt((prev) => (prev ? mergeSmartOltLiveOnu(prev, liveOnu) : liveOnu));
    },
  });

  const handleOpenSelectedClientOS = useCallback(async () => {
    if (!selectedClient) return;
    if (activeIspfyClient?.id) {
      navigate(`/ispfy/nova-os?clienteId=${activeIspfyClient.id}`, {
        state: { preselectedClient: activeIspfyClient },
      });
      return;
    }

    const chatId = selectedClient.id;
    const cached = getCachedIspfyClient(chatId);
    if (cached?.id) {
      navigate(`/ispfy/nova-os?clienteId=${cached.id}`, {
        state: { preselectedClient: cached },
      });
      return;
    }

    // Se o usuário clicou em O.S. antes da ficha lateral terminar de carregar, resolve rapidamente
    try {
      let resolved = null;
      const snap = await getDoc(doc(db, 'chat', chatId)).catch(() => null);
      const savedId = snap?.exists()
        ? String(snap.data()?.ispfy_id || snap.data()?.ixc_id || '').trim()
        : '';
      if (savedId) {
        resolved = await ispfyService.getClienteById(savedId).catch(() => null);
      }
      if (!resolved) {
        const phone = selectedClient.phone || chatId;
        if (phone) {
          resolved = await ispfyService.getClienteByPhone(phone).catch(() => null);
        }
      }
      if (resolved?.id) {
        reportActiveChatIspfyClient(chatId, resolved, false);
        navigate(`/ispfy/nova-os?clienteId=${resolved.id}`, {
          state: { preselectedClient: resolved },
        });
        return;
      }
    } catch {
      // fallback para busca pré-preenchida
    }

    const fallbackQuery = (selectedClient.phone || selectedClient.name || '').trim();
    navigate(
      fallbackQuery
        ? `/ispfy/nova-os?busca=${encodeURIComponent(fallbackQuery)}`
        : '/ispfy/nova-os'
    );
  }, [selectedClient, activeIspfyClient, getCachedIspfyClient, reportActiveChatIspfyClient, navigate]);
  const [globalAiEnabled, setGlobalAiEnabled] = useState(() => {
    return localStorage.getItem('globalAiEnabled') === 'true';
  });

  const { toast } = useToast();
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<ChatComposerHandle>(null);
  const hasAutoSelectedRef = useRef(false);
  const fetchedAvatarsRef = useRef<Set<string>>(new Set());
  const lastMarkedReadRef = useRef<Record<string, string>>({});
  const manualUnreadRef = useRef<Set<string>>(new Set());
  const lastScrolledClientRef = useRef<string | null>(null);
  const hasLoadedClientsRef = useRef(false);

  // Refs sincronizadas para manter callbacks 100% estáveis (evita re-renderizar bolhas e ClientInfoCard)
  const selectedClientRef = useRef<Client | null>(selectedClient);
  selectedClientRef.current = selectedClient;
  const stagedMediaRef = useRef<StagedMediaFile | null>(stagedMedia);
  stagedMediaRef.current = stagedMedia;
  const replyingToRef = useRef<ReplyToSnapshot | null>(replyingTo);
  replyingToRef.current = replyingTo;
  const clientMessagesRef = useRef<Record<string, Message[]>>(clientMessages);
  clientMessagesRef.current = clientMessages;

  const {
    isSupported,
    permission,
    isEnabled,
    isPageVisible,
    requestPermission,
    toggleNotifications,
    testNotification,
  } = useNotifications();

  // Sincroniza "Bot Global nos Chats" em tempo real com settings/ispfy_automations (pausado quando aba do Chat está oculta)
  useEffect(() => {
    if (!isRouteActive) return;
    const automationsRef = doc(db, 'settings', 'ispfy_automations');
    const unsub = onSnapshot(automationsRef, (snap) => {
      const data = snap.exists() ? snap.data() : {};
      const next = Boolean(data?.josueAutoReply);
      setGlobalAiEnabled(next);
      localStorage.setItem('globalAiEnabled', next.toString());
    });
    return () => unsub();
  }, [isRouteActive]);

  const handleToggleGlobalAi = useCallback(
    async (nextValue: boolean) => {
      setGlobalAiEnabled(nextValue);
      localStorage.setItem('globalAiEnabled', nextValue.toString());
      try {
        await setDoc(
          doc(db, 'settings', 'ispfy_automations'),
          {
            josueAutoReply: nextValue,
            ...(nextValue ? { botEnabled: true } : {}),
            updatedAt: new Date(),
          },
          { merge: true }
        );
        toast({
          title: nextValue ? 'Bot Global ativado' : 'Bot Global desativado',
          description: nextValue
            ? 'O Josué IA responderá automaticamente pelo servidor (sem mensagens duplicadas).'
            : 'Respostas automáticas globais pausadas.',
        });
      } catch {
        toast({
          title: 'Erro ao salvar configuração do Bot Global',
          variant: 'destructive',
        });
      }
    },
    [toast]
  );

  // Limpa URL de preview blob ao desmontar ou trocar arquivo
  useEffect(() => {
    return () => {
      if (stagedMedia?.previewUrl && !stagedMedia.remoteUrl) {
        URL.revokeObjectURL(stagedMedia.previewUrl);
      }
    };
  }, [stagedMedia]);

  // 1. Listener da lista de conversas (paginado e pausado quando fora de /chat)
  useEffect(() => {
    if (!isRouteActive) return;
    if (!hasLoadedClientsRef.current) {
      setLoading(true);
    }
    const chatRef = collection(db, 'chat');
    const q = query(chatRef, orderBy('lastMessageTime', 'desc'), limit(clientLimit));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const clientsData: Client[] = snapshot.docs
          .filter((docSnap) => isVisibleChatDocument(docSnap.id, docSnap.data()))
          .map((docSnap) => mapChatDocumentToClient(docSnap.id, docSnap.data()))
          .sort((a, b) => b.lastMessageTime.getTime() - a.lastMessageTime.getTime());

        hasLoadedClientsRef.current = true;
        setClients(clientsData);
        setLoading(false);

        if (clientsData.length > 0 && !hasAutoSelectedRef.current) {
          hasAutoSelectedRef.current = true;
          let savedId: string | null = null;
          try {
            savedId =
              typeof window !== 'undefined'
                ? sessionStorage.getItem(CHAT_SELECTED_STORAGE_KEY)
                : null;
          } catch {
            savedId = null;
          }
          const restored = savedId ? clientsData.find((c) => c.id === savedId) : null;
          if (restored) {
            setSelectedClient(restored);
          } else if (typeof window === 'undefined' || window.innerWidth >= 1024) {
            setSelectedClient(clientsData[0]);
          }
        }
      },
      () => {
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [clientLimit, isRouteActive]);

  // Debounce da busca e carregamento sob demanda de todo o histórico do Firestore para conversas antigas
  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      setDebouncedSearchTerm('');
      return;
    }
    const timerId = window.setTimeout(() => {
      setDebouncedSearchTerm(trimmed);
    }, 180);
    return () => window.clearTimeout(timerId);
  }, [searchTerm]);

  const ensureArchiveDirectoryLoaded = useCallback(async (force = false): Promise<Client[]> => {
    const now = Date.now();
    if (
      !force &&
      archiveLoadedAtRef.current > 0 &&
      now - archiveLoadedAtRef.current < ARCHIVE_DIRECTORY_CACHE_TTL_MS &&
      archiveDirectoryRef.current.length > 0
    ) {
      return archiveDirectoryRef.current;
    }

    if (archiveFetchPromiseRef.current) {
      return archiveFetchPromiseRef.current;
    }

    setSearchingArchive(true);
    const task = (async () => {
      try {
        const [chatsSnap, ispfyCacheSnap] = await Promise.all([
          getDocs(collection(db, 'chat')),
          getDocs(collection(db, 'ispfy_clients_cache')).catch(() => null),
        ]);

        const nameByIspfyId = new Map<string, string>();
        const nameByPhoneTail8 = new Map<string, string>();

        if (ispfyCacheSnap) {
          ispfyCacheSnap.docs.forEach((d) => {
            const cData = d.data();
            const nome = String(cData.nome || '').trim();
            if (!nome) return;
            const cid = String(cData.id || d.id || '').trim();
            if (cid) nameByIspfyId.set(cid, nome);
            const digits = String(cData.phoneDigits || cData.telefone || '').replace(/\D/g, '');
            if (digits.length >= 8) {
              nameByPhoneTail8.set(digits.slice(-8), nome);
            }
          });
        }

        const mapped = chatsSnap.docs
          .filter((docSnap) => isVisibleChatDocument(docSnap.id, docSnap.data()))
          .map((docSnap) => {
            const data = docSnap.data();
            const cid = String(data.ispfy_id || data.ispfyClientId || data.ixc_id || '').trim();
            const rawDigits = String(data.phone || docSnap.id).replace(/\D/g, '');
            const ispfyFallback =
              (cid ? nameByIspfyId.get(cid) : undefined) ||
              (rawDigits.length >= 8 ? nameByPhoneTail8.get(rawDigits.slice(-8)) : undefined);
            return mapChatDocumentToClient(docSnap.id, data, ispfyFallback);
          })
          .sort((a, b) => b.lastMessageTime.getTime() - a.lastMessageTime.getTime());

        archiveLoadedAtRef.current = Date.now();
        setArchiveDirectory(mapped);
        return mapped;
      } catch (err) {
        console.error('Erro ao buscar histórico completo de conversas:', err);
        return archiveDirectoryRef.current;
      } finally {
        archiveFetchPromiseRef.current = null;
        setSearchingArchive(false);
      }
    })();

    archiveFetchPromiseRef.current = task;
    return task;
  }, []);

  useEffect(() => {
    if (debouncedSearchTerm.length < 2) return;
    void ensureArchiveDirectoryLoaded();
  }, [debouncedSearchTerm, ensureArchiveDirectoryLoaded]);

  // Sincroniza metadados do selectedClient (aiEnabled, unreadCount, avatar, protocol, tags, nome)
  useEffect(() => {
    if (!selectedClient || clients.length === 0) return;
    const updated = clients.find((c) => c.id === selectedClient.id);
    if (
      updated &&
      (updated.aiEnabled !== selectedClient.aiEnabled ||
        updated.unreadCount !== selectedClient.unreadCount ||
        updated.avatar !== selectedClient.avatar ||
        updated.protocol !== selectedClient.protocol ||
        updated.name !== selectedClient.name ||
        updated.customNameLocked !== selectedClient.customNameLocked ||
        updated.whatsappName !== selectedClient.whatsappName ||
        updated.ispfyClientId !== selectedClient.ispfyClientId ||
        updated.latestFormSubmission !== selectedClient.latestFormSubmission ||
        updated.isOnline !== selectedClient.isOnline ||
        updated.presenceStatus !== selectedClient.presenceStatus ||
        updated.presenceUpdatedAtMs !== selectedClient.presenceUpdatedAtMs ||
        updated.presenceExpiresAtMs !== selectedClient.presenceExpiresAtMs ||
        updated.presenceParticipantName !== selectedClient.presenceParticipantName)
    ) {
      setSelectedClient(updated);
    }
  }, [clients, selectedClient]);

  // Escuta presença em tempo real do chat aberto mesmo se vier de conversa antiga fora dos Top N
  useEffect(() => {
    const activeId = selectedClient?.id;
    if (!activeId || !isRouteActive) return;
    const unsub = onSnapshot(doc(db, 'chat', activeId), (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      const nextStatus = d.presenceStatus ? String(d.presenceStatus) : undefined;
      const nextUpdatedAt =
        typeof d.presenceUpdatedAtMs === 'number' ? d.presenceUpdatedAtMs : undefined;
      const nextExpiresAt =
        typeof d.presenceExpiresAtMs === 'number' ? d.presenceExpiresAtMs : undefined;
      const nextParticipant =
        typeof d.presenceParticipantName === 'string' ? d.presenceParticipantName : null;
      const nextOnline = Boolean(d.isOnline) && !d.isGroup;

      setSelectedClient((prev) => {
        if (!prev || prev.id !== activeId) return prev;
        if (
          prev.presenceStatus === nextStatus &&
          prev.presenceUpdatedAtMs === nextUpdatedAt &&
          prev.presenceExpiresAtMs === nextExpiresAt &&
          prev.presenceParticipantName === nextParticipant &&
          prev.isOnline === nextOnline
        ) {
          return prev;
        }
        return {
          ...prev,
          presenceStatus: nextStatus,
          presenceUpdatedAtMs: nextUpdatedAt,
          presenceExpiresAtMs: nextExpiresAt,
          presenceParticipantName: nextParticipant,
          isOnline: nextOnline,
        };
      });
    });
    return () => unsub();
  }, [selectedClient?.id, isRouteActive]);

  // Expiração automática exata do indicador "digitando..." caso o contato feche o WhatsApp
  useEffect(() => {
    if (!isRouteActive) return;
    const now = Date.now();
    let nextExpiry = Infinity;
    for (const c of clients) {
      if (c.presenceExpiresAtMs && c.presenceExpiresAtMs > now) {
        nextExpiry = Math.min(nextExpiry, c.presenceExpiresAtMs);
      }
    }
    if (selectedClient?.presenceExpiresAtMs && selectedClient.presenceExpiresAtMs > now) {
      nextExpiry = Math.min(nextExpiry, selectedClient.presenceExpiresAtMs);
    }
    if (!Number.isFinite(nextExpiry)) return;
    const delay = Math.max(250, nextExpiry - now + 100);
    const timerId = window.setTimeout(() => {
      setPresenceNowMs(Date.now());
    }, delay);
    return () => window.clearTimeout(timerId);
  }, [clients, selectedClient, presenceNowMs, isRouteActive]);

  const selectedPresenceActivity = useMemo(
    () => getActiveChatPresenceActivity(selectedClient, presenceNowMs),
    [selectedClient, presenceNowMs]
  );

  // Sincroniza nome e foto de perfil do WhatsApp (Z-API) uma vez por sessão quando ausentes/genéricos
  useEffect(() => {
    if (!selectedClient) return;
    const needsAvatar = !isAvatarImageUrl(selectedClient.avatar);
    const needsName = !selectedClient.customNameLocked && isGenericChatName(selectedClient.name);
    if (!needsAvatar && !needsName) return;
    if (fetchedAvatarsRef.current.has(selectedClient.id)) return;
    fetchedAvatarsRef.current.add(selectedClient.id);

    const chatId = selectedClient.id;
    const targetPhone = selectedClient.phone || chatId;
    whapiService
      .getContactInfo(targetPhone)
      .then((info) => {
        const patch: Record<string, unknown> = {};
        if (needsAvatar && info.pictureUrl && /^https?:\/\//i.test(info.pictureUrl)) {
          patch.avatar = info.pictureUrl;
        }
        if (info.name && !isGenericChatName(info.name)) {
          patch.whatsappName = info.name;
          if (needsName) {
            patch.name = info.name;
          }
        }
        if (Object.keys(patch).length > 0) {
          setDoc(doc(db, 'chat', chatId), patch, { merge: true }).catch(() => undefined);
        }
      })
      .catch(() => undefined);
  }, [selectedClient]);

  // Sincroniza grupos do WhatsApp (Z-API) para aparecerem no Chat (auto 1x na carga + botão manual)
  const handleSyncWhatsAppGroups = useCallback(
    async (silent = false) => {
      if (syncingGroups) return;
      setSyncingGroups(true);
      try {
        const groups = await whapiService.getGroups();
        if (!groups || groups.length === 0) {
          if (!silent) {
            toast({
              title: 'Nenhum grupo encontrado',
              description: 'A instância Z-API não retornou grupos ativos no momento.',
            });
          }
          return;
        }

        let syncedCount = 0;
        await Promise.all(
          groups.map(async (g) => {
            const rawPhone = String(g.phone || '').trim();
            if (!rawPhone) return;
            const groupId = rawPhone.includes('@g.us')
              ? rawPhone.replace(/@g\.us$/i, '-group')
              : rawPhone;
            const groupRef = doc(db, 'chat', groupId);
            const snap = await getDoc(groupRef).catch(() => null);
            const existing = snap?.exists() ? snap.data() || {} : null;

            const parsedMs = Number(g.lastMessageTime);
            const groupLastTime =
              Number.isFinite(parsedMs) && parsedMs > 1_000_000_000
                ? new Date(parsedMs < 10_000_000_000 ? parsedMs * 1000 : parsedMs)
                : new Date(Date.now() - 12 * 60 * 60 * 1000);

            if (!existing) {
              await setDoc(
                groupRef,
                {
                  name: g.name.trim() || 'Grupo WhatsApp',
                  phone: groupId,
                  source: 'whatsapp',
                  isGroup: true,
                  ...(g.photo ? { avatar: g.photo } : {}),
                  lastMessage: 'Grupo do WhatsApp sincronizado',
                  lastMessageTime: groupLastTime,
                  unreadCount: 0,
                },
                { merge: true }
              );
              syncedCount++;
            } else {
              const patch: Record<string, unknown> = {
                isGroup: true,
                phone: groupId,
              };
              if (!existing.customNameLocked && g.name?.trim()) {
                patch.name = g.name.trim();
              }
              if (g.photo && !isAvatarImageUrl(String(existing.avatar || ''))) {
                patch.avatar = g.photo;
              }
              await setDoc(groupRef, patch, { merge: true });
              syncedCount++;
            }
          })
        );

        if (!silent) {
          toast({
            title: 'Grupos sincronizados!',
            description: `${syncedCount} grupo(s) do WhatsApp prontos no Chat.`,
          });
        }
      } catch {
        if (!silent) {
          toast({
            title: 'Erro ao sincronizar grupos',
            description: 'Verifique se o WhatsApp (Z-API) está conectado.',
            variant: 'destructive',
          });
        }
      } finally {
        setSyncingGroups(false);
      }
    },
    [syncingGroups, toast]
  );

  useEffect(() => {
    if (loading || hasAutoSyncedGroupsRef.current) return;
    hasAutoSyncedGroupsRef.current = true;
    try {
      const lastSync = Number(localStorage.getItem('avl_chat_groups_last_sync_v1') || '0');
      if (Number.isFinite(lastSync) && Date.now() - lastSync < 30 * 60 * 1000) {
        return;
      }
      localStorage.setItem('avl_chat_groups_last_sync_v1', String(Date.now()));
    } catch {
      // noop
    }
    void handleSyncWhatsAppGroups(true);
  }, [loading, handleSyncWhatsAppGroups]);

  // 2. Listener de mensagens da conversa ativa (pausado quando usuário navega para fora de /chat)
  const selectedClientId = selectedClient?.id ?? null;

  useEffect(() => {
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }
    if (!selectedClientId || !isRouteActive) return;

    const mensagensRef = collection(db, 'chat', selectedClientId, 'mensagens');
    const q = query(mensagensRef, orderBy('timestamp', 'desc'), limit(messageLimit));

    unsubscribeRef.current = onSnapshot(q, (snapshot) => {
      const messages: Message[] = [...snapshot.docs].reverse().map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          user: String(data.user || 'Cliente'),
          content: String(data.content || ''),
          text: String(data.content || ''),
          timestamp: data.timestamp?.toDate?.() || new Date(),
          isAdmin: Boolean(data.isAdmin),
          fromMe: Boolean(data.isAdmin),
          mediaType: data.mediaType || undefined,
          mediaUrl: data.mediaUrl || undefined,
          mediaName: data.mediaName || undefined,
          mediaMimeType: data.mediaMimeType || undefined,
          mediaSize: typeof data.mediaSize === 'number' ? data.mediaSize : undefined,
          mediaDuration:
            typeof data.mediaDuration === 'number' ? data.mediaDuration : undefined,
          source: data.source || undefined,
          isPrivate: Boolean(data.isPrivate),
          zapiMessageId: data.zapiMessageId || data.messageId || data.zapiId || null,
          zapiZaapId: data.zapiZaapId || null,
          senderPhone: data.senderPhone ? String(data.senderPhone) : null,
          senderLid: data.senderLid ? String(data.senderLid) : null,
          mentioned: Array.isArray(data.mentioned) ? data.mentioned : undefined,
          mentionAll: Boolean(data.mentionAll),
          replyQuoteWarning: data.replyQuoteWarning ? String(data.replyQuoteWarning) : null,
          deliveryStatus: data.deliveryStatus || undefined,
          deliveryError: data.deliveryError || null,
          reaction: data.reaction || null,
          edited: Boolean(data.edited),
          editedAt: data.editedAt?.toDate?.() || null,
          deletedForEveryone: Boolean(data.deletedForEveryone),
          replyTo: data.replyTo || null,
          messageType: data.messageType || undefined,
          formSubmission: data.formSubmission || null,
        };
      });

      const byMsgLookup = new Map<string, Message>();
      for (const m of messages) {
        if (m.id) byMsgLookup.set(m.id, m);
        if (m.zapiMessageId) byMsgLookup.set(String(m.zapiMessageId), m);
        if (m.zapiZaapId) byMsgLookup.set(String(m.zapiZaapId), m);
      }

      const hydratedMessages = messages.map((m) => {
        if (!m.replyTo) return m;
        const target =
          (m.replyTo.id ? byMsgLookup.get(String(m.replyTo.id)) : undefined) ||
          (m.replyTo.zapiMessageId ? byMsgLookup.get(String(m.replyTo.zapiMessageId)) : undefined);
        if (!target) return m;
        const needsUserFix =
          !m.replyTo.user ||
          m.replyTo.user === 'Mensagem' ||
          m.replyTo.user === 'Cliente' ||
          m.replyTo.user === 'Membro' ||
          (m.replyTo.user === m.user && target.user !== m.user);
        const needsContentFix =
          !m.replyTo.content ||
          m.replyTo.content === 'Mensagem respondida' ||
          m.replyTo.content === 'Mensagem';
        const needsIdFix = m.replyTo.id !== target.id;
        if (!needsUserFix && !needsContentFix && !needsIdFix) return m;
        return {
          ...m,
          replyTo: {
            ...m.replyTo,
            id: target.id,
            zapiMessageId:
              target.zapiMessageId || target.zapiZaapId || m.replyTo.zapiMessageId || null,
            user: needsUserFix
              ? target.user || (target.fromMe ? 'Atendente' : 'Membro')
              : m.replyTo.user,
            content: needsContentFix
              ? (target.content || (target.mediaType ? '📎 Mídia' : 'Mensagem')).slice(0, 140)
              : m.replyTo.content,
            fromMe: Boolean(target.fromMe),
          },
        };
      });

      setClientMessages((prev) => ({
        ...prev,
        [selectedClientId]: hydratedMessages,
      }));
    });

    return () => {
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
    };
  }, [selectedClientId, messageLimit, isRouteActive]);

  // O atendimento autônomo do Josué IA é executado exclusivamente pelo webhook do servidor (sem loop duplicado no navegador).

  // Upload de arquivo para o Firebase Storage com progresso real
  const uploadFileToStorage = useCallback(
    async (
      clientId: string,
      file: File,
      onProgress?: (pct: number) => void
    ): Promise<string> => {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
      const storageRef = ref(storage, `chat/${clientId}/${Date.now()}_${safeName}`);
      const task = uploadBytesResumable(storageRef, file, {
        contentType: file.type || 'application/octet-stream',
        cacheControl: 'public, max-age=604800',
      });

      return new Promise<string>((resolve, reject) => {
        task.on(
          'state_changed',
          (snap) => {
            if (snap.totalBytes > 0 && onProgress) {
              onProgress((snap.bytesTransferred / snap.totalBytes) * 100);
            }
          },
          (err) => reject(err),
          async () => {
            try {
              const url = await getDownloadURL(task.snapshot.ref);
              resolve(url);
            } catch (urlErr) {
              reject(urlErr);
            }
          }
        );
      });
    },
    []
  );

  // Envio unificado de Texto + Foto + Vídeo + Áudio + Documento (estável via refs)
  const sendMessageCore = useCallback(
    async (
      text: string,
      options?: {
        isPrivate?: boolean;
        mediaOverride?: ChatMediaPayload;
        targetClientId?: string;
        mentioned?: string[];
        mentionAll?: boolean;
      }
    ): Promise<boolean> => {
      const targetId = options?.targetClientId || selectedClientRef.current?.id;
      if (!targetId) return false;

      const captionText = text.trim();
      const isPrivate = Boolean(options?.isPrivate);

      let finalMedia = options?.mediaOverride;
      const currentStaged = stagedMediaRef.current;
      if (!finalMedia && currentStaged) {
        if (currentStaged.remoteUrl) {
          finalMedia = {
            type: currentStaged.type,
            url: currentStaged.remoteUrl,
            name: currentStaged.remoteFileName || currentStaged.file.name,
            mimeType: currentStaged.remoteMimeType || currentStaged.file.type || 'application/pdf',
            ...(currentStaged.remoteSize ? { size: currentStaged.remoteSize } : {}),
          };
          setStagedMedia(null);
        } else {
          setUploadingMedia(true);
          setUploadProgress(5);
          try {
            const url = await uploadFileToStorage(targetId, currentStaged.file, (pct) =>
              setUploadProgress(pct)
            );
            finalMedia = {
              type: currentStaged.type,
              url,
              name: currentStaged.file.name,
              mimeType: currentStaged.file.type || undefined,
              size: currentStaged.file.size,
            };
            setStagedMedia(null);
          } catch {
            toast({
              title: 'Erro no upload do arquivo',
              description: 'Não foi possível subir o anexo para envio no WhatsApp.',
              variant: 'destructive',
            });
            setUploadingMedia(false);
            setUploadProgress(0);
            return false;
          } finally {
            setUploadingMedia(false);
            setUploadProgress(0);
          }
        }
      }

      if (!captionText && !finalMedia) return false;

      const lastLabel = formatLastMessageLabel(captionText, finalMedia, isPrivate);
      const contentToSave =
        captionText ||
        (finalMedia?.type === 'image'
          ? '📎 Foto'
          : finalMedia?.type === 'video'
            ? '🎥 Vídeo'
            : finalMedia?.type === 'audio'
              ? '🎵 Áudio'
              : finalMedia?.type === 'document'
                ? `📄 ${finalMedia.name || 'Documento'}`
                : '');

      try {
        const messageDoc: Record<string, unknown> = {
          user: 'Admin',
          content: contentToSave,
          timestamp: new Date(),
          isAdmin: true,
          source: 'app',
          isPrivate,
          ...(isPrivate ? {} : { deliveryStatus: 'SENDING' }),
        };

        if (finalMedia) {
          messageDoc.mediaType = finalMedia.type;
          messageDoc.mediaUrl = finalMedia.url;
          if (finalMedia.name) messageDoc.mediaName = finalMedia.name;
          if (finalMedia.mimeType) messageDoc.mediaMimeType = finalMedia.mimeType;
          if (finalMedia.size) messageDoc.mediaSize = finalMedia.size;
          if (finalMedia.duration) messageDoc.mediaDuration = finalMedia.duration;
        }

        const currentReply = replyingToRef.current;
        if (currentReply && !isPrivate) {
          messageDoc.replyTo = {
            id: currentReply.id,
            zapiMessageId: currentReply.zapiMessageId ?? null,
            user: currentReply.user || 'Mensagem',
            content: currentReply.content || '',
            ...(currentReply.mediaType ? { mediaType: currentReply.mediaType } : {}),
          };
        }
        if (!isPrivate && Array.isArray(options?.mentioned) && options.mentioned.length > 0) {
          messageDoc.mentioned = options.mentioned;
        }
        if (!isPrivate && options?.mentionAll) {
          messageDoc.mentionAll = true;
        }

        await addDoc(collection(db, 'chat', targetId, 'mensagens'), messageDoc);
        await setDoc(
          doc(db, 'chat', targetId),
          {
            lastMessage: lastLabel,
            lastMessageTime: new Date(),
            unreadCount: 0,
          },
          { merge: true }
        );

        setReplyingTo(null);
        return true;
      } catch (err) {
        console.error('Erro ao enviar mensagem:', err);
        toast({
          title: 'Erro ao enviar mensagem',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive',
        });
        return false;
      }
    },
    [uploadFileToStorage, toast]
  );

  // Wrapper compatível com ClientInfoCard e AttendantCard (100% estável)
  const handleSendMessage = useCallback(
    async (textOverride?: string, mediaOverride?: ChatMediaPayload) => {
      await sendMessageCore(textOverride ?? '', { isPrivate: false, mediaOverride });
    },
    [sendMessageCore]
  );

  const handleUploadRecordedAudio = useCallback(
    async (targetClientId: string, file: File, durationSec: number, mimeType: string) => {
      setUploadingMedia(true);
      setUploadProgress(10);
      try {
        const url = await uploadFileToStorage(targetClientId, file, (pct) =>
          setUploadProgress(pct)
        );
        await sendMessageCore('', {
          targetClientId,
          isPrivate: false,
          mediaOverride: {
            type: 'audio',
            url,
            name: file.name,
            mimeType,
            size: file.size,
            duration: durationSec,
          },
        });
      } catch {
        toast({
          title: 'Erro ao enviar áudio',
          description: 'Não foi possível subir o áudio gravado.',
          variant: 'destructive',
        });
      } finally {
        setUploadingMedia(false);
        setUploadProgress(0);
      }
    },
    [uploadFileToStorage, sendMessageCore, toast]
  );

  // Preparar arquivo selecionado/arrastado/colado (com compressão automática de fotos)
  const stageFileForSend = useCallback(
    async (file: File, forcedType?: 'image' | 'video' | 'audio' | 'document') => {
      if (!selectedClientRef.current) {
        toast({
          title: 'Selecione uma conversa primeiro',
          variant: 'destructive',
        });
        return;
      }

      const type = forcedType || detectMediaTypeFromFile(file);
      const maxSize =
        type === 'image' || type === 'audio'
          ? MAX_IMAGE_AUDIO_BYTES
          : MAX_VIDEO_DOC_BYTES;

      if (file.size > maxSize) {
        const limitMb = Math.round(maxSize / (1024 * 1024));
        toast({
          title: 'Arquivo excede o limite do WhatsApp',
          description: `Tamanho máximo para ${type === 'video' ? 'vídeos' : type === 'document' ? 'documentos' : 'este formato'
            }: ${limitMb} MB.`,
          variant: 'destructive',
        });
        return;
      }

      let readyFile = file;
      if (
        type === 'image' &&
        file.size > 160 * 1024 &&
        file.type !== 'image/gif'
      ) {
        try {
          const compressed = await compressImage(file, {
            maxWidth: 1280,
            maxHeight: 1280,
            quality: 0.78,
            mimeType: 'image/jpeg',
          });
          if (compressed.compressedSize < file.size) {
            readyFile = compressed.file;
          }
        } catch {
          // Mantém arquivo original caso o navegador não consiga decodificar no Canvas
        }
      }

      const previewUrl = URL.createObjectURL(readyFile);
      setStagedMedia({ file: readyFile, type, previewUrl });
      setTimeout(() => composerRef.current?.focus(), 60);
    },
    [toast]
  );

  // Drag & Drop de arquivos na área de conversa
  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (selectedClient && !isDraggingFile) {
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void stageFileForSend(file);
  };

  const handleMicError = useCallback(() => {
    toast({
      title: 'Permissão de microfone negada',
      description: 'Autorize o microfone no navegador para gravar áudios.',
      variant: 'destructive',
    });
  }, [toast]);

  const handleCancelReply = useCallback(() => {
    setReplyingTo(null);
  }, []);

  const handleRemoveStagedMedia = useCallback(() => {
    setStagedMedia(null);
  }, []);

  const handleSelectPredefinedMessage = useCallback((msg: string) => {
    composerRef.current?.setDraft(msg);
  }, []);

  const handleClientSelect = useCallback((client: Client) => {
    manualUnreadRef.current.delete(client.id);
    setSelectedClient(client);
    setMessageLimit(30);
    setStagedMedia(null);
    setReplyingTo(null);
    setShowMessageSearch(false);
    setMessageSearchQuery('');
    setShowScrollBottom(false);
    if (client.unreadCount > 0) {
      setDoc(doc(db, 'chat', client.id), { unreadCount: 0 }, { merge: true }).catch(
        () => undefined
      );
    }
  }, []);

  const handleMarkChatUnread = async () => {
    if (!selectedClient) return;
    const chatId = selectedClient.id;
    const phone = selectedClient.phone || chatId;
    manualUnreadRef.current.add(chatId);
    delete lastMarkedReadRef.current[chatId];
    await setDoc(doc(db, 'chat', chatId), { unreadCount: 1 }, { merge: true }).catch(
      () => undefined
    );
    whapiService.markChatAsUnread(phone).catch(() => undefined);
    toast({
      title: 'Marcada como não lida',
      description: 'Conversa sinalizada como não lida no painel e no WhatsApp.',
    });
  };

  const handleRetryMessage = useCallback(
    async (msg: Message) => {
      if (!selectedClientRef.current) return;
      await sendMessageCore(msg.content, {
        isPrivate: Boolean(msg.isPrivate),
        mediaOverride:
          msg.mediaUrl && msg.mediaType
            ? {
              type: msg.mediaType,
              url: msg.mediaUrl,
              name: msg.mediaName,
              mimeType: msg.mediaMimeType,
              size: msg.mediaSize,
              duration: msg.mediaDuration,
            }
            : undefined,
      });
    },
    [sendMessageCore]
  );

  const handleReactMessage = useCallback(
    async (msg: Message, emoji: string) => {
      const current = selectedClientRef.current;
      const targetMsgId = msg.zapiMessageId || msg.zapiZaapId;
      if (!current || !targetMsgId) return;
      const phone = current.phone || current.id;
      const res = await whapiService.sendReaction(phone, targetMsgId, emoji);
      if (res.sent) {
        updateDoc(doc(db, 'chat', current.id, 'mensagens', msg.id), {
          reaction: emoji,
        }).catch(() => undefined);
      } else {
        toast({
          title: 'Não foi possível reagir',
          description: res.error || 'Tente novamente em instantes.',
          variant: 'destructive',
        });
      }
    },
    [toast]
  );

  const handleEditMessage = useCallback(
    async (msg: Message, newText: string): Promise<boolean> => {
      const current = selectedClientRef.current;
      if (!current) return false;
      const trimmed = newText.trim();
      if (!trimmed) return false;

      if (!msg.isPrivate) {
        if (!msg.zapiMessageId) {
          toast({
            title: 'Edição indisponível',
            description: 'Esta mensagem não possui ID da Z-API para edição no WhatsApp.',
            variant: 'destructive',
          });
          return false;
        }
        const phone = current.phone || current.id;
        const res = await whapiService.editMessage(phone, msg.zapiMessageId, trimmed);
        if (!res.sent) {
          toast({
            title: 'Não foi possível editar no WhatsApp',
            description:
              res.error || 'O WhatsApp permite editar apenas até 15 minutos após o envio.',
            variant: 'destructive',
          });
          return false;
        }
      }

      try {
        await updateDoc(doc(db, 'chat', current.id, 'mensagens', msg.id), {
          content: trimmed,
          edited: true,
          editedAt: new Date(),
        });

        const msgs = clientMessagesRef.current[current.id] || [];
        if (msgs.length > 0 && msgs[msgs.length - 1].id === msg.id) {
          await setDoc(
            doc(db, 'chat', current.id),
            { lastMessage: msg.isPrivate ? `📝 Nota: ${trimmed}` : trimmed },
            { merge: true }
          ).catch(() => undefined);
        }

        toast({
          title: msg.isPrivate ? 'Nota editada' : 'Mensagem editada no WhatsApp',
        });
        return true;
      } catch {
        toast({ title: 'Erro ao salvar edição', variant: 'destructive' });
        return false;
      }
    },
    [toast]
  );

  const handleDeleteForEveryone = useCallback(
    async (msg: Message): Promise<boolean> => {
      const current = selectedClientRef.current;
      if (!current) return false;

      if (!msg.isPrivate) {
        if (!msg.zapiMessageId) {
          toast({
            title: 'Exclusão indisponível no WhatsApp',
            description: 'Esta mensagem não possui ID da Z-API para apagar para todos.',
            variant: 'destructive',
          });
          return false;
        }
        const phone = current.phone || current.id;
        const res = await whapiService.deleteMessage(phone, msg.zapiMessageId, {
          owner: true,
          deleteForMe: false,
        });
        if (!res.sent) {
          toast({
            title: 'Não foi possível apagar para todos',
            description: res.error || 'Verifique a conexão Z-API ou o prazo do WhatsApp.',
            variant: 'destructive',
          });
          return false;
        }
      }

      try {
        await updateDoc(doc(db, 'chat', current.id, 'mensagens', msg.id), {
          deletedForEveryone: true,
          content: '🚫 Você apagou esta mensagem',
          mediaUrl: null,
          mediaType: null,
          mediaName: null,
          deletedAt: new Date(),
        });

        const msgs = clientMessagesRef.current[current.id] || [];
        if (msgs.length > 0 && msgs[msgs.length - 1].id === msg.id) {
          await setDoc(
            doc(db, 'chat', current.id),
            { lastMessage: '🚫 Mensagem apagada' },
            { merge: true }
          ).catch(() => undefined);
        }

        toast({
          title: msg.isPrivate ? 'Nota apagada' : 'Mensagem apagada para todos no WhatsApp',
        });
        return true;
      } catch {
        toast({ title: 'Erro ao atualizar exclusão', variant: 'destructive' });
        return false;
      }
    },
    [toast]
  );

  const handleReplyMessage = useCallback((msg: Message) => {
    const snippet =
      msg.content?.trim() ||
      (msg.mediaType === 'image'
        ? '📎 Foto'
        : msg.mediaType === 'video'
          ? '🎥 Vídeo'
          : msg.mediaType === 'audio'
            ? '🎵 Áudio'
            : msg.mediaType === 'document'
              ? `📄 ${msg.mediaName || 'Documento'}`
              : '');
    setReplyingTo({
      id: msg.id,
      zapiMessageId: msg.zapiMessageId || msg.zapiZaapId || null,
      user: msg.fromMe ? 'Você' : selectedClientRef.current?.isGroup ? msg.user : selectedClientRef.current?.name || msg.user,
      content: snippet.slice(0, 140),
      ...(msg.mediaType ? { mediaType: msg.mediaType } : {}),
    });
    composerRef.current?.exitPrivateMode();
    setTimeout(() => composerRef.current?.focus(), 40);
  }, []);

  const scrollToMessage = useCallback(
    (messageId: string, zapiMessageId?: string | null) => {
      const container = messagesScrollRef.current;
      if (!container) return;
      const escapeAttr = (v: string) => v.replace(/"/g, '\\"');
      let el = messageId
        ? container.querySelector<HTMLElement>(`[data-msg-id="${escapeAttr(messageId)}"]`)
        : null;
      const zapiKey = String(zapiMessageId || messageId || '').trim();
      if (!el && zapiKey) {
        el =
          container.querySelector<HTMLElement>(`[data-zapi-id="${escapeAttr(zapiKey)}"]`) ||
          container.querySelector<HTMLElement>(`[data-zaap-id="${escapeAttr(zapiKey)}"]`);
      }
      if (!el) {
        toast({
          title: 'Mensagem antiga fora da janela visível',
          description: 'Role para o topo e clique em "Carregar anteriores" para localizá-la.',
        });
        return;
      }
      const resolvedHighlightId = el.getAttribute('data-msg-id') || messageId;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(resolvedHighlightId);
      window.setTimeout(() => {
        setHighlightedMsgId((prev) => (prev === resolvedHighlightId ? null : prev));
      }, 1800);
    },
    [toast]
  );

  const handleMessagesScroll = useCallback(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const shouldShow = el.scrollHeight - el.scrollTop - el.clientHeight > 220;
    setShowScrollBottom((prev) => (prev === shouldShow ? prev : shouldShow));
  }, []);

  const handleStartNewConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = newChatPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      toast({
        title: 'Número inválido',
        description: 'Informe DDD + número (ex.: 21999999999).',
        variant: 'destructive',
      });
      return;
    }
    const cleanPhone = digits.startsWith('55') ? digits : `55${digits}`;
    const localDigits = cleanPhone.startsWith('55') && cleanPhone.length >= 12 ? cleanPhone.slice(2) : cleanPhone;
    const phoneKeyVariants = new Set<string>([cleanPhone, localDigits]);
    if (localDigits.length === 11 && localDigits[2] === '9') {
      const noNine = `${localDigits.slice(0, 2)}${localDigits.slice(3)}`;
      phoneKeyVariants.add(noNine);
      phoneKeyVariants.add(`55${noNine}`);
    } else if (localDigits.length === 10) {
      const withNine = `${localDigits.slice(0, 2)}9${localDigits.slice(2)}`;
      phoneKeyVariants.add(withNine);
      phoneKeyVariants.add(`55${withNine}`);
    }

    // Reutiliza conversa existente se já houver um chat com variação de 9º dígito ou DDI
    const existingClient = clients.find((c) => {
      const idDigits = c.id.replace(/\D/g, '');
      const phDigits = String(c.phone || '').replace(/\D/g, '');
      return phoneKeyVariants.has(idDigits) || phoneKeyVariants.has(phDigits);
    });
    if (existingClient) {
      handleClientSelect(existingClient);
      setShowNewChatModal(false);
      setNewChatPhone('');
      setNewChatName('');
      return;
    }

    const customTypedName = newChatName.trim();
    const displayName = customTypedName || cleanPhone;

    try {
      await setDoc(
        doc(db, 'chat', cleanPhone),
        {
          name: displayName,
          phone: cleanPhone,
          source: 'whatsapp',
          lastMessage: 'Nova conversa iniciada',
          lastMessageTime: new Date(),
          unreadCount: 0,
          customNameLocked: Boolean(customTypedName),
        },
        { merge: true }
      );
      const newClient: Client = {
        id: cleanPhone,
        name: displayName,
        avatar: displayName.charAt(0).toUpperCase(),
        lastMessage: 'Nova conversa iniciada',
        lastMessageTime: new Date(),
        unreadCount: 0,
        isOnline: false,
        phone: cleanPhone,
        source: 'whatsapp',
        customNameLocked: Boolean(customTypedName),
      };
      setSelectedClient(newClient);
      setArchiveDirectory((prev) =>
        prev.length > 0
          ? [newClient, ...prev.filter((item) => item.id !== newClient.id)]
          : prev
      );
      setShowNewChatModal(false);
      setNewChatPhone('');
      setNewChatName('');
    } catch {
      toast({ title: 'Erro ao iniciar conversa', variant: 'destructive' });
    }
  };

  const handleStartEditContactName = () => {
    if (!selectedClient) return;
    const ispfyFallback = activeIspfyClient ? obterNomeClienteISPFY(activeIspfyClient).trim() : '';
    const initialDraft = isGenericChatName(selectedClient.name)
      ? ispfyFallback && !isGenericChatName(ispfyFallback)
        ? ispfyFallback
        : ''
      : selectedClient.name;
    setContactNameDraft(initialDraft);
    setEditingContactName(true);
  };

  const handleSaveContactName = async (overrideName?: string) => {
    if (!selectedClient) return;
    const trimmed = (overrideName ?? contactNameDraft).trim();
    if (!trimmed) {
      toast({
        title: 'Informe um nome',
        description: 'Digite o nome do contato antes de salvar.',
        variant: 'destructive',
      });
      return;
    }

    const chatId = selectedClient.id;
    const targetPhone = selectedClient.phone || chatId;
    setSavingContactName(true);
    try {
      await setDoc(
        doc(db, 'chat', chatId),
        {
          name: trimmed,
          customNameLocked: true,
          customNameUpdatedAt: new Date(),
        },
        { merge: true }
      );
      setSelectedClient((prev) =>
        prev && prev.id === chatId ? { ...prev, name: trimmed, customNameLocked: true } : prev
      );
      setArchiveDirectory((prev) =>
        prev.map((item) =>
          item.id === chatId ? { ...item, name: trimmed, customNameLocked: true } : item
        )
      );
      setEditingContactName(false);

      const waRes = await whapiService.saveContactToWhatsApp(targetPhone, trimmed);
      if (waRes.syncedToWhatsApp) {
        toast({
          title: 'Contato salvo e sincronizado',
          description: `"${trimmed}" salvo no painel e enviado para a agenda do WhatsApp.`,
        });
      } else {
        toast({
          title: 'Nome do contato salvo',
          description: `"${trimmed}" salvo no painel (protegido contra sobrescrita automática).`,
        });
      }
    } catch {
      toast({
        title: 'Erro ao salvar nome',
        description: 'Não foi possível salvar o nome do contato.',
        variant: 'destructive',
      });
    } finally {
      setSavingContactName(false);
    }
  };

  const handleSyncContactFromWhatsApp = async () => {
    if (!selectedClient || syncingContactWa) return;
    const chatId = selectedClient.id;
    const targetPhone = selectedClient.phone || chatId;
    setSyncingContactWa(true);
    try {
      const info = await whapiService.getContactInfo(targetPhone);
      const validName = info.name && !isGenericChatName(info.name) ? info.name.trim() : null;
      const validPic =
        info.pictureUrl && /^https?:\/\//i.test(info.pictureUrl) ? info.pictureUrl : null;

      if (!validName && !validPic) {
        toast({
          title: 'Sem nome encontrado no WhatsApp',
          description:
            'Este número não retornou nome salvo na agenda ou perfil público no WhatsApp. Use o ícone de lápis para salvar manualmente.',
        });
        return;
      }

      const patch: Record<string, unknown> = {};
      if (validName) {
        patch.name = validName;
        patch.whatsappName = validName;
        patch.customNameLocked = false;
      }
      if (validPic) {
        patch.avatar = validPic;
      }

      await setDoc(doc(db, 'chat', chatId), patch, { merge: true });
      setSelectedClient((prev) =>
        prev && prev.id === chatId
          ? {
              ...prev,
              ...(validName ? { name: validName, whatsappName: validName, customNameLocked: false } : {}),
              ...(validPic ? { avatar: validPic } : {}),
            }
          : prev
      );

      if (validName) {
        toast({
          title: 'Sincronizado direto do WhatsApp',
          description: `Nome atualizado para "${validName}"${validPic ? ' e foto atualizada' : ''}.`,
        });
      } else {
        toast({
          title: 'Foto sincronizada do WhatsApp',
          description:
            'Foto atualizada, mas o WhatsApp não retornou nome público. Você pode salvar o nome manualmente pelo lápis.',
        });
      }
    } catch {
      toast({
        title: 'Falha ao sincronizar do WhatsApp',
        description: 'Verifique se a instância Z-API está conectada.',
        variant: 'destructive',
      });
    } finally {
      setSyncingContactWa(false);
    }
  };

  const handleGenerateProtocol = async () => {
    if (!selectedClient) return;
    const now = new Date();
    const newProtocol = `${now.getFullYear()}${(now.getMonth() + 1)
      .toString()
      .padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}${Math.floor(
        1000 + Math.random() * 9000
      )}`;

    try {
      await setDoc(
        doc(db, 'chat', selectedClient.id),
        { protocol: newProtocol },
        { merge: true }
      );
      const msg = `🎫 *Protocolo de Atendimento:* ${newProtocol}\nGuarde este número para sua segurança.`;
      await handleSendMessage(msg);
      toast({ title: 'Protocolo Gerado', description: newProtocol });
    } catch {
      toast({ title: 'Erro ao gerar protocolo', variant: 'destructive' });
    }
  };

  const handleSuggestAiReply = useCallback(async (): Promise<string | null> => {
    const current = selectedClientRef.current;
    if (!current) return null;
    setSuggestingAi(true);
    try {
      const msgs = clientMessagesRef.current[current.id] || [];
      const cachedIspfy = current.isGroup ? null : getCachedIspfyClient(current.id);
      const contextLines = current.isGroup
        ? [`Conversa em GRUPO do WhatsApp: "${current.name}".`]
        : [
            current.phone ? `Telefone do contato: ${current.phone}` : '',
            current.protocol ? `Protocolo atual: ${current.protocol}` : '',
            cachedIspfy
              ? `Cliente identificado no ISPFY: ID=${cachedIspfy.id}, Nome=${cachedIspfy.nome_razao || cachedIspfy.razao || cachedIspfy.nome || current.name}, CPF/CNPJ=${cachedIspfy.cpf_cnpj || 'N/A'}, Bairro=${cachedIspfy.bairro || 'N/A'}, Cidade=${cachedIspfy.cidade || 'N/A'}`
              : 'Cliente ainda não vinculado a um cadastro ISPFY na barra lateral.',
          ];

      const result = await aiService.generateResponseDetailed(
        msgs.slice(-12),
        current.name,
        {
          mode: 'copilot',
          chatId: current.id,
          clientPhone: current.phone,
          contextInfo: contextLines.filter(Boolean).join('\n') || undefined,
        }
      );

      if (result.stagedPdf?.url) {
        const pdfFile = new File([], result.stagedPdf.name, {
          type: result.stagedPdf.mimeType || 'application/pdf',
        });
        setStagedMedia({
          file: pdfFile,
          type: 'document',
          previewUrl: result.stagedPdf.url,
          remoteUrl: result.stagedPdf.url,
          remoteFileName: result.stagedPdf.name,
          remoteMimeType: result.stagedPdf.mimeType || 'application/pdf',
        });
      }

      if (result.text?.trim()) {
        const engineLabel =
          result.provider === 'groq'
            ? 'Groq IA'
            : result.provider === 'gemini'
              ? 'Gemini IA'
              : 'IA';
        toast({
          title: result.stagedPdf?.url
            ? `Sugestão ${engineLabel} + PDF da fatura prontos`
            : `Sugestão ${engineLabel} pronta`,
          description: result.stagedPdf?.url
            ? 'O boleto em PDF já foi anexado abaixo. Revise o texto e aperte Enter para enviar.'
            : 'Revise o texto e aperte Enter para enviar.',
        });
        return result.text.trim();
      }
      return null;
    } catch {
      toast({
        title: 'Não foi possível gerar sugestão agora',
        variant: 'destructive',
      });
      return null;
    } finally {
      setSuggestingAi(false);
    }
  }, [getCachedIspfyClient, toast]);

  const expandImage = useCallback((url: string) => {
    setSelectedImageUrl(url);
    setShowImageModal(true);
  }, []);

  const unreadChatsCount = useMemo(
    () => clients.reduce((acc, c) => (c.unreadCount > 0 ? acc + 1 : acc), 0),
    [clients]
  );

  const groupsCount = useMemo(
    () => clients.reduce((acc, c) => (c.isGroup ? acc + 1 : acc), 0),
    [clients]
  );

  const filteredClients = useMemo(() => {
    const raw = searchTerm.trim();
    const qNorm = normalizeSearchText(raw);
    const qDigits = raw.replace(/\D/g, '');

    const sourceList = (() => {
      if (!qNorm || archiveDirectory.length === 0) {
        return clients;
      }
      const mergedById = new Map<string, Client>();
      for (const c of clients) {
        mergedById.set(c.id, c);
      }
      for (const archived of archiveDirectory) {
        const existing = mergedById.get(archived.id);
        if (existing) {
          if (!existing.ispfyName && archived.ispfyName) {
            mergedById.set(archived.id, { ...existing, ispfyName: archived.ispfyName });
          }
        } else {
          mergedById.set(archived.id, archived);
        }
      }
      return Array.from(mergedById.values()).sort(
        (a, b) => b.lastMessageTime.getTime() - a.lastMessageTime.getTime()
      );
    })();

    return sourceList.filter((c) => {
      if (!matchesClientSearchQuery(c, qNorm, qDigits)) return false;
      if (chatFilter === 'unread') return c.unreadCount > 0;
      if (chatFilter === 'groups') return Boolean(c.isGroup);
      if (chatFilter === 'ai') return Boolean(c.aiEnabled);
      if (chatFilter !== 'all') {
        return normalizeChatTags(c.tags).includes(chatFilter);
      }
      return true;
    });
  }, [clients, archiveDirectory, searchTerm, chatFilter]);

  const currentMessages = useMemo(
    () => (selectedClient ? clientMessages[selectedClient.id] || [] : []),
    [selectedClient, clientMessages]
  );

  // Carrega participantes do grupo via Z-API para autocomplete @menções
  useEffect(() => {
    if (!selectedClient?.isGroup || !selectedClient.id) return;
    const gid = selectedClient.id;
    if (groupParticipantsByChatId[gid]) return;

    let cancelled = false;
    setLoadingGroupParticipants(true);
    whapiService
      .getGroupParticipants(gid)
      .then((participants) => {
        if (cancelled) return;
        setGroupParticipantsByChatId((prev) => ({ ...prev, [gid]: participants }));
      })
      .finally(() => {
        if (!cancelled) setLoadingGroupParticipants(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedClient?.id, selectedClient?.isGroup, groupParticipantsByChatId]);

  const knownContactAliases = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const c of clients) {
      if (c.isGroup) continue;
      const name = String(c.name || '').trim();
      if (!name || isGenericChatName(name) || /^[\d\s()+-]+$/.test(name)) continue;
      registerMentionAlias(map, c.phone, name);
      registerMentionAlias(map, c.id, name);
    }
    return map;
  }, [clients]);

  const activeGroupParticipants = useMemo<GroupMentionCandidate[]>(() => {
    if (!selectedClient?.isGroup) return [];
    const byPhone = new Map<string, GroupMentionCandidate>();
    for (const p of groupParticipantsByChatId[selectedClient.id] || []) {
      const clean = p.phone.replace(/\D/g, '');
      const cleanLid = p.lid ? `${p.lid.replace(/\D/g, '')}@lid` : null;
      const lidDigits = cleanLid ? cleanLid.replace(/\D/g, '') : '';
      if (!clean && !lidDigits) continue;
      const key = clean || lidDigits;
      const resolvedName =
        p.name && !p.name.startsWith('+') && !/^[\d\s()+-]+$/.test(p.name)
          ? p.name
          : knownContactAliases[clean] ||
            (cleanLid ? knownContactAliases[cleanLid] : undefined) ||
            (lidDigits ? knownContactAliases[lidDigits] : undefined) ||
            p.name ||
            `+${key}`;
      byPhone.set(key, { ...p, phone: key, lid: cleanLid, name: resolvedName });
    }
    for (const msg of currentMessages) {
      const clean = String(msg.senderPhone || '').replace(/\D/g, '');
      const msgLid = msg.senderLid ? `${msg.senderLid.replace(/\D/g, '')}@lid` : null;
      const msgLidDigits = msgLid ? msgLid.replace(/\D/g, '') : '';
      const key = clean || msgLidDigits;
      if (!key) continue;
      const existing =
        byPhone.get(key) || (msgLidDigits ? byPhone.get(msgLidDigits) : undefined);
      const niceName =
        (msg.user && !/^[\d\s()+-]+$/.test(msg.user) && msg.user !== 'Membro'
          ? msg.user
          : '') ||
        knownContactAliases[clean] ||
        (msgLid ? knownContactAliases[msgLid] : '') ||
        '';
      if (!existing) {
        byPhone.set(key, {
          phone: key,
          lid: msgLid,
          name: niceName || `+${key}`,
        });
      } else {
        const updatedName =
          niceName && (existing.name.startsWith('+') || /^[\d\s()+-]+$/.test(existing.name))
            ? niceName
            : existing.name;
        byPhone.set(existing.phone, {
          ...existing,
          lid: existing.lid || msgLid,
          name: updatedName,
        });
      }
    }
    return Array.from(byPhone.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );
  }, [
    selectedClient?.id,
    selectedClient?.isGroup,
    groupParticipantsByChatId,
    currentMessages,
    knownContactAliases,
  ]);

  const activeGroupMentionLookup = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = { ...knownContactAliases };
    for (const p of activeGroupParticipants) {
      if (!p.name || p.name.startsWith('+') || /^[\d\s()+-]+$/.test(p.name)) continue;
      registerMentionAlias(map, p.phone, p.name, true);
      registerMentionAlias(map, p.lid, p.name, true);
    }
    return map;
  }, [activeGroupParticipants, knownContactAliases]);

  // Sincronização automática de visualização (✓✓ azul no WhatsApp do cliente + limpa não lida no celular)
  useEffect(() => {
    if (!selectedClient || !isPageVisible || !isRouteActive) return;
    const chatId = selectedClient.id;
    if (manualUnreadRef.current.has(chatId)) return;

    const latestIncoming = [...currentMessages]
      .reverse()
      .find((m) => !m.fromMe && !m.isPrivate);
    const hasUnread = (selectedClient.unreadCount || 0) > 0;
    const latestKey = latestIncoming?.zapiMessageId || latestIncoming?.id || '';

    // Só marca como lida no WhatsApp se havia não-lidas OU se chegou nova mensagem do cliente na conversa aberta
    if (!hasUnread && !latestKey) return;
    const dedupToken = latestKey || `unread_${selectedClient.lastMessageTime.getTime()}`;
    if (!hasUnread && lastMarkedReadRef.current[chatId] === dedupToken) return;
    if (lastMarkedReadRef.current[chatId] === dedupToken && !hasUnread) return;

    const alreadyMarkedThisMsg = lastMarkedReadRef.current[chatId] === dedupToken;
    if (!hasUnread && alreadyMarkedThisMsg) return;

    // Só envia recibo de leitura se a conversa tinha unreadCount > 0 ou se a última mensagem da conversa é do cliente
    const lastOverall = currentMessages[currentMessages.length - 1];
    const lastIsFromClient = Boolean(lastOverall && !lastOverall.fromMe && !lastOverall.isPrivate);
    if (!hasUnread && !lastIsFromClient) return;

    lastMarkedReadRef.current[chatId] = dedupToken;

    if (hasUnread) {
      setDoc(doc(db, 'chat', chatId), { unreadCount: 0 }, { merge: true }).catch(
        () => undefined
      );
    }

    const phone = selectedClient.phone || chatId;
    whapiService
      .markChatAsRead(phone, latestIncoming?.zapiMessageId || undefined)
      .catch(() => undefined);
  }, [selectedClient, currentMessages, isPageVisible, isRouteActive]);

  const searchMatches = React.useMemo(() => {
    const q = normalizeSearchText(messageSearchQuery);
    if (!showMessageSearch || !q) return [] as Message[];
    return currentMessages.filter(
      (m) =>
        !m.deletedForEveryone &&
        (normalizeSearchText(m.content).includes(q) ||
          normalizeSearchText(m.mediaName || '').includes(q))
    );
  }, [currentMessages, showMessageSearch, messageSearchQuery]);

  const jumpToSearchMatch = (nextIdx: number) => {
    if (searchMatches.length === 0) return;
    const wrapped = (nextIdx + searchMatches.length) % searchMatches.length;
    setActiveSearchIndex(wrapped);
    scrollToMessage(searchMatches[wrapped].id);
  };

  // Scroll instantâneo ao trocar de conversa e suave apenas ao receber nova mensagem na conversa aberta
  useEffect(() => {
    if (!selectedClientId || !isRouteActive) return;
    const isSameChat = lastScrolledClientRef.current === selectedClientId;
    lastScrolledClientRef.current = selectedClientId;
    messagesEndRef.current?.scrollIntoView({ behavior: isSameChat ? 'smooth' : 'auto' });
  }, [currentMessages.length, selectedClientId, isRouteActive]);

  const handleCloseClientInfo = useCallback(() => {
    setShowClientInfo(false);
  }, []);

  const pendingFormEntry = useMemo(() => {
    if (!selectedClient || selectedClient.isGroup) return null;
    const latest = selectedClient.latestFormSubmission;
    if (
      latest &&
      latest.ispfyStatus !== 'registered' &&
      !latest.ispfyRegisteredClientId &&
      !latest.ispfyClientId
    ) {
      return {
        seed: extractFormSeedFromSubmissionMeta(latest, {
          nome: isGenericChatName(selectedClient.name) ? '' : selectedClient.name,
          telefone: selectedClient.phone || selectedClient.id,
        }),
        context: {
          chatId: selectedClient.id,
          messageId: latest.messageId || undefined,
          formId: latest.formId,
          registrationId: latest.registrationId || undefined,
          templateKey: latest.templateKey,
        } satisfies NewClientFormSubmissionContext,
        title: latest.title,
      };
    }

    for (let i = currentMessages.length - 1; i >= 0; i--) {
      const m = currentMessages[i];
      if (m.fromMe || m.isPrivate || m.deletedForEveryone) continue;
      if (!isFormSubmissionMessage(m)) continue;
      if (m.formSubmission?.ispfyStatus === 'registered' || m.formSubmission?.ispfyClientId) {
        return null;
      }
      return {
        seed: extractFormSeedFromMessage(m, {
          nome: isGenericChatName(selectedClient.name) ? '' : selectedClient.name,
          telefone: selectedClient.phone || selectedClient.id,
        }),
        context: {
          chatId: selectedClient.id,
          messageId: m.id,
          formId: m.formSubmission?.formId,
          registrationId: m.formSubmission?.registrationId || undefined,
          templateKey: m.formSubmission?.templateKey || 'instalacao',
        } satisfies NewClientFormSubmissionContext,
        title: m.formSubmission?.title || 'Formulário Recebido',
      };
    }
    return null;
  }, [selectedClient, currentMessages]);

  const handleOpenCreateIspfyFromMessage = useCallback((msg: Message) => {
    const current = selectedClientRef.current;
    if (!current) return;
    const seed = extractFormSeedFromMessage(msg, {
      nome: isGenericChatName(current.name) ? '' : current.name,
      telefone: current.phone || current.id,
    });
    setNewIspfySeed(seed);
    setNewIspfyFormContext({
      chatId: current.id,
      messageId: msg.id,
      formId: msg.formSubmission?.formId,
      registrationId: msg.formSubmission?.registrationId || undefined,
      templateKey: msg.formSubmission?.templateKey || 'instalacao',
    });
    setShowNewIspfyModal(true);
  }, []);

  const handleOpenCreateIspfyFromChat = useCallback(() => {
    if (!selectedClient) return;
    if (pendingFormEntry) {
      setNewIspfySeed(pendingFormEntry.seed);
      setNewIspfyFormContext(pendingFormEntry.context);
    } else {
      setNewIspfySeed({
        nome: isGenericChatName(selectedClient.name) ? '' : selectedClient.name,
        telefone: selectedClient.phone || selectedClient.id,
      });
      setNewIspfyFormContext({
        chatId: selectedClient.id,
      });
    }
    setShowNewIspfyModal(true);
  }, [selectedClient, pendingFormEntry]);

  const attendantSlot = useMemo(
    () => <AttendantCard onSendMessage={handleSendMessage} />,
    [handleSendMessage]
  );

  const quickRepliesSlot = useMemo(
    () =>
      selectedClient ? (
        <PredefinedMessages
          client={selectedClient}
          onSelectMessage={handleSelectPredefinedMessage}
        />
      ) : null,
    [selectedClient, handleSelectPredefinedMessage]
  );

  return (
    <PageTransition className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      <div className="flex flex-1 h-full min-h-0 w-full overflow-hidden gap-3 relative">
        {/* Coluna Esquerda — Lista de Conversas WhatsApp */}
        <div
          className={`w-full shrink-0 min-h-0 min-w-0 ${
            workspacePrefs.listWidth === 'compact'
              ? 'lg:w-64'
              : workspacePrefs.listWidth === 'wide'
              ? 'lg:w-96'
              : 'lg:w-80'
          } ${
            selectedClient
              ? workspacePrefs.focusMode
                ? 'hidden'
                : 'hidden lg:flex'
              : 'flex'
          } flex-col bg-card rounded-2xl shadow-sm border border-border/80 overflow-hidden`}
        >
          <div className="px-3.5 pt-3.5 pb-3 border-b border-border/60 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-base font-bold text-foreground tracking-tight truncate">
                  WhatsApp
                </h2>
                {unreadChatsCount > 0 && (
                  <Badge
                    variant="secondary"
                    className="bg-primary/12 text-primary border-none px-1.5 h-5 text-[10px] font-bold shrink-0"
                  >
                    {unreadChatsCount}
                  </Badge>
                )}
                {globalAiEnabled && (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/30 text-[9px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0"
                    title="Bot Global (IA automática) ativo"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Bot ON
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  title="Iniciar nova conversa WhatsApp"
                  className="h-8 px-2.5 rounded-xl text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 gap-1"
                  onClick={() => setShowNewChatModal(true)}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nova
                </Button>

                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Bot Global, Notificações, Grupos e Diagnóstico"
                      className="relative h-8 w-8 rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary/80 border border-border/60"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      {(globalAiEnabled || showDebugPanel) && (
                        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-card" />
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" sideOffset={6} className="w-72 p-2 rounded-2xl border-border/80 bg-popover/98 backdrop-blur-md shadow-xl">
                    <div className="px-2.5 py-1.5 mb-1 border-b border-border/60 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Controles do Chat
                      </span>
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {globalAiEnabled ? 'IA ativa' : 'Manual'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div
                        onClick={() => handleToggleGlobalAi(!globalAiEnabled)}
                        className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-secondary/70 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              globalAiEnabled
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            <Bot className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground leading-tight">
                              Bot Global nos Chats
                            </p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {globalAiEnabled ? 'Respondendo automático' : 'Respostas automáticas desligadas'}
                            </p>
                          </div>
                        </div>
                        <Switch
                          checked={globalAiEnabled}
                          onCheckedChange={handleToggleGlobalAi}
                          onClick={(e) => e.stopPropagation()}
                          aria-label="Ativar Bot Global nos chats"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowNotificationSettings(true)}
                        className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-secondary/70 text-left transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isEnabled
                                ? 'bg-primary/12 text-primary'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            <Bell className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground leading-tight">
                              Notificações &amp; Sons
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              Alertas sonoros e visuais
                            </p>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                            isEnabled
                              ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {isEnabled ? 'Ativas' : 'Off'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={syncingGroups}
                        onClick={() => void handleSyncWhatsAppGroups(false)}
                        className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-secondary/70 text-left transition-colors disabled:opacity-60"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-teal-500/12 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                            {syncingGroups ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Users className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground leading-tight">
                              Sincronizar Grupos
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              Atualizar grupos do WhatsApp
                            </p>
                          </div>
                        </div>
                        {groupsCount > 0 && (
                          <span className="text-[10px] font-mono text-muted-foreground">
                            {groupsCount}
                          </span>
                        )}
                      </button>

                      <div className="my-1 border-t border-border/60" />

                      <button
                        type="button"
                        onClick={() => setShowWorkspaceCustomizer(true)}
                        className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-secondary/70 text-left transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                            <SlidersHorizontal className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground leading-tight">
                              Personalizar Tela do Chat
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              Modo limpo, colunas, fonte e botões
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-medium text-primary">Abrir</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowDebugPanel(!showDebugPanel)}
                        className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-secondary/70 text-left transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              showDebugPanel
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            <Bug className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground leading-tight">
                              Diagnóstico &amp; Debug
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              Logs, áudio e status da fila
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-medium text-muted-foreground">
                          {showDebugPanel ? 'Aberto' : 'Abrir'}
                        </span>
                      </button>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                placeholder="Buscar nome, fone ou protocolo..."
                className="pl-8 pr-8 h-9 bg-secondary/50 border-border/70 rounded-xl text-xs focus-visible:ring-1 focus-visible:ring-primary transition-all text-foreground"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchingArchive ? (
                <Loader2
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-primary"
                  aria-label="Buscando no histórico completo"
                />
              ) : searchTerm ? (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpar busca"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary"
                  title="Limpar busca"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>

            {workspacePrefs.showTagFilterBar && (
              <div className="flex items-center gap-1 overflow-x-auto overscroll-x-contain no-scrollbar pb-0.5">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'unread', label: 'Não lidos' },
                    {
                      id: 'groups',
                      label: groupsCount > 0 ? `Grupos (${groupsCount})` : 'Grupos',
                    },
                    { id: 'ai', label: 'IA' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setChatFilter(f.id)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-colors border shrink-0 ${
                      chatFilter === f.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-secondary/50 text-muted-foreground border-border/60 hover:text-foreground'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                {CHAT_CLASSIFICATION_TAGS.map((tag) => {
                  const active = chatFilter === tag.id;
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => setChatFilter(active ? 'all' : tag.id)}
                      title={tag.label}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold transition-colors border shrink-0 ${
                        active
                          ? tag.filterActiveClass
                          : 'bg-secondary/50 text-muted-foreground border-border/60 hover:text-foreground'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${tag.dotClass}`} />
                      {tag.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain custom-scrollbar p-2 space-y-1">
            {loading && clients.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Carregando conversas...
              </div>
            ) : searchingArchive && filteredClients.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                Pesquisando em todo o histórico de conversas...
              </div>
            ) : filteredClients.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground space-y-2.5">
                <p>
                  {chatFilter === 'groups'
                    ? 'Nenhum grupo do WhatsApp sincronizado ainda.'
                    : 'Nenhuma conversa encontrada.'}
                </p>
                {searchTerm.trim() && chatFilter !== 'all' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setChatFilter('all')}
                    className="h-8 text-xs rounded-xl"
                  >
                    Buscar em Todas as conversas
                  </Button>
                )}
                {chatFilter === 'groups' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={syncingGroups}
                    onClick={() => void handleSyncWhatsAppGroups(false)}
                    className="h-8 text-xs rounded-xl gap-1.5"
                  >
                    {syncingGroups ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Users className="w-3.5 h-3.5 text-teal-500" />
                    )}
                    Sincronizar grupos agora
                  </Button>
                )}
              </div>
            ) : (
              filteredClients.map((client) => (
                <ChatConversationItem
                  key={client.id}
                  client={client}
                  isSelected={selectedClient?.id === client.id}
                  onSelect={handleClientSelect}
                  compact={workspacePrefs.compactList}
                  showAvatar={workspacePrefs.showListAvatars}
                  showTags={workspacePrefs.showListTags}
                  presenceLabel={
                    getActiveChatPresenceActivity(client, presenceNowMs)?.label || null
                  }
                />
              ))
            )}
            {!loading && !searchTerm.trim() && clients.length >= clientLimit - 5 && (
              <div className="pt-2 pb-1 flex justify-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setClientLimit((prev) => prev + 40)}
                  className="h-7 text-[11px] text-muted-foreground hover:text-foreground rounded-full"
                >
                  Carregar mais conversas (+40)
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Coluna Central — Conversa WhatsApp com Drag & Drop */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`${selectedClient ? 'flex' : 'hidden lg:flex'
            } flex-1 min-w-0 min-h-0 flex-col bg-card rounded-2xl shadow-sm border border-border/80 overflow-hidden relative`}
        >
          {/* Overlay de Drag & Drop de arquivos */}
          <AnimatePresence>
            {isDraggingFile && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-30 bg-primary/15 backdrop-blur-sm border-2 border-dashed border-primary rounded-2xl flex flex-col items-center justify-center p-6 text-center pointer-events-none"
              >
                <div className="w-16 h-16 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shadow-xl mb-3">
                  <UploadCloud className="w-8 h-8" />
                </div>
                <p className="text-base font-bold text-foreground">
                  Solte aqui para enviar no WhatsApp
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Fotos, Vídeos (MP4), Áudios (MP3/OGG) ou Documentos (PDF, DOCX, XLSX)
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {selectedClient ? (
            <>
              {/* Cabeçalho do Chat */}
              <div className="px-4 py-3.5 border-b border-border/60 flex items-center justify-between gap-2 bg-card/95 backdrop-blur-sm z-10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setSelectedClient(null)}
                    className={`${
                      workspacePrefs.focusMode ? 'inline-flex' : 'lg:hidden'
                    } h-8 w-8 rounded-lg shrink-0 text-muted-foreground hover:text-foreground`}
                    title="Voltar para lista de conversas"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </Button>
                  <Avatar className="h-10 w-10 border-2 border-border shadow-sm shrink-0">
                    {isAvatarImageUrl(selectedClient.avatar) && (
                      <AvatarImage src={selectedClient.avatar} alt={selectedClient.name} />
                    )}
                    <AvatarFallback className="bg-gradient-to-br from-blue-500 to-indigo-600 text-white text-xs font-bold">
                      {selectedClient.name.substring(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    {editingContactName ? (
                      <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                        <Input
                          value={contactNameDraft}
                          onChange={(e) => setContactNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveContactName();
                            } else if (e.key === 'Escape') {
                              setEditingContactName(false);
                            }
                          }}
                          placeholder="Nome do contato..."
                          autoFocus
                          disabled={savingContactName}
                          className="h-7 text-xs px-2 py-0 w-44 sm:w-56 bg-background"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="default"
                          disabled={savingContactName}
                          onClick={() => void handleSaveContactName()}
                          className="h-7 w-7 shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white"
                          title="Salvar nome do contato"
                        >
                          {savingContactName ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={savingContactName}
                          onClick={() => setEditingContactName(false)}
                          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                          title="Cancelar edição"
                        >
                          <X className="w-3.5 h-3.5" />
                        </Button>
                        {activeIspfyClient && (() => {
                          const ispfyName = obterNomeClienteISPFY(activeIspfyClient).trim();
                          if (!ispfyName || ispfyName === contactNameDraft.trim()) return null;
                          return (
                            <button
                              type="button"
                              disabled={savingContactName}
                              onClick={() => void handleSaveContactName(ispfyName)}
                              className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[10px] font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25 hover:bg-indigo-500/20 transition-colors max-w-[180px] truncate"
                              title={`Salvar nome do cadastro ISPFY: ${ispfyName}`}
                            >
                              <UserCheck className="w-3 h-3 shrink-0" />
                              <span className="truncate">ISPFY: {ispfyName}</span>
                            </button>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 min-w-0">
                        <h3 className="font-bold text-foreground text-sm truncate">
                          {selectedClient.name}
                        </h3>
                        <button
                          type="button"
                          onClick={handleStartEditContactName}
                          aria-label="Editar e salvar nome do contato"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/75 hover:text-foreground hover:bg-muted/80 transition-colors shrink-0"
                          title="Editar e salvar nome do contato"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSyncContactFromWhatsApp()}
                          disabled={syncingContactWa}
                          aria-label="Sincronizar nome e foto direto do WhatsApp"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/75 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors shrink-0 disabled:opacity-50"
                          title="Sincronizar nome e foto direto do WhatsApp"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${syncingContactWa ? 'animate-spin text-emerald-500' : ''}`}
                          />
                        </button>
                      </div>
                    )}
                    <div className="flex items-center gap-2 flex-wrap">
                      {selectedClient.isGroup ? (
                        <>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-600 dark:text-teal-400 bg-teal-500/10 px-1.5 py-0.5 rounded border border-teal-500/20">
                            <Users className="w-2.5 h-2.5" />
                            Grupo WhatsApp
                          </span>
                          {selectedPresenceActivity && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 animate-pulse">
                              {selectedPresenceActivity.kind === 'recording' ? (
                                <Mic className="w-2.5 h-2.5" />
                              ) : (
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              )}
                              {selectedPresenceActivity.label}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          {selectedPresenceActivity ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                              {selectedPresenceActivity.kind === 'recording' ? (
                                <Mic className="w-2.5 h-2.5 animate-pulse" />
                              ) : (
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              )}
                              {selectedPresenceActivity.label}
                            </span>
                          ) : (
                            <StatusHelpTooltip
                              info={getChatPresenceExplanation(Boolean(selectedClient.isOnline))}
                              side="bottom"
                              showHelpIcon
                            >
                              <span
                                className={`text-[10px] font-medium ${selectedClient.isOnline
                                    ? 'text-emerald-500'
                                    : 'text-muted-foreground'
                                  }`}
                              >
                                {selectedClient.isOnline ? 'Online' : 'WhatsApp'}
                              </span>
                            </StatusHelpTooltip>
                          )}
                          <span className="text-[10px] text-muted-foreground/60">•</span>
                          <span className="text-[10px] text-muted-foreground font-mono truncate">
                            {selectedClient.phone || selectedClient.id}
                          </span>
                        </>
                      )}
                      {selectedClient.protocol && !selectedClient.isGroup && (
                        <>
                          <span className="text-[10px] text-muted-foreground/60">•</span>
                          <span className="text-[10px] text-indigo-500 font-bold bg-indigo-500/10 px-1.5 py-0.5 rounded border border-indigo-500/20 font-mono">
                            #{selectedClient.protocol}
                          </span>
                        </>
                      )}
                      {selectedOnt && !selectedClient.isGroup && (() => {
                        const ontMeta = getOntStatusMeta(selectedOnt.status);
                        const rx =
                          selectedOnt.rx_power_numeric ?? selectedOnt.olt_rx_power_numeric ?? null;
                        return (
                          <StatusHelpTooltip
                            info={getOntStatusExplanation(selectedOnt.status)}
                            side="bottom"
                            showHelpIcon
                          >
                            <button
                              type="button"
                              onClick={() => setShowClientInfo(true)}
                              title="Atualizado automaticamente a cada 10s — clique para abrir detalhes da fibra"
                              className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border transition-opacity hover:opacity-85 ${ontMeta.badgeClass}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${ontMeta.dotClass}`} />
                              <span>ONT {ontMeta.shortLabel}</span>
                              {rx !== null && (
                                <span className="font-mono opacity-90">{rx.toFixed(1)} dBm</span>
                              )}
                            </button>
                          </StatusHelpTooltip>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!selectedClient.isGroup && workspacePrefs.headerActions.cadastro && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowEditIspfyModal(true)}
                      className="h-8 text-[10px] font-bold border-sky-500/35 text-sky-600 dark:text-sky-400 bg-sky-500/10 hover:bg-sky-500/20 gap-1.5 mr-0.5"
                      title={
                        activeIspfyClient
                          ? `Editar cadastro de ${obterNomeClienteISPFY(activeIspfyClient)} no ISPFY (telefone, endereço, número, referência)`
                          : 'Editar dados cadastrais do assinante no ISPFY'
                      }
                    >
                      {resolvingIspfy && !activeIspfyClient ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <UserCog className="w-3 h-3" />
                      )}
                      <span className="hidden sm:inline">Cadastro</span>
                    </Button>
                  )}
                  {!selectedClient.isGroup &&
                    workspacePrefs.headerActions.os &&
                    canAccessRoute('/ispfy/nova-os') && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleOpenSelectedClientOS}
                      className="h-8 text-[10px] font-bold border-emerald-500/35 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 gap-1.5 mr-0.5"
                      title={
                        activeIspfyClient
                          ? `Abrir Nova O.S. para ${obterNomeClienteISPFY(activeIspfyClient)}`
                          : resolvingIspfy
                            ? 'Localizando cliente no ISPFY para abrir O.S...'
                            : 'Abrir Nova O.S. para este contato'
                      }
                    >
                      {resolvingIspfy && !activeIspfyClient ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <ClipboardList className="w-3 h-3" />
                      )}
                      O.S.
                    </Button>
                  )}
                  {!selectedClient.isGroup &&
                    !selectedClient.protocol &&
                    workspacePrefs.headerActions.protocolo && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleGenerateProtocol}
                      className="h-8 text-[10px] font-bold border-indigo-500/30 text-indigo-500 hover:bg-indigo-500/10 gap-1.5 mr-1 hidden sm:inline-flex"
                    >
                      <Zap className="w-3 h-3" />
                      PROTOCOLO
                    </Button>
                  )}
                  {workspacePrefs.headerActions.search && (
                    <Button
                      variant={showMessageSearch ? 'secondary' : 'ghost'}
                      size="icon"
                      onClick={() => {
                        setShowMessageSearch((prev) => !prev);
                        setMessageSearchQuery('');
                        setActiveSearchIndex(0);
                      }}
                      className={`h-9 w-9 rounded-xl transition-colors ${showMessageSearch
                          ? 'text-primary bg-primary/10'
                          : 'text-muted-foreground hover:text-foreground'
                        }`}
                      title="Buscar mensagens nesta conversa"
                    >
                      <Search className="w-4 h-4" />
                    </Button>
                  )}
                  {workspacePrefs.headerActions.markUnread && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={handleMarkChatUnread}
                      className="h-9 w-9 rounded-xl text-muted-foreground hover:text-amber-500 hover:bg-amber-500/10 transition-colors hidden sm:inline-flex"
                      title="Marcar conversa como não lida (Painel + Celular)"
                    >
                      <MailWarning className="w-4 h-4" />
                    </Button>
                  )}
                  {!selectedClient.isGroup && workspacePrefs.headerActions.whatsappWeb && (
                    <a
                      href={`https://wa.me/${(selectedClient.phone || selectedClient.id).replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Abrir no WhatsApp Web"
                      className="hidden sm:inline-flex h-9 w-9 rounded-xl items-center justify-center text-muted-foreground hover:text-emerald-500 hover:bg-emerald-500/10 transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                  )}
                  <Button
                    variant={workspacePrefs.focusMode ? 'secondary' : 'ghost'}
                    size="icon"
                    onClick={() =>
                      updateWorkspacePrefs((prev) => ({
                        ...prev,
                        focusMode: !prev.focusMode,
                      }))
                    }
                    className={`hidden lg:inline-flex h-9 w-9 rounded-xl transition-colors ${
                      workspacePrefs.focusMode
                        ? 'text-primary bg-primary/10'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                    title={
                      workspacePrefs.focusMode
                        ? 'Sair do Modo Foco (mostrar lista lateral)'
                        : 'Modo Foco (ocultar lista lateral)'
                    }
                  >
                    {workspacePrefs.focusMode ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setShowWorkspaceCustomizer(true)}
                    className="h-9 w-9 rounded-xl text-muted-foreground hover:text-foreground transition-colors"
                    title="Personalizar visual e botões do Chat"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                  </Button>
                  {!selectedClient.isGroup && (
                    <Button
                      variant={showClientInfo ? 'secondary' : 'ghost'}
                      size="icon"
                      onClick={() => setShowClientInfo((prev) => !prev)}
                      className={`h-9 w-9 rounded-xl transition-colors ${showClientInfo
                          ? 'text-primary bg-primary/10 hover:bg-primary/15'
                        : 'text-muted-foreground hover:text-foreground'
                      }`}
                    title={
                      showClientInfo
                        ? 'Ocultar ficha 360° do cliente'
                        : 'Mostrar ficha 360° do cliente'
                    }
                  >
                    {showClientInfo ? (
                      <PanelRightClose className="w-4 h-4" />
                    ) : (
                      <PanelRight className="w-4 h-4" />
                    )}
                    </Button>
                  )}
                  {((!selectedClient.isGroup &&
                    !selectedClient.protocol &&
                    workspacePrefs.headerActions.protocolo) ||
                    workspacePrefs.headerActions.markUnread ||
                    (!selectedClient.isGroup && workspacePrefs.headerActions.whatsappWeb)) && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Mais ações da conversa"
                          title="Mais ações da conversa"
                          className="sm:hidden h-9 w-9 rounded-xl text-muted-foreground hover:text-foreground"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-56 p-1.5 space-y-1">
                        {!selectedClient.isGroup &&
                          !selectedClient.protocol &&
                          workspacePrefs.headerActions.protocolo && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={handleGenerateProtocol}
                              className="w-full justify-start h-9 gap-2 text-xs text-indigo-600 dark:text-indigo-400"
                            >
                              <Zap className="w-3.5 h-3.5" />
                              Gerar Protocolo
                            </Button>
                          )}
                        {workspacePrefs.headerActions.markUnread && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleMarkChatUnread}
                            className="w-full justify-start h-9 gap-2 text-xs"
                          >
                            <MailWarning className="w-3.5 h-3.5 text-amber-500" />
                            Marcar como não lida
                          </Button>
                        )}
                        {!selectedClient.isGroup && workspacePrefs.headerActions.whatsappWeb && (
                          <a
                            href={`https://wa.me/${(selectedClient.phone || selectedClient.id).replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 w-full h-9 px-3 rounded-md text-xs font-medium hover:bg-secondary transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5 text-emerald-500" />
                            Abrir no WhatsApp Web
                          </a>
                        )}
                      </PopoverContent>
                    </Popover>
                  )}
                </div>
              </div>

              {/* Barra de busca interna na conversa */}
              <AnimatePresence>
                {showMessageSearch && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.14 }}
                    className="overflow-hidden border-b border-border/60 bg-secondary/40 px-4 py-2 flex items-center gap-2 z-10"
                  >
                    <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <input
                      type="text"
                      value={messageSearchQuery}
                      onChange={(e) => {
                        setMessageSearchQuery(e.target.value);
                        setActiveSearchIndex(0);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && searchMatches.length > 0) {
                          e.preventDefault();
                          jumpToSearchMatch(activeSearchIndex);
                        } else if (e.key === 'Escape') {
                          setShowMessageSearch(false);
                          setMessageSearchQuery('');
                        }
                      }}
                      placeholder="Pesquisar nesta conversa..."
                      autoFocus
                      className="flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                    />
                    {messageSearchQuery.trim() && (
                      <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                        {searchMatches.length === 0
                          ? '0 resultados'
                          : `${activeSearchIndex + 1}/${searchMatches.length}`}
                      </span>
                    )}
                    <div className="flex items-center gap-0.5 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={searchMatches.length === 0}
                        onClick={() => jumpToSearchMatch(activeSearchIndex - 1)}
                        className="h-6 w-6 rounded-md"
                        title="Anterior"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={searchMatches.length === 0}
                        onClick={() => jumpToSearchMatch(activeSearchIndex + 1)}
                        className="h-6 w-6 rounded-md"
                        title="Próximo"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setShowMessageSearch(false);
                          setMessageSearchQuery('');
                        }}
                        className="h-6 w-6 rounded-md"
                        title="Fechar busca"
                      >
                        <X className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Barra de ação rápida quando houver formulário preenchido aguardando cadastro no ISPFY */}
              {pendingFormEntry && !activeIspfyClient && (
                <div className="border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2 flex flex-wrap items-center justify-between gap-2 z-10">
                  <div className="flex items-center gap-2 min-w-0">
                    <ClipboardList className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-emerald-900 dark:text-emerald-100 truncate">
                        Formulário preenchido
                        {pendingFormEntry.seed.nome ? ` por ${pendingFormEntry.seed.nome}` : ''}
                      </p>
                      <p className="text-[10px] text-emerald-800/80 dark:text-emerald-200/80 truncate">
                        {[
                          pendingFormEntry.seed.plano,
                          pendingFormEntry.seed.vencimento
                            ? `Venc. dia ${pendingFormEntry.seed.vencimento}`
                            : '',
                          pendingFormEntry.seed.bairro,
                        ]
                          .filter(Boolean)
                          .join(' • ') || 'Dados prontos para cadastro no ISPFY'}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleOpenCreateIspfyFromChat}
                    className="h-7 px-3 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Cadastrar Cliente no ISPFY
                  </Button>
                </div>
              )}

              {/* Área de Mensagens */}
              <div className="flex-1 relative min-h-0 flex flex-col">
                <div
                  ref={messagesScrollRef}
                  onScroll={handleMessagesScroll}
                  className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-6 pt-11 pb-5 custom-scrollbar ${
                    workspacePrefs.wallpaper === 'clean'
                      ? 'bg-background/35'
                      : workspacePrefs.wallpaper === 'soft'
                      ? 'bg-secondary/20'
                      : 'avl-chat-pattern'
                  }`}
                >
                  {currentMessages.length >= messageLimit && (
                    <div className="flex justify-center pb-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setMessageLimit((prev) => prev + 40)}
                        className="h-7 rounded-full text-[11px] gap-1.5 bg-card/90 shadow-sm"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                        Carregar mensagens anteriores
                      </Button>
                    </div>
                  )}

                  {currentMessages.map((message, index) => {
                    const prevMsg = index > 0 ? currentMessages[index - 1] : null;
                    const showDayDivider =
                      !prevMsg || !isSameDay(prevMsg.timestamp, message.timestamp);
                    const isGroupedWithPrev =
                      Boolean(prevMsg) &&
                      !showDayDivider &&
                      !message.isPrivate &&
                      !prevMsg!.isPrivate &&
                      Boolean(prevMsg!.fromMe) === Boolean(message.fromMe) &&
                      (!selectedClient.isGroup || prevMsg!.user === message.user) &&
                      message.timestamp.getTime() - prevMsg!.timestamp.getTime() <
                      3 * 60 * 1000;

                    return (
                      <ChatMessageBubble
                        key={message.id || index}
                        message={message}
                        isGroupChat={Boolean(selectedClient.isGroup)}
                        showDayDivider={showDayDivider}
                        isGroupedWithPrev={isGroupedWithPrev}
                        isHighlighted={highlightedMsgId === message.id}
                        highlightQuery={showMessageSearch ? messageSearchQuery : undefined}
                        mentionLookup={selectedClient.isGroup ? activeGroupMentionLookup : undefined}
                        compactDensity={workspacePrefs.compactBubbles}
                        fontSize={workspacePrefs.fontSize}
                        onExpandImage={expandImage}
                        onRetryMessage={handleRetryMessage}
                        onReactMessage={handleReactMessage}
                        onReplyMessage={handleReplyMessage}
                        onEditMessage={handleEditMessage}
                        onDeleteForEveryone={handleDeleteForEveryone}
                        onScrollToMessage={scrollToMessage}
                        onRegisterIspfyFromForm={handleOpenCreateIspfyFromMessage}
                      />
                    );
                  })}
                  {selectedPresenceActivity && (
                    <div className="flex justify-start pt-1">
                      <div className="inline-flex items-center gap-2 px-3 py-2 rounded-2xl rounded-tl-sm bg-card border border-border/70 shadow-sm text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                        {selectedPresenceActivity.kind === 'recording' ? (
                          <Mic className="w-3.5 h-3.5 animate-pulse shrink-0" />
                        ) : (
                          <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.24s]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.12s]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                          </span>
                        )}
                        <span>{selectedPresenceActivity.label}</span>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Botão Flutuante "Ir para o fim" */}
                <AnimatePresence>
                  {showScrollBottom && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, scale: 0.85, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.85, y: 8 }}
                      onClick={() =>
                        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
                      }
                      title="Ir para as mensagens mais recentes"
                      className="absolute bottom-3 right-4 z-20 h-9 w-9 rounded-full bg-card/95 hover:bg-card text-foreground border border-border shadow-lg flex items-center justify-center transition-colors"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>

              {/* Barra de Composição Isolada (zero re-render nas bolhas e lista ao digitar) */}
              <ChatComposer
                ref={composerRef}
                clientId={selectedClient.id}
                clientName={selectedClient.name}
                isGroupChat={Boolean(selectedClient.isGroup)}
                groupParticipants={activeGroupParticipants}
                loadingGroupParticipants={loadingGroupParticipants}
                replyingTo={replyingTo}
                onCancelReply={handleCancelReply}
                stagedMedia={stagedMedia}
                onRemoveStagedMedia={handleRemoveStagedMedia}
                uploadingMedia={uploadingMedia}
                uploadProgress={uploadProgress}
                suggestingAi={suggestingAi}
                onSend={sendMessageCore}
                onUploadRecordedAudio={handleUploadRecordedAudio}
                onStageFile={stageFileForSend}
                onSuggestAiReply={handleSuggestAiReply}
                onMicError={handleMicError}
                onOpenFormModal={() => setShowFormModal(true)}
                visibleTools={workspacePrefs.composerTools}
              />
            </>
          ) : (
            <div
              className={`flex-1 flex flex-col items-center justify-center text-center p-12 ${
                workspacePrefs.wallpaper === 'clean'
                  ? 'bg-background/35'
                  : workspacePrefs.wallpaper === 'soft'
                  ? 'bg-secondary/20'
                  : 'avl-chat-pattern'
              }`}
            >
              <div className="p-8 bg-card rounded-3xl shadow-xl border border-border max-w-sm text-card-foreground">
                <MessageSquare className="w-12 h-12 text-primary mx-auto mb-4" />
                <h3 className="text-xl font-bold text-foreground">
                  Atendimento WhatsApp 100%
                </h3>
                <p className="text-sm text-muted-foreground mt-2">
                  Selecione um cliente ao lado ou clique no botão <strong>+</strong> para iniciar uma nova conversa com texto, fotos, vídeos, áudios e documentos.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Coluna Direita — Painel 360° reorganizável por arrastar e soltar */}
        {selectedClient && !selectedClient.isGroup && showClientInfo && (
          <>
            <div
              className="xl:hidden fixed inset-0 bg-black/40 backdrop-blur-[2px] z-30"
              onClick={() => setShowClientInfo(false)}
            />
            <div
              className={`fixed inset-y-4 right-4 z-40 w-[min(340px,calc(100vw-2rem))] bg-card/95 backdrop-blur-xl p-3 rounded-2xl border border-border shadow-2xl xl:static xl:z-auto ${
                workspacePrefs.rightWidth === 'wide' ? 'xl:w-96' : 'xl:w-80'
              } xl:min-h-0 xl:shrink-0 xl:bg-transparent xl:backdrop-blur-none xl:p-0 xl:border-0 xl:shadow-none flex flex-col gap-3 overflow-y-auto overflow-x-hidden overscroll-contain custom-scrollbar pb-2`}
            >
              <ClientInfoCard
                clientId={selectedClient.id}
                clientPhone={selectedClient.phone}
                clientName={selectedClient.name}
                isActive={isRouteActive}
                onSendMessage={handleSendMessage}
                onOntResolved={handleOntResolved}
                onIspfyClientResolved={reportActiveChatIspfyClient}
                onCloseMobile={handleCloseClientInfo}
                attendantSlot={attendantSlot}
                quickRepliesSlot={quickRepliesSlot}
                latestFormSubmission={selectedClient.latestFormSubmission}
                onOpenCreateIspfyClient={handleOpenCreateIspfyFromChat}
              />
            </div>
          </>
        )}
      </div>

      {/* Modais */}
      <AnimatePresence>
        {showNewChatModal && (
          <motion.div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowNewChatModal(false)}
          >
            <motion.form
              onSubmit={handleStartNewConversation}
              initial={{ scale: 0.94, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-card text-card-foreground border border-border rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-base font-bold text-foreground">
                  Nova Conversa WhatsApp
                </h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-lg"
                  onClick={() => setShowNewChatModal(false)}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Número com DDD *
                  </label>
                  <Input
                    placeholder="Ex.: 21999998888"
                    value={newChatPhone}
                    onChange={(e) => setNewChatPhone(e.target.value)}
                    autoFocus
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Nome do contato (opcional)
                  </label>
                  <Input
                    placeholder="Ex.: Maria Silva"
                    value={newChatName}
                    onChange={(e) => setNewChatName(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowNewChatModal(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" className="gap-1.5">
                  <MessageSquare className="w-4 h-4" />
                  Abrir Conversa
                </Button>
              </div>
            </motion.form>
          </motion.div>
        )}

        {showNotificationSettings && (
          <motion.div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowNotificationSettings(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0, y: 12 }}
              onClick={(e) => e.stopPropagation()}
            >
              <NotificationSettings
                isEnabled={isEnabled}
                isSupported={isSupported}
                permission={permission}
                isPageVisible={isPageVisible}
                onToggleNotifications={toggleNotifications}
                onRequestPermission={requestPermission}
                onTestNotification={testNotification}
              />
            </motion.div>
          </motion.div>
        )}

        {showDebugPanel && (
          <motion.div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowDebugPanel(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="max-w-4xl w-full max-h-[90vh] overflow-y-auto space-y-3"
            >
              <DebugPanel
                isEnabled={isEnabled}
                isSupported={isSupported}
                permission={permission}
                isPageVisible={isPageVisible}
                selectedClient={selectedClient}
                clientMessages={clientMessages}
                onTestSound={() => testNotification()}
                onTestNotification={testNotification}
              />
              <ZapiPresenceDebugCard />
            </motion.div>
          </motion.div>
        )}

        {showImageModal && selectedImageUrl && (
          <motion.div
            className="fixed inset-0 bg-black/90 backdrop-blur-md flex items-center justify-center z-[100] p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowImageModal(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="relative max-w-5xl w-full h-full flex flex-col items-center justify-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="absolute top-2 right-2 flex items-center gap-2 z-10">
                <a
                  href={selectedImageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-md"
                >
                  <ExternalLink className="w-4 h-4" />
                  Abrir
                </a>
                <a
                  href={selectedImageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className="h-10 px-3 rounded-xl bg-primary hover:bg-primary/90 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  Baixar
                </a>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-white hover:bg-white/15 h-10 w-10 rounded-xl"
                  onClick={() => setShowImageModal(false)}
                >
                  <X className="w-5 h-5" />
                </Button>
              </div>
              <img
                src={selectedImageUrl}
                alt="Imagem expandida"
                className="max-w-full max-h-[86vh] object-contain rounded-xl shadow-2xl"
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <EditIspfyClientModal
        open={showEditIspfyModal}
        onOpenChange={setShowEditIspfyModal}
        ispfyClient={activeIspfyClient}
        chatPhone={selectedClient?.phone || selectedClient?.id}
        chatName={selectedClient?.name}
        onClientUpdated={(updated) => {
          if (selectedClient?.id) {
            reportActiveChatIspfyClient(selectedClient.id, updated, false);
          }
        }}
        onOpenLinkSidebar={() => setShowClientInfo(true)}
        onOpenCreateClient={handleOpenCreateIspfyFromChat}
      />

      <NewClientISPFYDialog
        open={showNewIspfyModal}
        onOpenChange={setShowNewIspfyModal}
        initialValues={newIspfySeed}
        formContext={newIspfyFormContext}
        onCreated={(newClientId, summary) => {
          const targetChatId = newIspfyFormContext?.chatId || selectedClient?.id;
          const targetMessageId = newIspfyFormContext?.messageId;
          if (targetChatId && newClientId) {
            setDoc(
              doc(db, 'chat', targetChatId),
              {
                ispfy_id: newClientId,
                ixc_id: newClientId,
                ispfyClientId: newClientId,
                ...(summary?.nome ? { ispfy_name: summary.nome } : {}),
                ...(selectedClient?.latestFormSubmission
                  ? {
                      latestFormSubmission: {
                        ...selectedClient.latestFormSubmission,
                        ispfyRegisteredClientId: newClientId,
                        ispfyStatus: 'registered',
                      },
                    }
                  : {}),
              },
              { merge: true }
            ).catch(() => undefined);

            if (targetMessageId) {
              const targetMsg = currentMessages.find((m) => m.id === targetMessageId);
              const existingMeta = targetMsg?.formSubmission;
              setDoc(
                doc(db, 'chat', targetChatId, 'mensagens', targetMessageId),
                {
                  messageType: 'form_submission',
                  formSubmission: {
                    formId: existingMeta?.formId || newIspfyFormContext?.formId || targetMessageId,
                    templateKey: existingMeta?.templateKey || newIspfyFormContext?.templateKey || 'instalacao',
                    title: existingMeta?.title || 'Formulário Preenchido',
                    answers: existingMeta?.answers || {},
                    submittedAtMs: existingMeta?.submittedAtMs || Date.now(),
                    ispfyStatus: 'registered',
                    ispfyClientId: newClientId,
                  },
                },
                { merge: true }
              ).catch(() => undefined);
            }

            if (newIspfyFormContext?.formId) {
              setDoc(
                doc(db, 'chat_form_invites', newIspfyFormContext.formId),
                {
                  ispfyClientId: newClientId,
                  ispfyStatus: 'registered',
                  ispfyRegisteredAtMs: Date.now(),
                },
                { merge: true }
              ).catch(() => undefined);
            }

            if (newIspfyFormContext?.registrationId) {
              setDoc(
                doc(db, 'registrations', newIspfyFormContext.registrationId),
                {
                  status: 'approved',
                  ispfyClientId: newClientId,
                  updatedAt: new Date(),
                },
                { merge: true }
              ).catch(() => undefined);
            }

            ispfyService
              .getClienteById(newClientId)
              .then((cli) => {
                if (cli) {
                  reportActiveChatIspfyClient(targetChatId, cli, false);
                }
              })
              .catch(() => undefined);
          }
        }}
      />

      <WhatsAppFormModal
        open={showFormModal}
        onOpenChange={setShowFormModal}
        chatId={selectedClient?.id}
        clientName={selectedClient?.name}
        onSendMessage={(text) => sendMessageCore(text, { isPrivate: false })}
      />

      <ChatWorkspaceCustomizerDialog
        open={showWorkspaceCustomizer}
        onOpenChange={setShowWorkspaceCustomizer}
        prefs={workspacePrefs}
        onUpdatePrefs={updateWorkspacePrefs}
        onApplyPreset={applyWorkspacePreset}
        onResetPrefs={resetWorkspacePrefs}
      />
    </PageTransition>
  );
}
