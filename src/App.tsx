import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  FilePlus2,
  Flame,
  Info,
  Laptop,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  Moon,
  Paperclip,
  Phone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sun,
  Timer,
  Trash2,
  UserPlus,
  Users,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import {
  EPHEMERAL_PRESETS,
  type ActiveCallState,
  type CallRecord,
  type ChatFilter,
  type ChatRoom,
  type EditableFileData,
  type EncryptedEnvelope,
  type EncryptedMessage,
  type LinkedDevice,
  type MessagePayload,
  type NotificationEntry,
  type PresenceAlertRule,
  type RailTab,
  type RightDrawerView,
  type UserProfile,
} from './types';
import {
  computeSafetyNumber,
  decryptPayload,
  encryptPayload,
  generateRandomKeyMaterial,
} from './lib/crypto';
import { buildLocalFallbackState } from './lib/localFallback';
import { logoutAccount, type AuthSessionClient } from './lib/authClient';
import {
  cacheAlertRules,
  cacheMessages,
  cacheRooms,
  clearOfflineVault,
  enqueueOfflineMessage,
  getVaultStats,
  loadCachedMessages,
  loadCachedRooms,
  loadOutboxMessages,
  removeOutboxMessage,
} from './lib/offlineCache';
import {
  formatCountdown,
  formatLastSeen,
  formatShortTime,
  formatTimerLabel,
} from './lib/format';
import {
  playCallRingPulse,
  playMessagePing,
  playOnlineAlertChime,
  playShredTick,
} from './lib/sound';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { Avatar } from './components/Avatar';
import { ReceiptTicks } from './components/ReceiptTicks';
import { VoiceNoteBubble } from './components/VoiceNoteBubble';
import { VoiceRecorderBar } from './components/VoiceRecorderBar';
import { EditableFileCard } from './components/EditableFileCard';
import { FileEditorModal } from './components/FileEditorModal';
import { NotificationsPane } from './components/NotificationsPane';
import { DevicesPane } from './components/DevicesPane';
import { CallsPane } from './components/CallsPane';
import { CallOverlay } from './components/CallOverlay';
import { RightDrawer } from './components/RightDrawer';
import { NewEditableFileModal, NewGroupModal } from './components/NewChatModal';
import { NewDirectChatModal } from './components/NewDirectChatModal';
import { AuthScreen } from './components/AuthScreen';
import { PWAInstallButton } from './components/PWAInstallButton';

function getOrCreateSessionDeviceId(): string {
  const existing = sessionStorage.getItem('rea_device_id');
  if (existing) return existing;
  const generated = `dev_${Math.random().toString(36).slice(2, 10)}`;
  sessionStorage.setItem('rea_device_id', generated);
  return generated;
}

function getInitialDeviceLabel(): string {
  const params = new URLSearchParams(window.location.search);
  const custom = params.get('device');
  if (custom) return `ChatOn ${custom}`;
  const ua = navigator.userAgent;
  if (ua.includes('Mac')) return 'ChatOn Web · macOS';
  if (ua.includes('Win')) return 'ChatOn Web · Windows';
  if (ua.includes('Linux')) return 'ChatOn Web · Linux';
  return 'ChatOn Web Client';
}

function generateSafetyCode4(): string {
  return String(Math.floor(100000 + Math.random() * 900000)).replace(/(\d{3})(\d{3})/, '$1-$2');
}

export default function App() {
  // Theme state (persisted in localStorage, synced with <html class="dark">)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('rea_theme');
    return saved ? saved === 'dark' : true;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('rea_theme', darkMode ? 'dark' : 'light');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', darkMode ? '#0B1117' : '#FFFFFF');
    }
  }, [darkMode]);

  const browserOnline = useOnlineStatus();

  // Authenticated Session (Bearer token kept strictly in React memory — never in localStorage)
  const [authSession, setAuthSession] = useState<AuthSessionClient | null>(null);
  const currentUserId = authSession?.user.id ?? '';
  const [deviceId] = useState<string>(getOrCreateSessionDeviceId);
  const [deviceLabel] = useState<string>(getInitialDeviceLabel);
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  // Navigation & UI state (mobileView manages native 1-column stack on phones)
  const [activeTab, setActiveTab] = useState<RailTab>('chats');
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');
  const [chatFilter, setChatFilter] = useState<ChatFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeChatId, setActiveChatId] = useState<string>('chat_ananya');
  const [rightDrawer, setRightDrawer] = useState<RightDrawerView>(null);
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const [showNewDirectChatModal, setShowNewDirectChatModal] = useState(false);
  const [showNewGroupModal, setShowNewGroupModal] = useState(false);
  const [showNewFileModal, setShowNewFileModal] = useState(false);
  const [editingFileCtx, setEditingFileCtx] = useState<{
    chatId: string;
    messageId: string;
    file: EditableFileData;
  } | null>(null);

  // Composer state
  const [composerText, setComposerText] = useState('');
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [messageTimerOverride, setMessageTimerOverride] = useState<number | null | 'room'>('room');

  // Core synchronized data
  const [users, setUsers] = useState<Record<string, UserProfile>>({});
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [messagesByChat, setMessagesByChat] = useState<Record<string, EncryptedMessage[]>>({});
  const [alertRules, setAlertRules] = useState<Record<string, PresenceAlertRule>>({});
  const [notifications, setNotifications] = useState<NotificationEntry[]>([]);
  const [toastAlert, setToastAlert] = useState<NotificationEntry | null>(null);
  const [devices, setDevices] = useState<LinkedDevice[]>([]);
  const [pairingCode, setPairingCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const [pairError, setPairError] = useState<string | null>(null);
  const [calls, setCalls] = useState<CallRecord[]>([]);

  // Connectivity & Offline Vault
  const [wsConnected, setWsConnected] = useState(false);
  const [staticMode, setStaticMode] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [vaultStats, setVaultStats] = useState({
    cachedRooms: 0,
    cachedMessages: 0,
    pendingOutbox: 0,
  });

  // Live 1s clock for ephemeral message countdowns (and client-side reaper in static mode)
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (staticModeRef.current) {
        setMessagesByChat((prev) => {
          let changed = false;
          const next: Record<string, EncryptedMessage[]> = {};
          for (const [cid, list] of Object.entries(prev)) {
            let listChanged = false;
            const mapped = list.map((m) => {
              if (!m.shredded && m.expiresAt && m.expiresAt <= now) {
                changed = true;
                listChanged = true;
                return {
                  ...m,
                  shredded: true,
                  shredReason: 'timer' as const,
                  decrypted: undefined,
                  envelope: { ...m.envelope, ciphertext: '', iv: '' },
                };
              }
              return m;
            });
            next[cid] = listChanged ? mapped : list;
          }
          if (changed) playShredTick();
          return changed ? next : prev;
        });
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  // Active WebRTC Call State
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [callMediaError, setCallMediaError] = useState<string | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  // Refs for socket callbacks avoiding stale closures
  const wsRef = useRef<WebSocket | null>(null);
  const roomsRef = useRef<ChatRoom[]>([]);
  const usersRef = useRef<Record<string, UserProfile>>({});
  const alertRulesRef = useRef<Record<string, PresenceAlertRule>>({});
  const activeChatIdRef = useRef<string>(activeChatId);
  const currentUserIdRef = useRef<string>(currentUserId);
  const authSessionRef = useRef<AuthSessionClient | null>(authSession);
  const activeCallRef = useRef<ActiveCallState | null>(null);
  const staticModeRef = useRef<boolean>(staticMode);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  roomsRef.current = rooms;
  usersRef.current = users;
  alertRulesRef.current = alertRules;
  activeChatIdRef.current = activeChatId;
  currentUserIdRef.current = currentUserId;
  authSessionRef.current = authSession;
  activeCallRef.current = activeCall;
  staticModeRef.current = staticMode;

  const refreshVaultStats = useCallback(async () => {
    const stats = await getVaultStats();
    setVaultStats(stats);
  }, []);

  // Decrypt helper using the room's WebCrypto AES-256-GCM key
  const decryptMessageForRoom = useCallback(
    async (msg: EncryptedMessage, room?: ChatRoom): Promise<EncryptedMessage> => {
      if (msg.shredded || !msg.envelope.ciphertext) {
        return { ...msg, decrypted: undefined };
      }
      const targetRoom = room ?? roomsRef.current.find((r) => r.id === msg.chatId);
      if (!targetRoom) return msg;
      try {
        const decrypted = await decryptPayload(msg.envelope, targetRoom.keyMaterialBase64);
        return { ...msg, decrypted };
      } catch {
        return {
          ...msg,
          decrypted: {
            kind: 'text',
            text: '[Encrypted with previous key epoch — unable to decrypt]',
          },
        };
      }
    },
    []
  );

  // Boot-time hydration from IndexedDB offline vault for the signed-in account only
  useEffect(() => {
    if (!authSession) return;
    let active = true;
    const signedInUserId = authSession.user.id;
    async function hydrateFromVault() {
      const [allCachedRooms, cachedMsgs, outbox] = await Promise.all([
        loadCachedRooms(),
        loadCachedMessages(),
        loadOutboxMessages(),
      ]);
      if (!active) return;
      const cachedRooms = allCachedRooms.filter((r) =>
        r.participantIds.includes(signedInUserId)
      );
      if (cachedRooms.length > 0) {
        setRooms((prev) => (prev.length === 0 ? cachedRooms : prev));
        const roomMap = new Map(cachedRooms.map((r) => [r.id, r]));
        const combined = [...cachedMsgs, ...outbox].filter((m) => roomMap.has(m.chatId));
        const grouped: Record<string, EncryptedMessage[]> = {};
        for (const m of combined) {
          const r = roomMap.get(m.chatId);
          const dec = await decryptMessageForRoom(m, r);
          if (!grouped[m.chatId]) grouped[m.chatId] = [];
          if (!grouped[m.chatId].some((x) => x.id === dec.id)) {
            grouped[m.chatId].push(dec);
          }
        }
        for (const list of Object.values(grouped)) {
          list.sort((a, b) => a.createdAt - b.createdAt);
        }
        setMessagesByChat((prev) => (Object.keys(prev).length === 0 ? grouped : prev));
      }
      refreshVaultStats();
    }
    hydrateFromVault();
    return () => {
      active = false;
    };
  }, [authSession, decryptMessageForRoom, refreshVaultStats]);

  const pushNotification = useCallback((entry: Omit<NotificationEntry, 'id' | 'read'>) => {
    const full: NotificationEntry = {
      ...entry,
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      read: false,
    };
    setNotifications((prev) => [full, ...prev].slice(0, 80));
    setToastAlert(full);
    window.setTimeout(() => {
      setToastAlert((cur) => (cur?.id === full.id ? null : cur));
    }, 5200);
  }, []);

  const sendWs = useCallback(
    (payload: unknown): boolean => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
        return true;
      }

      // Static-host (GitHub Pages) browser-local action handler when no backend WS exists
      if (!staticModeRef.current || !payload || typeof payload !== 'object') {
        return false;
      }

      const data = payload as Record<string, unknown>;
      const type = String(data.type || '');

      if (type === 'chat:update_timer') {
        const chatId = String(data.chatId || '');
        const seconds = data.seconds === null ? null : Number(data.seconds);
        setRooms((prev) => {
          const next = prev.map((r) =>
            r.id === chatId ? { ...r, ephemeralTimerSeconds: seconds } : r
          );
          cacheRooms(next).catch(() => {});
          return next;
        });
        return true;
      }

      if (type === 'chat:rotate_key') {
        const chatId = String(data.chatId || '');
        const target = roomsRef.current.find((r) => r.id === chatId);
        if (target) {
          const nextKey = generateRandomKeyMaterial();
          const nextVer = target.keyVersion + 1;
          computeSafetyNumber(nextKey, chatId, nextVer).then((sn) => {
            setRooms((prev) => {
              const next = prev.map((r) =>
                r.id === chatId
                  ? { ...r, keyVersion: nextVer, keyMaterialBase64: nextKey, safetyNumber: sn }
                  : r
              );
              cacheRooms(next).catch(() => {});
              return next;
            });
          });
        }
        return true;
      }

      if (type === 'message:shred') {
        const chatId = String(data.chatId || '');
        const messageId = String(data.messageId || '');
        const reason = (data.reason as 'timer' | 'listened' | 'manual') || 'manual';
        playShredTick();
        setMessagesByChat((prev) => {
          const list = prev[chatId];
          if (!list) return prev;
          const next = list.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  shredded: true,
                  shredReason: reason,
                  decrypted: undefined,
                  envelope: { ...m.envelope, ciphertext: '', iv: '' },
                }
              : m
          );
          cacheMessages(next).catch(() => {});
          return { ...prev, [chatId]: next };
        });
        return true;
      }

      if (type === 'chat:create_direct') {
        const targetUserId = String(data.targetUserId || '');
        const me = currentUserIdRef.current;
        if (!targetUserId || targetUserId === me || !usersRef.current[targetUserId]) {
          return true;
        }
        const existing = roomsRef.current.find(
          (r) =>
            r.type === 'direct' &&
            r.participantIds.includes(me) &&
            r.participantIds.includes(targetUserId)
        );
        if (existing) {
          setActiveChatId(existing.id);
          setActiveTab('chats');
          setMobileView('chat');
          return true;
        }
        const targetUser = usersRef.current[targetUserId];
        const roomId = `chat_${Date.now()}`;
        const keyMat = generateRandomKeyMaterial();
        computeSafetyNumber(keyMat, roomId, 1).then((sn) => {
          const newRoom: ChatRoom = {
            id: roomId,
            type: 'direct',
            name: targetUser?.name || 'Encrypted Chat',
            avatar: targetUser?.avatar || '',
            participantIds: [me, targetUserId],
            memberLimit: 2,
            ephemeralTimerSeconds: null,
            keyVersion: 1,
            safetyNumber: sn,
            keyMaterialBase64: keyMat,
            lastActivityAt: Date.now(),
          };
          setRooms((prev) => [newRoom, ...prev]);
          setActiveChatId(roomId);
          setActiveTab('chats');
          setMobileView('chat');
          cacheRooms([newRoom]).catch(() => {});
        });
        return true;
      }

      if (type === 'chat:create_group') {
        const name = String(data.name || 'Encrypted Group').trim();
        const description = String(data.description || '');
        const memberLimit = Math.max(500, Number(data.memberLimit || 1000));
        const ephemeralSeconds =
          data.ephemeralTimerSeconds === null || data.ephemeralTimerSeconds === undefined
            ? null
            : Number(data.ephemeralTimerSeconds);
        const rawMembers = Array.isArray(data.members)
          ? (data.members as Array<{ id: string; name: string; handle: string; avatar?: string }>)
          : [];
        const roomId = `group_${Date.now()}`;
        const keyMat = generateRandomKeyMaterial();
        computeSafetyNumber(keyMat, roomId, 1).then((sn) => {
          const newRoom: ChatRoom = {
            id: roomId,
            type: 'group',
            name,
            avatar: './src/assets/images/avatar_group_security_1795794224060.jpg',
            description,
            participantIds: [currentUserIdRef.current],
            members: rawMembers.map((m, idx) => ({
              ...m,
              role: idx === 0 ? 'owner' : 'member',
              online: idx % 3 === 0,
              keyVerified: true,
              joinedAt: Date.now(),
            })),
            memberLimit,
            ephemeralTimerSeconds: ephemeralSeconds,
            keyVersion: 1,
            safetyNumber: sn,
            keyMaterialBase64: keyMat,
            lastActivityAt: Date.now(),
          };
          setRooms((prev) => [newRoom, ...prev]);
          setActiveChatId(roomId);
          setActiveTab('chats');
          setMobileView('chat');
          cacheRooms([newRoom]).catch(() => {});
        });
        return true;
      }

      if (type === 'group:add_members') {
        const chatId = String(data.chatId || '');
        const additions = Array.isArray(data.members)
          ? (data.members as Array<{ id: string; name: string; handle: string }>)
          : [];
        setRooms((prev) =>
          prev.map((r) => {
            if (r.id !== chatId) return r;
            const existing = r.members ?? [];
            const merged = [
              ...existing,
              ...additions.map((a) => ({
                ...a,
                role: 'member' as const,
                online: false,
                keyVerified: true,
                joinedAt: Date.now(),
              })),
            ].slice(0, r.memberLimit);
            return { ...r, members: merged };
          })
        );
        return true;
      }

      if (type === 'group:remove_member') {
        const chatId = String(data.chatId || '');
        const memberId = String(data.memberId || '');
        setRooms((prev) =>
          prev.map((r) =>
            r.id === chatId
              ? { ...r, members: (r.members ?? []).filter((m) => m.id !== memberId) }
              : r
          )
        );
        return true;
      }

      if (type === 'presence:set_status') {
        const uid = String(data.userId || '');
        const isOnline = Boolean(data.online);
        const ts = Date.now();
        setUsers((prev) => {
          const target = prev[uid];
          if (!target) return prev;
          return {
            ...prev,
            [uid]: { ...target, online: isOnline, lastSeenAt: isOnline ? target.lastSeenAt : ts },
          };
        });
        const rule = alertRulesRef.current[uid];
        const contact = usersRef.current[uid];
        if (contact && rule?.enabled) {
          if (isOnline) {
            if (rule.soundEnabled) playOnlineAlertChime();
            pushNotification({
              type: 'online',
              contactId: uid,
              contactName: contact.name,
              contactAvatar: contact.avatar,
              title: `${rule.customLabel || contact.name} is now online`,
              detail: 'Online presence alert triggered locally.',
              timestamp: ts,
            });
          } else if (!isOnline && rule.notifyOnOffline) {
            pushNotification({
              type: 'offline',
              contactId: uid,
              contactName: contact.name,
              contactAvatar: contact.avatar,
              title: `${contact.name} went offline`,
              detail: `Last seen updated to ${formatShortTime(ts)}.`,
              timestamp: ts,
            });
          }
        }
        return true;
      }

      if (type === 'device:pair_create') {
        setPairingCode({
          code: String(Math.floor(100000 + Math.random() * 900000)),
          expiresAt: Date.now() + 300_000,
        });
        setPairError(null);
        return true;
      }

      if (type === 'call:log') {
        const rec = data.record as CallRecord | undefined;
        if (rec) {
          setCalls((prev) => (prev.some((c) => c.id === rec.id) ? prev : [rec, ...prev]));
        }
        return true;
      }

      return true;
    },
    [pushNotification]
  );

  // Flush queued IndexedDB offline outbox upon WebSocket connect
  const flushOfflineOutbox = useCallback(async () => {
    const pending = await loadOutboxMessages();
    if (pending.length === 0) return;
    for (const msg of pending) {
      const sent = sendWs({ type: 'message:send', message: msg });
      if (sent) {
        await removeOutboxMessage(msg.id);
      }
    }
    refreshVaultStats();
  }, [refreshVaultStats, sendWs]);

  // Cleanup active WebRTC session
  const cleanupWebRtc = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setCallMediaError(null);
  }, []);

  // Auth handlers
  const handleAuthenticated = useCallback((session: AuthSessionClient) => {
    setAuthSession(session);
    setUsers({ [session.user.id]: session.user });
    setRooms([]);
    setMessagesByChat({});
    setAlertRules({});
    setNotifications([]);
    setDevices([]);
    setCalls([]);
    setActiveTab('chats');
    setMobileView('list');
    setShowAccountMenu(false);
    setRightDrawer(null);
  }, []);

  const handleSignOut = useCallback(() => {
    const session = authSessionRef.current;
    if (session) {
      logoutAccount(session.token, session.localOnly).catch(() => {});
    }
    cleanupWebRtc();
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setAuthSession(null);
    setWsConnected(false);
    setStaticMode(false);
    setOfflineMode(false);
    setUsers({});
    setRooms([]);
    setMessagesByChat({});
    setAlertRules({});
    setNotifications([]);
    setDevices([]);
    setCalls([]);
    setActiveCall(null);
    setRightDrawer(null);
    setShowAccountMenu(false);
    setShowNewDirectChatModal(false);
    setShowNewGroupModal(false);
    setShowNewFileModal(false);
    setEditingFileCtx(null);
  }, [cleanupWebRtc]);

  // WebSocket lifecycle with authenticated token handshake & auto-reconnect
  useEffect(() => {
    if (!authSession || offlineMode) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let closedByCleanup = false;
    let openedOnce = false;
    let reconnectTimer: number | null = null;

    const activateLocalStandalone = async () => {
      if (closedByCleanup) return;
      setStaticMode(true);
      if (roomsRef.current.length === 0) {
        const fallback = await buildLocalFallbackState(
          authSession.user.id,
          deviceId,
          deviceLabel
        );
        if (closedByCleanup) return;
        const mergedUsers: Record<string, UserProfile> = {
          ...fallback.users,
          [authSession.user.id]: authSession.user,
        };
        const adaptedRooms = fallback.rooms.map((r) => {
          if (r.participantIds.includes(authSession.user.id)) return r;
          if (r.type === 'group') {
            return {
              ...r,
              participantIds: [...r.participantIds, authSession.user.id],
              members: [
                {
                  id: authSession.user.id,
                  name: authSession.user.name,
                  handle: authSession.user.handle,
                  avatar: authSession.user.avatar,
                  role: 'member' as const,
                  online: true,
                  keyVerified: true,
                  joinedAt: Date.now(),
                },
                ...(r.members ?? []),
              ],
            };
          }
          if (r.participantIds.includes('user_aarav')) {
            return {
              ...r,
              participantIds: r.participantIds.map((id) =>
                id === 'user_aarav' ? authSession.user.id : id
              ),
            };
          }
          return r;
        });

        setUsers(mergedUsers);
        setRooms(adaptedRooms);
        setMessagesByChat((prev) => (Object.keys(prev).length === 0 ? fallback.messages : prev));
        setAlertRules((prev) => (Object.keys(prev).length === 0 ? fallback.alertRules : prev));
        setDevices((prev) => (prev.length === 0 ? fallback.devices : prev));
        setCalls((prev) => (prev.length === 0 ? fallback.calls : prev));
        if (adaptedRooms.length > 0 && !adaptedRooms.some((r) => r.id === activeChatIdRef.current)) {
          setActiveChatId(adaptedRooms[0].id);
        }
        await cacheRooms(adaptedRooms);
        const flat = Object.values(fallback.messages).flat();
        await cacheMessages(flat);
        refreshVaultStats();
      }
    };

    if (authSession.localOnly) {
      activateLocalStandalone();
      return () => {
        closedByCleanup = true;
      };
    }

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let ws: WebSocket;
      try {
        ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      } catch {
        activateLocalStandalone();
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        openedOnce = true;
        setStaticMode(false);
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'session:hello',
            token: authSession.token,
            deviceId,
            deviceLabel,
            platform: navigator.platform || 'Web',
            manualOffline: false,
          })
        );
      };

      ws.onmessage = async (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = String(data.type || '');

        if (type === 'auth:error') {
          setAuthSession(null);
          setWsConnected(false);
          return;
        }

        if (type === 'user:added') {
          const addedUser = data.user as UserProfile | undefined;
          if (addedUser?.id) {
            setUsers((prev) => ({ ...prev, [addedUser.id]: addedUser }));
          }
          return;
        }

        if (type === 'state:init') {
          const nextUsers = (data.users as Record<string, UserProfile>) ?? {};
          const nextRooms = (data.rooms as ChatRoom[]) ?? [];
          const rawMsgs = (data.messages as Record<string, EncryptedMessage[]>) ?? {};
          const nextRules = (data.alertRules as Record<string, PresenceAlertRule>) ?? {};
          const nextCalls = (data.calls as CallRecord[]) ?? [];
          const nextDevices = (data.devices as LinkedDevice[]) ?? [];

          setUsers(nextUsers);
          setRooms(nextRooms);
          setAlertRules(nextRules);
          setCalls(nextCalls);
          setDevices(nextDevices);

          if (nextRooms.length > 0 && !nextRooms.some((r) => r.id === activeChatIdRef.current)) {
            setActiveChatId(nextRooms[0].id);
          }

          // Decrypt all envelopes locally via WebCrypto
          const roomMap = new Map(nextRooms.map((r) => [r.id, r]));
          const decryptedMap: Record<string, EncryptedMessage[]> = {};
          const flatForCache: EncryptedMessage[] = [];

          for (const [chatId, list] of Object.entries(rawMsgs)) {
            const room = roomMap.get(chatId);
            const decList = await Promise.all(list.map((m) => decryptMessageForRoom(m, room)));
            decryptedMap[chatId] = decList;
            flatForCache.push(...list);
          }

          // Re-merge any remaining offline outbox items
          const outbox = await loadOutboxMessages();
          for (const oMsg of outbox) {
            const room = roomMap.get(oMsg.chatId);
            const dec = await decryptMessageForRoom(oMsg, room);
            if (!decryptedMap[oMsg.chatId]) decryptedMap[oMsg.chatId] = [];
            if (!decryptedMap[oMsg.chatId].some((x) => x.id === dec.id)) {
              decryptedMap[oMsg.chatId].push({ ...dec, pendingOffline: true });
            }
          }

          setMessagesByChat(decryptedMap);
          await cacheRooms(nextRooms);
          await cacheMessages(flatForCache);
          await cacheAlertRules(Object.values(nextRules));
          await flushOfflineOutbox();
          refreshVaultStats();
          return;
        }

        if (type === 'presence:update') {
          const uid = String(data.userId || '');
          const isOnline = Boolean(data.online);
          const lastSeenAt = Number(data.lastSeenAt || Date.now());
          const ts = Number(data.timestamp || Date.now());

          setUsers((prev) => {
            const existing = prev[uid];
            if (!existing) return prev;
            return {
              ...prev,
              [uid]: { ...existing, online: isOnline, lastSeenAt },
            };
          });

          setRooms((prev) =>
            prev.map((room) =>
              room.members
                ? {
                    ...room,
                    members: room.members.map((m) =>
                      m.id === uid ? { ...m, online: isOnline } : m
                    ),
                  }
                : room
            )
          );

          // Trigger customizable per-contact Online Presence Alert
          if (uid !== currentUserIdRef.current) {
            const rule = alertRulesRef.current[uid];
            const contact = usersRef.current[uid];
            if (rule && rule.enabled && contact) {
              if (isOnline) {
                if (rule.soundEnabled) playOnlineAlertChime();
                const labelSuffix = rule.customLabel ? ` (${rule.customLabel})` : '';
                pushNotification({
                  type: 'online',
                  contactId: uid,
                  contactName: contact.name,
                  contactAvatar: contact.avatar,
                  title: `${contact.name}${labelSuffix} is now online`,
                  detail: `Real-time presence detected via encrypted relay. Click to jump straight to chat.`,
                  timestamp: ts,
                });
                if (
                  rule.desktopEnabled &&
                  typeof Notification !== 'undefined' &&
                  Notification.permission === 'granted'
                ) {
                  try {
                    new Notification(`${contact.name} is online`, {
                      body: rule.customLabel
                        ? `${rule.customLabel} just came online on ChatOn.`
                        : 'Just came online on ChatOn.',
                    });
                  } catch {
                    // Ignore browser restriction
                  }
                }
              } else if (rule.notifyOnOffline) {
                pushNotification({
                  type: 'offline',
                  contactId: uid,
                  contactName: contact.name,
                  contactAvatar: contact.avatar,
                  title: `${contact.name} went offline`,
                  detail: `Last seen updated to ${formatShortTime(lastSeenAt)}.`,
                  timestamp: ts,
                });
              }
            }
          }
          return;
        }

        if (type === 'message:new') {
          const incoming = data.message as EncryptedMessage;
          if (!incoming) return;
          const decrypted = await decryptMessageForRoom(incoming);
          setMessagesByChat((prev) => {
            const list = prev[incoming.chatId] ?? [];
            const existsIdx = list.findIndex((m) => m.id === incoming.id);
            let nextList: EncryptedMessage[];
            if (existsIdx >= 0) {
              nextList = list.map((m, idx) => (idx === existsIdx ? decrypted : m));
            } else {
              nextList = [...list, decrypted];
            }
            return { ...prev, [incoming.chatId]: nextList };
          });

          setRooms((prev) =>
            prev
              .map((r) =>
                r.id === incoming.chatId ? { ...r, lastActivityAt: incoming.createdAt } : r
              )
              .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
          );

          await cacheMessages([incoming]);
          await removeOutboxMessage(incoming.id);
          refreshVaultStats();

          if (incoming.senderId !== currentUserIdRef.current) {
            playMessagePing();
            // If user is currently viewing this chat, emit read receipt immediately
            if (activeChatIdRef.current === incoming.chatId) {
              ws.send(
                JSON.stringify({
                  type: 'message:read',
                  chatId: incoming.chatId,
                  messageIds: [incoming.id],
                })
              );
            }
          }
          return;
        }

        if (type === 'receipt:update') {
          const chatId = String(data.chatId || '');
          const updates = (data.updates as Array<{
            messageId: string;
            receipt: EncryptedMessage['receipt'];
          }>) ?? [];
          const updateMap = new Map(updates.map((u) => [u.messageId, u.receipt]));
          setMessagesByChat((prev) => {
            const list = prev[chatId];
            if (!list) return prev;
            const next = list.map((m) =>
              updateMap.has(m.id) ? { ...m, receipt: updateMap.get(m.id)! } : m
            );
            cacheMessages(next).catch(() => {});
            return { ...prev, [chatId]: next };
          });
          return;
        }

        if (type === 'message:updated') {
          const chatId = String(data.chatId || '');
          const messageId = String(data.messageId || '');
          const envelope = data.envelope as EncryptedEnvelope;
          const editedById = String(data.editedById || '');
          const editedByName = String(data.editedByName || 'Member');
          const editMeta = data.editMeta as { kind?: string; fileName?: string; version?: number } | undefined;

          const room = roomsRef.current.find((r) => r.id === chatId);
          let decrypted: MessagePayload | undefined;
          if (room) {
            try {
              decrypted = await decryptPayload(envelope, room.keyMaterialBase64);
            } catch {
              // Keep undefined on decrypt mismatch
            }
          }

          setMessagesByChat((prev) => {
            const list = prev[chatId];
            if (!list) return prev;
            const next = list.map((m) =>
              m.id === messageId ? { ...m, envelope, decrypted: decrypted ?? m.decrypted } : m
            );
            cacheMessages(next).catch(() => {});
            return { ...prev, [chatId]: next };
          });

          if (editMeta?.kind === 'file' && editedById !== currentUserIdRef.current) {
            const editor = usersRef.current[editedById];
            pushNotification({
              type: 'file_edit',
              contactId: editedById,
              contactName: editedByName,
              contactAvatar: editor?.avatar ?? '',
              title: `${editedByName} updated ${editMeta.fileName ?? 'a shared file'}`,
              detail: `Synced encrypted version v${editMeta.version ?? 2} live.`,
              timestamp: Number(data.updatedAt || Date.now()),
              chatId,
            });
          }
          return;
        }

        if (type === 'message:shredded') {
          const chatId = String(data.chatId || '');
          const messageId = String(data.messageId || '');
          const reason = (data.reason as 'timer' | 'listened' | 'manual') || 'timer';
          playShredTick();
          setMessagesByChat((prev) => {
            const list = prev[chatId];
            if (!list) return prev;
            const next = list.map((m) =>
              m.id === messageId
                ? {
                    ...m,
                    shredded: true,
                    shredReason: reason,
                    decrypted: undefined,
                    envelope: { ...m.envelope, ciphertext: '', iv: '' },
                  }
                : m
            );
            cacheMessages(next).catch(() => {});
            return { ...prev, [chatId]: next };
          });
          return;
        }

        if (type === 'room:updated') {
          const updatedRoom = data.room as ChatRoom;
          if (!updatedRoom) return;
          setRooms((prev) => prev.map((r) => (r.id === updatedRoom.id ? updatedRoom : r)));
          await cacheRooms([updatedRoom]);
          return;
        }

        if (type === 'room:created') {
          const created = data.room as ChatRoom;
          if (!created) return;
          setRooms((prev) =>
            prev.some((r) => r.id === created.id) ? prev : [created, ...prev]
          );
          setActiveChatId(created.id);
          setActiveTab('chats');
          setMobileView('chat');
          await cacheRooms([created]);
          refreshVaultStats();
          return;
        }

        if (type === 'alert_rule:updated') {
          const rule = data.rule as PresenceAlertRule;
          if (!rule) return;
          setAlertRules((prev) => {
            const next = { ...prev, [rule.contactId]: rule };
            cacheAlertRules(Object.values(next)).catch(() => {});
            return next;
          });
          return;
        }

        if (type === 'devices:update') {
          setDevices((data.devices as LinkedDevice[]) ?? []);
          return;
        }

        if (type === 'device:pair_code') {
          setPairingCode({
            code: String(data.code || ''),
            expiresAt: Number(data.expiresAt || Date.now() + 300_000),
          });
          setPairError(null);
          return;
        }

        if (type === 'device:pair_error') {
          setPairError(String(data.error || 'Pairing failed'));
          return;
        }

        if (type === 'device:paired_notice') {
          const dev = data.device as LinkedDevice | undefined;
          if (dev) {
            pushNotification({
              type: 'device',
              contactId: currentUserIdRef.current,
              contactName: dev.label,
              contactAvatar: usersRef.current[currentUserIdRef.current]?.avatar ?? '',
              title: `New device linked: ${dev.label}`,
              detail: `Multi-device encrypted sync active (${dev.platform}).`,
              timestamp: Date.now(),
            });
          }
          return;
        }

        if (type === 'calls:added') {
          const rec = data.record as CallRecord;
          if (rec) {
            setCalls((prev) => (prev.some((c) => c.id === rec.id) ? prev : [rec, ...prev]));
          }
          return;
        }

        // WebRTC Signaling events
        if (type === 'call:incoming') {
          playCallRingPulse();
          setActiveCall({
            callId: String(data.callId || ''),
            chatId: String(data.chatId || ''),
            peerId: String(data.callerId || ''),
            peerName: String(data.callerName || 'Contact'),
            peerAvatar: String(data.callerAvatar || ''),
            mode: (data.mode as 'audio' | 'video') || 'audio',
            direction: 'incoming',
            status: 'ringing',
            startedAt: Date.now(),
            safetyCode: String(data.safetyCode || generateSafetyCode4()),
            remoteOffer: data.sdp as RTCSessionDescriptionInit | undefined,
          });
          return;
        }

        if (type === 'call:answered') {
          const pc = pcRef.current;
          if (pc && data.sdp) {
            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription(data.sdp as RTCSessionDescriptionInit)
              );
              setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
            } catch {
              // Ignore SDP race
            }
          }
          return;
        }

        if (type === 'call:ice') {
          const pc = pcRef.current;
          if (pc && data.candidate) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(data.candidate as RTCIceCandidateInit));
            } catch {
              // Ignore invalid candidate
            }
          }
          return;
        }

        if (type === 'call:end' || type === 'call:reject') {
          if (activeCallRef.current && activeCallRef.current.callId === String(data.callId)) {
            cleanupWebRtc();
            setActiveCall(null);
          }
          return;
        }
      };

      ws.onclose = (ev) => {
        setWsConnected(false);
        if (closedByCleanup) return;
        if (ev.code === 4001) {
          setAuthSession(null);
          return;
        }
        if (!openedOnce) {
          // No WebSocket backend available (e.g. GitHub Pages static deploy) -> use browser-local encrypted mode
          activateLocalStandalone();
          return;
        }
        reconnectTimer = window.setTimeout(connect, 2000);
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [
    authSession,
    cleanupWebRtc,
    decryptMessageForRoom,
    deviceId,
    deviceLabel,
    flushOfflineOutbox,
    offlineMode,
    pushNotification,
    refreshVaultStats,
  ]);

  // Active room & messages derived
  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeChatId) ?? rooms[0] ?? null,
    [rooms, activeChatId]
  );

  const activeMessages = useMemo(
    () => (activeRoom ? messagesByChat[activeRoom.id] ?? [] : []),
    [messagesByChat, activeRoom]
  );

  // Auto-mark unread incoming messages in active chat as read with exact timestamp
  useEffect(() => {
    if (!activeRoom || !wsConnected || offlineMode) return;
    const unreadIds = activeMessages
      .filter((m) => m.senderId !== currentUserId && !m.receipt.readBy?.[currentUserId])
      .map((m) => m.id);
    if (unreadIds.length > 0) {
      sendWs({
        type: 'message:read',
        chatId: activeRoom.id,
        messageIds: unreadIds,
      });
    }
  }, [activeMessages, activeRoom, currentUserId, offlineMode, sendWs, wsConnected]);

  // Auto-scroll to newest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, activeChatId]);

  // Helper to resolve display name/avatar/online for any room
  const getRoomDisplay = useCallback(
    (room: ChatRoom) => {
      if (room.type === 'group') {
        return {
          name: room.name,
          avatar: room.avatar,
          online: false,
          subtitle: `${(room.members?.length ?? room.participantIds.length).toLocaleString()} / ${room.memberLimit.toLocaleString()} members`,
          peer: undefined as UserProfile | undefined,
        };
      }
      const peerId = room.participantIds.find((id) => id !== currentUserId) ?? room.participantIds[0];
      const peer = users[peerId];
      return {
        name: peer?.name ?? room.name,
        avatar: peer?.avatar ?? room.avatar,
        online: Boolean(peer?.online),
        subtitle: peer ? (peer.online ? 'Online' : formatLastSeen(peer.lastSeenAt)) : 'Encrypted chat',
        peer,
      };
    },
    [currentUserId, users]
  );

  // Filtered rooms for sidebar
  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((room) => {
      const disp = getRoomDisplay(room);
      const msgs = messagesByChat[room.id] ?? [];
      const unread = msgs.filter(
        (m) => m.senderId !== currentUserId && !m.receipt.readBy?.[currentUserId]
      ).length;

      if (chatFilter === 'unread' && unread === 0) return false;
      if (chatFilter === 'groups' && room.type !== 'group') return false;
      if (chatFilter === 'ephemeral' && !room.ephemeralTimerSeconds) return false;
      if (q && !disp.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [chatFilter, currentUserId, getRoomDisplay, messagesByChat, rooms, searchQuery]);

  // Core send encrypted message helper (handles both live WebSocket & Offline IndexedDB Queue)
  const sendEncryptedMessage = useCallback(
    async (
      payload: MessagePayload,
      opts?: { ephemeralOverride?: number | null; burnAfterListening?: boolean }
    ): Promise<EncryptedMessage | null> => {
      if (!activeRoom) return null;
      const ephemeralSec =
        opts?.ephemeralOverride !== undefined
          ? opts.ephemeralOverride
          : messageTimerOverride === 'room'
          ? activeRoom.ephemeralTimerSeconds
          : messageTimerOverride;

      const envelope = await encryptPayload(
        payload,
        activeRoom.keyMaterialBase64,
        activeRoom.keyVersion
      );

      const now = Date.now();
      const msg: EncryptedMessage = {
        id: `msg_${now}_${Math.random().toString(36).slice(2, 8)}`,
        chatId: activeRoom.id,
        senderId: currentUserId,
        senderName: users[currentUserId]?.name ?? 'You',
        createdAt: now,
        ephemeralSeconds: ephemeralSec,
        expiresAt: ephemeralSec ? now + ephemeralSec * 1000 : null,
        burnAfterListening: opts?.burnAfterListening,
        envelope,
        receipt: {
          sentAt: now,
          deliveredBy: {},
          readBy: {},
        },
        pendingOffline: offlineMode || (!wsConnected && !staticMode),
        decrypted: payload,
      };

      // Optimistic local state update
      setMessagesByChat((prev) => ({
        ...prev,
        [activeRoom.id]: [...(prev[activeRoom.id] ?? []), msg],
      }));

      setRooms((prev) =>
        prev
          .map((r) => (r.id === activeRoom.id ? { ...r, lastActivityAt: now } : r))
          .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
      );

      const { decrypted: _drop, ...wireMsg } = msg;

      if (offlineMode || (!wsConnected && !staticMode)) {
        await enqueueOfflineMessage(wireMsg);
        await cacheMessages([wireMsg]);
        refreshVaultStats();
      } else if (staticMode) {
        await cacheMessages([wireMsg]);
        refreshVaultStats();
        const peerId = activeRoom.participantIds.find((id) => id !== currentUserId) ?? 'user_ananya';
        // Update delivered & seen timestamps cleanly in static standalone mode
        window.setTimeout(() => {
          const deliveredTs = Date.now();
          setMessagesByChat((prev) => ({
            ...prev,
            [activeRoom.id]: (prev[activeRoom.id] ?? []).map((m) =>
              m.id === msg.id
                ? {
                    ...m,
                    receipt: {
                      ...m.receipt,
                      deliveredAt: deliveredTs,
                      deliveredBy: { ...m.receipt.deliveredBy, [peerId]: deliveredTs },
                    },
                  }
                : m
            ),
          }));
        }, 450);
        window.setTimeout(() => {
          const readTs = Date.now();
          setMessagesByChat((prev) => ({
            ...prev,
            [activeRoom.id]: (prev[activeRoom.id] ?? []).map((m) =>
              m.id === msg.id
                ? {
                    ...m,
                    receipt: {
                      ...m.receipt,
                      readAt: readTs,
                      readBy: { ...m.receipt.readBy, [peerId]: readTs },
                    },
                  }
                : m
            ),
          }));
        }, 1600);
      } else {
        const sent = sendWs({ type: 'message:send', message: wireMsg });
        if (!sent) {
          await enqueueOfflineMessage(wireMsg);
        }
        await cacheMessages([wireMsg]);
        refreshVaultStats();
      }
      return msg;
    },
    [
      activeRoom,
      currentUserId,
      messageTimerOverride,
      offlineMode,
      refreshVaultStats,
      sendWs,
      staticMode,
      users,
      wsConnected,
    ]
  );

  // Send text message
  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = composerText.trim();
    if (!text) return;
    setComposerText('');
    await sendEncryptedMessage({ kind: 'text', text });
  };

  // Transcribe voice note via server-side Gemini 3.5 Transcribe endpoint & re-encrypt update
  const transcribeVoiceNote = useCallback(
    async (chatId: string, messageId: string, audioDataUrl: string, mimeType: string) => {
      const room = roomsRef.current.find((r) => r.id === chatId);
      if (!room) return;

      // Mark locally as transcribing
      setMessagesByChat((prev) => {
        const list = prev[chatId] ?? [];
        return {
          ...prev,
          [chatId]: list.map((m) =>
            m.id === messageId && m.decrypted?.voice
              ? {
                  ...m,
                  decrypted: {
                    ...m.decrypted,
                    voice: {
                      ...m.decrypted.voice,
                      transcriptStatus: 'transcribing',
                      transcriptError: undefined,
                    },
                  },
                }
              : m
          ),
        };
      });

      try {
        const base64 = audioDataUrl.includes(',') ? audioDataUrl.split(',')[1] : audioDataUrl;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authSessionRef.current?.token) {
          headers.Authorization = `Bearer ${authSessionRef.current.token}`;
        }
        const res = await fetch('/api/transcribe', {
          method: 'POST',
          headers,
          body: JSON.stringify({ audioBase64: base64, mimeType }),
        });
        const data = (await res.json()) as { transcript?: string; error?: string };
        if (!res.ok || !data.transcript) {
          throw new Error(data.error || 'Unable to transcribe audio');
        }

        // Update & re-encrypt message envelope across all devices
        setMessagesByChat((prev) => {
          const list = prev[chatId] ?? [];
          const target = list.find((m) => m.id === messageId);
          if (!target || !target.decrypted?.voice) return prev;
          const updatedPayload: MessagePayload = {
            kind: 'voice',
            voice: {
              ...target.decrypted.voice,
              transcript: data.transcript,
              transcriptStatus: 'done',
              transcriptError: undefined,
            },
          };

          encryptPayload(updatedPayload, room.keyMaterialBase64, room.keyVersion).then(
            (newEnvelope) => {
              sendWs({
                type: 'message:update_envelope',
                chatId,
                messageId,
                envelope: newEnvelope,
                editMeta: { kind: 'transcript' },
              });
            }
          );

          return {
            ...prev,
            [chatId]: list.map((m) =>
              m.id === messageId ? { ...m, decrypted: updatedPayload } : m
            ),
          };
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Transcription error';
        setMessagesByChat((prev) => {
          const list = prev[chatId] ?? [];
          return {
            ...prev,
            [chatId]: list.map((m) =>
              m.id === messageId && m.decrypted?.voice
                ? {
                    ...m,
                    decrypted: {
                      ...m.decrypted,
                      voice: {
                        ...m.decrypted.voice,
                        transcriptStatus: 'error',
                        transcriptError: errMsg,
                      },
                    },
                  }
                : m
            ),
          };
        });
      }
    },
    [sendWs]
  );

  // Send newly recorded encrypted voice note
  const handleSendVoiceNote = async (payload: {
    audioDataUrl: string;
    mimeType: string;
    durationSec: number;
    waveform: number[];
    burnAfterListening: boolean;
    keepTranscriptAfterBurn: boolean;
    autoTranscribe: boolean;
  }) => {
    setIsRecordingVoice(false);
    const created = await sendEncryptedMessage(
      {
        kind: 'voice',
        voice: {
          audioDataUrl: payload.audioDataUrl,
          mimeType: payload.mimeType,
          durationSec: payload.durationSec,
          waveform: payload.waveform,
          burnAfterListening: payload.burnAfterListening,
          keepTranscriptAfterBurn: payload.keepTranscriptAfterBurn,
          listenedBy: {},
          transcriptStatus: payload.autoTranscribe ? 'transcribing' : 'idle',
        },
      },
      { burnAfterListening: payload.burnAfterListening }
    );

    if (created && payload.autoTranscribe && !offlineMode) {
      transcribeVoiceNote(created.chatId, created.id, payload.audioDataUrl, payload.mimeType);
    }
  };

  // Auto-delete encrypted audio immediately after listening finishes
  const handleBurnVoiceAudio = async (messageId: string) => {
    if (!activeRoom) return;
    const msg = activeMessages.find((m) => m.id === messageId);
    if (!msg || !msg.decrypted?.voice) return;

    playShredTick();

    if (msg.decrypted.voice.keepTranscriptAfterBurn && msg.decrypted.voice.transcript) {
      const burnedPayload: MessagePayload = {
        kind: 'voice',
        voice: {
          ...msg.decrypted.voice,
          audioDataUrl: '',
          audioBurned: true,
          burnedAt: Date.now(),
          listenedBy: { ...msg.decrypted.voice.listenedBy, [currentUserId]: Date.now() },
        },
      };
      const newEnvelope = await encryptPayload(
        burnedPayload,
        activeRoom.keyMaterialBase64,
        activeRoom.keyVersion
      );
      setMessagesByChat((prev) => ({
        ...prev,
        [activeRoom.id]: (prev[activeRoom.id] ?? []).map((m) =>
          m.id === messageId ? { ...m, envelope: newEnvelope, decrypted: burnedPayload } : m
        ),
      }));
      sendWs({
        type: 'message:update_envelope',
        chatId: activeRoom.id,
        messageId,
        envelope: newEnvelope,
        editMeta: { kind: 'voice_burn' },
      });
    } else {
      sendWs({
        type: 'message:shred',
        chatId: activeRoom.id,
        messageId,
        reason: 'listened',
      });
    }
  };

  // Share new editable encrypted file
  const handleShareNewFile = async (payload: {
    name: string;
    language: string;
    mimeType: string;
    content: string;
  }) => {
    const now = Date.now();
    const myName = users[currentUserId]?.name ?? 'You';
    const fileData: EditableFileData = {
      fileId: `file_${now}`,
      name: payload.name,
      mimeType: payload.mimeType,
      language: payload.language,
      content: payload.content,
      version: 1,
      sizeBytes: new TextEncoder().encode(payload.content).length,
      lastEditedById: currentUserId,
      lastEditedByName: myName,
      lastEditedAt: now,
      history: [
        {
          version: 1,
          editedById: currentUserId,
          editedByName: myName,
          editedAt: now,
          summary: 'Shared initial editable file',
        },
      ],
    };
    await sendEncryptedMessage({ kind: 'file', file: fileData });
  };

  // Save edited file -> increment version -> re-encrypt -> sync across all participants & devices
  const handleSaveEditedFile = async (updatedContent: string, changeSummary: string) => {
    if (!editingFileCtx) return;
    const room = rooms.find((r) => r.id === editingFileCtx.chatId);
    if (!room) return;
    const now = Date.now();
    const myName = users[currentUserId]?.name ?? 'You';
    const nextVersion = editingFileCtx.file.version + 1;

    const updatedFile: EditableFileData = {
      ...editingFileCtx.file,
      content: updatedContent,
      version: nextVersion,
      sizeBytes: new TextEncoder().encode(updatedContent).length,
      lastEditedById: currentUserId,
      lastEditedByName: myName,
      lastEditedAt: now,
      history: [
        ...editingFileCtx.file.history,
        {
          version: nextVersion,
          editedById: currentUserId,
          editedByName: myName,
          editedAt: now,
          summary: changeSummary,
        },
      ],
    };

    const updatedPayload: MessagePayload = { kind: 'file', file: updatedFile };
    const newEnvelope = await encryptPayload(
      updatedPayload,
      room.keyMaterialBase64,
      room.keyVersion
    );

    setMessagesByChat((prev) => ({
      ...prev,
      [editingFileCtx.chatId]: (prev[editingFileCtx.chatId] ?? []).map((m) =>
        m.id === editingFileCtx.messageId
          ? { ...m, envelope: newEnvelope, decrypted: updatedPayload }
          : m
      ),
    }));

    setEditingFileCtx((prev) => (prev ? { ...prev, file: updatedFile } : null));

    sendWs({
      type: 'message:update_envelope',
      chatId: editingFileCtx.chatId,
      messageId: editingFileCtx.messageId,
      envelope: newEnvelope,
      editMeta: {
        kind: 'file',
        fileName: updatedFile.name,
        version: nextVersion,
      },
    });
  };

  // Start outgoing WebRTC Audio or Video Call
  const startCall = async (chatId: string, peerId: string, mode: 'audio' | 'video') => {
    const peer = users[peerId];
    if (!peer) return;

    cleanupWebRtc();
    const callId = `call_${Date.now()}`;
    const safetyCode = generateSafetyCode4();

    setActiveCall({
      callId,
      chatId,
      peerId,
      peerName: peer.name,
      peerAvatar: peer.avatar,
      mode,
      direction: 'outgoing',
      status: 'ringing',
      startedAt: Date.now(),
      safetyCode,
    });

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pcRef.current = pc;

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        sendWs({
          type: 'call:ice',
          callId,
          peerId,
          candidate: e.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (e) => {
      if (e.streams[0]) {
        setRemoteStream(e.streams[0]);
      }
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video',
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    } catch {
      setCallMediaError(
        'Camera or microphone permission unavailable — call signaling remains active in audio/preview fallback.'
      );
    }

    try {
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: mode === 'video',
      });
      await pc.setLocalDescription(offer);
      sendWs({
        type: 'call:offer',
        callId,
        chatId,
        peerId,
        mode,
        safetyCode,
        sdp: offer,
      });
    } catch {
      // Offer failed silently if RTCPeerConnection unsupported
    }
  };

  // Accept incoming WebRTC call
  const acceptIncomingCall = async () => {
    const call = activeCallRef.current;
    if (!call) return;

    setActiveCall((prev) => (prev ? { ...prev, status: 'connecting' } : null));

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pcRef.current = pc;

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        sendWs({
          type: 'call:ice',
          callId: call.callId,
          peerId: call.peerId,
          candidate: e.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (e) => {
      if (e.streams[0]) setRemoteStream(e.streams[0]);
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.mode === 'video',
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    } catch {
      setCallMediaError('Microphone/camera permission denied — connected in receive-only mode.');
    }

    try {
      if (call.remoteOffer) {
        await pc.setRemoteDescription(new RTCSessionDescription(call.remoteOffer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendWs({
          type: 'call:answer',
          callId: call.callId,
          peerId: call.peerId,
          sdp: answer,
        });
      }
      setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
    } catch {
      setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
    }
  };

  const endOrDeclineCall = (durationSec: number, declined = false) => {
    const call = activeCallRef.current;
    if (!call) return;

    sendWs({
      type: declined ? 'call:reject' : 'call:end',
      callId: call.callId,
      peerId: call.peerId,
    });

    const record: CallRecord = {
      id: call.callId,
      chatId: call.chatId,
      callerId: call.direction === 'outgoing' ? currentUserId : call.peerId,
      calleeId: call.direction === 'outgoing' ? call.peerId : currentUserId,
      peerName: call.peerName,
      peerAvatar: call.peerAvatar,
      mode: call.mode,
      status: declined ? 'declined' : durationSec > 0 ? 'completed' : 'missed',
      startedAt: call.startedAt,
      endedAt: Date.now(),
      durationSec,
    };

    sendWs({ type: 'call:log', record });
    cleanupWebRtc();
    setActiveCall(null);
  };

  const unreadNotificationCount = notifications.filter((n) => !n.read).length;
  const totalUnreadMessages = useMemo(() => {
    let count = 0;
    for (const msgs of Object.values(messagesByChat)) {
      for (const m of msgs) {
        if (m.senderId !== currentUserId && !m.receipt.readBy?.[currentUserId]) {
          count += 1;
        }
      }
    }
    return count;
  }, [currentUserId, messagesByChat]);

  const currentUser = users[currentUserId] ?? authSession?.user;
  const activeDisplay = activeRoom ? getRoomDisplay(activeRoom) : null;

  const openChatForContact = (contactId: string) => {
    const room = rooms.find(
      (r) => r.type === 'direct' && r.participantIds.includes(contactId)
    );
    if (room) {
      setActiveChatId(room.id);
      setActiveTab('chats');
      setMobileView('chat');
    } else {
      sendWs({ type: 'chat:create_direct', targetUserId: contactId });
    }
  };

  if (!authSession) {
    return (
      <AuthScreen
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="h-[100dvh] w-screen flex flex-col md:flex-row bg-[#F6F8FA] dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Mobile Top App Bar (List View only, compact 52px) */}
      {mobileView === 'list' && (
        <header className="md:hidden h-14 px-3.5 pt-[env(safe-area-inset-top)] border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0E151D]/95 backdrop-blur-md flex items-center justify-between gap-2 shrink-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              aria-hidden="true"
              className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs"
            >
              <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="currentColor">
                <path d="M5 4h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7.2L7.2 21.2A.75.75 0 0 1 6 20.6V18H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" />
                <circle cx="8.5" cy="11" r="1.35" fill="#059669" />
                <circle cx="12" cy="11" r="1.35" fill="#059669" />
                <circle cx="15.5" cy="11" r="1.35" fill="#059669" />
              </svg>
            </div>
            <span className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeTab === 'chats'
                ? 'ChatOn'
                : activeTab === 'notifications'
                ? 'Presence Alerts'
                : activeTab === 'calls'
                ? 'Calls'
                : 'Devices'}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowAccountMenu((v) => !v)}
              aria-label="Switch active profile"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center cursor-pointer"
            >
              <Avatar
                src={currentUser?.avatar}
                name={currentUser?.name ?? 'You'}
                size="xs"
                online={wsConnected && !offlineMode && browserOnline}
                showPresence
              />
            </button>
          </div>
        </header>
      )}

      {/* Far-Left Primary Navigation Rail (Desktop & Tablet) */}
      <nav
        aria-label="Primary workspace navigation"
        className="hidden md:flex w-[68px] shrink-0 flex-col items-center justify-between py-3.5 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E151D]"
      >
        <div className="flex flex-col items-center gap-3">
          {/* Brand Logo Mark */}
          <div
            title="ChatOn — End-to-End Encrypted Messenger"
            className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center select-none shadow-xs"
          >
            <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
              <path d="M5 4h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7.2L7.2 21.2A.75.75 0 0 1 6 20.6V18H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" />
              <circle cx="8.5" cy="11" r="1.35" fill="#059669" />
              <circle cx="12" cy="11" r="1.35" fill="#059669" />
              <circle cx="15.5" cy="11" r="1.35" fill="#059669" />
            </svg>
          </div>

          <div className="w-7 h-px bg-slate-200 dark:bg-slate-800 my-0.5" />

          {/* Chats */}
          <button
            type="button"
            onClick={() => setActiveTab('chats')}
            title="Encrypted Chats"
            className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'chats'
                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            {totalUnreadMessages > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                {totalUnreadMessages > 99 ? '99+' : totalUnreadMessages}
              </span>
            )}
          </button>

          {/* Notifications & Per-Contact Online Alerts */}
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            title="Online Presence Notifications"
            className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'notifications'
                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Bell className="w-5 h-5" />
            {unreadNotificationCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
              </span>
            )}
          </button>

          {/* Calls */}
          <button
            type="button"
            onClick={() => setActiveTab('calls')}
            title="Audio & Video Calls"
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'calls'
                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Phone className="w-5 h-5" />
          </button>

          {/* Linked Devices & Offline Cache */}
          <button
            type="button"
            onClick={() => setActiveTab('devices')}
            title="Linked Devices & Offline Vault"
            className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'devices'
                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Laptop className="w-5 h-5" />
            {vaultStats.pendingOutbox > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                {vaultStats.pendingOutbox}
              </span>
            )}
          </button>
        </div>

        {/* Bottom Utility Actions */}
        <div className="flex flex-col items-center gap-2.5">
          <PWAInstallButton compact />

          <button
            type="button"
            onClick={() => setOfflineMode((v) => !v)}
            title={offlineMode ? 'Offline Mode Active — Click to Reconnect' : 'Toggle Offline Mode'}
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              offlineMode
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <WifiOff className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Current Signed-In Account Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAccountMenu((v) => !v)}
              title={`Signed in as ${currentUser?.name ?? 'User'}`}
              className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
            >
              <Avatar
                src={currentUser?.avatar}
                name={currentUser?.name ?? 'You'}
                size="sm"
                online={(wsConnected || staticMode) && !offlineMode}
                showPresence
              />
            </button>

            {showAccountMenu && (
              <div className="absolute left-14 bottom-0 z-40 w-64 rounded-xl bg-white dark:bg-[#141D27] border border-slate-200 dark:border-slate-800 shadow-2xl p-3.5 space-y-3">
                <div className="flex items-center gap-2.5 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                  <Avatar
                    src={currentUser?.avatar}
                    name={currentUser?.name ?? 'You'}
                    size="sm"
                    online={(wsConnected || staticMode) && !offlineMode}
                    showPresence
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {currentUser?.name ?? 'ChatOn User'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {currentUser?.handle ?? ''}
                    </p>
                    {authSession.email && (
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                        {authSession.email}
                      </p>
                    )}
                    {authSession.isGuest && (
                      <p className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                        Demo Guest Session
                      </p>
                    )}
                  </div>
                </div>

                {currentUser?.publicKeyFingerprint && (
                  <div className="rounded-lg bg-slate-100 dark:bg-[#18222E] px-2.5 py-2 space-y-0.5">
                    <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      E2EE Key Fingerprint
                    </p>
                    <p className="text-[11px] font-mono text-slate-800 dark:text-slate-200 tracking-wide">
                      {currentUser.publicKeyFingerprint}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full min-h-[38px] flex items-center justify-center gap-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </nav>

      {/* Secondary Left Pane (Chats / Notifications / Calls / Devices) */}
      <aside
        className={`${
          mobileView === 'list' ? 'flex flex-1 min-h-0' : 'hidden'
        } md:flex md:flex-none w-full md:w-[310px] lg:w-[345px] shrink-0 md:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111922] flex-col md:h-full pb-16 md:pb-0`}
      >
        {activeTab === 'notifications' ? (
          <NotificationsPane
            currentUserId={currentUserId}
            users={users}
            alertRules={alertRules}
            notifications={notifications}
            onUpdateRule={(rule) => {
              setAlertRules((prev) => ({ ...prev, [rule.contactId]: rule }));
              sendWs({ type: 'alert_rule:update', rule });
            }}
            onMarkAllRead={() =>
              setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
            }
            onClearAll={() => setNotifications([])}
            onOpenChatForContact={openChatForContact}
            onToggleContactPresenceTest={(contactId, nextOnline) => {
              sendWs({
                type: 'presence:set_status',
                userId: contactId,
                online: nextOnline,
              });
            }}
          />
        ) : activeTab === 'devices' ? (
          <DevicesPane
            currentDeviceId={deviceId}
            currentUserId={currentUserId}
            devices={devices}
            pairingCode={pairingCode}
            pairError={pairError}
            offlineMode={offlineMode}
            vaultStats={vaultStats}
            onGeneratePairingCode={() => sendWs({ type: 'device:pair_create' })}
            onClaimPairingCode={(code, label) => {
              setPairError(null);
              sendWs({
                type: 'device:pair_claim',
                code,
                deviceLabel: label,
                platform: navigator.platform || 'Web',
              });
            }}
            onRevokeDevice={(targetId) => sendWs({ type: 'device:revoke', deviceId: targetId })}
            onToggleOfflineMode={(next) => setOfflineMode(next)}
            onClearVault={async () => {
              await clearOfflineVault();
              refreshVaultStats();
            }}
          />
        ) : activeTab === 'calls' ? (
          <CallsPane
            currentUserId={currentUserId}
            calls={calls}
            rooms={rooms}
            users={users}
            onStartCall={startCall}
          />
        ) : (
          /* Default Chats List */
          <div className="flex flex-col h-full">
            <div className="px-4 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h1 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                    ChatOn
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    End-to-end encrypted · {devices.filter((d) => d.online).length || 1} device synced
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="hidden md:block">
                    <PWAInstallButton label="Install" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNewDirectChatModal(true)}
                    title="Start New Encrypted Chat"
                    aria-label="Start New Encrypted Chat"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewGroupModal(true)}
                    title="Create Encrypted Group (up to 1,000 members)"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Group</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search encrypted chats..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-100 dark:bg-[#18222E] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#18222E]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'unread', label: 'Unread' },
                    { id: 'groups', label: 'Groups' },
                    { id: 'ephemeral', label: 'Timed' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChatFilter(tab.id)}
                    className={`flex-1 py-1 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      chatFilter === tab.id
                        ? 'bg-white dark:bg-[#111922] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Conversation Rows */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredRooms.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No conversations match this filter.
                </div>
              ) : (
                filteredRooms.map((room) => {
                  const disp = getRoomDisplay(room);
                  const msgs = messagesByChat[room.id] ?? [];
                  const lastMsg = msgs[msgs.length - 1];
                  const unread = msgs.filter(
                    (m) => m.senderId !== currentUserId && !m.receipt.readBy?.[currentUserId]
                  ).length;
                  const selected = activeRoom?.id === room.id;

                  let preview = 'End-to-end encrypted conversation';
                  if (lastMsg) {
                    if (lastMsg.shredded) {
                      preview = 'Message self-destructed';
                    } else if (lastMsg.decrypted?.kind === 'voice') {
                      preview = lastMsg.decrypted.voice?.audioBurned
                        ? 'Voice note burned · Transcript available'
                        : `Encrypted voice note (${lastMsg.decrypted.voice?.durationSec ?? 0}s)`;
                    } else if (lastMsg.decrypted?.kind === 'file') {
                      preview = `Editable file: ${lastMsg.decrypted.file?.name ?? 'Document'}`;
                    } else {
                      preview = lastMsg.decrypted?.text ?? 'Encrypted message';
                    }
                  }

                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => {
                        setActiveChatId(room.id);
                        setRightDrawer(null);
                        setMobileView('chat');
                      }}
                      className={`w-full text-left px-4 py-3.5 min-h-[68px] flex items-center gap-3 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-emerald-500/[0.09] dark:bg-emerald-500/[0.11]'
                          : 'hover:bg-slate-50 dark:hover:bg-[#16202B]'
                      }`}
                    >
                      <Avatar
                        src={disp.avatar}
                        name={disp.name}
                        size="md"
                        online={disp.online}
                        showPresence={room.type === 'direct'}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {disp.name}
                          </p>
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                            {lastMsg ? formatShortTime(lastMsg.createdAt) : ''}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <div className="flex items-center gap-1 min-w-0">
                            {lastMsg && lastMsg.senderId === currentUserId && (
                              <ReceiptTicks
                                receipt={lastMsg.receipt}
                                pendingOffline={lastMsg.pendingOffline}
                                isOwn
                              />
                            )}
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {preview}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {room.ephemeralTimerSeconds && (
                              <Timer
                                className="w-3.5 h-3.5 text-amber-500"
                                aria-label="Disappearing messages enabled"
                              />
                            )}
                            {room.type === 'group' && (
                              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                                {room.members?.length ?? room.participantIds.length}
                              </span>
                            )}
                            {unread > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                                {unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </aside>

      {/* Main Conversation Viewport */}
      <main
        className={`${
          mobileView === 'chat' ? 'flex' : 'hidden'
        } md:flex flex-1 flex-col min-w-0 min-h-0 h-full`}
      >
        {activeRoom && activeDisplay ? (
          <>
            {/* Offline Banner (only shown when actually offline) */}
            {(offlineMode || (!wsConnected && !staticMode) || !browserOnline) && (
              <div className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/25 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    Offline cache active · IndexedDB vault ({vaultStats.pendingOutbox} queued)
                  </span>
                </div>
                {offlineMode && (
                  <button
                    type="button"
                    onClick={() => setOfflineMode(false)}
                    className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium whitespace-nowrap cursor-pointer shrink-0"
                  >
                    Sync Now
                  </button>
                )}
              </div>
            )}

            {/* Chat Top Header */}
            <header className="px-2.5 sm:px-5 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111922] flex items-center justify-between gap-2 sm:gap-4 shrink-0">
              <div className="flex items-center gap-1 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setMobileView('list');
                    setRightDrawer(null);
                  }}
                  aria-label="Back to conversations"
                  className="md:hidden min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRightDrawer((cur) => (cur?.type === 'info' ? null : { type: 'info' }))
                  }
                  className="flex items-center gap-2.5 sm:gap-3 min-w-0 text-left hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Avatar
                    src={activeDisplay.avatar}
                    name={activeDisplay.name}
                    size="sm"
                    online={activeDisplay.online}
                    showPresence={activeRoom.type === 'direct'}
                  />
                  <div className="min-w-0">
                    <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {activeDisplay.name}
                    </h2>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                      {activeDisplay.subtitle}
                      <span className="hidden sm:inline"> · AES-256-GCM</span>
                      {activeRoom.ephemeralTimerSeconds
                        ? ` · ${formatTimerLabel(activeRoom.ephemeralTimerSeconds)}`
                        : ''}
                    </p>
                  </div>
                </button>
              </div>

              {/* Header Interactive Controls */}
              <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
                {activeRoom.type === 'direct' && activeDisplay.peer && (
                  <>
                    <button
                      type="button"
                      onClick={() => startCall(activeRoom.id, activeDisplay.peer!.id, 'audio')}
                      title="Encrypted Audio Call"
                      aria-label="Encrypted Audio Call"
                      className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startCall(activeRoom.id, activeDisplay.peer!.id, 'video')}
                      title="Encrypted Video Call"
                      aria-label="Encrypted Video Call"
                      className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </>
                )}

                {activeRoom.type === 'group' && (
                  <button
                    type="button"
                    onClick={() =>
                      setRightDrawer((cur) =>
                        cur?.type === 'members' ? null : { type: 'members' }
                      )
                    }
                    className={`inline-flex items-center gap-1 sm:gap-1.5 min-h-[40px] sm:min-h-0 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      rightDrawer?.type === 'members'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    <span className="tabular-nums">
                      {(activeRoom.members?.length ?? 0).toLocaleString()}
                    </span>
                  </button>
                )}

                {/* Disappearing Timer Quick Selector */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowTimerMenu((v) => !v)}
                    title="Disappearing message self-destruct timer"
                    aria-label="Disappearing message self-destruct timer"
                    className={`inline-flex items-center justify-center gap-1 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      activeRoom.ephemeralTimerSeconds
                        ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Timer className="w-4 h-4" />
                    <span className="hidden sm:inline tabular-nums">
                      {formatTimerLabel(activeRoom.ephemeralTimerSeconds)}
                    </span>
                  </button>

                  {showTimerMenu && (
                    <div className="absolute right-0 mt-1.5 z-30 w-44 rounded-xl bg-white dark:bg-[#141D27] border border-slate-200 dark:border-slate-800 shadow-xl p-1.5 space-y-0.5">
                      <p className="px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Chat self-destruct timer
                      </p>
                      {EPHEMERAL_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            sendWs({
                              type: 'chat:update_timer',
                              chatId: activeRoom.id,
                              seconds: preset.seconds,
                            });
                            setShowTimerMenu(false);
                          }}
                          className={`w-full text-left px-2.5 py-2 sm:py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                            activeRoom.ephemeralTimerSeconds === preset.seconds
                              ? 'bg-emerald-600 text-white font-medium'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {preset.seconds ? `Self-destruct in ${preset.label}` : 'Off (Standard)'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cryptographic Evidence Inspector */}
                <button
                  type="button"
                  onClick={() =>
                    setRightDrawer((cur) => (cur?.type === 'crypto' ? null : { type: 'crypto' }))
                  }
                  title="Inspect E2EE Cryptographic Proof & Safety Number"
                  aria-label="Inspect E2EE Cryptographic Proof"
                  className={`min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    rightDrawer?.type === 'crypto'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                </button>

                {/* Info Drawer (desktop/tablet; on mobile tapping the contact header opens Info) */}
                <button
                  type="button"
                  onClick={() =>
                    setRightDrawer((cur) => (cur?.type === 'info' ? null : { type: 'info' }))
                  }
                  title="Chat Info & Online Alert Settings"
                  aria-label="Chat Info"
                  className={`hidden sm:flex p-2 rounded-lg transition-colors cursor-pointer ${
                    rightDrawer?.type === 'info'
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Encrypted Messages Stream */}
            <div className="flex-1 overflow-y-auto chat-canvas-pattern px-3 sm:px-5 py-4 sm:py-5 space-y-3">
              {/* Quiet Encryption Notice */}
              <div className="flex justify-center pb-2">
                <button
                  type="button"
                  onClick={() => setRightDrawer({ type: 'crypto' })}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 text-emerald-500" />
                  <span>
                    End-to-end encrypted with AES-256-GCM · Key v{activeRoom.keyVersion} · Click to verify cryptographic proof
                  </span>
                </button>
              </div>

              {activeMessages.map((msg) => {
                const isOwn = msg.senderId === currentUserId;

                if (msg.shredded) {
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700/80 text-xs text-slate-500 dark:text-slate-400">
                        <Flame className="w-3.5 h-3.5 text-amber-500" />
                        <span>
                          {msg.shredReason === 'listened'
                            ? 'Encrypted voice message auto-deleted after listening'
                            : 'Ephemeral message self-destructed and shredded'}
                        </span>
                      </div>
                    </div>
                  );
                }

                const payload = msg.decrypted;

                return (
                  <div
                    key={msg.id}
                    className={`group flex items-end gap-2 ${
                      isOwn ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {!isOwn && activeRoom.type === 'group' && (
                      <Avatar
                        src={users[msg.senderId]?.avatar}
                        name={msg.senderName}
                        size="xs"
                      />
                    )}

                    {/* Message hover action buttons (left of own bubbles) */}
                    {isOwn && (
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 mb-1">
                        <button
                          type="button"
                          onClick={() =>
                            setRightDrawer({ type: 'receipts', messageId: msg.id })
                          }
                          title="Message Info — View exact Seen & Delivery time"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          <Info className="w-3.5 h-3.5" />
                          <span>Info</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRightDrawer({ type: 'crypto', messageId: msg.id })
                          }
                          title="Inspect AES-256-GCM ciphertext evidence"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            sendWs({
                              type: 'message:shred',
                              chatId: activeRoom.id,
                              messageId: msg.id,
                              reason: 'manual',
                            })
                          }
                          title="Shred message across all devices"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Bubble */}
                    <div
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setRightDrawer({ type: 'receipts', messageId: msg.id });
                      }}
                      className={`max-w-[86%] sm:max-w-[68%] rounded-2xl px-3.5 py-2.5 border ${
                        isOwn
                          ? 'bg-[#DCFCE7] dark:bg-[#0D3829] border-emerald-200/80 dark:border-emerald-800/70 text-slate-900 dark:text-emerald-50 rounded-br-sm'
                          : 'bg-white dark:bg-[#16202B] border-slate-200/90 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-sm'
                      }`}
                    >
                      {!isOwn && activeRoom.type === 'group' && (
                        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                          {msg.senderName}
                        </p>
                      )}

                      {payload?.kind === 'voice' && payload.voice ? (
                        <VoiceNoteBubble
                          messageId={msg.id}
                          voice={payload.voice}
                          isOwn={isOwn}
                          onBurnAudio={handleBurnVoiceAudio}
                          onRequestTranscribe={(id, url, mime) =>
                            transcribeVoiceNote(activeRoom.id, id, url, mime)
                          }
                        />
                      ) : payload?.kind === 'file' && payload.file ? (
                        <EditableFileCard
                          file={payload.file}
                          isOwn={isOwn}
                          onEdit={() =>
                            setEditingFileCtx({
                              chatId: activeRoom.id,
                              messageId: msg.id,
                              file: payload.file!,
                            })
                          }
                        />
                      ) : (
                        <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">
                          {payload?.text ?? 'Decrypting message...'}
                        </p>
                      )}

                      {/* Bubble Footer: Ephemeral countdown + Exact time + WhatsApp Read Receipt Ticks */}
                      <div className="mt-1.5 flex items-center justify-end gap-2 text-[11px] tabular-nums opacity-80">
                        {msg.expiresAt && (
                          <span
                            title="Automated self-destruct countdown"
                            className="inline-flex items-center gap-0.5 font-mono text-amber-700 dark:text-amber-300 font-medium"
                          >
                            <Timer className="w-3 h-3" />
                            {formatCountdown(msg.expiresAt, nowTick)}
                          </span>
                        )}
                        {isOwn && msg.receipt.readAt && (
                          <button
                            type="button"
                            onClick={() =>
                              setRightDrawer({ type: 'receipts', messageId: msg.id })
                            }
                            className="text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                            title="Open Message Info for exact Seen timestamp"
                          >
                            Seen {formatShortTime(msg.receipt.readAt)}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setRightDrawer({ type: 'receipts', messageId: msg.id })
                          }
                          className="hover:underline cursor-pointer"
                          title="Open Message Info for exact Sent / Delivered / Seen timestamps"
                        >
                          {formatShortTime(msg.createdAt)}
                        </button>
                        <ReceiptTicks
                          receipt={msg.receipt}
                          pendingOffline={msg.pendingOffline}
                          isOwn={isOwn}
                          onClick={() =>
                            setRightDrawer({ type: 'receipts', messageId: msg.id })
                          }
                        />
                      </div>
                    </div>

                    {/* Hover inspect actions for incoming messages */}
                    {!isOwn && (
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 mb-1">
                        <button
                          type="button"
                          onClick={() =>
                            setRightDrawer({ type: 'receipts', messageId: msg.id })
                          }
                          title="Message Info — Exact Seen & Delivery timestamps"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          <Info className="w-3.5 h-3.5" />
                          <span>Info</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRightDrawer({ type: 'crypto', messageId: msg.id })
                          }
                          title="Inspect AES-256-GCM ciphertext"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer or Live Voice Recorder */}
            {isRecordingVoice ? (
              <VoiceRecorderBar
                onCancel={() => setIsRecordingVoice(false)}
                onSendVoiceNote={handleSendVoiceNote}
              />
            ) : (
              <form
                onSubmit={handleSendText}
                className="px-2.5 sm:px-4 py-2.5 sm:py-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111922] space-y-1.5 sm:space-y-2 shrink-0"
              >
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {/* Share Editable File */}
                  <button
                    type="button"
                    onClick={() => setShowNewFileModal(true)}
                    title="Share or create an editable encrypted file"
                    className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:p-2.5 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer shrink-0"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  {/* Per-message Ephemeral Override Selector */}
                  <select
                    aria-label="Message self-destruct timer"
                    value={
                      messageTimerOverride === 'room'
                        ? 'room'
                        : messageTimerOverride === null
                        ? 'off'
                        : String(messageTimerOverride)
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'room') setMessageTimerOverride('room');
                      else if (val === 'off') setMessageTimerOverride(null);
                      else setMessageTimerOverride(Number(val));
                    }}
                    className="h-[42px] sm:h-auto px-2 sm:px-2.5 sm:py-2 rounded-xl bg-slate-100 dark:bg-[#18222E] text-[11px] sm:text-xs font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer shrink-0 max-w-[82px] sm:max-w-none"
                    title="Self-destruct timer for next message"
                  >
                    <option value="room">
                      {formatTimerLabel(activeRoom.ephemeralTimerSeconds)}
                    </option>
                    <option value="off">Off</option>
                    <option value="10">10s</option>
                    <option value="30">30s</option>
                    <option value="60">1m</option>
                    <option value="300">5m</option>
                  </select>

                  <input
                    type="text"
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    placeholder={
                      offlineMode
                        ? 'Encrypted offline message...'
                        : `Message ${activeDisplay.name}...`
                    }
                    className="flex-1 min-w-0 h-[44px] sm:h-auto px-3.5 sm:py-2.5 rounded-xl bg-slate-100 dark:bg-[#18222E] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />

                  {composerText.trim() ? (
                    <button
                      type="submit"
                      aria-label="Send encrypted message"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-3 sm:px-4 sm:py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      <span className="hidden sm:inline">Send</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsRecordingVoice(true)}
                      title="Record encrypted voice note (optional transcription)"
                      aria-label="Record encrypted voice note"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-3 sm:px-3.5 sm:py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Mic className="w-4 h-4" />
                      <span className="hidden sm:inline">Voice Note</span>
                    </button>
                  )}
                </div>

                {/* Quiet contextual shortcut line (desktop) */}
                <div className="hidden sm:flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 px-1">
                  <span>
                    AES-256-GCM encrypted locally · Click any message tick for exact timestamps
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewFileModal(true)}
                    className="inline-flex items-center gap-1 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                  >
                    <FilePlus2 className="w-3 h-3" />
                    <span>New Editable File</span>
                  </button>
                </div>
              </form>
            )}
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
            <Lock className="w-8 h-8 text-emerald-500" />
            <h2 className="text-base font-display font-semibold">ChatOn Private Messenger</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
              Select a conversation on the left to begin end-to-end encrypted messaging.
            </p>
          </div>
        )}
      </main>

      {/* Right Contextual Drawer */}
      {activeRoom && rightDrawer && (
        <RightDrawer
          view={rightDrawer}
          room={activeRoom}
          currentUserId={currentUserId}
          users={users}
          messages={activeMessages}
          alertRules={alertRules}
          onClose={() => setRightDrawer(null)}
          onChangeView={setRightDrawer}
          onUpdateTimer={(seconds) =>
            sendWs({ type: 'chat:update_timer', chatId: activeRoom.id, seconds })
          }
          onRotateKey={() => sendWs({ type: 'chat:rotate_key', chatId: activeRoom.id })}
          onUpdateAlertRule={(rule) => {
            setAlertRules((prev) => ({ ...prev, [rule.contactId]: rule }));
            sendWs({ type: 'alert_rule:update', rule });
          }}
          onStartCall={(mode) => {
            if (activeDisplay?.peer) {
              startCall(activeRoom.id, activeDisplay.peer.id, mode);
            }
          }}
          onAddGroupMembers={(members) =>
            sendWs({ type: 'group:add_members', chatId: activeRoom.id, members })
          }
          onRemoveGroupMember={(memberId) =>
            sendWs({ type: 'group:remove_member', chatId: activeRoom.id, memberId })
          }
        />
      )}

      {/* Mobile Fixed Bottom Thumb Navigation Bar (List View only) */}
      {mobileView === 'list' && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/92 dark:bg-[#0E151D]/92 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-4 h-16 items-center px-1">
            <button
              type="button"
              onClick={() => setActiveTab('chats')}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl transition-colors cursor-pointer ${
                activeTab === 'chats'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <span className="relative">
                <MessageSquare className="w-5 h-5" />
                {totalUnreadMessages > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                    {totalUnreadMessages > 99 ? '99+' : totalUnreadMessages}
                  </span>
                )}
              </span>
              <span className="text-[10px] font-medium">Chats</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl transition-colors cursor-pointer ${
                activeTab === 'notifications'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <span className="relative">
                <Bell className="w-5 h-5" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                    {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                  </span>
                )}
              </span>
              <span className="text-[10px] font-medium">Alerts</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('calls')}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl transition-colors cursor-pointer ${
                activeTab === 'calls'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Phone className="w-5 h-5" />
              <span className="text-[10px] font-medium">Calls</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('devices')}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl transition-colors cursor-pointer ${
                activeTab === 'devices'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <span className="relative">
                <Laptop className="w-5 h-5" />
                {vaultStats.pendingOutbox > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                    {vaultStats.pendingOutbox}
                  </span>
                )}
              </span>
              <span className="text-[10px] font-medium">Devices</span>
            </button>
          </div>
        </nav>
      )}

      {/* Mobile Account & Security Bottom Sheet */}
      {showAccountMenu && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end"
          onClick={() => setShowAccountMenu(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white dark:bg-[#141D27] border-t border-slate-200 dark:border-slate-800 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  src={currentUser?.avatar}
                  name={currentUser?.name ?? 'You'}
                  size="sm"
                  online={(wsConnected || staticMode) && !offlineMode}
                  showPresence
                />
                <div className="min-w-0">
                  <p className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {currentUser?.name ?? 'ChatOn User'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {currentUser?.handle}
                    {authSession.email ? ` · ${authSession.email}` : authSession.isGuest ? ' · Demo Guest' : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountMenu(false)}
                aria-label="Close profile sheet"
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {currentUser?.publicKeyFingerprint && (
              <div className="rounded-xl bg-slate-100 dark:bg-[#18222E] px-3.5 py-2.5 space-y-0.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  E2EE Key Fingerprint
                </p>
                <p className="text-xs font-mono text-slate-800 dark:text-slate-200 tracking-wide">
                  {currentUser.publicKeyFingerprint}
                </p>
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setOfflineMode((v) => !v);
                  setShowAccountMenu(false);
                }}
                className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium cursor-pointer ${
                  offlineMode
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <WifiOff className="w-4 h-4" />
                  <span>{offlineMode ? 'Offline Cache Mode: ON' : 'Simulate Offline Cache Mode'}</span>
                </span>
                <span className="font-mono text-[11px]">{offlineMode ? 'Reconnect' : 'Enable'}</span>
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real-time Online Presence / System Toast */}
      {toastAlert && (
        <div className="fixed top-[max(1rem,env(safe-area-inset-top))] left-3 right-3 sm:left-auto sm:right-4 sm:w-80 z-40 rounded-xl bg-white dark:bg-[#141D27] border border-emerald-500/35 shadow-2xl p-3.5 flex items-start gap-3">
          <Avatar
            src={toastAlert.contactAvatar}
            name={toastAlert.contactName}
            size="sm"
            online={toastAlert.type === 'online'}
            showPresence={toastAlert.type === 'online'}
          />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {toastAlert.title}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
              {toastAlert.detail}
            </p>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  openChatForContact(toastAlert.contactId);
                  setToastAlert(null);
                }}
                className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Open Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('notifications');
                  setMobileView('list');
                  setToastAlert(null);
                }}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                View Alerts
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setToastAlert(null)}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Modals & Call Overlay */}
      {showNewDirectChatModal && (
        <NewDirectChatModal
          currentUserId={currentUserId}
          users={users}
          onClose={() => setShowNewDirectChatModal(false)}
          onStartDirectChat={(targetUserId) =>
            sendWs({ type: 'chat:create_direct', targetUserId })
          }
        />
      )}

      {showNewGroupModal && (
        <NewGroupModal
          currentUserId={currentUserId}
          users={users}
          onClose={() => setShowNewGroupModal(false)}
          onCreateGroup={(payload) => sendWs({ type: 'chat:create_group', ...payload })}
        />
      )}

      {showNewFileModal && (
        <NewEditableFileModal
          onClose={() => setShowNewFileModal(false)}
          onShareFile={handleShareNewFile}
        />
      )}

      {editingFileCtx && (
        <FileEditorModal
          file={editingFileCtx.file}
          onClose={() => setEditingFileCtx(null)}
          onSave={handleSaveEditedFile}
        />
      )}

      {activeCall && (
        <CallOverlay
          call={activeCall}
          localStream={localStream}
          remoteStream={remoteStream}
          mediaError={callMediaError}
          onAcceptIncoming={acceptIncomingCall}
          onDeclineIncoming={() => endOrDeclineCall(0, true)}
          onEndCall={(durationSec) => endOrDeclineCall(durationSec, false)}
          onToggleMode={() =>
            setActiveCall((prev) =>
              prev ? { ...prev, mode: prev.mode === 'video' ? 'audio' : 'video' } : null
            )
          }
        />
      )}
    </div>
  );
}
