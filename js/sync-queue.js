// Hàng đợi thao tác chưa gửi, dùng chung cho mọi tab của cùng một người.
// Mỗi thao tác nằm ở một khoá localStorage riêng ("ct.op.<uid>"): thêm là ghi khoá, gửi xong là xoá khoá. Hai tab
// cùng ghi trong vài mili giây cũng không đè lên nhau; để chung một mảng thì bên ghi sau làm mất khoản của bên kia.
// Bản trong bộ nhớ chỉ giữ thêm những gì máy không lưu được (bộ nhớ đầy).
// Khoản bị Sheet từ chối vẫn nằm trong hàng đợi, kèm lý do ở `err`: không tự gửi lại, mọi tab đều thấy là chưa lưu.
import { applyOp, commit, readJSON, writeJSON, removeKey, scopedKey, storageKeys, storageScope } from './store.js';

const OP_KEY = 'ct.op.';
const OLD_QUEUE_KEY = 'ct.queue'; // bản app trước để cả hàng đợi trong một mảng

let queue = [];
let seq = 0;
const unsaved = new Map(); // uid → thao tác (hoặc dấu từ chối mới) chưa ghi được xuống localStorage
const done = new Set(); // uid đã xong ở tab này (đã gửi hoặc bị thay): không gửi lại dù localStorage chưa kịp cập nhật
let onOtherTabOps = () => {};

export const queued = () => queue;
export const toSend = () => queue.filter((o) => !o.err);
export const rejected = () => queue.filter((o) => o.err);
/** Theo đồng hồ, luôn tăng: hai tab đánh số độc lập mà vẫn so được thao tác nào sau. */
export const nextSeq = () => { seq = Math.max(Date.now(), seq + 1); return seq; };
/** `fn(ops)`: báo các khoản vừa nhận từ tab khác. */
export const setOtherTabListener = (fn) => { onOtherTabOps = fn; };

function writeOp(op) {
  if (writeJSON(OP_KEY + op.uid, op)) unsaved.delete(op.uid); else unsaved.set(op.uid, op);
}

function finish(uid) {
  done.add(uid);
  unsaved.delete(uid);
  removeKey(scopedKey(OP_KEY + uid));
}

/** Chuyển hàng đợi của bản app trước sang khoá riêng; bộ nhớ đầy thì phần chưa chuyển được ở lại chỗ cũ. */
function moveOldQueue() {
  const old = readJSON(OLD_QUEUE_KEY, null);
  if (!Array.isArray(old)) return [];
  const rest = old.filter((op) => op?.uid && !done.has(op.uid)
    && !readJSON(OP_KEY + op.uid, null) && !writeJSON(OP_KEY + op.uid, op));
  if (!rest.length) removeKey(scopedKey(OLD_QUEUE_KEY));
  else if (rest.length < old.length) writeJSON(OLD_QUEUE_KEY, rest);
  return rest;
}

function readStored() {
  const left = moveOldQueue();
  const prefix = scopedKey(OP_KEY);
  const ops = storageKeys().filter((k) => k.startsWith(prefix)).map((k) => readJSON(k, null));
  return [...left, ...ops].filter((o) => o?.uid);
}

const rowKey = (o) => (o.op === 'upsert' || o.op === 'delete' ? `${o.sheet}:${o.row?.id ?? o.id}` : '');
/** Dòng đã được sửa hoặc xoá sau khi bị từ chối: bỏ bản bị từ chối, nếu không nó sẽ đè lên bản mới. */
function dropReplaced() {
  const last = new Map(queue.map((o) => [rowKey(o), o.uid]));
  queue = queue.filter((o) => {
    if (!o.err || !rowKey(o) || last.get(rowKey(o)) === o.uid) return true;
    finish(o.uid);
    return false;
  });
}

function load() {
  const all = new Map(readStored().map((o) => [o.uid, o]));
  unsaved.forEach((o, uid) => all.set(uid, o));
  queue = [...all.values()].filter((o) => !done.has(o.uid)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
  dropReplaced();
  seq = queue.reduce((m, o) => Math.max(m, o.seq || 0), seq);
}
load();

/** Lấy bản mới nhất từ localStorage; khoản do tab khác xếp hàng thì áp luôn lên dữ liệu của tab này. */
export function pullQueue() {
  const known = new Set(queue.map((o) => o.uid));
  load();
  const fromOtherTab = queue.filter((o) => !known.has(o.uid));
  if (!fromOtherTab.length) return;
  // Áp lại cả các khoản sau đó: thao tác của tab khác có thể đến muộn hơn thao tác mới hơn của tab này
  queue.slice(queue.indexOf(fromOtherTab[0])).forEach((op) => applyOp(op, { silent: true }));
  onOtherTabOps(fromOtherTab);
  commit();
}

export function addToQueue(ops) {
  pullQueue();
  unsaved.forEach(writeOp); // lần trước bộ nhớ đầy: thử lưu lại
  ops.forEach(writeOp);
  load();
}

/** Lô `ops` đã gửi xong; `errs` (uid → lý do) là những thao tác Sheet từ chối, phải giữ lại trên máy. */
export function removeSent(ops, errs = new Map()) {
  ops.filter((o) => errs.has(o.uid)).forEach((o) => writeOp({ ...o, err: errs.get(o.uid) }));
  pullQueue(); // trước khi bỏ khoản đã gửi: bản sửa của khoản bị từ chối có thể nằm ngay trong lô này
  ops.forEach((o) => { if (!errs.has(o.uid)) finish(o.uid); });
  load();
}

/** Bỏ dấu từ chối để gửi lại. Chỉ gọi khi đang giữ khoá gửi, kẻo ghi lại khoản tab khác vừa gửi xong. */
export function clearRejected() {
  rejected().forEach(({ err: _e, ...op }) => writeOp(op));
  load();
}

const SETTLE_MS = 250; // chờ localStorage của tab kia truyền sang
const LOCK_WAIT_MS = 40000; // dài hơn thời gian chờ tối đa của một lần gửi

/**
 * Mỗi lúc chỉ một tab gửi hàng đợi. Hai tab cùng gửi một khoản thì yêu cầu đến muộn có thể ghi lại khoản vừa bị
 * hoàn tác. Trình duyệt không có Web Locks, hoặc tab giữ khoá bị treo: vẫn gửi, để khoản không kẹt trên máy.
 */
export async function withSendLock(fn) {
  const locks = globalThis.navigator?.locks;
  if (!locks) return fn();
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), LOCK_WAIT_MS);
  let started = false;
  const askedAt = performance.now();
  const run = async () => {
    started = true;
    clearTimeout(timer);
    // Vừa phải chờ tab khác gửi: localStorage giữa hai tab cập nhật chậm hơn khoá một chút, đọc ngay sẽ thấy hàng đợi cũ
    if (performance.now() - askedAt > 20) await new Promise((r) => { setTimeout(r, SETTLE_MS); });
    return fn();
  };
  try { return await locks.request(`ct.send.${storageScope()}`, { signal: wait.signal }, run); } catch (e) {
    if (started) throw e;
    return run();
  }
}

/** Mở app: bản sao dữ liệu có thể do tab khác lưu và thiếu khoản đang chờ, nên áp lại cả hàng đợi. */
export function applyQueue() {
  if (!queue.length) return;
  queue.forEach((op) => applyOp(op, { silent: true }));
  commit();
}

/** Gọi `fn` khi tab khác vừa thêm hoặc gửi xong thao tác. */
export function onQueueChangedElsewhere(fn) {
  window.addEventListener('storage', (e) => {
    if (e.key?.startsWith(scopedKey(OP_KEY)) || e.key === scopedKey(OLD_QUEUE_KEY)) { pullQueue(); fn(); }
  });
}
