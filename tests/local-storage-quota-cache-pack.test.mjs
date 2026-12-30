// Bản sao dữ liệu dạng gọn; bộ nhớ đầy thì bỏ bản sao để hàng đợi chưa gửi luôn lưu được.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
let limit = Infinity; // tổng số ký tự tối đa, giống hạn mức của Safari
const used = () => [...mem].reduce((n, [k, v]) => n + k.length + v.length, 0);
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => {
    const old = mem.has(k) ? k.length + mem.get(k).length : 0;
    if (used() - old + k.length + String(v).length > limit) throw new Error('QuotaExceededError');
    mem.set(k, String(v));
  },
  removeItem: (k) => mem.delete(k),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};
mem.set('ct.session', JSON.stringify({ token: 'a'.repeat(64), uid: 'u1' }));

const { packRows, unpackRows, packCache, unpackCache } = await import('../js/cache-pack.js');
const ls = await import('../js/local-storage.js');
const store = await import('../js/store.js');

beforeEach(() => {
  limit = Infinity;
  [...mem.keys()].filter((k) => k !== 'ct.session').forEach((k) => mem.delete(k));
});

test('dạng gọn: giữ đúng dữ liệu, khoá thiếu ở một dòng không bị thêm vào', () => {
  const list = [{ id: 't1', so_tien: 90000, co_dinh: false }, { id: 't2', ghi_chu: 'Cafe' }];
  const packed = packRows(list);
  assert.deepEqual(packed.cols, ['id', 'so_tien', 'co_dinh', 'ghi_chu']);
  assert.deepEqual(unpackRows(packed), list);
  assert.deepEqual(unpackRows(list), list, 'bản sao kiểu cũ đọc nguyên');
  const data = { tx: list, debts: [], payments: [{ id: 'p1' }], transfers: [{ id: 'x1', so_tien: 5 }], settings: { a: 1 }, budgets: [{ nhom: 'Khác', ngan_sach_thang: 0 }], fetchedAt: 5 };
  assert.deepEqual(unpackCache(JSON.parse(JSON.stringify(packCache(data)))), data);
});

test('dạng gọn nhỏ hơn rõ rệt với dữ liệu thật', () => {
  const tx = Array.from({ length: 500 }, (_, i) => ({
    id: `t_${i}`, ngay: '2026-12-01', so_tien: 45000, nhom: 'Cà phê, nước uống', nguon: 'Ví điện tử', ghi_chu: 'Cà phê',
    co_dinh: false, nhom_bill: '', tao_luc: '2026-12-01 08:45:00',
  }));
  const full = JSON.stringify({ tx }).length;
  const packed = JSON.stringify(packCache({ tx, debts: [], payments: [] })).length;
  assert.ok(packed < full * 0.7, `${packed} / ${full}`);
});

test('nạp bản sao kiểu cũ (mảng đối tượng) vẫn được', () => {
  mem.set('ct.u.u1.cache.v1', JSON.stringify({ tx: [{ id: 't1', so_tien: '90000' }], debts: [], payments: [], settings: {}, budgets: [], fetchedAt: 7 }));
  assert.equal(store.loadCache(), true);
  assert.equal(store.state.tx[0].so_tien, 90000);
  assert.equal(store.state.fetchedAt, 7);
  assert.equal(mem.has('ct.u.u1.cache.v1'), false, 'khoá cũ bị bỏ; lần ghi sau dùng khoá mới');
  store.saveNow?.();
});

test('bộ nhớ đầy: bỏ bản sao của người khác trước, rồi của mình; hàng đợi luôn được lưu', () => {
  mem.set('ct.u.u2.cache.v2', 'x'.repeat(400));
  mem.set('ct.u.u2.queue', '[{"op":"cua-u2"}]');
  mem.set('ct.u.u1.cache.v2', 'y'.repeat(400));
  limit = used() + 100;
  assert.equal(ls.writeJSON('ct.queue', [{ op: 'a'.repeat(200) }]), true);
  assert.equal(mem.has('ct.u.u2.cache.v2'), false, 'bản sao của người khác bị bỏ trước');
  assert.equal(mem.has('ct.u.u1.cache.v2'), true, 'đủ chỗ thì giữ bản sao của mình');
  assert.equal(mem.get('ct.u.u2.queue'), '[{"op":"cua-u2"}]', 'hàng đợi của người khác không bao giờ bị xoá');
  assert.equal(ls.writeJSON('ct.queue', [{ op: 'b'.repeat(500) }]), true);
  assert.equal(mem.has('ct.u.u1.cache.v2'), false, 'cần thêm chỗ thì bỏ cả bản sao của mình');
});

test('vẫn không đủ chỗ: báo cho giao diện; bản sao của mình không ghi được thì bỏ bản cũ, không báo', () => {
  const seen = [];
  const off = ls.onStorageFull((k) => seen.push(k));
  limit = used() + 50;
  assert.equal(ls.writeJSON('ct.queue', [{ op: 'c'.repeat(200) }]), false);
  assert.deepEqual(seen, ['ct.queue']);
  mem.set('ct.u.u1.cache.v2', 'z'.repeat(30));
  assert.equal(ls.writeJSON('ct.cache.v2', { big: 'd'.repeat(500) }), false);
  assert.equal(mem.has('ct.u.u1.cache.v2'), false, 'bản cũ bị bỏ để nhường chỗ cho hàng đợi');
  assert.deepEqual(seen, ['ct.queue']);
  off();
});
