import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuick, parseAmountToken } from '../js/quick-parse.js';
import { fmtVND, fmtShort, parseThousands, fmtDayHeader, addMonths, daysInMonth } from '../js/format.js';
// Sheet lập từ bản một người dùng: nhóm và nguồn riêng của chủ Sheet.
import { OWNER_BUDGETS, OWNER_SETTINGS as DEFAULT_SETTINGS } from '../tools/dev-owner-sample-data.mjs';

const DEFAULT_BUDGETS = [...OWNER_BUDGETS, { nhom: 'Khác', ngan_sach_thang: 0 }];

const ctx = {
  categories: DEFAULT_BUDGETS.map((b) => b.nhom),
  sources: DEFAULT_SETTINGS.danh_sach_nguon.split(',').map((s) => s.trim()),
};
const p = (t) => parseQuick(t, ctx);

test('câu mẫu trong yêu cầu', () => {
  assert.deepEqual(p('cơm 90'), { so_tien: 90000, nhom: 'Ăn trưa', nguon: null, ghi_chu: 'Cơm' });
  assert.deepEqual(p('cafe 35 thẻ'), { so_tien: 35000, nhom: 'Cà phê, nước uống', nguon: 'Thẻ tín dụng', ghi_chu: 'Cafe' });
  assert.deepEqual(p('đi chợ 150 tiền mặt'), { so_tien: 150000, nhom: 'Ăn tối, đi chợ', nguon: 'Tiền mặt', ghi_chu: 'Đi chợ' });
  assert.deepEqual(p('shopee 320k momo'), { so_tien: 320000, nhom: 'Mua online (Shopee/TikTok)', nguon: 'Ví điện tử', ghi_chu: 'Shopee' });
  assert.deepEqual(p('quà cưới 1.5tr'), { so_tien: 1500000, nhom: 'Phát sinh (quà, đám cưới…)', nguon: null, ghi_chu: 'Quà cưới' });
});

test('các kiểu viết số tiền', () => {
  const v = (t) => parseAmountToken(t)?.value;
  assert.equal(v('35'), 35000);
  assert.equal(v('450k'), 450000);
  assert.equal(v('450K'), 450000);
  assert.equal(v('1.5tr'), 1500000);
  assert.equal(v('1,5tr'), 1500000);
  assert.equal(v('2tr5'), 2500000);
  assert.equal(v('1tr25'), 1250000);
  assert.equal(v('90.000'), 90000);
  assert.equal(v('35000đ'), 35000);
  assert.equal(v('35.000đ'), 35000);
  assert.equal(v('35000'), 35000);
  assert.equal(v('cafe'), undefined);
  assert.equal(p('trà sữa 45 k').so_tien, 45000);
  assert.equal(p('cơm 2 người 180').so_tien, 180000, 'nhiều số → lấy số cuối');
  assert.equal(p('cơm').so_tien, 0);
});

test('nhận nhóm theo từ khoá, ưu tiên cụm cụ thể', () => {
  const nhom = (t) => p(t).nhom;
  assert.equal(nhom('ăn với bạn gái 450'), 'Ăn với bạn gái');
  assert.equal(nhom('nhậu 200'), 'Bạn bè');
  assert.equal(nhom('cơm tối 70'), 'Ăn tối, đi chợ');
  assert.equal(nhom('trà sữa 45'), 'Cà phê, nước uống');
  assert.equal(nhom('grab 45'), 'Xăng xe');
  assert.equal(nhom('gửi xe 5'), 'Xăng xe');
  assert.equal(nhom('sân cầu 120'), 'Cầu lông');
  assert.equal(nhom('cát mèo 65'), 'Mèo');
  assert.equal(nhom('netflix 65'), 'Dịch vụ, đăng ký');
  assert.equal(nhom('thuốc 80'), 'Phát sinh (quà, đám cưới…)');
  assert.equal(nhom('trả góp tiktok 720'), 'Trả góp');
  assert.equal(nhom('tiền điện 500'), 'Nhà, điện nước');
  assert.equal(nhom('người yêu 300'), 'Ăn với bạn gái');
  assert.equal(nhom('abc 20'), null);
});

test('gõ không dấu vẫn nhận ra', () => {
  assert.equal(p('ca phe 30').nhom, 'Cà phê, nước uống');
  assert.equal(p('xang 50').nhom, 'Xăng xe');
  assert.equal(p('com 90 tien mat').nguon, 'Tiền mặt');
  assert.equal(p('pho 50').nhom, 'Ăn trưa');
});

test('nhận nguồn và bỏ khỏi ghi chú', () => {
  assert.deepEqual(p('grab 45 bằng thẻ'), { so_tien: 45000, nhom: 'Xăng xe', nguon: 'Thẻ tín dụng', ghi_chu: 'Grab' });
  assert.equal(p('shopeepay shopee 100').nguon, 'Ví điện tử');
  assert.equal(p('shopeepay shopee 100').nhom, 'Mua online (Shopee/TikTok)');
  assert.equal(p('cafe 35 visa').nguon, 'Thẻ tín dụng');
  assert.equal(p('cafe 35 zalopay').nguon, 'Ví điện tử');
  assert.equal(parseQuick('cafe 35 thẻ', { ...ctx, sources: ['Tiền mặt'] }).nguon, null, 'nguồn không có trong danh sách');
});

test('định dạng tiền Việt Nam', () => {
  assert.equal(fmtVND(1250000), '1.250.000đ');
  assert.equal(fmtVND(0), '0đ');
  assert.equal(fmtVND(-35000), '−35.000đ');
  assert.equal(fmtShort(13900000), '13,9tr');
  assert.equal(fmtShort(16000000), '16tr');
  assert.equal(fmtShort(450000), '450K');
  assert.equal(parseThousands('35'), 35000);
  assert.equal(parseThousands('1,5'), 1500);
  assert.equal(parseThousands(''), 0);
});

test('tiện ích ngày tháng', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(daysInMonth('2028-02'), 29);
  assert.equal(fmtDayHeader('2026-12-09', '2026-12-09'), 'Hôm nay');
  assert.equal(fmtDayHeader('2026-12-08', '2026-12-09'), 'Hôm qua');
  assert.equal(fmtDayHeader('2026-12-02', '2026-12-09'), 'Thứ Tư, 02/12');
});
