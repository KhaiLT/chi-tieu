// Đăng nhập bằng mã gửi qua email, lưu phiên, đăng xuất; nhận dữ liệu của bản một người dùng cho quản trị viên.
import { SESSION_KEY, readJSON, writeJSON, scopePrefix, storageKeys, removeKey, lockStorage, notify } from './store.js';
import { post } from './api.js';

/** @typedef {{token:string, uid:string, email:string, role:string, ten:string, onboarded:boolean, sheetUrl:string}} Session */

/** @returns {Session|null} */
export const getSession = () => readJSON(SESSION_KEY, null);
export const isLoggedIn = () => Boolean(getSession()?.token);
export const isAdmin = () => getSession()?.role === 'admin';

/** Mã ngắn, ổn định theo email (băm cyrb53): chỉ dùng để đặt tên vùng localStorage của người đó. */
export function uidOf(email) {
  let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
  for (const ch of String(email).trim().toLowerCase()) {
    const c = ch.codePointAt(0);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function deviceLabel() {
  if (typeof navigator === 'undefined') return '';
  const ua = navigator.userAgent || '';
  const os = (/iPhone|iPad|Android|Macintosh|Windows|Linux/.exec(ua) || ['Máy khác'])[0];
  const pwa = typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;
  return `${os}${pwa ? ' · app' : ''}`;
}

const userFields = (u) => ({
  email: u.email, role: u.role, ten: u.ten || '', onboarded: Boolean(u.onboarded), sheetUrl: u.sheetUrl || '',
});

export const startLogin = (email) => post({ action: 'login_start', email });

/** Xác nhận mã. Lần đầu của người mới, máy chủ tạo Google Sheet riêng (có thể mất tới vài chục giây). */
export async function verifyLogin(email, code) {
  const r = await post({ action: 'login_verify', email, code, device: deviceLabel() }, { timeout: 70000 });
  const uid = uidOf(r.user.email);
  if (r.user.role === 'admin') adoptLegacyData(uid);
  writeJSON(SESSION_KEY, { token: r.session, uid, ...userFields(r.user) });
  return r.user;
}

/** Cập nhật thông tin tài khoản (từ lần tải dữ liệu, hoặc sau bước thiết lập ban đầu). */
export function updateUser(patch) {
  const s = getSession();
  if (!s || !patch) return;
  const next = { ...s, ...userFields({ ...s, ...patch }) };
  if (JSON.stringify(next) === JSON.stringify(s)) return;
  writeJSON(SESSION_KEY, next);
  notify();
}

/**
 * Máy đã dùng bản một người dùng (khoá "ct.*" chưa thuộc vùng nào) là máy của quản trị viên:
 * chuyển dữ liệu, hàng đợi chưa gửi và tuỳ chọn giao diện sang vùng của quản trị viên, chỉ khi vùng đó còn trống.
 * Bỏ token cũ khỏi ct.config, giữ URL để vẫn gọi được máy chủ nếu app-config.js chưa điền.
 */
export function adoptLegacyData(uid) {
  const keys = storageKeys();
  const prefix = scopePrefix(uid);
  if (keys.some((k) => k.startsWith(prefix))) return 0;
  const legacy = keys.filter((k) => k.startsWith('ct.') && !k.startsWith('ct.u.') && k !== SESSION_KEY && k !== 'ct.config');
  legacy.forEach((k) => {
    try { localStorage.setItem(prefix + k.slice(3), localStorage.getItem(k)); removeKey(k); } catch { /* bộ nhớ đầy: giữ bản cũ */ }
  });
  const cfg = readJSON('ct.config', null);
  if (cfg?.token) writeJSON('ct.config', { url: cfg.url || '' });
  return legacy.length;
}

/** Đăng xuất: huỷ phiên trên máy chủ (nếu có mạng) và xoá toàn bộ dữ liệu của người này trên máy. */
export async function logout() {
  const s = getSession();
  lockStorage(); // từ đây không gì ghi lại vào vùng sắp xoá (cache hẹn giờ, lần gửi/tải đang chạy)
  const wipe = () => { if (s?.uid) storageKeys().filter((k) => k.startsWith(scopePrefix(s.uid))).forEach(removeKey); };
  removeKey(SESSION_KEY);
  wipe(); // trước khi chờ máy chủ: tab khác về ngay màn đăng nhập, không ghi thêm khoản nào vào vùng sắp xoá
  if (s?.token) {
    try { await post({ action: 'logout', session: s.token }, { timeout: 8000 }); } catch { /* ngoại tuyến: phiên tự hết hạn */ }
  }
  if (!getSession()) wipe(); // tab khác có thể vừa lưu bản sao dữ liệu trước khi tải lại
}
