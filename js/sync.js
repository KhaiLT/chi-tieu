// Đồng bộ với Apps Script: hàng đợi offline, gửi nền, tải mới dữ liệu. Mọi yêu cầu kèm phiên đăng nhập.
import { state, setData, applyOp, commit, notify, readJSON, writeJSON, storageScope, SESSION_KEY } from './store.js';
import { uid } from './format.js';
import { post, apiUrl, online, AUTH_ERRORS } from './api.js';
import { getSession, updateUser } from './auth.js';

const QUEUE_KEY = 'ct.queue';
const BATCH = 40;
const RETRY_DELAYS = [3000, 10000, 30000, 60000];

// Hàng đợi thuộc vùng localStorage của người đang đăng nhập (store.js chọn vùng trước khi module này nạp).
let queue = readJSON(QUEUE_KEY, []);
let seq = queue.reduce((m, o) => Math.max(m, o.seq || 0), 0);
let recent = []; // thao tác gần đây, để áp lại nếu bản tải về cũ hơn
let flushing = null; // lần gửi đang chạy (Promise), để người khác chờ cùng thay vì bỏ qua
let loading = false;
let lastError = '';
let authBlocked = false;
let retryIdx = 0;
let flushTimer = 0;
const authListeners = new Set();

/** Đã đăng nhập và biết địa chỉ máy chủ. */
export function isConfigured() { return Boolean(getSession()?.token && apiUrl()); }

/** Gọi khi phiên hết hạn / bị khoá: giao diện hiện màn đăng nhập, dữ liệu và hàng đợi vẫn giữ trên máy. */
export function onAuthLost(fn) { authListeners.add(fn); return () => authListeners.delete(fn); }

const persistQueue = () => writeJSON(QUEUE_KEY, queue);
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
  if (authBlocked || !queue.length) return;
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
  if (!queue.length || !isConfigured() || authBlocked || !online()) { notify(); return Promise.resolve(); }
  flushing = sendQueue().finally(() => { flushing = null; notify(); });
  notify();
  return flushing;
}

async function sendQueue() {
  try {
    let rejected = 0;
    while (queue.length) {
      const batch = queue.slice(0, BATCH);
      const res = await call({ ops: batch.map(({ uid: _u, seq: _s, ...op }) => op) });
      // Sheet chỉ từ chối thao tác có dữ liệu sai; gửi lại cũng vô ích nên bỏ khỏi hàng đợi và báo lỗi.
      if (res.skipped?.length) {
        rejected += res.skipped.length;
        console.warn('Sheet từ chối thao tác', res.skipped.map((k) => ({ ...k, op: batch[k.index] })));
      }
      const done = new Set(batch.map((o) => o.uid));
      queue = queue.filter((o) => !done.has(o.uid));
      persistQueue();
    }
    lastError = rejected ? `Sheet từ chối ${rejected} thao tác` : '';
    retryIdx = 0;
  } catch (e) {
    handleError(e);
    if (e.code !== 'scope_changed') scheduleRetry(); // tài khoản vừa đổi ở tab khác: trang sẽ tự tải lại
  }
}

/** Ghi thao tác: áp ngay lên giao diện rồi đưa vào hàng đợi gửi nền. */
export function enqueue(ops) {
  for (const op of ops) {
    op.uid = uid('op'); op.seq = ++seq;
    queue.push(op); recent.push(op);
    applyOp(op, { silent: true });
  }
  if (recent.length > 300) recent = recent.slice(-300);
  persistQueue();
  commit();
  flushSoon();
}

/** Tải toàn bộ dữ liệu từ Sheet, rồi áp lại các thao tác chưa có trên Sheet. */
export async function refresh() {
  if (!isConfigured() || authBlocked || loading || !online()) { notify(); return false; }
  loading = true; notify();
  const startSeq = seq;
  const pendingAtStart = queue.slice(); // có thể được gửi xong trong lúc đang tải
  try {
    const res = await call({ action: 'all' });
    setData(res.data);
    updateUser(res.user);
    const seen = new Set();
    [...pendingAtStart, ...queue, ...recent.filter((o) => o.seq > startSeq)]
      .sort((a, b) => a.seq - b.seq)
      .forEach((op) => { if (!seen.has(op.uid)) { seen.add(op.uid); applyOp(op, { silent: true }); } });
    commit();
    // Lỗi mạng cũ hết hiệu lực; riêng thông báo bị từ chối giữ lại để người dùng thấy.
    if (!queue.length && !lastError.startsWith('Sheet từ chối')) lastError = '';
    return true;
  } catch (e) {
    handleError(e);
    return false;
  } finally {
    loading = false; notify();
  }
}

export const pendingCount = () => queue.length;
/** Phiên hết hạn / bị khoá: chờ người dùng đăng nhập lại. */
export const isAuthBlocked = () => authBlocked;

export function syncStatus() {
  const n = queue.length;
  const wait = n ? ` · ${n} chờ đồng bộ` : '';
  if (!isConfigured()) return { kind: 'unconfigured', text: `Chưa đăng nhập${wait}`, pending: n };
  if (authBlocked) return { kind: 'error', text: `${lastError}${wait}`, pending: n };
  if (!online()) return { kind: 'offline', text: `Ngoại tuyến${wait}`, pending: n };
  if (flushing || loading) return { kind: 'syncing', text: n ? `Đang gửi ${n} thao tác…` : 'Đang tải…', pending: n };
  if (lastError) return { kind: 'error', text: `${lastError}${wait}`, pending: n };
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
  setInterval(() => { if (queue.length && !flushing) flush(); }, 30000);
  // Tab khác đăng nhập / đăng xuất: tải lại để tab này dùng đúng vùng dữ liệu, không trộn hai người
  window.addEventListener('storage', (e) => { if (e.key === SESSION_KEY || e.key === null) location.reload(); });
  flush();
  refresh();
}
