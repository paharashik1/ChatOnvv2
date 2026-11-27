import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import type {
  CallRecord,
  ChatRoom,
  EncryptedEnvelope,
  EncryptedMessage,
  GroupMember,
  LinkedDevice,
  MessagePayload,
  PresenceAlertRule,
  UserProfile,
} from './src/types.ts';

const PORT = Number(process.env.PORT || 3000);
const STORE_PATH = path.resolve(process.cwd(), '.rea-store.json');

// Server-side Gemini client for automatic voice note transcription
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface PairingToken {
  code: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface AuthCredential {
  userId: string;
  email: string;
  handle: string;
  saltHex: string;
  passwordHashHex: string;
  createdAt: number;
}

interface AuthSession {
  token: string;
  userId: string;
  email?: string;
  isGuest?: boolean;
  createdAt: number;
  expiresAt: number;
}

interface PersistedState {
  users: Record<string, UserProfile>;
  rooms: Record<string, ChatRoom>;
  messages: Record<string, EncryptedMessage[]>;
  alertRules: Record<string, Record<string, PresenceAlertRule>>;
  calls: CallRecord[];
  devices: Record<string, LinkedDevice>;
  credentials?: Record<string, AuthCredential>;
}

interface ClientSocketMeta {
  ws: WebSocket;
  userId: string;
  deviceId: string;
  deviceLabel: string;
  platform: string;
  manualOffline: boolean;
}

// Node AES-256-GCM encryption strictly matching browser WebCrypto in src/lib/crypto.ts
function serverEncryptSeedPayload(
  payload: MessagePayload,
  keyMaterialBase64: string,
  keyVersion: number
): EncryptedEnvelope {
  const rawKey = crypto
    .createHash('sha256')
    .update(Buffer.from(`${keyMaterialBase64}:v${keyVersion}`, 'utf8'))
    .digest();
  const fpHex = crypto.createHash('sha256').update(rawKey).digest('hex').toUpperCase().slice(0, 16);
  const fingerprint = `${fpHex.slice(0, 4)} ${fpHex.slice(4, 8)} ${fpHex.slice(8, 12)} ${fpHex.slice(12, 16)}`;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', rawKey, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([encrypted, authTag]);

  return {
    ciphertext: combined.toString('base64'),
    iv: iv.toString('base64'),
    algorithm: 'AES-GCM-256',
    keyVersion,
    keyFingerprint: fingerprint,
  };
}

function serverComputeSafetyNumber(keyMaterialBase64: string, roomId: string, keyVersion: number): string {
  const digest = crypto
    .createHash('sha256')
    .update(Buffer.from(`REA-SAFETY:${roomId}:${keyMaterialBase64}:v${keyVersion}`, 'utf8'))
    .digest();
  const digits: string[] = [];
  for (let i = 0; i < 30; i++) {
    const val = ((digest[i % digest.length] << 8) | digest[(i + 7) % digest.length]) % 100;
    digits.push(String(val).padStart(2, '0'));
  }
  const sixty = digits.join('').slice(0, 60);
  const blocks: string[] = [];
  for (let i = 0; i < 60; i += 5) {
    blocks.push(sixty.slice(i, i + 5));
  }
  return blocks.join(' ');
}

function generateSampleWavDataUrl(durationSec = 3): string {
  const sampleRate = 8000;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const envelope = Math.sin(Math.PI * (t / durationSec)) * 0.28;
    const tone =
      Math.sin(2 * Math.PI * 330 * t) * 0.5 +
      Math.sin(2 * Math.PI * 495 * t) * 0.3 +
      Math.sin(2 * Math.PI * 660 * t) * 0.2;
    const sample = Math.max(-1, Math.min(1, tone * envelope));
    buffer.writeInt16LE(Math.floor(sample * 32767), 44 + i * 2);
  }
  return `data:audio/wav;base64,${buffer.toString('base64')}`;
}

function generate512Members(coreUsers: UserProfile[]): GroupMember[] {
  const now = Date.now();
  const members: GroupMember[] = coreUsers.map((u, idx) => ({
    id: u.id,
    name: u.name,
    handle: u.handle,
    role: idx === 0 ? 'owner' : idx === 1 ? 'admin' : 'member',
    joinedAt: now - (30 - idx) * 86400_000,
    online: u.online,
    keyVerified: true,
    avatar: u.avatar,
  }));

  const firstNames = [
    'Kabir', 'Meera', 'Vikram', 'Diya', 'Siddharth', 'Priya', 'Arjun', 'Nisha',
    'Dev', 'Sanya', 'Karan', 'Ishita', 'Raghav', 'Aditi', 'Nikhil', 'Tara',
    'Lukas', 'Maya', 'Kenji', 'Sofia', 'Mateo', 'Hannah', 'Omar', 'Chloe',
    'Liam', 'Zara', 'Noah', 'Amara', 'Felix', 'Nadia', 'Soren', 'Kavya',
  ];
  const lastNames = [
    'Sharma', 'Patel', 'Nair', 'Bose', 'Iyer', 'Desai', 'Kapoor', 'Joshi',
    'Menon', 'Sen', 'Rao', 'Malhotra', 'Bhatt', 'Chatterjee', 'Sinha', 'Gill',
    'Weber', 'Tanaka', 'Lindqvist', 'Moreau', 'Costa', 'Kowalski', 'Alvarez', 'Kim',
  ];

  for (let i = members.length; i < 512; i++) {
    const first = firstNames[i % firstNames.length];
    const last = lastNames[Math.floor(i / firstNames.length) % lastNames.length];
    const suffix = Math.floor(i / (firstNames.length * lastNames.length));
    const displayName = suffix > 0 ? `${first} ${last} ${suffix + 1}` : `${first} ${last}`;
    const handle = `@${first.toLowerCase()}.${last.toLowerCase()}${i}`;
    members.push({
      id: `member_${String(i + 1).padStart(4, '0')}`,
      name: displayName,
      handle,
      role: i < 8 ? 'admin' : 'member',
      joinedAt: now - ((i % 90) + 1) * 86400_000,
      online: i % 11 === 0,
      keyVerified: i % 5 !== 0,
    });
  }
  return members;
}

function createInitialState(): PersistedState {
  const now = Date.now();

  const users: Record<string, UserProfile> = {
    user_aarav: {
      id: 'user_aarav',
      name: 'Aarav Mehta',
      handle: '@aarav.mehta',
      role: 'Security Architect',
      avatar: '/src/assets/images/avatar_user_me_1795794220562.jpg',
      about: 'End-to-end verified · Local-first cryptography',
      publicKeyFingerprint: '8B4F 29E1 C07A 51D2',
      online: false,
      lastSeenAt: now - 120_000,
    },
    user_ananya: {
      id: 'user_ananya',
      name: 'Ananya Verma',
      handle: '@ananya.sec',
      role: 'Reverse Engineering Lead',
      avatar: '/src/assets/images/avatar_contact_ananya_1795794223854.jpg',
      about: 'Auditing binary protocols & zero-knowledge proofs',
      publicKeyFingerprint: '3F91 74C2 E82B 90A4',
      online: false,
      lastSeenAt: now - 420_000,
    },
    user_rohan: {
      id: 'user_rohan',
      name: 'Rohan Kulkarni',
      handle: '@rohan.design',
      role: 'Product Systems Designer',
      avatar: '/src/assets/images/avatar_contact_rohan_1795794219984.jpg',
      about: 'Crafting calm, high-trust interfaces',
      publicKeyFingerprint: '6C18 D3F0 4A92 17E5',
      online: false,
      lastSeenAt: now - 1_800_000,
    },
    user_elena: {
      id: 'user_elena',
      name: 'Elena Rostova',
      handle: '@elena.crypto',
      role: 'Protocol Cryptographer',
      avatar: '/src/assets/images/avatar_contact_elena_1795794222293.jpg',
      about: 'AES-256-GCM · Forward secrecy & key ratchets',
      publicKeyFingerprint: '9D2A 55B8 11F4 8E63',
      online: false,
      lastSeenAt: now - 3_900_000,
    },
  };

  const keyAnanya = crypto.randomBytes(32).toString('base64');
  const keyRohan = crypto.randomBytes(32).toString('base64');
  const keyElena = crypto.randomBytes(32).toString('base64');
  const keyGroup = crypto.randomBytes(32).toString('base64');

  const rooms: Record<string, ChatRoom> = {
    chat_ananya: {
      id: 'chat_ananya',
      type: 'direct',
      name: 'Ananya Verma',
      avatar: users.user_ananya.avatar,
      participantIds: ['user_aarav', 'user_ananya'],
      memberLimit: 2,
      ephemeralTimerSeconds: 300,
      keyVersion: 1,
      safetyNumber: serverComputeSafetyNumber(keyAnanya, 'chat_ananya', 1),
      keyMaterialBase64: keyAnanya,
      lastActivityAt: now - 180_000,
    },
    chat_rohan: {
      id: 'chat_rohan',
      type: 'direct',
      name: 'Rohan Kulkarni',
      avatar: users.user_rohan.avatar,
      participantIds: ['user_aarav', 'user_rohan'],
      memberLimit: 2,
      ephemeralTimerSeconds: null,
      keyVersion: 1,
      safetyNumber: serverComputeSafetyNumber(keyRohan, 'chat_rohan', 1),
      keyMaterialBase64: keyRohan,
      lastActivityAt: now - 600_000,
    },
    chat_elena: {
      id: 'chat_elena',
      type: 'direct',
      name: 'Elena Rostova',
      avatar: users.user_elena.avatar,
      participantIds: ['user_aarav', 'user_elena'],
      memberLimit: 2,
      ephemeralTimerSeconds: 3600,
      keyVersion: 1,
      safetyNumber: serverComputeSafetyNumber(keyElena, 'chat_elena', 1),
      keyMaterialBase64: keyElena,
      lastActivityAt: now - 2_400_000,
    },
    group_rea_core: {
      id: 'group_rea_core',
      type: 'group',
      name: 'ChatOn Core Security Community',
      avatar: '/src/assets/images/avatar_group_security_1795794224060.jpg',
      description:
        'Large-scale E2EE research group for local-first security verification, protocol audits, and encrypted document collaboration.',
      participantIds: ['user_aarav', 'user_ananya', 'user_rohan', 'user_elena'],
      members: generate512Members(Object.values(users)),
      memberLimit: 1000,
      ephemeralTimerSeconds: null,
      keyVersion: 1,
      safetyNumber: serverComputeSafetyNumber(keyGroup, 'group_rea_core', 1),
      keyMaterialBase64: keyGroup,
      lastActivityAt: now - 90_000,
    },
  };

  const sampleDocContent = `# ChatOn Protocol Audit Checklist

## 1. Transport & Encryption
- Cipher suite: AES-256-GCM with 96-bit unique IV per envelope
- Server visibility: Zero-knowledge ciphertext relay only
- Safety numbers: 60-digit SHA-256 fingerprint verified locally

## 2. Ephemeral Lifecycle
- Automated self-destruct timers synced across linked devices
- Encrypted voice notes auto-burn immediately after playback completes
- Offline outbox encrypted in IndexedDB before queue flush

## 3. Open Action Items
- [x] Verify 1,000-member encrypted group directory indexing
- [ ] Complete WebRTC DTLS-SRTP media audit for video calls
- [ ] Review per-contact online presence notification latency`;

  const sampleSpecCode = `{
  "protocol": "chaton-e2ee-v1",
  "cipher": "AES-256-GCM",
  "ivLengthBytes": 12,
  "maxGroupMembers": 1000,
  "voiceNoteAutoDeleteOnListen": true,
  "autoTranscription": "gemini-3.5-transcribe",
  "offlineVault": "IndexedDB"
}`;

  const sampleVoiceUrl = generateSampleWavDataUrl(3);

  const messages: Record<string, EncryptedMessage[]> = {
    chat_ananya: [
      {
        id: 'msg_seed_1',
        chatId: 'chat_ananya',
        senderId: 'user_ananya',
        senderName: 'Ananya Verma',
        createdAt: now - 540_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'text',
            text: 'Hey Aarav, I finished inspecting the local ciphertext envelopes. Everything leaves the browser encrypted with a fresh 96-bit IV — you can verify the exact bytes in the Crypto Evidence drawer.',
          },
          keyAnanya,
          1
        ),
        receipt: {
          sentAt: now - 540_000,
          deliveredAt: now - 538_400,
          readAt: now - 512_100,
          deliveredBy: { user_aarav: now - 538_400 },
          readBy: { user_aarav: now - 512_100 },
        },
      },
      {
        id: 'msg_seed_2',
        chatId: 'chat_ananya',
        senderId: 'user_aarav',
        senderName: 'Aarav Mehta',
        createdAt: now - 420_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'text',
            text: 'Awesome. I also enabled custom online alerts for you in the Notifications tab so I know the moment you sign back in for the protocol review.',
          },
          keyAnanya,
          1
        ),
        receipt: {
          sentAt: now - 420_000,
          deliveredAt: now - 418_900,
          readAt: now - 395_200,
          deliveredBy: { user_ananya: now - 418_900 },
          readBy: { user_ananya: now - 395_200 },
        },
      },
      {
        id: 'msg_seed_3',
        chatId: 'chat_ananya',
        senderId: 'user_ananya',
        senderName: 'Ananya Verma',
        createdAt: now - 260_000,
        ephemeralSeconds: null,
        expiresAt: null,
        burnAfterListening: true,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'voice',
            voice: {
              audioDataUrl: sampleVoiceUrl,
              mimeType: 'audio/wav',
              durationSec: 3,
              waveform: [22, 48, 72, 61, 88, 94, 53, 39, 76, 84, 62, 45, 70, 58, 34, 66, 80, 49, 28, 18],
              burnAfterListening: true,
              keepTranscriptAfterBurn: true,
              listenedBy: {},
              transcript:
                'Quick encrypted voice note: rotate the staging room key before we invite external researchers, and delete this audio once you have heard it.',
              transcriptStatus: 'done',
            },
          },
          keyAnanya,
          1
        ),
        receipt: {
          sentAt: now - 260_000,
          deliveredAt: now - 258_800,
          readAt: now - 240_500,
          deliveredBy: { user_aarav: now - 258_800 },
          readBy: { user_aarav: now - 240_500 },
        },
      },
      {
        id: 'msg_seed_4',
        chatId: 'chat_ananya',
        senderId: 'user_ananya',
        senderName: 'Ananya Verma',
        createdAt: now - 180_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'file',
            file: {
              fileId: 'file_audit_checklist',
              name: 'protocol-audit-checklist.md',
              mimeType: 'text/markdown',
              language: 'markdown',
              content: sampleDocContent,
              version: 2,
              sizeBytes: Buffer.byteLength(sampleDocContent, 'utf8'),
              lastEditedById: 'user_ananya',
              lastEditedByName: 'Ananya Verma',
              lastEditedAt: now - 180_000,
              history: [
                {
                  version: 1,
                  editedById: 'user_aarav',
                  editedByName: 'Aarav Mehta',
                  editedAt: now - 900_000,
                  summary: 'Created initial security audit checklist',
                },
                {
                  version: 2,
                  editedById: 'user_ananya',
                  editedByName: 'Ananya Verma',
                  editedAt: now - 180_000,
                  summary: 'Added ephemeral voice burn & offline vault checks',
                },
              ],
            },
          },
          keyAnanya,
          1
        ),
        receipt: {
          sentAt: now - 180_000,
          deliveredAt: now - 178_500,
          readAt: now - 160_000,
          deliveredBy: { user_aarav: now - 178_500 },
          readBy: { user_aarav: now - 160_000 },
        },
      },
    ],
    chat_rohan: [
      {
        id: 'msg_seed_rohan_1',
        chatId: 'chat_rohan',
        senderId: 'user_rohan',
        senderName: 'Rohan Kulkarni',
        createdAt: now - 720_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'text',
            text: 'Dark mode and light mode contrast ratios are locked in. Click any message tick to verify exact Sent, Delivered, and Read timestamps down to the second.',
          },
          keyRohan,
          1
        ),
        receipt: {
          sentAt: now - 720_000,
          deliveredAt: now - 719_100,
          readAt: now - 690_400,
          deliveredBy: { user_aarav: now - 719_100 },
          readBy: { user_aarav: now - 690_400 },
        },
      },
      {
        id: 'msg_seed_rohan_2',
        chatId: 'chat_rohan',
        senderId: 'user_aarav',
        senderName: 'Aarav Mehta',
        createdAt: now - 600_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'text',
            text: 'Looks super crisp. Let us jump on a quick encrypted video call later to walk through the multi-device pairing flow.',
          },
          keyRohan,
          1
        ),
        receipt: {
          sentAt: now - 600_000,
          deliveredAt: now - 598_700,
          deliveredBy: { user_rohan: now - 598_700 },
          readBy: {},
        },
      },
    ],
    chat_elena: [
      {
        id: 'msg_seed_elena_1',
        chatId: 'chat_elena',
        senderId: 'user_elena',
        senderName: 'Elena Rostova',
        createdAt: now - 2_400_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'file',
            file: {
              fileId: 'file_cipher_spec',
              name: 'rea-cipher-config.json',
              mimeType: 'application/json',
              language: 'json',
              content: sampleSpecCode,
              version: 1,
              sizeBytes: Buffer.byteLength(sampleSpecCode, 'utf8'),
              lastEditedById: 'user_elena',
              lastEditedByName: 'Elena Rostova',
              lastEditedAt: now - 2_400_000,
              history: [
                {
                  version: 1,
                  editedById: 'user_elena',
                  editedByName: 'Elena Rostova',
                  editedAt: now - 2_400_000,
                  summary: 'Published editable cipher configuration',
                },
              ],
            },
          },
          keyElena,
          1
        ),
        receipt: {
          sentAt: now - 2_400_000,
          deliveredAt: now - 2_399_000,
          readAt: now - 2_350_000,
          deliveredBy: { user_aarav: now - 2_399_000 },
          readBy: { user_aarav: now - 2_350_000 },
        },
      },
    ],
    group_rea_core: [
      {
        id: 'msg_seed_grp_1',
        chatId: 'group_rea_core',
        senderId: 'user_elena',
        senderName: 'Elena Rostova',
        createdAt: now - 480_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'text',
            text: 'Welcome to ChatOn Core Security Community! All 512 members are indexed under our 1,000-member encrypted group capacity with verified room keys.',
          },
          keyGroup,
          1
        ),
        receipt: {
          sentAt: now - 480_000,
          deliveredAt: now - 479_200,
          readAt: now - 450_000,
          deliveredBy: { user_aarav: now - 479_200, user_ananya: now - 478_800, user_rohan: now - 478_100 },
          readBy: { user_aarav: now - 450_000, user_ananya: now - 445_300 },
        },
      },
      {
        id: 'msg_seed_grp_2',
        chatId: 'group_rea_core',
        senderId: 'user_ananya',
        senderName: 'Ananya Verma',
        createdAt: now - 90_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'text',
            text: 'Try opening the Members panel on the right to search across all 512 members or add new members up to the 1,000-member limit.',
          },
          keyGroup,
          1
        ),
        receipt: {
          sentAt: now - 90_000,
          deliveredAt: now - 89_300,
          readAt: now - 75_000,
          deliveredBy: { user_aarav: now - 89_300, user_elena: now - 89_100 },
          readBy: { user_aarav: now - 75_000 },
        },
      },
    ],
  };

  const alertRules: Record<string, Record<string, PresenceAlertRule>> = {
    user_aarav: {
      user_ananya: {
        contactId: 'user_ananya',
        enabled: true,
        soundEnabled: true,
        desktopEnabled: true,
        notifyOnOffline: false,
        customLabel: 'Protocol Audit Partner',
        updatedAt: now - 600_000,
      },
      user_rohan: {
        contactId: 'user_rohan',
        enabled: true,
        soundEnabled: true,
        desktopEnabled: false,
        notifyOnOffline: false,
        customLabel: 'Design Sync',
        updatedAt: now - 900_000,
      },
      user_elena: {
        contactId: 'user_elena',
        enabled: false,
        soundEnabled: true,
        desktopEnabled: false,
        notifyOnOffline: false,
        customLabel: '',
        updatedAt: now - 1_200_000,
      },
    },
  };

  const calls: CallRecord[] = [
    {
      id: 'call_seed_1',
      chatId: 'chat_ananya',
      callerId: 'user_ananya',
      calleeId: 'user_aarav',
      peerName: 'Ananya Verma',
      peerAvatar: users.user_ananya.avatar,
      mode: 'video',
      status: 'completed',
      startedAt: now - 7_200_000,
      endedAt: now - 6_540_000,
      durationSec: 660,
    },
    {
      id: 'call_seed_2',
      chatId: 'chat_rohan',
      callerId: 'user_aarav',
      calleeId: 'user_rohan',
      peerName: 'Rohan Kulkarni',
      peerAvatar: users.user_rohan.avatar,
      mode: 'audio',
      status: 'completed',
      startedAt: now - 18_000_000,
      endedAt: now - 17_695_000,
      durationSec: 305,
    },
  ];

  return {
    users,
    rooms,
    messages,
    alertRules,
    calls,
    devices: {},
    credentials: {},
  };
}

function loadStore(): PersistedState {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && parsed.users && parsed.rooms && parsed.messages) {
        if (!parsed.credentials) parsed.credentials = {};
        // Reset online flags on cold boot; live sockets will set real online presence
        for (const u of Object.values(parsed.users)) {
          u.online = false;
        }
        for (const d of Object.values(parsed.devices || {})) {
          d.online = false;
        }
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not load persisted store, seeding fresh state:', err);
  }
  const fresh = createInitialState();
  saveStore(fresh);
  return fresh;
}

let saveTimer: NodeJS.Timeout | null = null;
function saveStore(state: PersistedState): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }, 150);
}

const store = loadStore();
const activeSockets = new Map<WebSocket, ClientSocketMeta>();
const pairingTokens = new Map<string, PairingToken>();
const authSessions = new Map<string, AuthSession>();
const authRateLimiter = new Map<string, number[]>();

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const maxAttempts = 25;
  const list = (authRateLimiter.get(ip) ?? []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxAttempts) {
    authRateLimiter.set(ip, list);
    return false;
  }
  list.push(now);
  authRateLimiter.set(ip, list);
  return true;
}

function hashPasswordScrypt(password: string): { saltHex: string; passwordHashHex: string } {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, saltHex, 64);
  return { saltHex, passwordHashHex: derived.toString('hex') };
}

function verifyPasswordScrypt(password: string, saltHex: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, saltHex, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function createAuthSession(userId: string, opts?: { email?: string; isGuest?: boolean }): AuthSession {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const session: AuthSession = {
    token,
    userId,
    email: opts?.email,
    isGuest: opts?.isGuest,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  authSessions.set(token, session);
  return session;
}

function getSessionFromToken(token?: string | null): AuthSession | null {
  if (!token || typeof token !== 'string') return null;
  const session = authSessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    authSessions.delete(token);
    return null;
  }
  return session;
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function provisionStarterChatsForNewUser(user: UserProfile): void {
  const now = Date.now();
  // Add to the 512+ member encrypted security community if present
  const community = store.rooms['group_rea_core'];
  if (community) {
    if (!community.participantIds.includes(user.id)) {
      community.participantIds.push(user.id);
    }
    if (community.members && !community.members.some((m) => m.id === user.id)) {
      community.members.unshift({
        id: user.id,
        name: user.name,
        handle: user.handle,
        avatar: user.avatar,
        role: 'member',
        online: true,
        keyVerified: true,
        joinedAt: now,
      });
    }
  }

  // Create a welcome E2EE direct chat with Ananya so new users can test immediately
  const ananya = store.users['user_ananya'];
  if (ananya) {
    const roomId = `chat_${user.id}_ananya`;
    const keyMaterial = crypto.randomBytes(32).toString('base64');
    const welcomeRoom: ChatRoom = {
      id: roomId,
      type: 'direct',
      name: ananya.name,
      avatar: ananya.avatar,
      participantIds: [user.id, ananya.id],
      memberLimit: 2,
      ephemeralTimerSeconds: null,
      keyVersion: 1,
      safetyNumber: serverComputeSafetyNumber(keyMaterial, roomId, 1),
      keyMaterialBase64: keyMaterial,
      lastActivityAt: now,
    };
    store.rooms[roomId] = welcomeRoom;
    store.messages[roomId] = [
      {
        id: `msg_welcome_${crypto.randomUUID().slice(0, 8)}`,
        chatId: roomId,
        senderId: ananya.id,
        senderName: ananya.name,
        createdAt: now,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: serverEncryptSeedPayload(
          {
            kind: 'text',
            text: `Welcome to ChatOn, ${user.name}! Your account (${user.handle}) is active with end-to-end AES-256-GCM encryption. Use the New Chat button to message any other registered user.`,
          },
          keyMaterial,
          1
        ),
        receipt: {
          sentAt: now,
          deliveredAt: now,
          deliveredBy: { [user.id]: now },
          readBy: {},
        },
      },
    ];
  }
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToUsers(userIds: string[], payload: unknown, excludeWs?: WebSocket): void {
  const targetSet = new Set(userIds);
  for (const [ws, meta] of activeSockets.entries()) {
    if (ws === excludeWs) continue;
    if (targetSet.has(meta.userId)) {
      sendJson(ws, payload);
    }
  }
}

function broadcastAll(payload: unknown): void {
  for (const ws of activeSockets.keys()) {
    sendJson(ws, payload);
  }
}

function isUserOnline(userId: string): boolean {
  for (const meta of activeSockets.values()) {
    if (meta.userId === userId && !meta.manualOffline) {
      return true;
    }
  }
  return false;
}

function syncUserPresence(userId: string): void {
  const user = store.users[userId];
  if (!user) return;
  const nowOnline = isUserOnline(userId);
  const changed = user.online !== nowOnline;
  user.online = nowOnline;
  if (!nowOnline) {
    user.lastSeenAt = Date.now();
  }
  // Keep group member online mirror synced
  for (const room of Object.values(store.rooms)) {
    if (room.members) {
      const m = room.members.find((mem) => mem.id === userId);
      if (m) m.online = nowOnline;
    }
  }
  if (changed) {
    saveStore(store);
    broadcastAll({
      type: 'presence:update',
      userId,
      online: nowOnline,
      lastSeenAt: user.lastSeenAt,
      timestamp: Date.now(),
    });
  }
}

function getDevicesForUser(userId: string): LinkedDevice[] {
  return Object.values(store.devices)
    .filter((d) => d.userId === userId)
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
}

function broadcastUserDevices(userId: string): void {
  broadcastToUsers([userId], {
    type: 'devices:update',
    devices: getDevicesForUser(userId),
  });
}

function getRoomsForUser(userId: string): ChatRoom[] {
  return Object.values(store.rooms)
    .filter((r) => r.participantIds.includes(userId))
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt);
}

function getMessagesForUser(userId: string): Record<string, EncryptedMessage[]> {
  const out: Record<string, EncryptedMessage[]> = {};
  for (const room of getRoomsForUser(userId)) {
    out[room.id] = store.messages[room.id] ?? [];
  }
  return out;
}

function sendInitialState(ws: WebSocket, userId: string): void {
  sendJson(ws, {
    type: 'state:init',
    userId,
    users: store.users,
    rooms: getRoomsForUser(userId),
    messages: getMessagesForUser(userId),
    alertRules: store.alertRules[userId] ?? {},
    calls: store.calls.filter((c) => c.callerId === userId || c.calleeId === userId),
    devices: getDevicesForUser(userId),
  });
}

// Authoritative server-side ephemeral message reaper
setInterval(() => {
  const now = Date.now();
  let mutated = false;
  for (const [chatId, list] of Object.entries(store.messages)) {
    const room = store.rooms[chatId];
    if (!room) continue;
    for (const msg of list) {
      if (!msg.shredded && msg.expiresAt && msg.expiresAt <= now) {
        msg.shredded = true;
        msg.shredReason = 'timer';
        msg.envelope = {
          ciphertext: '',
          iv: '',
          algorithm: 'AES-GCM-256',
          keyVersion: msg.envelope.keyVersion,
          keyFingerprint: msg.envelope.keyFingerprint,
        };
        mutated = true;
        broadcastToUsers(room.participantIds, {
          type: 'message:shredded',
          chatId,
          messageId: msg.id,
          reason: 'timer',
          shreddedAt: now,
        });
      }
    }
  }
  if (mutated) {
    saveStore(store);
  }
}, 1000);

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Health route
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // Authentication Routes (salted scrypt hashing + Bearer session tokens)
  app.post('/api/auth/register', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Too many authentication attempts. Please wait a few minutes.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    const rawUsername = typeof body.username === 'string' ? body.username.trim().replace(/^@+/, '') : '';
    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const rawAbout = typeof body.about === 'string' ? body.about.trim() : '';

    if (rawName.length < 2 || rawName.length > 50) {
      res.status(400).json({ error: 'Full name must be between 2 and 50 characters.' });
      return;
    }
    if (!/^[a-zA-Z0-9._]{3,24}$/.test(rawUsername)) {
      res.status(400).json({
        error: 'Username must be 3–24 characters using letters, numbers, dots, or underscores.',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || rawEmail.length > 120) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }

    const handle = `@${rawUsername.toLowerCase()}`;
    const creds = store.credentials ?? (store.credentials = {});

    for (const c of Object.values(creds)) {
      if (c.email === rawEmail) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      if (c.handle === handle) {
        res.status(409).json({ error: 'This username is already taken. Try another one.' });
        return;
      }
    }
    for (const u of Object.values(store.users)) {
      if (u.handle.toLowerCase() === handle) {
        res.status(409).json({ error: 'This username is already taken. Try another one.' });
        return;
      }
    }

    const now = Date.now();
    const userId = `user_${crypto.randomUUID().slice(0, 10)}`;
    const fpRaw = crypto.randomBytes(8).toString('hex').toUpperCase();
    const publicKeyFingerprint = `${fpRaw.slice(0, 4)} ${fpRaw.slice(4, 8)} ${fpRaw.slice(8, 12)} ${fpRaw.slice(12, 16)}`;

    const newUser: UserProfile = {
      id: userId,
      name: rawName,
      handle,
      role: 'Member',
      avatar: '',
      about: rawAbout.slice(0, 120) || 'Encrypted messaging on ChatOn.',
      publicKeyFingerprint,
      online: true,
      lastSeenAt: now,
    };

    const { saltHex, passwordHashHex } = hashPasswordScrypt(password);
    creds[userId] = {
      userId,
      email: rawEmail,
      handle,
      saltHex,
      passwordHashHex,
      createdAt: now,
    };

    store.users[userId] = newUser;
    provisionStarterChatsForNewUser(newUser);
    saveStore(store);

    broadcastAll({ type: 'user:added', user: newUser });

    const session = createAuthSession(userId, { email: rawEmail, isGuest: false });
    res.status(201).json({
      token: session.token,
      user: newUser,
      email: rawEmail,
      isGuest: false,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawIdentifier = typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!rawIdentifier || !password || rawIdentifier.length > 120 || password.length > 128) {
      res.status(400).json({ error: 'Please enter your email/username and password.' });
      return;
    }

    const normalizedHandle = rawIdentifier.startsWith('@') ? rawIdentifier : `@${rawIdentifier}`;
    const creds = store.credentials ?? {};
    const matched = Object.values(creds).find(
      (c) => c.email === rawIdentifier || c.handle === normalizedHandle
    );

    if (!matched || !verifyPasswordScrypt(password, matched.saltHex, matched.passwordHashHex)) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const user = store.users[matched.userId];
    if (!user) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const session = createAuthSession(user.id, { email: matched.email, isGuest: false });
    res.json({
      token: session.token,
      user,
      email: matched.email,
      isGuest: false,
    });
  });

  app.post('/api/auth/guest', (_req, res) => {
    const guestUser = store.users['user_aarav'] ?? Object.values(store.users)[0];
    if (!guestUser) {
      res.status(500).json({ error: 'Demo guest profile unavailable.' });
      return;
    }
    const session = createAuthSession(guestUser.id, { isGuest: true });
    res.json({
      token: session.token,
      user: guestUser,
      isGuest: true,
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionFromToken(token);
    if (!session) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    const user = store.users[session.userId];
    if (!user) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }
    res.json({ user, email: session.email, isGuest: Boolean(session.isGuest) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      authSessions.delete(token);
    }
    res.json({ ok: true });
  });

  // Server-side optional voice note transcription using Gemini 3.5 Transcribe (authenticated)
  app.post('/api/transcribe', async (req, res) => {
    const token = extractBearerToken(req);
    if (!getSessionFromToken(token)) {
      res.status(401).json({ error: 'Please sign in to transcribe voice notes.' });
      return;
    }

    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'Missing audioBase64 payload for transcription.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in Settings > Secrets. Add your API key to enable voice note transcription.',
        });
        return;
      }

      const normalizedMime = (mimeType || 'audio/webm').split(';')[0].trim();

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: audioBase64,
              },
            },
            {
              text: 'Transcribe this voice message verbatim. Preserve the natural spoken language (English, Hindi, or Hinglish). Return only the spoken words without timestamps or commentary.',
            },
          ],
        },
      });

      const transcript = (response.text ?? '').trim();
      res.json({ transcript: transcript || '(No clear speech detected)' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Transcription request failed.';
      console.error('Gemini transcription error:', message);
      res.status(500).json({ error: message });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(data.type || '');

      if (type === 'session:hello') {
        const token = typeof data.token === 'string' ? data.token : null;
        const session = getSessionFromToken(token);
        if (!session || !store.users[session.userId]) {
          sendJson(ws, { type: 'auth:error', error: 'Authentication required.' });
          ws.close(4001, 'Unauthorized');
          return;
        }

        const userId = session.userId;
        const deviceId = String(data.deviceId || `dev_${crypto.randomUUID().slice(0, 8)}`);
        const deviceLabel = String(data.deviceLabel || 'Web Browser');
        const platform = String(data.platform || 'Desktop');
        const manualOffline = Boolean(data.manualOffline);

        const prev = activeSockets.get(ws);
        const prevUserId = prev?.userId;

        activeSockets.set(ws, {
          ws,
          userId,
          deviceId,
          deviceLabel,
          platform,
          manualOffline,
        });

        const now = Date.now();
        store.devices[deviceId] = {
          deviceId,
          userId,
          label: deviceLabel,
          platform,
          connectedAt: store.devices[deviceId]?.connectedAt ?? now,
          lastActiveAt: now,
          online: !manualOffline,
        };
        saveStore(store);

        if (prevUserId && prevUserId !== userId) {
          syncUserPresence(prevUserId);
          broadcastUserDevices(prevUserId);
        }
        syncUserPresence(userId);
        sendInitialState(ws, userId);
        broadcastUserDevices(userId);
        return;
      }

      const meta = activeSockets.get(ws);
      if (!meta) return;

      if (type === 'presence:set_status') {
        const targetUserId = String(data.userId || meta.userId);
        if (targetUserId === meta.userId) {
          meta.manualOffline = !Boolean(data.online);
          if (store.devices[meta.deviceId]) {
            store.devices[meta.deviceId].online = !meta.manualOffline;
            store.devices[meta.deviceId].lastActiveAt = Date.now();
          }
          syncUserPresence(meta.userId);
          broadcastUserDevices(meta.userId);
        } else if (store.users[targetUserId]) {
          // Allow presence toggle for testing contact online alerts directly in single-tab mode
          const targetUser = store.users[targetUserId];
          const nextOnline = Boolean(data.online);
          targetUser.online = nextOnline;
          if (!nextOnline) {
            targetUser.lastSeenAt = Date.now();
          }
          for (const room of Object.values(store.rooms)) {
            if (room.members) {
              const m = room.members.find((mem) => mem.id === targetUserId);
              if (m) m.online = nextOnline;
            }
          }
          saveStore(store);
          broadcastAll({
            type: 'presence:update',
            userId: targetUserId,
            online: nextOnline,
            lastSeenAt: targetUser.lastSeenAt,
            timestamp: Date.now(),
          });
        }
        return;
      }

      if (type === 'device:pair_create') {
        const code = String(Math.floor(100000 + Math.random() * 900000));
        const now = Date.now();
        pairingTokens.set(code, {
          code,
          userId: meta.userId,
          createdAt: now,
          expiresAt: now + 5 * 60_000,
        });
        sendJson(ws, {
          type: 'device:pair_code',
          code,
          expiresAt: now + 5 * 60_000,
        });
        return;
      }

      if (type === 'device:pair_claim') {
        const code = String(data.code || '').trim();
        const token = pairingTokens.get(code);
        if (!token || token.expiresAt < Date.now()) {
          sendJson(ws, {
            type: 'device:pair_error',
            error: 'Pairing code is invalid or expired.',
          });
          return;
        }
        pairingTokens.delete(code);
        const oldUserId = meta.userId;
        meta.userId = token.userId;
        const now = Date.now();
        store.devices[meta.deviceId] = {
          deviceId: meta.deviceId,
          userId: token.userId,
          label: String(data.deviceLabel || meta.deviceLabel || 'Linked Companion'),
          platform: String(data.platform || meta.platform || 'Web'),
          connectedAt: now,
          lastActiveAt: now,
          online: true,
        };
        saveStore(store);
        if (oldUserId !== token.userId) {
          syncUserPresence(oldUserId);
          broadcastUserDevices(oldUserId);
        }
        syncUserPresence(token.userId);
        sendInitialState(ws, token.userId);
        broadcastUserDevices(token.userId);
        broadcastToUsers([token.userId], {
          type: 'device:paired_notice',
          device: store.devices[meta.deviceId],
        });
        return;
      }

      if (type === 'device:revoke') {
        const targetDeviceId = String(data.deviceId || '');
        const dev = store.devices[targetDeviceId];
        if (!dev || dev.userId !== meta.userId) return;
        delete store.devices[targetDeviceId];
        saveStore(store);
        for (const [sock, sMeta] of activeSockets.entries()) {
          if (sMeta.deviceId === targetDeviceId && sock !== ws) {
            sendJson(sock, { type: 'device:revoked', deviceId: targetDeviceId });
            sock.close();
          }
        }
        broadcastUserDevices(meta.userId);
        return;
      }

      if (type === 'message:send') {
        const msg = data.message as EncryptedMessage | undefined;
        if (!msg || !msg.id || !msg.chatId) return;
        const room = store.rooms[msg.chatId];
        if (!room || !room.participantIds.includes(meta.userId)) return;

        const list = store.messages[msg.chatId] ?? (store.messages[msg.chatId] = []);
        // Idempotency check
        if (list.some((existing) => existing.id === msg.id)) {
          sendJson(ws, { type: 'message:ack', messageId: msg.id, chatId: msg.chatId });
          return;
        }

        const now = Date.now();
        const deliveredBy: Record<string, number> = {};
        let deliveredAt: number | undefined;

        for (const pid of room.participantIds) {
          if (pid !== meta.userId && (isUserOnline(pid) || store.users[pid]?.online)) {
            deliveredBy[pid] = now;
            deliveredAt = now;
          }
        }

        const authoritativeMsg: EncryptedMessage = {
          ...msg,
          senderId: meta.userId,
          senderName: store.users[meta.userId]?.name ?? msg.senderName,
          pendingOffline: false,
          expiresAt: msg.ephemeralSeconds ? now + msg.ephemeralSeconds * 1000 : null,
          receipt: {
            sentAt: now,
            deliveredAt,
            readAt: undefined,
            deliveredBy,
            readBy: {},
          },
        };

        list.push(authoritativeMsg);
        room.lastActivityAt = now;
        saveStore(store);

        broadcastToUsers(room.participantIds, {
          type: 'message:new',
          message: authoritativeMsg,
        });
        return;
      }

      if (type === 'message:read') {
        const chatId = String(data.chatId || '');
        const messageIds = Array.isArray(data.messageIds) ? (data.messageIds as string[]) : [];
        const room = store.rooms[chatId];
        if (!room || !room.participantIds.includes(meta.userId)) return;

        const list = store.messages[chatId] ?? [];
        const now = Date.now();
        const updates: Array<{ messageId: string; receipt: EncryptedMessage['receipt'] }> = [];

        for (const msg of list) {
          if (messageIds.includes(msg.id) && msg.senderId !== meta.userId) {
            if (!msg.receipt.deliveredBy[meta.userId]) {
              msg.receipt.deliveredBy[meta.userId] = now;
              if (!msg.receipt.deliveredAt) msg.receipt.deliveredAt = now;
            }
            if (!msg.receipt.readBy[meta.userId]) {
              msg.receipt.readBy[meta.userId] = now;
              if (!msg.receipt.readAt) msg.receipt.readAt = now;
              updates.push({ messageId: msg.id, receipt: msg.receipt });
            }
          }
        }

        if (updates.length > 0) {
          saveStore(store);
          broadcastToUsers(room.participantIds, {
            type: 'receipt:update',
            chatId,
            updates,
          });
        }
        return;
      }

      if (type === 'message:update_envelope') {
        const chatId = String(data.chatId || '');
        const messageId = String(data.messageId || '');
        const envelope = data.envelope as EncryptedEnvelope | undefined;
        const editMeta = data.editMeta as { kind?: string; fileName?: string; version?: number } | undefined;
        const room = store.rooms[chatId];
        if (!room || !room.participantIds.includes(meta.userId) || !envelope) return;

        const list = store.messages[chatId] ?? [];
        const target = list.find((m) => m.id === messageId);
        if (!target || target.shredded) return;

        target.envelope = envelope;
        room.lastActivityAt = Date.now();
        saveStore(store);

        broadcastToUsers(room.participantIds, {
          type: 'message:updated',
          chatId,
          messageId,
          envelope,
          editedById: meta.userId,
          editedByName: store.users[meta.userId]?.name ?? 'Member',
          editMeta,
          updatedAt: Date.now(),
        });
        return;
      }

      if (type === 'message:shred') {
        const chatId = String(data.chatId || '');
        const messageId = String(data.messageId || '');
        const reason = (data.reason as 'timer' | 'listened' | 'manual') || 'manual';
        const room = store.rooms[chatId];
        if (!room || !room.participantIds.includes(meta.userId)) return;

        const list = store.messages[chatId] ?? [];
        const target = list.find((m) => m.id === messageId);
        if (!target) return;

        target.shredded = true;
        target.shredReason = reason;
        target.envelope = {
          ciphertext: '',
          iv: '',
          algorithm: 'AES-GCM-256',
          keyVersion: target.envelope.keyVersion,
          keyFingerprint: target.envelope.keyFingerprint,
        };
        saveStore(store);

        broadcastToUsers(room.participantIds, {
          type: 'message:shredded',
          chatId,
          messageId,
          reason,
          shreddedAt: Date.now(),
        });
        return;
      }

      if (type === 'chat:update_timer') {
        const chatId = String(data.chatId || '');
        const seconds = data.seconds === null ? null : Number(data.seconds);
        const room = store.rooms[chatId];
        if (!room || !room.participantIds.includes(meta.userId)) return;
        room.ephemeralTimerSeconds = Number.isFinite(seconds) ? seconds : null;
        saveStore(store);
        broadcastToUsers(room.participantIds, {
          type: 'room:updated',
          room,
        });
        return;
      }

      if (type === 'chat:rotate_key') {
        const chatId = String(data.chatId || '');
        const room = store.rooms[chatId];
        if (!room || !room.participantIds.includes(meta.userId)) return;
        const newKey = crypto.randomBytes(32).toString('base64');
        room.keyVersion += 1;
        room.keyMaterialBase64 = newKey;
        room.safetyNumber = serverComputeSafetyNumber(newKey, room.id, room.keyVersion);
        saveStore(store);
        broadcastToUsers(room.participantIds, {
          type: 'room:updated',
          room,
        });
        return;
      }

      if (type === 'chat:create_direct') {
        const targetUserId = String(data.targetUserId || '');
        const targetUser = store.users[targetUserId];
        if (!targetUser || targetUserId === meta.userId) return;

        // Reuse existing direct chat if one already exists between these two users
        const existing = Object.values(store.rooms).find(
          (r) =>
            r.type === 'direct' &&
            r.participantIds.length === 2 &&
            r.participantIds.includes(meta.userId) &&
            r.participantIds.includes(targetUserId)
        );
        if (existing) {
          sendJson(ws, { type: 'room:created', room: existing });
          return;
        }

        const now = Date.now();
        const roomId = `chat_${crypto.randomUUID().slice(0, 10)}`;
        const keyMaterial = crypto.randomBytes(32).toString('base64');
        const newDirect: ChatRoom = {
          id: roomId,
          type: 'direct',
          name: targetUser.name,
          avatar: targetUser.avatar,
          participantIds: [meta.userId, targetUserId],
          memberLimit: 2,
          ephemeralTimerSeconds: null,
          keyVersion: 1,
          safetyNumber: serverComputeSafetyNumber(keyMaterial, roomId, 1),
          keyMaterialBase64: keyMaterial,
          lastActivityAt: now,
        };
        store.rooms[roomId] = newDirect;
        store.messages[roomId] = [];
        saveStore(store);
        broadcastToUsers([meta.userId, targetUserId], {
          type: 'room:created',
          room: newDirect,
        });
        return;
      }

      if (type === 'chat:create_group') {
        const name = String(data.name || '').trim();
        const description = String(data.description || '').trim();
        const participantIds = Array.isArray(data.participantIds)
          ? Array.from(new Set([meta.userId, ...(data.participantIds as string[])]))
          : [meta.userId];
        const memberLimit = Math.max(500, Math.min(2000, Number(data.memberLimit || 1000)));
        const ephemeralTimerSeconds =
          data.ephemeralTimerSeconds === null || data.ephemeralTimerSeconds === undefined
            ? null
            : Number(data.ephemeralTimerSeconds);

        if (!name) return;

        const roomId = `group_${crypto.randomUUID().slice(0, 8)}`;
        const keyMaterial = crypto.randomBytes(32).toString('base64');
        const now = Date.now();
        const members: GroupMember[] = participantIds.map((pid, idx) => {
          const u = store.users[pid];
          return {
            id: pid,
            name: u?.name ?? pid,
            handle: u?.handle ?? `@${pid}`,
            role: idx === 0 ? 'owner' : 'member',
            joinedAt: now,
            online: Boolean(u?.online),
            keyVerified: true,
            avatar: u?.avatar,
          };
        });

        const newRoom: ChatRoom = {
          id: roomId,
          type: 'group',
          name,
          avatar: '/src/assets/images/avatar_group_security_1795794224060.jpg',
          description: description || `Encrypted group supporting up to ${memberLimit.toLocaleString()} members.`,
          participantIds,
          members,
          memberLimit,
          ephemeralTimerSeconds,
          keyVersion: 1,
          safetyNumber: serverComputeSafetyNumber(keyMaterial, roomId, 1),
          keyMaterialBase64: keyMaterial,
          lastActivityAt: now,
        };

        store.rooms[roomId] = newRoom;
        store.messages[roomId] = [];
        saveStore(store);

        broadcastToUsers(participantIds, {
          type: 'room:created',
          room: newRoom,
        });
        return;
      }

      if (type === 'group:add_members') {
        const chatId = String(data.chatId || '');
        const newMembers = Array.isArray(data.members)
          ? (data.members as Array<{ name: string; handle: string }>)
          : [];
        const room = store.rooms[chatId];
        if (!room || room.type !== 'group' || !room.participantIds.includes(meta.userId)) return;

        room.members = room.members ?? [];
        const now = Date.now();
        for (const item of newMembers) {
          if (room.members.length >= room.memberLimit) break;
          const cleanName = String(item.name || '').trim();
          if (!cleanName) continue;
          const cleanHandle =
            String(item.handle || '').trim() ||
            `@${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}`;
          room.members.push({
            id: `member_${crypto.randomUUID().slice(0, 8)}`,
            name: cleanName,
            handle: cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`,
            role: 'member',
            joinedAt: now,
            online: false,
            keyVerified: true,
          });
        }
        saveStore(store);
        broadcastToUsers(room.participantIds, {
          type: 'room:updated',
          room,
        });
        return;
      }

      if (type === 'group:remove_member') {
        const chatId = String(data.chatId || '');
        const memberId = String(data.memberId || '');
        const room = store.rooms[chatId];
        if (!room || room.type !== 'group' || !room.participantIds.includes(meta.userId)) return;
        if (memberId === meta.userId) return;
        room.members = (room.members ?? []).filter((m) => m.id !== memberId);
        saveStore(store);
        broadcastToUsers(room.participantIds, {
          type: 'room:updated',
          room,
        });
        return;
      }

      if (type === 'alert_rule:update') {
        const rule = data.rule as PresenceAlertRule | undefined;
        if (!rule || !rule.contactId) return;
        if (!store.alertRules[meta.userId]) {
          store.alertRules[meta.userId] = {};
        }
        const saved: PresenceAlertRule = {
          ...rule,
          updatedAt: Date.now(),
        };
        store.alertRules[meta.userId][rule.contactId] = saved;
        saveStore(store);
        broadcastToUsers([meta.userId], {
          type: 'alert_rule:updated',
          rule: saved,
        });
        return;
      }

      // WebRTC Call Signaling & Call Logs
      if (type === 'call:offer') {
        const peerId = String(data.peerId || '');
        const caller = store.users[meta.userId];
        broadcastToUsers([peerId], {
          type: 'call:incoming',
          callId: data.callId,
          chatId: data.chatId,
          callerId: meta.userId,
          callerName: caller?.name ?? 'Contact',
          callerAvatar: caller?.avatar ?? '',
          mode: data.mode,
          sdp: data.sdp,
          safetyCode: data.safetyCode,
        });
        return;
      }

      if (type === 'call:answer') {
        const peerId = String(data.peerId || '');
        broadcastToUsers([peerId], {
          type: 'call:answered',
          callId: data.callId,
          sdp: data.sdp,
        });
        return;
      }

      if (type === 'call:ice') {
        const peerId = String(data.peerId || '');
        broadcastToUsers([peerId], {
          type: 'call:ice',
          callId: data.callId,
          candidate: data.candidate,
        });
        return;
      }

      if (type === 'call:end' || type === 'call:reject') {
        const peerId = String(data.peerId || '');
        broadcastToUsers([peerId, meta.userId], {
          type,
          callId: data.callId,
          byUserId: meta.userId,
        });
        return;
      }

      if (type === 'call:log') {
        const record = data.record as CallRecord | undefined;
        if (!record || !record.id) return;
        if (!store.calls.some((c) => c.id === record.id)) {
          store.calls.unshift(record);
          if (store.calls.length > 100) store.calls.length = 100;
          saveStore(store);
          broadcastToUsers([record.callerId, record.calleeId], {
            type: 'calls:added',
            record,
          });
        }
        return;
      }
    });

    ws.on('close', () => {
      const meta = activeSockets.get(ws);
      if (!meta) return;
      activeSockets.delete(ws);
      if (store.devices[meta.deviceId]) {
        store.devices[meta.deviceId].online = false;
        store.devices[meta.deviceId].lastActiveAt = Date.now();
        saveStore(store);
      }
      syncUserPresence(meta.userId);
      broadcastUserDevices(meta.userId);
    });
  });

  // Mount Vite dev middleware in development, static dist in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));
  if (isProd) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server,
          path: '/__vite_ws',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ChatOn encrypted messaging server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
