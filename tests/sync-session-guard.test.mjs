// Hàng đợi của người A không bao giờ được gửi bằng phiên của người B (tab khác vừa đổi tài khoản);
// đang gửi thì flush() trả về chính lần gửi đó để người gọi (đăng xuất) chờ được.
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
mem['ct.session'] = JSON.stringify({ token: 'a'.repeat(64), uid: 'u1', email: 'an@gmail.com', role: 'user', onboarded: true });

const posted = [];
let release;
globalThis.fetch = async (_url, opts) => {
  const body = JSON.parse(opts.body);
  posted.push(body);
  await new Promise((r) => { release = r; });
  return { text: async () => JSON.stringify({ ok: true, applied: body.ops.length, skipped: [] }) };
};

const { enqueue, flush, pendingCount, syncStatus } = await import('../js/sync.js');
const row = (id) => ({ op: 'upsert', sheet: 'tx', row: { id, ngay: '2026-12-09', so_tien: 1000, nhom: 'Khác', nguon: 'Tiền mặt' } });

test('đang gửi: flush() trả về cùng một lần gửi, xong mới hết khoản chờ', async () => {
  enqueue([row('t1')]);
  const a = flush();
  const b = flush();
  assert.equal(a, b);
  await new Promise((r) => setTimeout(r, 0));
  release();
  await b;
  assert.equal(pendingCount(), 0);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].session, 'a'.repeat(64));
});

test('tab khác đăng nhập người khác: không gửi hàng đợi của người này bằng phiên mới', async () => {
  mem['ct.session'] = JSON.stringify({ token: 'b'.repeat(64), uid: 'u2', email: 'binh@gmail.com', role: 'user', onboarded: true });
  enqueue([row('t2')]);
  await flush();
  assert.equal(posted.length, 1, 'không có yêu cầu nào với phiên của người khác');
  assert.equal(pendingCount(), 1, 'khoản vẫn nằm chờ trong vùng của người cũ');
  assert.match(syncStatus().text, /Tài khoản trên máy vừa đổi/);
});
