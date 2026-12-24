// Hai tab cùng một người dùng chung hàng đợi trong localStorage: không tab nào được ghi đè mất khoản của tab kia.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const OLD_KEY = 'ct.u.u1.queue';
const mem = new Map([['ct.session', JSON.stringify({ token: 'a'.repeat(64), uid: 'u1' })]]);
let full = false;
globalThis.localStorage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); mem.set(k, v); },
  removeItem: (k) => mem.delete(k),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};
const { state } = await import('../js/store.js');
let n = 0;
/** Mỗi lần nạp với tham số khác nhau là một bản module riêng, như một tab riêng. */
const openTab = () => import(`../js/sync-queue.js?tab=${++n}`);
const op = (id, seq = 1) => ({ op: 'upsert', sheet: 'tx', uid: `op_${id}`, seq, row: { id, so_tien: 1000 } });
const opKeys = () => [...mem.keys()].filter((k) => k.startsWith('ct.u.u1.op.'));
const stored = () => opKeys().map((k) => JSON.parse(mem.get(k)).uid).sort();
const ids = (tab) => tab.queued().map((o) => o.uid);

beforeEach(() => { [OLD_KEY, ...opKeys()].forEach((k) => mem.delete(k)); full = false; state.tx = []; });

test('mỗi tab ghi một khoản: cả hai cùng nằm trong hàng đợi, tab sau thấy khoản của tab trước', async () => {
  const [a, b] = [await openTab(), await openTab()];
  a.addToQueue([op('a')]);
  b.addToQueue([op('b')]);
  assert.deepEqual(stored(), ['op_a', 'op_b']);
  assert.ok(state.tx.some((r) => r.id === 'a'));
  assert.deepEqual(ids(await openTab()), ['op_a', 'op_b'], 'tải lại trang vẫn còn đủ');
});

test('tab này gửi xong: tab kia không gửi lại, khoản xếp thêm trong lúc gửi vẫn còn', async () => {
  const [a, b] = [await openTab(), await openTab()];
  a.addToQueue([op('a')]);
  b.pullQueue();
  const batch = a.queued().slice();
  b.addToQueue([op('b')]);
  a.removeSent(batch);
  b.pullQueue();
  assert.deepEqual(ids(b), ['op_b']);
  assert.deepEqual(stored(), ['op_b']);
});

test('bộ nhớ đầy: khoản không lưu được vẫn chờ gửi, gửi xong thì hết, không lặp', async () => {
  const a = await openTab();
  a.addToQueue([op('a')]);
  full = true;
  a.addToQueue([op('b', 2)]);
  a.pullQueue();
  assert.deepEqual(ids(a), ['op_a', 'op_b']);
  a.removeSent([op('a')]);
  assert.deepEqual(ids(a), ['op_b'], 'chỉ còn khoản chưa gửi');
  full = false;
  a.addToQueue([op('c', 3)]);
  assert.deepEqual(stored(), ['op_b', 'op_c']);
});

test('số thứ tự tiếp nối cả thao tác của tab khác', async () => {
  const [a, b] = [await openTab(), await openTab()];
  a.addToQueue([op('a', 7)]);
  b.pullQueue();
  assert.ok(b.nextSeq() > 7);
});

test('thao tác ghi sau luôn đứng sau, kể cả khi tab kia chưa thấy thao tác trước', async () => {
  const [a, b] = [await openTab(), await openTab()];
  const first = a.nextSeq();
  await new Promise((r) => { setTimeout(r, 3); });
  assert.ok(b.nextSeq() > first);
});

test('hàng đợi của bản app trước được chuyển sang, không mất và không lặp', async () => {
  mem.set(OLD_KEY, JSON.stringify([op('a', 1), op('b', 2)]));
  const a = await openTab();
  assert.deepEqual(ids(a), ['op_a', 'op_b']);
  assert.deepEqual(stored(), ['op_a', 'op_b']);
  assert.equal(mem.has(OLD_KEY), false);
});

test('chuyển hàng đợi cũ khi bộ nhớ đầy: khoản ở lại chỗ cũ, vẫn chờ gửi, gửi xong thì hết', async () => {
  mem.set(OLD_KEY, JSON.stringify([op('a')]));
  full = true;
  const a = await openTab();
  assert.deepEqual(ids(a), ['op_a']);
  a.removeSent(a.queued());
  assert.deepEqual(ids(a), []);
  assert.deepEqual(ids(await openTab()), [], 'tải lại trang không gửi lại');
});
