import type { ChatRoom, EncryptedMessage, PresenceAlertRule } from '../types';

const DB_NAME = 'rea_offline_vault_v1';
const DB_VERSION = 1;

const STORE_ROOMS = 'rooms';
const STORE_MESSAGES = 'messages';
const STORE_OUTBOX = 'outbox';
const STORE_ALERTS = 'alert_rules';

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ROOMS)) {
        db.createObjectStore(STORE_ROOMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        const msgStore = db.createObjectStore(STORE_MESSAGES, { keyPath: 'id' });
        msgStore.createIndex('chatId', 'chatId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ALERTS)) {
        db.createObjectStore(STORE_ALERTS, { keyPath: 'contactId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB vault'));
  });
}

function stripTransientFields(msg: EncryptedMessage): EncryptedMessage {
  const { decrypted: _decrypted, ...persisted } = msg;
  return persisted;
}

export async function cacheRooms(rooms: ChatRoom[]): Promise<void> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_ROOMS, 'readwrite');
    const store = tx.objectStore(STORE_ROOMS);
    for (const room of rooms) {
      store.put(room);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Graceful no-op if storage quota or IDB is restricted
  }
}

export async function loadCachedRooms(): Promise<ChatRoom[]> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_ROOMS, 'readonly');
    const req = tx.objectStore(STORE_ROOMS).getAll();
    return await new Promise<ChatRoom[]>((resolve, reject) => {
      req.onsuccess = () => resolve((req.result as ChatRoom[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function cacheMessages(messages: EncryptedMessage[]): Promise<void> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_MESSAGES, 'readwrite');
    const store = tx.objectStore(STORE_MESSAGES);
    for (const msg of messages) {
      store.put(stripTransientFields(msg));
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // No-op on restricted storage
  }
}

export async function removeCachedMessage(messageId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_MESSAGES, 'readwrite');
    tx.objectStore(STORE_MESSAGES).delete(messageId);
  } catch {
    // No-op
  }
}

export async function loadCachedMessages(): Promise<EncryptedMessage[]> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_MESSAGES, 'readonly');
    const req = tx.objectStore(STORE_MESSAGES).getAll();
    return await new Promise<EncryptedMessage[]>((resolve, reject) => {
      req.onsuccess = () => resolve((req.result as EncryptedMessage[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function enqueueOfflineMessage(message: EncryptedMessage): Promise<void> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    tx.objectStore(STORE_OUTBOX).put(stripTransientFields(message));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // No-op
  }
}

export async function loadOutboxMessages(): Promise<EncryptedMessage[]> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_OUTBOX, 'readonly');
    const req = tx.objectStore(STORE_OUTBOX).getAll();
    return await new Promise<EncryptedMessage[]>((resolve, reject) => {
      req.onsuccess = () => {
        const list = (req.result as EncryptedMessage[]) ?? [];
        list.sort((a, b) => a.createdAt - b.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removeOutboxMessage(messageId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    tx.objectStore(STORE_OUTBOX).delete(messageId);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // No-op
  }
}

export async function cacheAlertRules(rules: PresenceAlertRule[]): Promise<void> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_ALERTS, 'readwrite');
    const store = tx.objectStore(STORE_ALERTS);
    for (const rule of rules) {
      store.put(rule);
    }
  } catch {
    // No-op
  }
}

export async function getVaultStats(): Promise<{
  cachedRooms: number;
  cachedMessages: number;
  pendingOutbox: number;
}> {
  const [rooms, msgs, outbox] = await Promise.all([
    loadCachedRooms(),
    loadCachedMessages(),
    loadOutboxMessages(),
  ]);
  return {
    cachedRooms: rooms.length,
    cachedMessages: msgs.length,
    pendingOutbox: outbox.length,
  };
}

export async function clearOfflineVault(): Promise<void> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction([STORE_ROOMS, STORE_MESSAGES, STORE_OUTBOX], 'readwrite');
    tx.objectStore(STORE_ROOMS).clear();
    tx.objectStore(STORE_MESSAGES).clear();
    tx.objectStore(STORE_OUTBOX).clear();
  } catch {
    // No-op
  }
}
