import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAmountInput, amountInputText, frequentAmounts, amountSuggestions, amountToken, lastBareNumber,
} from '../js/calc-amount-suggest.js';
import { parseQuick } from '../js/core.js';

const TODAY = '2026-12-09';
const tx = [
  ...Array(5).fill({ nhom: 'Cà phê, nước uống', so_tien: 45000, ngay: '2026-12-01' }),
  ...Array(3).fill({ nhom: 'Cà phê, nước uống', so_tien: 35000, ngay: '2026-11-20' }),
  { nhom: 'Cà phê, nước uống', so_tien: 60000, ngay: '2026-12-02' }, // chỉ 1 lần → không tính là hay dùng
  ...Array(2).fill({ nhom: 'Ăn trưa', so_tien: 90000, ngay: '2026-12-03' }),
  ...Array(4).fill({ nhom: 'Cà phê, nước uống', so_tien: 50000, ngay: '2026-08-01' }), // quá 90 ngày
  ...Array(3).fill({ nhom: 'Nhà, điện nước', so_tien: 2900000, ngay: '2026-12-01', co_dinh: true }),
];
const values = (list) => list.map((s) => s.value);

test('ô số tiền: dưới 1000 tính theo nghìn, gõ đủ số hay có dấu ngăn nghìn thì lưu đúng số đó', () => {
  const v = (s, unit) => parseAmountInput(s, unit)?.value ?? null;
  assert.equal(v('35'), 35000);
  assert.equal(v('200000'), 200000, 'gõ đủ 200000 không bị nhân thành 200tr');
  assert.equal(v('1.500.000'), 1500000, 'nhiều dấu chấm không bị cắt');
  assert.equal(v('200.000'), 200000);
  assert.equal(v('1,5'), 1500);
  assert.equal(v('2000'), 2000);
  assert.equal(v('21', 1e6), 21000000);
  assert.equal(v('21000000', 1e6), 21000000);
  assert.equal(v('1,5', 1e6), 1500000);
  for (const bad of ['', '0', '35k', '1.500.', '1..5', 'abc']) assert.equal(v(bad), null, bad);
});

test('ô số tiền và câu gõ nhanh đọc cùng một con số', () => {
  for (const s of ['35', '90', '999', '1000', '2000', '200000', '1,5', '2.5', '200.000', '1.500.000', '1,500', '13.900.000']) {
    assert.equal(parseAmountInput(s).value, parseQuick(`cafe ${s}`).so_tien, s);
  }
});

test('chữ hiện trong ô đọc lại ra đúng số tiền', () => {
  assert.equal(amountInputText(35000), '35');
  assert.equal(amountInputText(1500), '1,5');
  assert.equal(amountInputText(2000000), '2.000.000');
  assert.equal(amountInputText(0), '');
  for (const unit of [1000, 1e6]) {
    for (const v of [500, 1100, 1234, 1500, 35000, 45500, 999000, 1000000, 1250000, 2900000, 13900000, 21000000, 1234000, 250000000]) {
      assert.equal(parseAmountInput(amountInputText(v, unit), unit).value, v, `${v} @${unit}`);
    }
  }
});

test('frequentAmounts: theo nhóm, trong 90 ngày, lặp ≥ 2 lần, bỏ khoản cố định', () => {
  assert.deepEqual(frequentAmounts(tx, 'Cà phê, nước uống', TODAY), [45000, 35000]);
  assert.deepEqual(frequentAmounts(tx, null, TODAY), [45000, 35000, 90000]);
});

test('gõ số trần: cách hiểu mặc định đứng đầu, sau đó ×10 và ×100', () => {
  const s = amountSuggestions('35', { tx: [], today: TODAY });
  assert.deepEqual(values(s), [35000, 350000, 3500000]);
  assert.equal(s[0].primary, true);
});

test('gõ dở "4" → gợi ý 45K hay dùng của nhóm ngay sau cách hiểu mặc định', () => {
  const s = amountSuggestions('4', { tx, nhom: 'Cà phê, nước uống', today: TODAY });
  assert.deepEqual(values(s), [4000, 45000, 40000, 400000]);
  assert.equal(s[1].learned, true);
});

test('chưa gõ gì → số tiền hay dùng của nhóm', () => {
  assert.deepEqual(values(amountSuggestions('', { tx, nhom: 'Ăn trưa', today: TODAY })), [90000]);
});

test('số thập phân "1,5" vẫn có gợi ý 1,5tr', () => {
  assert.deepEqual(values(amountSuggestions('1,5', { today: TODAY })), [1500, 1500000, 15000, 150000]);
});

test('không gợi ý cách hiểu vô lý trên 100tr', () => {
  assert.deepEqual(values(amountSuggestions('900', { today: TODAY })), [900000, 9000000, 90000000]);
  assert.deepEqual(values(amountSuggestions('200000', { today: TODAY })), [200000]);
});

test('gõ đủ số đồng: số đó là cách hiểu mặc định (đúng số sẽ lưu), kèm cách hiểu theo nghìn', () => {
  const s = amountSuggestions('2000', { today: TODAY });
  assert.deepEqual(values(s), [2000, 2000000]);
  assert.equal(s[0].primary, true);
  assert.deepEqual(values(amountSuggestions('1.500.000', { today: TODAY })), [1500000]);
});

test('đơn vị triệu (ô thu nhập): "21" → 21tr đứng đầu', () => {
  const s = amountSuggestions('21', { unit: 1e6, today: TODAY });
  assert.equal(s[0].value, 21000000);
});

test('amountToken quay vòng đúng qua parseQuick', () => {
  for (const v of [35000, 350000, 3500000, 1250000, 13900000, 1500]) {
    assert.equal(parseQuick(`cafe ${amountToken(v)}`).so_tien, v, `token ${amountToken(v)}`);
  }
});

test('lastBareNumber tìm số trần cuối câu, bỏ qua số có đơn vị', () => {
  assert.deepEqual(lastBareNumber('cafe 35'), { raw: '35', start: 5, end: 7 });
  assert.equal(lastBareNumber('shopee 320k momo'), null);
  assert.equal(lastBareNumber('cafe 3 thẻ').raw, '3');
});

test('fmtAmount rút gọn mà không làm tròn: nút Lưu và thông báo nói đúng số sẽ lưu', async () => {
  const { fmtAmount } = await import('../js/ui/amount-field.js');
  assert.equal(fmtAmount(45000), '45K');
  assert.equal(fmtAmount(1500000), '1,5tr');
  assert.equal(fmtAmount(1500), '1.500đ');
  assert.equal(fmtAmount(1550000), '1.550.000đ');
  assert.equal(fmtAmount(1250000), '1.250.000đ');
});
