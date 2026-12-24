// Đồng bộ với Apps Script: hàng đợi offline, gửi nền, tải mới dữ liệu. Mọi yêu cầu kèm phiên đăng nhập.
import { state, setData, applyOp, commit, notify, storageScope, SESSION_KEY } from './store.js';
import { uid } from './format.js';
import { post, apiUrl, online, AUTH_ERRORS } from './api.js';
import { getSession, updateUser } from './auth.js';
import {
  queued, toSend, rejected, clearRejected, nextSeq, pullQueue, addToQueue, removeSent, applyQueue, withSendLock,
  setOtherTabListener, onQueueChangedElsewhere,
} from './sync-queue.js';

const BATCH = 40;
const RETRY_DELAYS = [3000, 10000, 30000, 60000];

let recent = []; // [{ op, at }] thao tác gần đây (cả của tab khác), để áp lại nếu bản tải về cũ hơn
let arrivals = 0; // thứ tự nhận ở tab này; seq là lúc thao tác xảy ra, tab khác có thể báo sang muộn
function remember(ops) {
  recent = [...recent, ...ops.map((op) => ({ op, at: ++arrivals }))].slice(-300);
}
setOtherTabListener(remember);
let flushing = null; // lần gửi đang chạy (Promise), để người khác chờ cùng thay vì bỏ qua
let loading = false;
let lastError = '';
let authBlocked = false;
let retryIdx = 0;
let retryAsked = false; // người dùng bấm Thử lại: gửi cả khoản Sheet đã từ chối
let flushTimer = 0;
const authListeners = new Set();

/** Đã đăng nhập và biết địa chỉ máy chủ. */
export function isConfigured() { return Boolean(getSession()?.token && apiUrl()); }

/** Gọi khi phiên hết hạn / bị khoá: giao diện hiện màn đăng nhập, dữ liệu và hàng đợi vẫn giữ trên máy. */
export function onAuthLost(fn) { authListeners.add(fn); return () => authListeners.delete(fn); }

/** Quay lại app sau ngần này lâu mới tải lại cả dữ liệu: mỗi lần tải là toàn bộ lịch sử, tốn pin và dữ liệu di động. */
const REFRESH_AFTER_MS = 3 * 60e3;
/**
 * Kèm phiên của đúng người sở hữu vùng dữ liệu đang mở. Tab khác vừa đăng nhập người khác thì phiên đã đổi:
 * không gửi hàng đợi / tải dữ liệu bằng phiên của người khác (trang sẽ tự tải lại theo sự kiện storage).
 */
function call(body, opts) {
  const s = getSession();
  if (!s?.token || String(s.uid || '') !== storageScope()) {
    return Promise.reject(Object.assign(new Error('Tài khoản trên máy vừa đổi'), { code: 'scope_changed' }));
  }
  return post({ ...body, session: s.token }, opts);
}

/** Gọi một thao tác riêng của Web App (không qua hàng đợi), ví dụ đồng bộ Google Lịch. */
export const callApi = (body) => call(body).catch((e) => { if (AUTH_ERRORS.has(e.code)) handleError(e); throw e; });

function handleError(e) {
  lastError = e.message;
  if (!AUTH_ERRORS.has(e.code) || authBlocked) return;
  authBlocked = true;
  lastError = e.code === 'account_locked' ? 'Tài khoản đã bị khoá' : 'Cần đăng nhập lại';
  authListeners.forEach((fn) => fn(e));
}

function scheduleRetry() {
  if (authBlocked || !toSend().length) return;
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, RETRY_DELAYS[Math.min(retryIdx++, RETRY_DELAYS.length - 1)]);
}

export function flushSoon(delay = 400) {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, delay);
}

/** Gửi các thao tác đang chờ lên Sheet theo lô. Đang gửi thì trả về chính lần gửi đó. */
export function flush() {
  if (flushing) return flushing;
  pullQueue(); // tab khác có thể vừa gửi xong hoặc vừa xếp thêm
  if (!(toSend().length || retryAsked) || !isConfigured() || authBlocked || !online()) { notify(); return Promise.resolve(); }
  flushing = withSendLock(sendQueue).finally(() => { flushing = null; notify(); });
  notify();
  return flushing;
}

async function sendQueue() {
  try {
    pullQueue(); // trong lúc chờ khoá, tab khác có thể đã gửi xong
    while (toSend().length || retryAsked) {
      if (retryAsked) { retryAsked = false; clearRejected(); if (!toSend().length) break; }
      const batch = toSend().slice(0, BATCH);
      const res = await call({ ops: batch.map(({ uid: _u, seq: _s, err: _e, ...op }) => op) });
      // Sheet chỉ từ chối thao tác có dữ liệu sai: giữ lại trên máy kèm lý do, chờ người dùng sửa, xoá hoặc thử lại.
      const errs = new Map((res.skipped || []).filter((k) => batch[k.index])
        .map((k) => [batch[k.index].uid, k.message || 'dữ liệu không hợp lệ']));
      if (errs.size) console.warn('Sheet từ chối thao tác', [...errs.values()]);
      removeSent(batch, errs);
    }
    lastError = '';
    retryIdx = 0;
  } catch (e) {
    handleError(e);
    if (e.code !== 'scope_changed') scheduleRetry(); // tài khoản vừa đổi ở tab khác: trang sẽ tự tải lại
  }
}

/** Gửi lại cả những khoản Sheet đã từ chối (người dùng bấm Thử lại). */
export function retryRejected() {
  retryAsked = rejected().length > 0;
  return flush();
}

/** Khoản Sheet từ chối: vẫn nằm trên máy, chưa có trên Sheet. */
export const rejectedOps = () => rejected();
export const isRejected = (sheet, id) => rejected().some((o) => o.sheet === sheet && (o.row?.id ?? o.id) === id);

/** Ghi thao tác: áp ngay lên giao diện rồi đưa vào hàng đợi gửi nền. */
export function enqueue(ops) {
  pullQueue(); // áp khoản của tab khác trước, để thao tác mới này luôn là thao tác sau cùng
  for (const op of ops) {
    op.uid = uid('op'); op.seq = nextSeq();
    applyOp(op, { silent: true });
  }
  remember(ops);
  addToQueue(ops);
  commit();
  flushSoon();
}

/** Tải toàn bộ dữ liệu từ Sheet, rồi áp lại các thao tác chưa có trên Sheet. */
export async function refresh() {
  if (!isConfigured() || authBlocked || loading || !online()) { notify(); return false; }
  loading = true; notify();
  const startedAt = arrivals;
  const pendingAtStart = queued().slice(); // có thể được gửi xong trong lúc đang tải
  try {
    const res = await call({ action: 'all' });
    setData(res.data);
    updateUser(res.user);
    const seen = new Set();
    [...pendingAtStart, ...queued(), ...recent.filter((r) => r.at > startedAt).map((r) => r.op)]
      .sort((a, b) => a.seq - b.seq)
      .forEach((op) => { if (!seen.has(op.uid)) { seen.add(op.uid); applyOp(op, { silent: true }); } });
    commit();
    if (!toSend().length) lastError = ''; // lỗi mạng cũ hết hiệu lực
    return true;
  } catch (e) {
    handleError(e);
    return false;
  } finally {
    loading = false; notify();
  }
}

/** Khoản đang chờ gửi (không tính khoản bị từ chối). */
export const pendingCount = () => toSend().length;
/** Phiên hết hạn / bị khoá: chờ người dùng đăng nhập lại. */
export const isAuthBlocked = () => authBlocked;

/** `short`: bản ngắn cho nhãn ở tiêu đề màn hình; câu đầy đủ nằm ở dải báo bên dưới. */
export function syncStatus() {
  const n = toSend().length;
  const bad = rejected().length;
  const wait = n ? ` · ${n} chờ đồng bộ` : '';
  if (!isConfigured()) return { kind: 'unconfigured', text: `Chưa đăng nhập${wait}`, pending: n };
  if (authBlocked) return { kind: 'error', text: `${lastError}${wait}`, short: lastError, pending: n };
  if (!online()) return { kind: 'offline', text: `Ngoại tuyến${wait}`, pending: n };
  if (flushing || loading) return { kind: 'syncing', text: n ? `Đang gửi ${n} thao tác…` : 'Đang tải…', pending: n };
  if (lastError) return { kind: 'error', text: `${lastError}${wait}`, short: n ? `Lỗi${wait}` : 'Lỗi đồng bộ', pending: n };
  if (bad) return { kind: 'error', text: `${bad} khoản chưa lưu được${wait}`, short: `Chưa lưu ${bad}`, pending: n, onlyRejected: true };
  if (n) return { kind: 'pending', text: `${n} chờ đồng bộ`, pending: n };
  return { kind: 'ok', text: 'Đã đồng bộ', pending: 0 };
}

export function isLoading() { return loading; }

export function startSync() {
  window.addEventListener('online', () => { retryIdx = 0; flush(); refresh(); });
  window.addEventListener('offline', notify);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    flush();
    if (Date.now() - state.fetchedAt > REFRESH_AFTER_MS) refresh();
  });
  setInterval(() => { if (toSend().length && !flushing) flush(); }, 30000);
  onQueueChangedElsewhere(() => {
    // Tab khác đã gửi hộ hết: lỗi mạng cũ của tab này không còn đúng
    if (!toSend().length && !authBlocked) lastError = '';
    // Tab vừa xếp khoản này có thể bị đóng giữa chừng: tab này chờ sẵn để gửi tiếp (khoá gửi lo việc không gửi trùng)
    if (toSend().length && !flushing) flushSoon(1000);
    notify();
  });
  // Tab khác đăng nhập / đăng xuất: tải lại để tab này dùng đúng vùng dữ liệu, không trộn hai người
  window.addEventListener('storage', (e) => { if (e.key === SESSION_KEY || e.key === null) location.reload(); });
  applyQueue();
  flush();
  refresh();
}
