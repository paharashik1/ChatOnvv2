import { computeSafetyNumber, encryptPayload, generateRandomKeyMaterial } from './crypto';
import type {
  CallRecord,
  ChatRoom,
  EncryptedMessage,
  GroupMember,
  LinkedDevice,
  PresenceAlertRule,
  UserProfile,
} from '../types';

function createSilentWavDataUrl(durationSec = 3): string {
  const sampleRate = 8000;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.sin((Math.PI * i) / numSamples);
    const val = Math.round(Math.sin(2 * Math.PI * 320 * t) * 4200 * env);
    view.setInt16(44 + i * 2, val, true);
  }

  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

function generate512Members(coreUsers: UserProfile[]): GroupMember[] {
  const firstNames = [
    'Aarav', 'Ananya', 'Rohan', 'Elena', 'Kabir', 'Meera', 'Vikram', 'Zoya',
    'Ishaan', 'Priya', 'Dev', 'Nisha', 'Arjun', 'Sara', 'Nikhil', 'Tara',
    'Siddharth', 'Riya', 'Karan', 'Maya', 'Aditya', 'Kavya', 'Liam', 'Noah',
    'Aria', 'Chloe', 'Lucas', 'Hana', 'Omar', 'Lina', 'Mateo', 'Sofia',
  ];
  const lastNames = [
    'Patel', 'Sharma', 'Mehta', 'Vance', 'Kapoor', 'Nair', 'Rao', 'Verma',
    'Iyer', 'Gupta', 'Sen', 'Das', 'Malhotra', 'Bhat', 'Khan', 'Singh',
  ];

  const list: GroupMember[] = coreUsers.map((u, idx) => ({
    id: u.id,
    name: u.name,
    handle: u.handle,
    avatar: u.avatar,
    role: idx === 0 ? 'owner' : idx === 1 ? 'admin' : 'member',
    online: u.online,
    keyVerified: true,
    joinedAt: Date.now() - (idx + 1) * 86_400_000,
  }));

  for (let i = list.length; i < 512; i++) {
    const fn = firstNames[i % firstNames.length];
    const ln = lastNames[Math.floor(i / firstNames.length) % lastNames.length];
    const num = i + 1;
    list.push({
      id: `mem_${num}`,
      name: `${fn} ${ln}`,
      handle: `@${fn.toLowerCase()}.${ln.toLowerCase()}${num}`,
      role: i < 12 ? 'admin' : 'member',
      online: i % 5 === 0,
      keyVerified: i % 3 !== 0,
      joinedAt: Date.now() - (i + 2) * 3_600_000,
    });
  }
  return list;
}

export interface LocalBootstrapState {
  users: Record<string, UserProfile>;
  rooms: ChatRoom[];
  messages: Record<string, EncryptedMessage[]>;
  alertRules: Record<string, PresenceAlertRule>;
  devices: LinkedDevice[];
  calls: CallRecord[];
}

export async function buildLocalFallbackState(
  currentUserId: string,
  deviceId: string,
  deviceLabel: string
): Promise<LocalBootstrapState> {
  const now = Date.now();
  const users: Record<string, UserProfile> = {
    user_aarav: {
      id: 'user_aarav',
      name: 'Aarav Patel',
      handle: '@aarav.sec',
      avatar: './src/assets/images/avatar_user_me_1795794220562.jpg',
      role: 'Security Architect',
      about: 'Local-first privacy & zero-knowledge cryptography.',
      publicKeyFingerprint: '4F8A 92C1 D73E 610B',
      online: true,
      lastSeenAt: now,
    },
    user_ananya: {
      id: 'user_ananya',
      name: 'Ananya Sharma',
      handle: '@ananya.dev',
      avatar: './src/assets/images/avatar_contact_ananya_1795794223854.jpg',
      role: 'Protocol Engineer',
      about: 'Building encrypted voice & ephemeral sync.',
      publicKeyFingerprint: '7A3D 19F0 84B2 E51C',
      online: true,
      lastSeenAt: now - 45_000,
    },
    user_rohan: {
      id: 'user_rohan',
      name: 'Rohan Mehta',
      handle: '@rohan.ops',
      avatar: './src/assets/images/avatar_contact_rohan_1795794219984.jpg',
      role: 'Systems Lead',
      about: 'On-call · Ping for urgent alerts.',
      publicKeyFingerprint: '9C2E 54A8 11F7 3D60',
      online: false,
      lastSeenAt: now - 1_200_000,
    },
    user_elena: {
      id: 'user_elena',
      name: 'Elena Vance',
      handle: '@elena.crypto',
      avatar: './src/assets/images/avatar_contact_elena_1795794222293.jpg',
      role: 'Applied Cryptographer',
      about: 'AES-GCM, WebRTC DTLS-SRTP, forward secrecy.',
      publicKeyFingerprint: '2B6F 80D4 C31A 9E42',
      online: true,
      lastSeenAt: now - 120_000,
    },
  };

  const keyAnanya = generateRandomKeyMaterial();
  const keyRohan = generateRandomKeyMaterial();
  const keyElena = generateRandomKeyMaterial();
  const keyGroup = generateRandomKeyMaterial();

  const [sAnanya, sRohan, sElena, sGroup] = await Promise.all([
    computeSafetyNumber(keyAnanya, 'chat_ananya', 1),
    computeSafetyNumber(keyRohan, 'chat_rohan', 1),
    computeSafetyNumber(keyElena, 'chat_elena', 1),
    computeSafetyNumber(keyGroup, 'group_rea_core', 1),
  ]);

  const rooms: ChatRoom[] = [
    {
      id: 'chat_ananya',
      type: 'direct',
      name: 'Ananya Sharma',
      avatar: users.user_ananya.avatar,
      participantIds: ['user_aarav', 'user_ananya'],
      memberLimit: 2,
      ephemeralTimerSeconds: null,
      keyVersion: 1,
      safetyNumber: sAnanya,
      keyMaterialBase64: keyAnanya,
      lastActivityAt: now - 40_000,
    },
    {
      id: 'group_rea_core',
      type: 'group',
      name: 'ChatOn Core Security Community',
      avatar: './src/assets/images/avatar_group_security_1795794224060.jpg',
      description:
        'Large-scale E2EE research group supporting up to 1,000 members with verified room keys.',
      participantIds: ['user_aarav', 'user_ananya', 'user_rohan', 'user_elena'],
      members: generate512Members(Object.values(users)),
      memberLimit: 1000,
      ephemeralTimerSeconds: null,
      keyVersion: 1,
      safetyNumber: sGroup,
      keyMaterialBase64: keyGroup,
      lastActivityAt: now - 90_000,
    },
    {
      id: 'chat_rohan',
      type: 'direct',
      name: 'Rohan Mehta',
      avatar: users.user_rohan.avatar,
      participantIds: ['user_aarav', 'user_rohan'],
      memberLimit: 2,
      ephemeralTimerSeconds: 60,
      keyVersion: 1,
      safetyNumber: sRohan,
      keyMaterialBase64: keyRohan,
      lastActivityAt: now - 480_000,
    },
    {
      id: 'chat_elena',
      type: 'direct',
      name: 'Elena Vance',
      avatar: users.user_elena.avatar,
      participantIds: ['user_aarav', 'user_elena'],
      memberLimit: 2,
      ephemeralTimerSeconds: null,
      keyVersion: 1,
      safetyNumber: sElena,
      keyMaterialBase64: keyElena,
      lastActivityAt: now - 1_800_000,
    },
  ];

  const sampleDocContent = `# ChatOn Protocol Audit Checklist

## 1. End-to-End Encryption
- Cipher suite: AES-256-GCM with unique 96-bit IV per message
- Safety numbers: 60-digit SHA-256 fingerprint verified locally

## 2. Ephemeral Lifecycle
- Automated disappearing message timers
- Burn-after-listening encrypted voice notes
- Offline IndexedDB encrypted vault`;

  const voiceDataUrl = createSilentWavDataUrl(3);

  const m1Payload = {
    kind: 'text' as const,
    text: 'Welcome to ChatOn! Every message, voice note, and shared document is encrypted locally in your browser with AES-256-GCM.',
  };
  const m2Payload = {
    kind: 'text' as const,
    text: 'Tap any message timestamp or blue double-tick to inspect exact Sent, Delivered, and Seen times in Message Info.',
  };
  const m3Payload = {
    kind: 'file' as const,
    file: {
      fileId: 'file_local_audit',
      name: 'ChatOn-Audit-Checklist.md',
      mimeType: 'text/markdown',
      language: 'markdown',
      content: sampleDocContent,
      version: 2,
      sizeBytes: new TextEncoder().encode(sampleDocContent).length,
      lastEditedById: 'user_ananya',
      lastEditedByName: 'Ananya Sharma',
      lastEditedAt: now - 180_000,
      history: [
        {
          version: 1,
          editedById: 'user_aarav',
          editedByName: 'Aarav Patel',
          editedAt: now - 600_000,
          summary: 'Shared initial editable checklist',
        },
        {
          version: 2,
          editedById: 'user_ananya',
          editedByName: 'Ananya Sharma',
          editedAt: now - 180_000,
          summary: 'Updated ephemeral lifecycle milestones',
        },
      ],
    },
  };
  const m4Payload = {
    kind: 'voice' as const,
    voice: {
      audioDataUrl: voiceDataUrl,
      mimeType: 'audio/wav',
      durationSec: 3,
      waveform: [22, 48, 72, 90, 64, 38, 82, 95, 58, 44, 76, 60, 32, 50, 74, 42, 28, 18],
      burnAfterListening: true,
      keepTranscriptAfterBurn: false,
      listenedBy: {},
      transcriptStatus: 'idle' as const,
    },
  };
  const g1Payload = {
    kind: 'text' as const,
    text: 'Welcome to ChatOn Core Security Community! All 512 members are indexed under our 1,000-member encrypted group capacity.',
  };
  const r1Payload = {
    kind: 'text' as const,
    text: 'Disappearing timer is enabled on this chat (1m). Test sending an ephemeral message or toggle Online Presence Alerts for Rohan in the Alerts tab.',
  };
  const e1Payload = {
    kind: 'text' as const,
    text: 'You can inspect our 60-digit safety number and rotate room keys anytime from the Shield icon in the chat header.',
  };

  const [env1, env2, env3, env4, envG1, envR1, envE1] = await Promise.all([
    encryptPayload(m1Payload, keyAnanya, 1),
    encryptPayload(m2Payload, keyAnanya, 1),
    encryptPayload(m3Payload, keyAnanya, 1),
    encryptPayload(m4Payload, keyAnanya, 1),
    encryptPayload(g1Payload, keyGroup, 1),
    encryptPayload(r1Payload, keyRohan, 1),
    encryptPayload(e1Payload, keyElena, 1),
  ]);

  const messages: Record<string, EncryptedMessage[]> = {
    chat_ananya: [
      {
        id: 'local_msg_1',
        chatId: 'chat_ananya',
        senderId: 'user_ananya',
        senderName: 'Ananya Sharma',
        createdAt: now - 420_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: env1,
        decrypted: m1Payload,
        receipt: {
          sentAt: now - 420_000,
          deliveredAt: now - 418_000,
          readAt: now - 390_000,
          deliveredBy: { user_aarav: now - 418_000 },
          readBy: { user_aarav: now - 390_000 },
        },
      },
      {
        id: 'local_msg_2',
        chatId: 'chat_ananya',
        senderId: 'user_aarav',
        senderName: 'Aarav Patel',
        createdAt: now - 300_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: env2,
        decrypted: m2Payload,
        receipt: {
          sentAt: now - 300_000,
          deliveredAt: now - 298_000,
          readAt: now - 260_000,
          deliveredBy: { user_ananya: now - 298_000 },
          readBy: { user_ananya: now - 260_000 },
        },
      },
      {
        id: 'local_msg_3',
        chatId: 'chat_ananya',
        senderId: 'user_ananya',
        senderName: 'Ananya Sharma',
        createdAt: now - 180_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: env3,
        decrypted: m3Payload,
        receipt: {
          sentAt: now - 180_000,
          deliveredAt: now - 178_000,
          readAt: now - 120_000,
          deliveredBy: { user_aarav: now - 178_000 },
          readBy: { user_aarav: now - 120_000 },
        },
      },
      {
        id: 'local_msg_4',
        chatId: 'chat_ananya',
        senderId: 'user_ananya',
        senderName: 'Ananya Sharma',
        createdAt: now - 45_000,
        ephemeralSeconds: null,
        expiresAt: null,
        burnAfterListening: true,
        envelope: env4,
        decrypted: m4Payload,
        receipt: {
          sentAt: now - 45_000,
          deliveredAt: now - 44_000,
          readAt: now - 30_000,
          deliveredBy: { user_aarav: now - 44_000 },
          readBy: { user_aarav: now - 30_000 },
        },
      },
    ],
    group_rea_core: [
      {
        id: 'local_grp_1',
        chatId: 'group_rea_core',
        senderId: 'user_elena',
        senderName: 'Elena Vance',
        createdAt: now - 90_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: envG1,
        decrypted: g1Payload,
        receipt: {
          sentAt: now - 90_000,
          deliveredAt: now - 88_000,
          readAt: now - 60_000,
          deliveredBy: { user_aarav: now - 88_000, user_ananya: now - 85_000 },
          readBy: { user_aarav: now - 60_000, user_ananya: now - 58_000 },
        },
      },
    ],
    chat_rohan: [
      {
        id: 'local_rohan_1',
        chatId: 'chat_rohan',
        senderId: 'user_rohan',
        senderName: 'Rohan Mehta',
        createdAt: now - 480_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: envR1,
        decrypted: r1Payload,
        receipt: {
          sentAt: now - 480_000,
          deliveredAt: now - 479_000,
          readAt: now - 450_000,
          deliveredBy: { user_aarav: now - 479_000 },
          readBy: { user_aarav: now - 450_000 },
        },
      },
    ],
    chat_elena: [
      {
        id: 'local_elena_1',
        chatId: 'chat_elena',
        senderId: 'user_elena',
        senderName: 'Elena Vance',
        createdAt: now - 1_800_000,
        ephemeralSeconds: null,
        expiresAt: null,
        envelope: envE1,
        decrypted: e1Payload,
        receipt: {
          sentAt: now - 1_800_000,
          deliveredAt: now - 1_798_000,
          readAt: now - 1_750_000,
          deliveredBy: { user_aarav: now - 1_798_000 },
          readBy: { user_aarav: now - 1_750_000 },
        },
      },
    ],
  };

  const alertRules: Record<string, PresenceAlertRule> = {
    user_rohan: {
      contactId: 'user_rohan',
      enabled: true,
      notifyOnOffline: false,
      soundEnabled: true,
      desktopEnabled: false,
      customLabel: 'Rohan (On-Call Lead)',
      updatedAt: now,
    },
    user_ananya: {
      contactId: 'user_ananya',
      enabled: true,
      notifyOnOffline: true,
      soundEnabled: true,
      desktopEnabled: false,
      customLabel: 'Ananya',
      updatedAt: now,
    },
  };

  const devices: LinkedDevice[] = [
    {
      deviceId,
      userId: currentUserId,
      label: deviceLabel,
      platform: navigator.platform || 'Web',
      connectedAt: now,
      lastActiveAt: now,
      online: true,
    },
  ];

  const calls: CallRecord[] = [
    {
      id: 'local_call_1',
      chatId: 'chat_ananya',
      callerId: 'user_ananya',
      calleeId: 'user_aarav',
      peerName: 'Ananya Sharma',
      peerAvatar: users.user_ananya.avatar,
      mode: 'video',
      status: 'completed',
      startedAt: now - 7_200_000,
      endedAt: now - 7_020_000,
      durationSec: 180,
    },
  ];

  return { users, rooms, messages, alertRules, devices, calls };
}
