import type { EncryptedEnvelope, MessagePayload } from '../types';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

async function deriveRawKeyBytes(keyMaterialBase64: string, keyVersion: number): Promise<ArrayBuffer> {
  const encoder = new TextEncoder();
  const seed = encoder.encode(`${keyMaterialBase64}:v${keyVersion}`);
  return crypto.subtle.digest('SHA-256', seed);
}

async function importAesKey(keyMaterialBase64: string, keyVersion: number): Promise<{
  key: CryptoKey;
  fingerprint: string;
}> {
  const rawHash = await deriveRawKeyBytes(keyMaterialBase64, keyVersion);
  const fingerprintHash = await crypto.subtle.digest('SHA-256', rawHash);
  const hex = bytesToHex(new Uint8Array(fingerprintHash)).slice(0, 16);
  const fingerprint = `${hex.slice(0, 4)} ${hex.slice(4, 8)} ${hex.slice(8, 12)} ${hex.slice(12, 16)}`;

  const key = await crypto.subtle.importKey(
    'raw',
    rawHash,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  return { key, fingerprint };
}

export async function encryptPayload(
  payload: MessagePayload,
  keyMaterialBase64: string,
  keyVersion: number
): Promise<EncryptedEnvelope> {
  const { key, fingerprint } = await importAesKey(keyMaterialBase64, keyVersion);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));

  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    iv: bytesToBase64(iv),
    algorithm: 'AES-GCM-256',
    keyVersion,
    keyFingerprint: fingerprint,
  };
}

export async function decryptPayload(
  envelope: EncryptedEnvelope,
  keyMaterialBase64: string
): Promise<MessagePayload> {
  const { key } = await importAesKey(keyMaterialBase64, envelope.keyVersion);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);

  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext as BufferSource
  );

  const json = new TextDecoder().decode(decryptedBuffer);
  return JSON.parse(json) as MessagePayload;
}

export async function computeSafetyNumber(
  keyMaterialBase64: string,
  roomId: string,
  keyVersion: number
): Promise<string> {
  const data = new TextEncoder().encode(`REA-SAFETY:${roomId}:${keyMaterialBase64}:v${keyVersion}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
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

export function generateRandomKeyMaterial(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bytesToBase64(bytes);
}

export function previewCiphertextHex(ciphertextBase64: string, maxBytes = 48): string {
  try {
    const bytes = base64ToBytes(ciphertextBase64).slice(0, maxBytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
  } catch {
    return ciphertextBase64.slice(0, 64);
  }
}
