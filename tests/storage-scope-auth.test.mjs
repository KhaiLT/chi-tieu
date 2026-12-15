// Mỗi người dùng một vùng localStorage; quản trị viên nhận dữ liệu của bản một người dùng; đăng xuất chỉ xoá vùng của mình.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};
mem.set('ct.session', JSON.stringify({ token: 'a'.repeat(64), uid: 'u1', email: 'an@gmail.com', role: 'user', onboarded: true }));
mem.set('ct.config', JSON.stringify({ url: 'https://example.test/exec' }));

const calls = [];
let reply = {};
globalThis.fetch = async (_url, opts) => {
  const body = JSON.parse(opts.body);
  calls.push(body);
  return { text: async () => JSON.stringify(reply[body.action] || { ok: true }) };
};

const store = await import('../js/store.js');
const auth = await import('../js/auth.js');

const LEGACY = {
  'ct.cache.v1': '{"tx":[{"id":"t1"}]}', 'ct.queue': '[{"op":"upsert","uid":"op_1"}]', 'ct.ui.quick-cards': '"Cafe | 35000 | Khác |"',
  'ct.cal': '{"on":true}', 'ct.remind.on': 'true',
};

beforeEach(() => {
  [...mem.keys()].filter((k) => k !== 'ct.session').forEach((k) => mem.delete(k));
  mem.set('ct.config', JSON.stringify({ url: 'https://example.test/exec', token: 'token-cu' }));
  calls.length = 0;
});

test('khoá của người đang đăng nhập nằm trong vùng ct.u.<uid>.; phiên và ct.config dùng chung', () => {
  assert.equal(store.storageScope(), 'u1', 'vùng chọn ngay khi nạp module, trước khi sync.js đọc hàng đợi');
  store.writeJSON('ct.queue', [1]);
  assert.equal(mem.get('ct.u.u1.queue'), '[1]');
  assert.equal(mem.has('ct.queue'), false);
  assert.deepEqual(store.readJSON('ct.queue', []), [1]);
  assert.equal(store.scopedKey('ct.session'), 'ct.session');
  assert.equal(store.scopedKey('ct.config'), 'ct.config');
  assert.equal(store.scopedKey('ct.u.u2.queue'), 'ct.u.u2.queue', 'không lồng vùng');
  assert.equal(store.scopedKey('khac'), 'khac');
});

test('uid ổn định theo email, không phân biệt hoa thường và khoảng trắng', () => {
  assert.equal(auth.uidOf(' An@Gmail.com '), auth.uidOf('an@gmail.com'));
  assert.notEqual(auth.uidOf('an@gmail.com'), auth.uidOf('binh@gmail.com'));
  assert.match(auth.uidOf('an@gmail.com'), /^[a-z0-9]+$/);
});

test('quản trị viên đăng nhập trên máy đã dùng bản cũ: nhận dữ liệu + hàng đợi, bỏ token cũ, giữ URL', async () => {
  Object.entries(LEGACY).forEach(([k, v]) => mem.set(k, v));
  reply = { login_verify: { ok: true, session: 'b'.repeat(64), user: { email: 'chu@gmail.com', role: 'admin', ten: '', onboarded: true, sheetUrl: 'u' } } };
  const user = await auth.verifyLogin('chu@gmail.com', '123456');
  assert.equal(user.role, 'admin');
  const uid = auth.uidOf('chu@gmail.com');
  Object.entries(LEGACY).forEach(([k, v]) => {
    assert.equal(mem.get(`ct.u.${uid}.${k.slice(3)}`), v, `${k} được chuyển`);
    assert.equal(mem.has(k), false, `${k} cũ bị xoá`);
  });
  assert.deepEqual(JSON.parse(mem.get('ct.config')), { url: 'https://example.test/exec' }, 'không còn token cũ');
  const s = JSON.parse(mem.get('ct.session'));
  assert.deepEqual([s.token, s.uid, s.email, s.role, s.onboarded], ['b'.repeat(64), uid, 'chu@gmail.com', 'admin', true]);
  assert.equal(calls[0].action, 'login_verify');
  assert.equal(calls[0].code, '123456');
  mem.set('ct.session', JSON.stringify({ token: 'a'.repeat(64), uid: 'u1', email: 'an@gmail.com', role: 'user', onboarded: true }));
});

test('người dùng thường không nhận dữ liệu cũ trên máy; vùng đã có dữ liệu thì không bị ghi đè', async () => {
  Object.entries(LEGACY).forEach(([k, v]) => mem.set(k, v));
  reply = { login_verify: { ok: true, session: 'c'.repeat(64), user: { email: 'binh@gmail.com', role: 'user', onboarded: false } } };
  await auth.verifyLogin('binh@gmail.com', '654321');
  assert.equal(mem.get('ct.queue'), LEGACY['ct.queue'], 'giữ nguyên cho quản trị viên');
  assert.equal(JSON.parse(mem.get('ct.session')).onboarded, false);

  const uid = auth.uidOf('chu@gmail.com');
  mem.set(`ct.u.${uid}.cache.v1`, '{"moi":true}');
  assert.equal(auth.adoptLegacyData(uid), 0);
  assert.equal(mem.get(`ct.u.${uid}.cache.v1`), '{"moi":true}');
  mem.set('ct.session', JSON.stringify({ token: 'a'.repeat(64), uid: 'u1', email: 'an@gmail.com', role: 'user', onboarded: true }));
});

test('updateUser chỉ ghi khi thông tin tài khoản đổi', () => {
  auth.updateUser({ onboarded: false, ten: 'An' });
  const s = auth.getSession();
  assert.deepEqual([s.onboarded, s.ten, s.token], [false, 'An', 'a'.repeat(64)], 'giữ token');
  auth.updateUser(null);
  assert.equal(auth.getSession().ten, 'An');
});

test('đăng xuất: huỷ phiên trên máy chủ, xoá vùng của mình và phiên, không đụng vùng người khác', async () => {
  mem.set('ct.u.u1.queue', '[]'); mem.set('ct.u.u1.cache.v1', '{}'); mem.set('ct.u.u2.cache.v1', '{"cua":"u2"}');
  await auth.logout();
  assert.deepEqual(calls.map((c) => [c.action, c.session]), [['logout', 'a'.repeat(64)]]);
  assert.equal(mem.has('ct.u.u1.queue') || mem.has('ct.u.u1.cache.v1'), false);
  assert.equal(mem.has('ct.session'), false);
  assert.equal(mem.get('ct.u.u2.cache.v1'), '{"cua":"u2"}');
  store.writeJSON('ct.queue', [{ muon: true }]); // lần gửi/tải còn đang chạy ghi muộn
  assert.equal(mem.has('ct.u.u1.queue'), false, 'sau khi đăng xuất không ghi lại vào vùng đã xoá');
  mem.set('ct.session', JSON.stringify({ token: 'a'.repeat(64), uid: 'u1', email: 'an@gmail.com', role: 'user', onboarded: true }));
});

test('đăng xuất khi mất mạng vẫn xoá dữ liệu trên máy', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  mem.set('ct.u.u1.queue', '[]');
  await auth.logout();
  globalThis.fetch = realFetch;
  assert.equal(mem.has('ct.u.u1.queue'), false);
  assert.equal(mem.has('ct.session'), false);
  mem.set('ct.session', JSON.stringify({ token: 'a'.repeat(64), uid: 'u1', email: 'an@gmail.com', role: 'user', onboarded: true }));
});
