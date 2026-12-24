// Sheet từ chối một khoản: khoản đó ở lại trên máy, mọi tab đều báo chưa lưu được, và không bị gửi lại mãi.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
let full = false;
globalThis.localStorage = {
  getItem: (k) => mem[k] ?? null,
  setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); mem[k] = v; },
  removeItem: (k) => { delete mem[k]; },
  key: (i) => Object.keys(mem)[i] ?? null,
  get length() { return Object.keys(mem).length; },
};
mem['ct.config'] = JSON.stringify({ url: 'https://example.test/exec' });
mem['ct.session'] = JSON.stringify({ token: 'a'.repeat(64), uid: 'u1', email: 'an@example.com', role: 'user', onboarded: true });

let sheet = []; // các dòng đang có trên Sheet
let posts = 0;
let bad = () => false; // thao tác nào bị Sheet từ chối
let duringSend = () => {};
globalThis.fetch = async (_url, opts) => {
  const body = JSON.parse(opts.body);
  const reply = (o) => ({ text: async () => JSON.stringify({ ok: true, ...o }) });
  if (!body.ops) return reply({ data: { tx: structuredClone(sheet), debts: [], settings: {}, budgets: [] } });
  if (++posts > 20) throw new Error('gửi lặp vô hạn');
  const skipped = [];
  body.ops.forEach((o, index) => {
    if (bad(o)) { skipped.push({ index, message: 'Số tiền không hợp lệ' }); return; }
    sheet = sheet.filter((r) => r.id !== (o.row?.id ?? o.id));
    if (o.op === 'upsert') sheet.push(o.row);
  });
  duringSend();
  return reply({ applied: body.ops.length - skipped.length, skipped });
};

const { enqueue, flush, refresh, syncStatus, pendingCount, retryRejected } = await import('../js/sync.js');
const { state } = await import('../js/store.js');
let n = 0;
/** Hàng đợi như một tab khác (hoặc chính tab này sau khi tải lại trang) nhìn thấy. */
const otherTab = () => import(`../js/sync-queue.js?tab=${++n}`);
const op = (id, extra = {}) => ({ op: 'upsert', sheet: 'tx', row: { id, ngay: '2026-12-09', so_tien: 1000, nhom: 'Khác', nguon: 'Tiền mặt', ...extra } });
const shown = () => state.tx.map((r) => r.id).sort();

beforeEach(async () => {
  full = false; bad = () => false; duringSend = () => {};
  retryRejected?.();
  await flush();
  sheet = []; state.tx = []; posts = 0;
});

test('khoản bị từ chối ở lại trên máy, tab này và tab khác đều báo chưa lưu được', async () => {
  bad = (o) => o.row?.id === 'x';
  enqueue([op('x'), op('y')]);
  await flush();
  assert.deepEqual(sheet.map((r) => r.id), ['y']);
  assert.equal(syncStatus().kind, 'error');
  assert.match(syncStatus().text, /1 khoản chưa lưu được/);
  const b = await otherTab();
  assert.deepEqual(b.rejected().map((o) => o.row.id), ['x']);
  assert.equal(b.rejected()[0].err, 'Số tiền không hợp lệ');
  assert.deepEqual(b.toSend(), [], 'tab kia không gửi lại liên tục');
});

test('tải lại dữ liệu từ Sheet: khoản bị từ chối vẫn hiện và vẫn báo lỗi', async () => {
  bad = (o) => o.row?.id === 'x';
  enqueue([op('x')]);
  await flush();
  await refresh();
  assert.deepEqual(shown(), ['x']);
  assert.equal(syncStatus().kind, 'error');
});

test('khoản bị từ chối không chặn khoản ghi sau và không bị gửi lại theo', async () => {
  bad = (o) => o.row?.id === 'x';
  enqueue([op('x')]);
  await flush();
  enqueue([op('y')]);
  await flush();
  assert.equal(posts, 2);
  assert.deepEqual(sheet.map((r) => r.id), ['y']);
  assert.equal(pendingCount(), 0);
  assert.equal(syncStatus().kind, 'error');
});

test('bấm Thử lại khi Sheet đã nhận: khoản được lưu đúng một dòng, hết báo lỗi', async () => {
  bad = () => true;
  enqueue([op('x')]);
  await flush();
  bad = () => false;
  retryRejected();
  await flush();
  assert.deepEqual(sheet.map((r) => r.id), ['x']);
  assert.equal(syncStatus().kind, 'ok');
  assert.deepEqual(Object.keys(mem).filter((k) => k.startsWith('ct.u.u1.op.')), []);
});

test('sửa lại khoản bị từ chối: bản sửa thay bản cũ, bản cũ không quay lại', async () => {
  bad = (o) => o.row?.so_tien === 1000;
  enqueue([op('x')]);
  await flush();
  enqueue([op('x', { so_tien: 2000 })]);
  await flush();
  retryRejected();
  await flush();
  await refresh();
  assert.deepEqual(sheet.map((r) => r.so_tien), [2000]);
  assert.deepEqual(state.tx.map((r) => r.so_tien), [2000]);
  assert.equal(syncStatus().kind, 'ok');
});

test('xoá khoản bị từ chối: hết báo lỗi, khoản không hiện lại', async () => {
  bad = (o) => o.op === 'upsert';
  enqueue([op('x')]);
  await flush();
  enqueue([{ op: 'delete', sheet: 'tx', id: 'x' }]);
  await flush();
  await refresh();
  assert.deepEqual(shown(), []);
  assert.equal(syncStatus().kind, 'ok');
});

test('tab khác hoàn tác đúng lúc khoản đang bị từ chối: khoản không hiện lại', async () => {
  const b = await otherTab();
  bad = (o) => o.op === 'upsert';
  enqueue([op('x')]);
  duringSend = () => {
    duringSend = () => {};
    b.pullQueue(); // như enqueue của app: đọc hàng đợi trước, để thao tác mới đứng sau cùng
    b.addToQueue([{ op: 'delete', sheet: 'tx', id: 'x', uid: 'op_undo', seq: b.nextSeq() }]);
  };
  await flush();
  await refresh();
  assert.deepEqual(shown(), []);
  assert.equal(syncStatus().kind, 'ok');
});

test('bộ nhớ đầy, không ghi được dấu từ chối: vẫn báo lỗi và không gửi lặp vô hạn', async () => {
  bad = () => true;
  enqueue([op('x')]);
  full = true;
  await flush();
  assert.equal(posts, 1);
  assert.equal(syncStatus().kind, 'error');
  assert.match(syncStatus().text, /1 khoản chưa lưu được/);
});
