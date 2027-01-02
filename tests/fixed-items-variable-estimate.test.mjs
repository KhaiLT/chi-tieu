// Khoản cố định thay đổi mỗi tháng (điện nước): ghi trước số tạm tính, nhắc nhập số thật.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};
mem.set('ct.session', JSON.stringify({ token: 't', uid: 'u1', email: 'a@example.com', onboarded: true }));

const { state, fixedItems, VARIABLE_FIXED } = await import('../js/store.js');
const { fixedStatus, estimateNote, withoutEstimateMark, isEstimate } = await import('../js/calc-month.js');

const LINES = [
  'Tiền nhà | 2740000 | Nhà, điện nước | Tài khoản',
  `Điện nước | 597000 | Nhà, điện nước | Tài khoản | ${VARIABLE_FIXED}`,
].join('\n');
const tx = (ngay, so_tien, ghi_chu) => ({ id: `t-${ghi_chu}`, ngay, so_tien, nhom: 'Nhà, điện nước', nguon: 'Tài khoản', ghi_chu, co_dinh: true });

test('đọc cột thứ năm: chỉ "thay đổi" là khoản tạm tính; dòng cũ bốn cột vẫn là khoản cố định thường', () => {
  state.settings = { ...state.settings, khoan_co_dinh: LINES };
  assert.deepEqual(fixedItems().map((f) => [f.ten, f.so_tien, f.bien_dong]), [['Tiền nhà', 2740000, false], ['Điện nước', 597000, true]]);
});

test('dòng tạm tính được coi là đã thêm (không nhắc thêm lần nữa) và được trả về để nhắc nhập số thật', () => {
  state.settings = { ...state.settings, khoan_co_dinh: LINES };
  const data = { tx: [tx('2026-12-10', 2740000, 'Tiền nhà'), tx('2026-12-10', 597000, estimateNote('Điện nước'))] };
  const st = fixedStatus(data, '2026-12', fixedItems());
  assert.deepEqual(st.map((f) => f.added), [true, true]);
  assert.equal(st[0].estimate, null);
  assert.equal(st[1].estimate.so_tien, 597000);
});

test('chốt số thật (ghi chú bỏ đuôi tạm tính) thì hết nhắc; tháng sau chưa thêm thì nhắc lại', () => {
  state.settings = { ...state.settings, khoan_co_dinh: LINES };
  const data = { tx: [tx('2026-12-10', 612000, 'Điện nước')] };
  const dec = fixedStatus(data, '2026-12', fixedItems())[1];
  assert.equal(dec.added, true);
  assert.equal(dec.estimate, null);
  assert.equal(fixedStatus(data, '2027-01', fixedItems())[1].added, false);
});

test('đuôi tạm tính: chỉ bỏ đúng đuôi, chỉ tính với dòng cố định', () => {
  assert.equal(withoutEstimateMark(estimateNote('Điện nước')), 'Điện nước');
  assert.equal(withoutEstimateMark('Cơm (tạm tính) trưa'), 'Cơm (tạm tính) trưa');
  assert.equal(isEstimate(tx('2026-12-10', 1, estimateNote('Điện nước'))), true);
  assert.equal(isEstimate({ ...tx('2026-12-10', 1, estimateNote('Điện nước')), co_dinh: false }), false);
  assert.equal(isEstimate(null), false);
});

const { dueDateIn, periodRange } = await import('../js/calc-pay-period.js');

test('ngày trả: đọc cột thứ sáu (cột thứ năm có thể trống); ngoài 1–31 coi như chưa đặt', () => {
  state.settings = { ...state.settings, khoan_co_dinh: 'Tiền nhà | 2740000 | Nhà | TK |  | 27\nA | 1 | Nhà | TK | thay đổi | 45\nB | 1 | Nhà | TK' };
  assert.deepEqual(fixedItems().map((f) => [f.han, f.bien_dong]), [[27, false], [0, true], [0, false]]);
});

test('ngày trả trong kỳ: lần đầu gặp ngày đó từ đầu kỳ, kẹp vào cuối kỳ', () => {
  assert.equal(dueDateIn(periodRange('2026-12', 10), 27), '2026-12-27');
  assert.equal(dueDateIn(periodRange('2026-12', 10), 5), '2027-01-05');
  assert.equal(dueDateIn(periodRange('2026-12', 1), 5), '2026-12-05');
  assert.equal(dueDateIn(periodRange('2027-02', 1), 31), '2027-02-28');
  assert.equal(dueDateIn(periodRange('2027-01', 31), 28), '2027-02-27', 'kỳ 31/1 – 27/2 không có ngày 28/2');
});

test('khoản trả ngày 27, lương ngày 10: xem theo tháng hay theo kỳ đều ghi 27/12 và không nhắc trùng', () => {
  const items = [{ ten: 'Tiền nhà', so_tien: 2740000, han: 27 }, { ten: 'Netflix', so_tien: 65000, han: 0 }];
  const opts = (payday) => ({ payday, defaultDue: 10 });
  assert.deepEqual(fixedStatus({ tx: [] }, '2026-12', items, opts(1)).map((f) => f.ngay), ['2026-12-27', '2026-12-10']);
  assert.deepEqual(fixedStatus({ tx: [] }, '2026-12', items, opts(10)).map((f) => f.ngay), ['2026-12-27', '2026-12-10']);
  // Dòng cũ ghi ngày 1 (trước khi có ngày trả) vẫn được nhận là đã thêm cho tháng đó
  const data = { tx: [tx('2026-12-01', 2740000, 'Tiền nhà'), tx('2026-12-01', 65000, 'Netflix')] };
  assert.deepEqual(fixedStatus(data, '2026-12', items, opts(10)).map((f) => f.added), [true, true]);
  assert.deepEqual(fixedStatus(data, '2027-01', items, opts(10)).map((f) => f.added), [false, false]);
});

test('ngày trả trước ngày lương: xem theo kỳ thì khoản thuộc tháng sau (tiền trả từ lương kỳ này)', () => {
  const items = [{ ten: 'Gửi xe', so_tien: 150000, han: 5 }];
  const st = fixedStatus({ tx: [tx('2026-12-05', 150000, 'Gửi xe')] }, '2026-12', items, { payday: 10, defaultDue: 10 });
  assert.equal(st[0].ngay, '2027-01-05');
  assert.equal(st[0].added, false, 'dòng 5/12 thuộc kỳ 11, kỳ 12 cần khoản ngày 5/1');
});

test('mọi cặp ngày lương / ngày trả: ngày trả nằm trong kỳ, mỗi kỳ một tháng dương lịch riêng nên không kỳ nào bị bỏ sót', () => {
  const months = Array.from({ length: 48 }, (_, i) => `${2026 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
  for (let payday = 1; payday <= 31; payday++) {
    for (let han = 1; han <= 31; han++) {
      const due = months.map((ym) => {
        const p = periodRange(ym, payday);
        const [{ ngay }] = fixedStatus({ tx: [] }, ym, [{ ten: 'Tiền nhà', so_tien: 1, han }], { payday, defaultDue: payday });
        assert.ok(ngay >= p.start && ngay <= p.end, `lương ${payday}, trả ${han}, kỳ ${ym}: ${ngay}`);
        return ngay.slice(0, 7);
      });
      assert.equal(new Set(due).size, months.length, `lương ${payday}, trả ${han}`);
    }
  }
});

const { guessFixedGroup } = await import('../js/screens/settings-sections.js');

test('đoán nhóm theo tên khoản cố định, chỉ trong các nhóm đang có', () => {
  const cats = ['Ăn uống', 'Cà phê, nước uống', 'Nhà, điện nước', 'Dịch vụ, đăng ký', 'Trả góp'];
  assert.equal(guessFixedGroup('Điện nước', cats), 'Nhà, điện nước', 'không rơi vào "nước" của Cà phê, nước uống');
  assert.equal(guessFixedGroup('Tiền nhà', cats), 'Nhà, điện nước', '"tiền" không bị hiểu là nguồn Tiền mặt');
  assert.equal(guessFixedGroup('Netflix', cats), 'Dịch vụ, đăng ký');
  assert.equal(guessFixedGroup('Trả góp TikTok', cats), 'Trả góp');
  assert.equal(guessFixedGroup('Điện nước', ['Ăn uống', 'Nhà cửa']), null, 'không có nhóm hợp thì giữ nguyên lựa chọn');
  assert.equal(guessFixedGroup('Học phí', cats), null);
});

test('đoán nhóm khoản cố định: "tiền điện thoại" không phải tiền điện; "an" không dấu không thành "ăn"', () => {
  const cats = ['Ăn uống', 'Nhà, điện nước', 'Dịch vụ, đăng ký'];
  assert.equal(guessFixedGroup('Tiền điện thoại', cats), 'Dịch vụ, đăng ký');
  assert.equal(guessFixedGroup('Tiền điện', cats), 'Nhà, điện nước');
  assert.equal(guessFixedGroup('Phí an ninh', cats), null);
  assert.equal(guessFixedGroup('Quỹ an sinh', cats), null);
  assert.equal(guessFixedGroup('Ăn trưa công ty', cats), 'Ăn uống', 'gõ có dấu vẫn đoán');
});
