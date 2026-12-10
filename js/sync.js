// Đồng bộ với Apps Script: hàng đợi offline, gửi nền, tải mới dữ liệu.
import { state, setData, applyOp, commit, notify, readJSON, writeJSON } from './store.js';
import { uid } from './format.js';
import { API_VERSION, needsNewApi, splitForOldApi } from './sync-api-compat.js';

const CONFIG_KEY = 'ct.config';
const QUEUE_KEY = 'ct.queue';
const BATCH = 40;
const RETRY_DELAYS = [3000, 10000, 30000, 60000];

let queue = readJSON(QUEUE_KEY, []);
let seq = queue.reduce((m, o) => Math.max(m, o.seq || 0), 0);
let recent = []; // thao tác gần đây, để áp lại nếu bản tải về cũ hơn
let flushing = false;
let loading = false;
let lastError = '';
let authBlocked = false;
let retryIdx = 0;
let flushTimer = 0;
// Phiên bản Web App: 0 = chưa biết. Với bản cũ, thao tác thẻ/số dư/tất toán nằm lại trong hàng đợi
// (vẫn áp lên máy sau mỗi lần tải) tới khi Code.gs được cập nhật.
const OUTDATED = 'Apps Script cần cập nhật Code.gs';
let backendVersion = 0;

class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export function getConfig() { return readJSON(CONFIG_KEY, { url: '', token: '' }); }
export function isConfigured() { const c = getConfig(); return Boolean(c.url && c.token); }
export function setConfig(cfg) {
  writeJSON(CONFIG_KEY, { url: String(cfg.url || '').trim(), token: String(cfg.token || '').trim() });
  authBlocked = false; lastError = ''; retryIdx = 0;
  notify();
}

const persistQueue = () => writeJSON(QUEUE_KEY, queue);
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

async function call(method, body) {
  const { url, token } = getConfig();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const res = method === 'GET'
      ? await fetch(`${url}${url.includes('?') ? '&' : '?'}action=${body.action}&token=${encodeURIComponent(token)}`,
        { signal: ctrl.signal, cache: 'no-store', redirect: 'follow' })
      : await fetch(url, {
        method: 'POST', redirect: 'follow', signal: ctrl.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // tránh CORS preflight
        body: JSON.stringify({ token, ...body }),
      });
    let json;
    try { json = JSON.parse(await res.text()); } catch {
      throw new ApiError('bad_response', 'URL Web App không đúng');
    }
    if (!json.ok) throw new ApiError(json.error || 'error', json.message || 'Máy chủ báo lỗi');
    backendVersion = Number(json.v) || 1;
    return json;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError('network', online() ? 'Không kết nối được Web App' : 'Ngoại tuyến');
  } finally { clearTimeout(timer); }
}

/** Gọi một thao tác riêng của Web App (không qua hàng đợi), ví dụ đồng bộ Google Lịch. */
export const callApi = (body) => call('POST', body);

function handleError(e) {
  if (e.code === 'unauthorized') authBlocked = true;
  lastError = e.code === 'unauthorized' ? 'Sai token' : e.message;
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

/** Thao tác gửi được ngay; với bản Web App cũ thì chừa lại thao tác cần bản mới. */
async function sendable() {
  if (!queue.some(needsNewApi)) return queue;
  if (!backendVersion) await call('GET', { action: 'ping' });
  if (backendVersion >= API_VERSION) return queue;
  queue = queue.flatMap((o) => splitForOldApi(o, () => uid('op')));
  persistQueue();
  return queue.filter((o) => !needsNewApi(o));
}

/** Gửi các thao tác đang chờ lên Sheet theo lô. */
export async function flush() {
  if (flushing || !queue.length || !isConfigured() || authBlocked || !online()) { notify(); return; }
  flushing = true; notify();
  try {
    let rejected = 0;
    let ready = await sendable();
    while (ready.length) {
      const batch = ready.slice(0, BATCH);
      const res = await call('POST', { ops: batch.map(({ uid: _u, seq: _s, ...op }) => op) });
      // Sheet chỉ từ chối thao tác có dữ liệu sai; gửi lại cũng vô ích nên bỏ khỏi hàng đợi và báo lỗi.
      if (res.skipped?.length) {
        rejected += res.skipped.length;
        console.warn('Sheet từ chối thao tác', res.skipped.map((k) => ({ ...k, op: batch[k.index] })));
      }
      const done = new Set(batch.map((o) => o.uid));
      queue = queue.filter((o) => !done.has(o.uid));
      ready = ready.filter((o) => !done.has(o.uid));
      persistQueue();
    }
    const held = queue.length > 0 && backendVersion < API_VERSION;
    lastError = rejected ? `Sheet từ chối ${rejected} thao tác` : held ? OUTDATED : '';
    retryIdx = 0;
  } catch (e) {
    handleError(e);
    scheduleRetry();
  } finally {
    flushing = false; notify();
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
  if (!isConfigured() || loading || !online()) { notify(); return false; }
  loading = true; notify();
  const startSeq = seq;
  const pendingAtStart = queue.slice(); // có thể được gửi xong trong lúc đang tải
  try {
    const res = await call('GET', { action: 'all' });
    setData(res.data);
    if (backendVersion >= API_VERSION && queue.some(needsNewApi)) flushSoon(); // Code.gs vừa được cập nhật
    const seen = new Set();
    [...pendingAtStart, ...queue, ...recent.filter((o) => o.seq > startSeq)]
      .sort((a, b) => a.seq - b.seq)
      .forEach((op) => { if (!seen.has(op.uid)) { seen.add(op.uid); applyOp(op, { silent: true }); } });
    commit();
    // Lỗi mạng cũ hết hiệu lực; riêng thông báo bị từ chối giữ lại để người dùng thấy.
    if (!queue.length && !lastError.startsWith('Sheet từ chối')) lastError = '';
    if (lastError === OUTDATED && backendVersion >= API_VERSION) lastError = '';
    return true;
  } catch (e) {
    handleError(e);
    return false;
  } finally {
    loading = false; notify();
  }
}

/** Kiểm tra URL + token (dùng ở màn Cài đặt). */
export async function testConnection() {
  try {
    await call('GET', { action: 'ping' });
    authBlocked = false; lastError = '';
    return { ok: true };
  } catch (e) {
    handleError(e);
    return { ok: false, message: lastError };
  } finally { notify(); }
}

export function syncStatus() {
  const n = queue.length;
  const wait = n ? ` · ${n} chờ đồng bộ` : '';
  if (!isConfigured()) return { kind: 'unconfigured', text: `Chưa kết nối Sheet${wait}`, pending: n };
  if (authBlocked) return { kind: 'error', text: `Sai token${wait}`, pending: n };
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
    if (Date.now() - state.fetchedAt > 30000) refresh();
  });
  setInterval(() => { if (queue.length && !flushing) flush(); }, 30000);
  flush();
  refresh();
}
