// Trạng thái dữ liệu trong bộ nhớ + cache localStorage + thông báo vẽ lại.
import { DEFAULT_SETTINGS, DEFAULT_BUDGETS, OTHER_CATEGORY } from './defaults.js';
import { todayISO, monthOf } from './format.js';
import { parseCreditCards, cardNames } from './calc-credit-cards.js';

const CACHE_KEY = 'ct.cache.v1';

/*
 * Mỗi người dùng một vùng localStorage: khoá "ct.x" của người đang đăng nhập nằm ở "ct.u.<uid>.x",
 * nên hai người dùng chung một máy không thấy dữ liệu / hàng đợi của nhau. Vùng được chọn ngay khi module nạp
 * (đọc phiên đã lưu), trước khi sync.js đọc hàng đợi; đổi người dùng thì trang tải lại.
 */
export const SESSION_KEY = 'ct.session';
const GLOBAL_KEYS = new Set([SESSION_KEY, 'ct.config']);

function rawRead(key) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; }
}

let scope = String(rawRead(SESSION_KEY)?.uid || '');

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

let locked = false;

export function writeJSON(key, value) {
  if (locked) return;
  try { localStorage.setItem(scopedKey(key), JSON.stringify(value)); } catch { /* bộ nhớ đầy / chế độ riêng tư */ }
}

/**
 * Đang đăng xuất / đổi người dùng: chặn mọi lần ghi sau đó (bản cache đang hẹn giờ, hàng đợi của lần gửi đang chạy…),
 * để dữ liệu vừa xoá không bị ghi lại trước khi trang tải lại.
 */
export function lockStorage() {
  locked = true;
  clearTimeout(saveTimer);
  saveTimer = 0;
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

export const state = {
  tx: [],
  debts: [],
  payments: [], // lần tất toán thẻ tín dụng (sheet TatToan)
  settings: { ...DEFAULT_SETTINGS },
  budgets: DEFAULT_BUDGETS.map((b) => ({ ...b })),
  hasData: false, // đã có dữ liệu (từ cache hoặc từ Sheet)
  fetchedAt: 0,
};

/** Trạng thái giao diện: tháng đang xem, giao dịch đang sửa. */
export const view = { ym: monthOf(todayISO()), editingId: null };

const listeners = new Set();
let frame = 0;
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function notify() {
  if (frame) return;
  const run = () => { frame = 0; listeners.forEach((fn) => fn(state)); };
  frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(run, 0);
}

let saveTimer = 0;
function writeCache() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  writeJSON(CACHE_KEY, {
    tx: state.tx, debts: state.debts, payments: state.payments, settings: state.settings,
    budgets: state.budgets, fetchedAt: state.fetchedAt,
  });
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeCache, 150);
}

/** Ghi ngay bản cache đang chờ (trước khi trang tải lại hoặc bị đóng), để khoản vừa ghi không mất khỏi máy. */
export function saveNow() { if (saveTimer) writeCache(); }

const toBool = (v) => v === true || v === 'TRUE' || v === 'true';
const normTx = (r) => ({ ...r, so_tien: Number(r.so_tien) || 0, co_dinh: toBool(r.co_dinh) });
const normDebt = (r) => ({ ...r, so_tien: Number(r.so_tien) || 0, da_tra: toBool(r.da_tra) });
const normPay = (r) => ({ ...r, so_tien: Number(r.so_tien) || 0 });
const LISTS = { tx: ['tx', normTx], debt: ['debts', normDebt], pay: ['payments', normPay] };

export function loadCache() {
  const c = readJSON(CACHE_KEY, null);
  if (!c) return false;
  setData(c, c.fetchedAt || 0);
  return true;
}

/** Thay toàn bộ dữ liệu (từ cache hoặc từ Sheet). */
export function setData(data, fetchedAt = Date.now()) {
  state.tx = (data.tx || []).map(normTx);
  state.debts = (data.debts || []).map(normDebt);
  state.payments = (data.payments || []).map(normPay);
  state.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  state.settings.thu_nhap = Number(state.settings.thu_nhap) || 0;
  state.settings.tiet_kiem = Number(state.settings.tiet_kiem) || 0;
  if (Array.isArray(data.budgets) && data.budgets.length) {
    state.budgets = data.budgets.map((b) => ({ nhom: String(b.nhom), ngan_sach_thang: Number(b.ngan_sach_thang) || 0 }));
  }
  state.hasData = true;
  state.fetchedAt = fetchedAt;
  scheduleSave();
  notify();
}

/** Áp 1 thao tác lên dữ liệu cục bộ (cùng định dạng gửi lên Apps Script). */
export function applyOp(op, { silent = false } = {}) {
  const [list, norm] = LISTS[op.sheet] || LISTS.tx;
  if (op.op === 'upsert') {
    const row = norm(op.row);
    const i = state[list].findIndex((r) => r.id === row.id);
    if (i >= 0) state[list][i] = row; else state[list].push(row);
  } else if (op.op === 'delete') {
    state[list] = state[list].filter((r) => r.id !== op.id);
  } else if (op.op === 'settings') {
    Object.assign(state.settings, op.data);
  } else if (op.op === 'budgets') {
    op.data.forEach((b) => {
      const cur = state.budgets.find((x) => x.nhom === b.nhom);
      if (cur) cur.ngan_sach_thang = b.ngan_sach_thang; else state.budgets.push({ ...b });
    });
  }
  if (!silent) commit();
}

/** Lưu cache + vẽ lại sau một loạt applyOp({silent:true}). */
export function commit() { scheduleSave(); notify(); }

/** Danh sách nhóm: theo bảng ngân sách, luôn có "Khác". */
export function categories() {
  const names = state.budgets.map((b) => b.nhom);
  if (!names.includes(OTHER_CATEGORY)) names.push(OTHER_CATEGORY);
  return names;
}

/** Thẻ tín dụng đã cấu hình (hoặc thẻ tạm chuyển từ nguồn "Thẻ tín dụng" kiểu cũ). */
export const creditCards = () => parseCreditCards(state.settings);

/**
 * Tài khoản / tiền mặt / ví: các nguồn không phải thẻ tín dụng.
 * Dữ liệu dạng cũ: nguồn "Thẻ tín dụng" đã thành thẻ tạm nên tự bị loại (trùng tên thẻ).
 */
export function accounts() {
  const cardSet = new Set(creditCards().flatMap(cardNames));
  return String(state.settings.danh_sach_nguon || '').split(',').map((s) => s.trim())
    .filter((s) => s && !cardSet.has(s));
}

/** Mọi nguồn chọn được khi ghi: tài khoản trước, rồi từng thẻ tín dụng. */
export function sources() {
  const list = [...accounts(), ...creditCards().map((c) => c.ten)];
  return list.length ? list : ['Tài khoản ngân hàng'];
}

/** Khoản cố định: mỗi dòng "Tên | số tiền | nhóm | nguồn". */
export function fixedItems() {
  return String(state.settings.khoan_co_dinh || '').split('\n').map((line) => {
    const [ten, tien, nhom, nguon] = line.split('|').map((s) => (s || '').trim());
    return { ten, so_tien: Math.round(Number(String(tien).replace(/[^\d]/g, ''))) || 0, nhom, nguon };
  }).filter((f) => f.ten && f.so_tien > 0);
}

export function budgetOf(nhom) {
  const b = state.budgets.find((x) => x.nhom === nhom);
  return b ? b.ngan_sach_thang : 0;
}
