// Browser-only storage for DEB: recent tools, favorites and file hand-off between pages.
// Everything lives in this browser profile (localStorage / IndexedDB). Nothing leaves the device.

const RECENT_KEY = 'deb-recent';
const FAV_KEY = 'deb-favorites';
const RECENT_MAX = 12;

function readList(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(v) ? v.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}
function writeList(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* storage full or disabled */ }
  window.dispatchEvent(new CustomEvent('deb:store', { detail: { key } }));
}

export const getRecent = () => readList(RECENT_KEY);
export const getFavorites = () => readList(FAV_KEY);
export const isFavorite = (slug) => getFavorites().includes(slug);

export function addRecent(slug) {
  writeList(RECENT_KEY, [slug, ...getRecent().filter((s) => s !== slug)].slice(0, RECENT_MAX));
}
export function toggleFavorite(slug) {
  const favs = getFavorites();
  const next = favs.includes(slug) ? favs.filter((s) => s !== slug) : [...favs, slug];
  writeList(FAV_KEY, next);
  return next.includes(slug);
}
export function clearRecent() { writeList(RECENT_KEY, []); }
export function clearFavorites() { writeList(FAV_KEY, []); }

// ---- Hand-off: the home drop zone passes a file or text to the tool you pick ----
const DB = 'deb';
const STORE = 'handoff';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** @param {{files?: File[], text?: string}} payload */
export async function setHandoff(payload) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ ...payload, at: Date.now() }, 'current');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/** Returns and clears the pending hand-off (ignored if older than 10 minutes). */
export async function takeHandoff() {
  try {
    const db = await openDb();
    const value = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const req = store.get('current');
      req.onsuccess = () => { store.delete('current'); resolve(req.result); };
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    if (!value || Date.now() - value.at > 10 * 60 * 1000) return null;
    return value;
  } catch {
    return null;
  }
}
