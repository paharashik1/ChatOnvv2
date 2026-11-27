export type RailTab = 'chats' | 'notifications' | 'calls' | 'devices';

export type ChatFilter = 'all' | 'unread' | 'groups' | 'ephemeral';

export interface UserProfile {
  id: string;
  name: string;
  handle: string;
  role: string;
  avatar: string;
  about: string;
  publicKeyFingerprint: string;
  online: boolean;
  lastSeenAt: number;
}

export interface PresenceAlertRule {
  contactId: string;
  enabled: boolean;
  soundEnabled: boolean;
  desktopEnabled: boolean;
  notifyOnOffline: boolean;
  customLabel: string;
  updatedAt: number;
}

export interface NotificationEntry {
  id: string;
  type: 'online' | 'offline' | 'call' | 'file_edit' | 'device' | 'shred';
  contactId: string;
  contactName: string;
  contactAvatar: string;
  title: string;
  detail: string;
  timestamp: number;
  read: boolean;
  chatId?: string;
}

export interface LinkedDevice {
  deviceId: string;
  userId: string;
  label: string;
  platform: string;
  connectedAt: number;
  lastActiveAt: number;
  online: boolean;
}

export interface MessageReceipt {
  sentAt: number;
  deliveredAt?: number;
  readAt?: number;
  deliveredBy: Record<string, number>;
  readBy: Record<string, number>;
}

export interface FileVersionEntry {
  version: number;
  editedById: string;
  editedByName: string;
  editedAt: number;
  summary: string;
}

export interface EditableFileData {
  fileId: string;
  name: string;
  mimeType: string;
  language: string;
  content: string;
  version: number;
  sizeBytes: number;
  lastEditedById: string;
  lastEditedByName: string;
  lastEditedAt: number;
  history: FileVersionEntry[];
}

export interface VoiceNoteData {
  audioDataUrl: string;
  mimeType: string;
  durationSec: number;
  waveform: number[];
  burnAfterListening: boolean;
  keepTranscriptAfterBurn: boolean;
  audioBurned?: boolean;
  burnedAt?: number;
  listenedBy: Record<string, number>;
  transcript?: string;
  transcriptStatus?: 'idle' | 'transcribing' | 'done' | 'error';
  transcriptError?: string;
}

export interface EncryptedEnvelope {
  ciphertext: string;
  iv: string;
  algorithm: 'AES-GCM-256';
  keyVersion: number;
  keyFingerprint: string;
}

export interface MessagePayload {
  kind: 'text' | 'voice' | 'file' | 'system';
  text?: string;
  voice?: VoiceNoteData;
  file?: EditableFileData;
}

export interface EncryptedMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  createdAt: number;
  ephemeralSeconds: number | null;
  expiresAt: number | null;
  burnAfterListening?: boolean;
  envelope: EncryptedEnvelope;
  receipt: MessageReceipt;
  shredded?: boolean;
  shredReason?: 'timer' | 'listened' | 'manual';
  pendingOffline?: boolean;
  /** Populated locally on the client after AES-GCM-256 decryption */
  decrypted?: MessagePayload;
}

export interface GroupMember {
  id: string;
  name: string;
  handle: string;
  role: 'owner' | 'admin' | 'member';
  joinedAt: number;
  online: boolean;
  keyVerified: boolean;
  avatar?: string;
}

export interface ChatRoom {
  id: string;
  type: 'direct' | 'group';
  name: string;
  avatar: string;
  description?: string;
  participantIds: string[];
  members?: GroupMember[];
  memberLimit: number;
  ephemeralTimerSeconds: number | null;
  keyVersion: number;
  safetyNumber: string;
  keyMaterialBase64: string;
  lastActivityAt: number;
}

export interface CallRecord {
  id: string;
  chatId: string;
  callerId: string;
  calleeId: string;
  peerName: string;
  peerAvatar: string;
  mode: 'audio' | 'video';
  status: 'completed' | 'missed' | 'declined' | 'active';
  startedAt: number;
  endedAt?: number;
  durationSec: number;
}

export interface ActiveCallState {
  callId: string;
  chatId: string;
  peerId: string;
  peerName: string;
  peerAvatar: string;
  mode: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'connected' | 'ended';
  startedAt: number;
  safetyCode: string;
  remoteOffer?: RTCSessionDescriptionInit;
}

export type RightDrawerView =
  | null
  | { type: 'info' }
  | { type: 'receipts'; messageId: string }
  | { type: 'crypto'; messageId?: string }
  | { type: 'members' };

export const EPHEMERAL_PRESETS: Array<{ label: string; seconds: number | null }> = [
  { label: 'Off', seconds: null },
  { label: '10s', seconds: 10 },
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '5m', seconds: 300 },
  { label: '1h', seconds: 3600 },
  { label: '24h', seconds: 86400 },
];
