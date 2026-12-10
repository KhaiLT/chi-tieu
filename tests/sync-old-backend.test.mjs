// Web App chưa cập nhật Code.gs: thao tác thẻ / số dư / tất toán phải nằm lại trong hàng đợi
// (bản cũ bỏ qua khoá cài đặt lạ và từ chối bảng TatToan), phần còn lại vẫn gửi bình thường.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsNewApi, splitForOldApi } from '../js/sync-api-compat.js';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
mem['ct.config'] = JSON.stringify({ url: 'https://example.test/exec', token: 't' });

let version = 0; // 0 = bản cũ (không trả v)
const posted = [];
globalThis.fetch = async (_url, opts = {}) => {
  const v = version ? { v: version } : {};
  if (opts.method === 'POST') {
    const { ops } = JSON.parse(opts.body);
    posted.push(...ops);
    return { text: async () => JSON.stringify({ ok: true, applied: ops.length, skipped: [], ...v }) };
  }
  return { text: async () => JSON.stringify({ ok: true, ...v, data: { tx: [], debts: [], settings: {}, budgets: [] } }) };
};

const { enqueue, flush, refresh, syncStatus } = await import('../js/sync.js');
const { state } = await import('../js/store.js');

test('nhận diện và tách thao tác cần Code.gs mới', () => {
  assert.equal(needsNewApi({ op: 'upsert', sheet: 'pay', row: {} }), true);
  assert.equal(needsNewApi({ op: 'upsert', sheet: 'tx', row: {} }), false);
  assert.equal(needsNewApi({ op: 'settings', data: { thu_nhap: 1 } }), false);
  const [keep, hold] = splitForOldApi({ op: 'settings', uid: 'u1', data: { the_tin_dung: 'x', danh_sach_nguon: 'A' } }, () => 'u2');
  assert.deepEqual(keep, { op: 'settings', uid: 'u2', data: { danh_sach_nguon: 'A' } });
  assert.deepEqual(hold, { op: 'settings', uid: 'u1', data: { the_tin_dung: 'x' } });
});

test('bản cũ: giữ thao tác mới, gửi phần còn lại; cập nhật xong thì gửi nốt', async () => {
  enqueue([
    { op: 'settings', data: { the_tin_dung: 'c_a | Thẻ A | 5 | 45 | 20', danh_sach_nguon: 'Tiền mặt' } },
    { op: 'upsert', sheet: 'pay', row: { id: 'p_1', the: 'c_a', so_tien: 100 } },
    { op: 'upsert', sheet: 'tx', row: { id: 't_1', ngay: '2026-12-09', so_tien: 35000, nhom: 'Khác', nguon: 'Tiền mặt' } },
  ]);
  await flush();
  assert.deepEqual(posted.map((o) => o.op === 'settings' ? Object.keys(o.data) : o.sheet), [['danh_sach_nguon'], 'tx']);
  assert.match(syncStatus().text, /Apps Script cần cập nhật.*2 chờ đồng bộ/);

  await refresh(); // bản tải về không có thẻ: thao tác đang giữ được áp lại
  assert.match(state.settings.the_tin_dung, /Thẻ A/);
  assert.deepEqual(state.payments.map((p) => p.id), ['p_1']);

  version = 2; posted.length = 0;
  await refresh();
  await flush();
  assert.deepEqual(posted.map((o) => o.op === 'settings' ? Object.keys(o.data) : o.sheet), [['the_tin_dung'], 'pay']);
  assert.equal(syncStatus().text, 'Đã đồng bộ');
});
