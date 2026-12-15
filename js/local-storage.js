// localStorage theo từng người dùng, và cách xử lý khi bộ nhớ đầy.

/*
 * Mỗi người dùng một vùng localStorage: khoá "ct.x" của người đang đăng nhập nằm ở "ct.u.<uid>.x",
 * nên hai người dùng chung một máy không thấy dữ liệu / hàng đợi của nhau. Vùng được chọn ngay khi module nạp
 * (đọc phiên đã lưu), trước khi sync.js đọc hàng đợi; đổi người dùng thì trang tải lại.
 */
export const SESSION_KEY = 'ct.session';
// Bản sao dạng gọn ở khoá mới: bản app cũ (đọc ct.cache.v1 dạng mảng) không vấp phải nó nếu phải quay lại bản cũ.
export const CACHE_KEY = 'ct.cache.v2';
export const LEGACY_CACHE_KEY = 'ct.cache.v1';
const GLOBAL_KEYS = new Set([SESSION_KEY, 'ct.config']);

function rawRead(key) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; }
}

const scope = String(rawRead(SESSION_KEY)?.uid || '');

export const storageScope = () => scope;
export const scopePrefix = (uid) => `ct.u.${uid}.`;

/** Khoá thật trong localStorage cho khoá logic `key` của người đang đăng nhập. */
export function scopedKey(key, uid = scope) {
  return uid && key.startsWith('ct.') && !key.startsWith('ct.u.') && !GLOBAL_KEYS.has(key) ? scopePrefix(uid) + key.slice(3) : key;
}

export function readJSON(key, fallback) {
  try {
    const v = localStorage.getItem(scopedKey(key));
    return v ? JSON.parse(v) : fallback;
  } catch { return fallback; }
}

/** Mọi khoá đang có trong localStorage (bộ nhớ giả trong test/demo có thể không liệt kê được: trả về []). */
export function storageKeys() {
  try {
    if (typeof localStorage.length === 'number' && typeof localStorage.key === 'function') {
      return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(Boolean);
    }
  } catch { /* bỏ qua */ }
  return [];
}

export function removeKey(key) { try { localStorage.removeItem(key); } catch { /* bỏ qua */ } }

let locked = false;
/**
 * Đang đăng xuất / đổi người dùng: chặn mọi lần ghi sau đó (bản cache đang hẹn giờ, hàng đợi của lần gửi đang chạy…),
 * để dữ liệu vừa xoá không bị ghi lại trước khi trang tải lại.
 */
export function lockWrites() { locked = true; }

const fullListeners = new Set();
/** Báo khi vẫn không lưu được sau khi đã dọn bản sao dữ liệu: giao diện nhắc người dùng giữ mạng để gửi lên Sheet. */
export function onStorageFull(fn) { fullListeners.add(fn); return () => fullListeners.delete(fn); }

/*
 * Safari cho mỗi trang khoảng 2,5 triệu ký tự, dùng chung cho mọi tài khoản trên máy. Bản sao dữ liệu tải lại được
 * từ Sheet, còn hàng đợi chưa gửi thì không: đầy bộ nhớ thì bỏ bản sao (của người khác trước, của mình sau) để
 * hàng đợi, phiên đăng nhập… luôn ghi được.
 */
const cacheKeysToDrop = (keepOwn) => {
  const own = scopedKey(CACHE_KEY);
  const isCache = (k) => [CACHE_KEY, LEGACY_CACHE_KEY].some((c) => k === c || k.endsWith(`.${c.slice(3)}`));
  const others = storageKeys().filter((k) => k !== own && isCache(k));
  return keepOwn ? others : [...others, own];
};

function trySet(key, text) {
  try { localStorage.setItem(key, text); return true; } catch { return false; }
}

/** Ghi `value`; trả về false nếu không lưu được (đang khoá, chế độ riêng tư, bộ nhớ đầy). */
export function writeJSON(key, value) {
  if (locked) return false;
  const k = scopedKey(key);
  const text = JSON.stringify(value);
  if (trySet(k, text)) return true;
  const isCache = k === scopedKey(CACHE_KEY);
  for (const drop of [cacheKeysToDrop(true), isCache ? [] : [scopedKey(CACHE_KEY)]]) {
    if (!drop.length) continue;
    drop.forEach(removeKey);
    if (trySet(k, text)) return true;
  }
  if (isCache) {
    // Bỏ bản cũ của chính mình (có trình duyệt tính cả bản cũ vào hạn mức khi ghi đè) rồi thử lần cuối;
    // vẫn không được thì thôi: không chiếm chỗ của hàng đợi, Sheet vẫn đủ dữ liệu.
    removeKey(k);
    return trySet(k, text);
  }
  fullListeners.forEach((fn) => fn(key));
  return false;
}
