import type { UserProfile } from '../types';

export interface AuthSessionClient {
  token: string;
  user: UserProfile;
  email?: string;
  isGuest?: boolean;
  localOnly?: boolean;
}

interface LocalStoredAccount {
  userId: string;
  email: string;
  handle: string;
  saltHex: string;
  hashHex: string;
  user: UserProfile;
}

const LOCAL_AUTH_DB = 'chaton_local_auth_v1';
const LOCAL_AUTH_STORE = 'accounts';

function openAuthDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(LOCAL_AUTH_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LOCAL_AUTH_STORE)) {
        db.createObjectStore(LOCAL_AUTH_STORE, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function listLocalAccounts(): Promise<LocalStoredAccount[]> {
  try {
    const db = await openAuthDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(LOCAL_AUTH_STORE, 'readonly');
      const req = tx.objectStore(LOCAL_AUTH_STORE).getAll();
      req.onsuccess = () => resolve((req.result as LocalStoredAccount[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function saveLocalAccount(account: LocalStoredAccount): Promise<void> {
  const db = await openAuthDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(LOCAL_AUTH_STORE, 'readwrite');
    tx.objectStore(LOCAL_AUTH_STORE).put(account);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function derivePbkdf2Hex(password: string, salt: Uint8Array): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 120_000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function postJsonOrFallback(
  url: string,
  body: Record<string, unknown>,
  token?: string
): Promise<{ status: number; data: Record<string, unknown> } | null> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const contentType = res.headers.get('content-type') || '';
    // Static hosts (e.g. GitHub Pages) return HTML 404/405 for /api/* routes
    if (!contentType.includes('application/json')) {
      return null;
    }
    const data = (await res.json()) as Record<string, unknown>;
    return { status: res.status, data };
  } catch {
    return null;
  }
}

export async function registerAccount(input: {
  name: string;
  username: string;
  email: string;
  password: string;
  about?: string;
}): Promise<AuthSessionClient> {
  const remote = await postJsonOrFallback('/api/auth/register', input);
  if (remote) {
    if (remote.status >= 400) {
      throw new Error(String(remote.data.error || 'Could not create account.'));
    }
    return {
      token: String(remote.data.token),
      user: remote.data.user as UserProfile,
      email: typeof remote.data.email === 'string' ? remote.data.email : undefined,
      isGuest: false,
      localOnly: false,
    };
  }

  // Static-host (GitHub Pages) browser-local salted PBKDF2 account creation
  const name = input.name.trim();
  const rawUsername = input.username.trim().replace(/^@+/, '');
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (name.length < 2 || name.length > 50) {
    throw new Error('Full name must be between 2 and 50 characters.');
  }
  if (!/^[a-zA-Z0-9._]{3,24}$/.test(rawUsername)) {
    throw new Error('Username must be 3–24 characters using letters, numbers, dots, or underscores.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    throw new Error('Please enter a valid email address.');
  }
  if (password.length < 6 || password.length > 128) {
    throw new Error('Password must be between 6 and 128 characters.');
  }

  const handle = `@${rawUsername.toLowerCase()}`;
  const existing = await listLocalAccounts();
  if (existing.some((a) => a.email === email)) {
    throw new Error('An account with this email already exists on this device.');
  }
  if (existing.some((a) => a.handle === handle)) {
    throw new Error('This username is already taken on this device.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hashHex = await derivePbkdf2Hex(password, salt);
  const fpBytes = crypto.getRandomValues(new Uint8Array(8));
  const fpHex = bytesToHex(fpBytes).toUpperCase();
  const fingerprint = `${fpHex.slice(0, 4)} ${fpHex.slice(4, 8)} ${fpHex.slice(8, 12)} ${fpHex.slice(12, 16)}`;
  const now = Date.now();
  const userId = `user_${bytesToHex(crypto.getRandomValues(new Uint8Array(5)))}`;

  const user: UserProfile = {
    id: userId,
    name,
    handle,
    role: 'Member',
    avatar: '',
    about: (input.about ?? '').trim().slice(0, 120) || 'Encrypted messaging on ChatOn.',
    publicKeyFingerprint: fingerprint,
    online: true,
    lastSeenAt: now,
  };

  await saveLocalAccount({
    userId,
    email,
    handle,
    saltHex: bytesToHex(salt),
    hashHex,
    user,
  });

  const token = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  return { token, user, email, isGuest: false, localOnly: true };
}

export async function loginAccount(input: {
  identifier: string;
  password: string;
}): Promise<AuthSessionClient> {
  const remote = await postJsonOrFallback('/api/auth/login', input);
  if (remote) {
    if (remote.status >= 400) {
      throw new Error(String(remote.data.error || 'Invalid email/username or password.'));
    }
    return {
      token: String(remote.data.token),
      user: remote.data.user as UserProfile,
      email: typeof remote.data.email === 'string' ? remote.data.email : undefined,
      isGuest: false,
      localOnly: false,
    };
  }

  // Static-host (GitHub Pages) browser-local salted PBKDF2 verification
  const identifier = input.identifier.trim().toLowerCase();
  const normalizedHandle = identifier.startsWith('@') ? identifier : `@${identifier}`;
  const accounts = await listLocalAccounts();
  const matched = accounts.find(
    (a) => a.email === identifier || a.handle === normalizedHandle
  );
  if (!matched) {
    throw new Error('Invalid email/username or password.');
  }

  const candidateHex = await derivePbkdf2Hex(input.password, hexToBytes(matched.saltHex));
  if (!constantTimeEqualHex(candidateHex, matched.hashHex)) {
    throw new Error('Invalid email/username or password.');
  }

  const token = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  return {
    token,
    user: { ...matched.user, online: true, lastSeenAt: Date.now() },
    email: matched.email,
    isGuest: false,
    localOnly: true,
  };
}

export async function startGuestSession(): Promise<AuthSessionClient> {
  const remote = await postJsonOrFallback('/api/auth/guest', {});
  if (remote) {
    if (remote.status >= 400) {
      throw new Error(String(remote.data.error || 'Could not start guest session.'));
    }
    return {
      token: String(remote.data.token),
      user: remote.data.user as UserProfile,
      isGuest: true,
      localOnly: false,
    };
  }

  const now = Date.now();
  const token = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  return {
    token,
    user: {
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
    isGuest: true,
    localOnly: true,
  };
}

export async function logoutAccount(token: string, localOnly?: boolean): Promise<void> {
  if (localOnly) return;
  await postJsonOrFallback('/api/auth/logout', {}, token);
}
