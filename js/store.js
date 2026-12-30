// Storage. Everything stays in this browser (IndexedDB): photos leave
// the device only if the owner signs in or uses an extra. If IndexedDB is not available (private windows, some embedded
// frames) the app still runs from memory for the session.

import { CATEGORIES } from './catalog.js';

const DB = 'rack';
const STORES = ['items', 'outfits', 'wears', 'settings'];

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
}

function memoryStore() {
  const data = Object.fromEntries(STORES.map((s) => [s, new Map()]));
  return {
    persistent: false,
    all: async (s) => [...data[s].values()],
    put: async (s, v) => void data[s].set(v.id, structuredClone(v)),
    remove: async (s, id) => void data[s].delete(id),
    clear: async (s) => void data[s].clear(),
  };
}

export async function openStore() {
  let db;
  try {
    db = await Promise.race([open(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 3000))]);
  } catch {
    return memoryStore();
  }
  const run = (store, mode, fn) =>
    new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  return {
    persistent: true,
    all: (s) => run(s, 'readonly', (o) => o.getAll()),
    put: (s, v) => run(s, 'readwrite', (o) => o.put(v)),
    remove: (s, id) => run(s, 'readwrite', (o) => o.delete(id)),
    clear: (s) => run(s, 'readwrite', (o) => o.clear()),
  };
}

// Records can come from a backup file or from the owner's account, so they are
// checked before the app shows them.
const okPic = (p) => /^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(p);
const okId = (id) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
export function validRecord(kind, r) {
  if (!r || !okId(r.id)) return false;
  if (kind === 'items') return Object.hasOwn(CATEGORIES, r.category) && /^#[0-9a-f]{6}$/i.test(r.hex) && (!r.img || okPic(r.img)) && (!r.original || okPic(r.original.img));
  return Array.isArray(r.items) && r.items.every(okId) && (kind !== 'wears' || /^\d{4}-\d\d-\d\d$/.test(r.date));
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
