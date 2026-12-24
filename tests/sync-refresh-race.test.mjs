// Tải dữ liệu (action all) chạy song song với gửi hàng đợi (ops): bản tải về được đọc trước khi
// POST ghi xong, nên thiếu khoản vừa ghi. Khoản đó vẫn phải còn trên giao diện.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = {
  getItem: (k) => mem[k] ?? null,
  setItem: (k, v) => { mem[k] = v; },
  removeItem: (k) => { delete mem[k]; },
  key: (i) => Object.keys(mem)[i] ?? null,
  get length() { return Object.keys(mem).length; },
};
mem['ct.config'] = JSON.stringify({ url: 'https://example.test/exec' });
mem['ct.session'] = JSON.stringify({ token: 'a'.repeat(64), uid: 'u1', email: 'admin@example.com', role: 'admin', onboarded: true });
mem['ct.u.u1.queue'] = JSON.stringify([{ // hàng đợi nằm trong vùng của người đang đăng nhập
  op: 'upsert', sheet: 'tx', uid: 'op_1', seq: 1,
  row: { id: 't_1', ngay: '2026-12-09', so_tien: 35000, nhom: 'Khác', nguon: 'Tiền mặt' },
}]);

const sheet = { tx: [] };
let releaseGet;
globalThis.fetch = async (_url, opts = {}) => {
  if (JSON.parse(opts.body).ops) {
    JSON.parse(opts.body).ops.forEach((o) => sheet.tx.push(o.row));
    return { text: async () => JSON.stringify({ ok: true, applied: 1, skipped: [] }) };
  }
  const snapshot = JSON.parse(JSON.stringify(sheet)); // đọc trước khi POST ghi
  await new Promise((r) => { releaseGet = r; }); // trả về sau khi POST xong
  return { text: async () => JSON.stringify({ ok: true, data: { tx: snapshot.tx, debts: [], settings: {}, budgets: [] } }) };
};

const { refresh, flush } = await import('../js/sync.js');
const { state } = await import('../js/store.js');

test('khoản đang chờ gửi không biến mất khi bản tải về cũ hơn', async () => {
  const pending = refresh();
  await flush();
  releaseGet();
  assert.equal(await pending, true);
  assert.equal(sheet.tx.length, 1);
  assert.deepEqual(state.tx.map((r) => r.id), ['t_1']);
});

test('khoản tab khác thêm và gửi xong trong lúc đang tải cũng không biến mất', async () => {
  const pending = refresh();
  mem['ct.u.u1.queue'] = JSON.stringify([{
    op: 'upsert', sheet: 'tx', uid: 'op_khac', seq: 1, row: { id: 't_khac', ngay: '2026-12-09', so_tien: 1000, nhom: 'Khác', nguon: 'Tiền mặt' },
  }]);
  await flush();
  releaseGet();
  assert.equal(await pending, true);
  assert.deepEqual(state.tx.map((r) => r.id).sort(), ['t_1', 't_khac']);
});
