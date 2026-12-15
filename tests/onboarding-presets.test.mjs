import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG, LIFESTYLES, presetCategories, budgetSplit, SUGGESTED_FIXED, CATALOG_QUICK,
} from '../js/onboarding-presets.js';
import { parseQuick } from '../js/quick-parse.js';
import { CATEGORY_RULES, DEFAULT_BUDGETS, DEFAULT_SETTINGS } from '../js/defaults.js';
import { OWNER_BUDGETS } from '../tools/dev-owner-sample-data.mjs';

const names = CATALOG.map((c) => c.nhom);
const sum = (list) => list.reduce((a, b) => a + b.ngan_sach_thang, 0);

test('danh mục: tên không trùng, mọi nhóm của kiểu sống, khoản cố định và thẻ gợi ý đều có trong danh mục', () => {
  assert.equal(new Set(names).size, names.length);
  LIFESTYLES.forEach((l) => Object.keys(l.weights).forEach((n) => assert.ok(names.includes(n), `${l.id}: ${n}`)));
  SUGGESTED_FIXED.forEach((f) => assert.ok(names.includes(f.nhom), f.ten));
  CATALOG_QUICK.forEach((q) => assert.ok(names.includes(q.nhom), q.ghi_chu));
});

test('mặc định không còn dữ liệu riêng của chủ Sheet cũ', () => {
  assert.deepEqual(DEFAULT_BUDGETS, [{ nhom: 'Khác', ngan_sach_thang: 0 }]);
  assert.equal(DEFAULT_SETTINGS.thu_nhap, 0);
  assert.equal(DEFAULT_SETTINGS.khoan_co_dinh, '');
});

test('chọn sẵn theo kiểu sống, giữ thứ tự danh mục, luôn có "Khác"', () => {
  const student = presetCategories('student');
  assert.ok(student.includes('Học tập') && student.includes('Ăn uống'));
  assert.ok(!student.includes('Con cái'));
  assert.ok(presetCategories('family').includes('Con cái'));
  LIFESTYLES.forEach((l) => {
    const list = presetCategories(l.id);
    assert.equal(list[list.length - 1], 'Khác');
    assert.deepEqual(list, names.filter((n) => list.includes(n)));
  });
  assert.deepEqual(presetCategories('khong-co'), ['Khác']);
});

test('chia ngân sách: bội 10.000đ, tổng đúng bằng số tiêu được', () => {
  for (const l of LIFESTYLES) {
    for (const total of [16000000, 7345000, 0, 90000]) {
      const out = budgetSplit(presetCategories(l.id), total, l.id);
      assert.equal(sum(out), total, `${l.id} ${total}`);
      out.filter((b) => b.nhom !== 'Khác').forEach((b) => assert.equal(b.ngan_sach_thang % 10000, 0));
    }
  }
  const st = budgetSplit(presetCategories('student'), 10000000, 'student');
  const of = (n) => st.find((b) => b.nhom === n).ngan_sach_thang;
  assert.ok(of('Ăn uống') > of('Giải trí'), 'theo trọng số');
});

test('chia ngân sách: nhóm thêm tay nhận trọng số mặc định, khoản tối thiểu giữ trước', () => {
  const out = budgetSplit(['Ăn uống', 'Mèo nhà tôi', 'Khác'], 5000000, 'student');
  assert.ok(out[1].ngan_sach_thang > 0);
  assert.equal(sum(out), 5000000);
  const fl = budgetSplit(['Nhà, điện nước', 'Ăn uống', 'Khác'], 6000000, 'single', { 'Nhà, điện nước': 3500000 });
  assert.ok(fl[0].ngan_sach_thang >= 3500000);
  assert.equal(sum(fl), 6000000);
  const over = budgetSplit(['Nhà, điện nước', 'Khác'], 1000000, 'single', { 'Nhà, điện nước': 3000000 });
  assert.deepEqual(over.map((b) => b.ngan_sach_thang), [3000000, 0], 'khoản cố định lớn hơn số tiêu được');
  assert.deepEqual(budgetSplit([], 1000000, 'single'), []);
});

test('gõ nhanh: cùng một câu rơi đúng nhóm của từng người', () => {
  const owner = { categories: [...OWNER_BUDGETS.map((b) => b.nhom), 'Khác'] };
  const fresh = { categories: presetCategories('single') };
  const family = { categories: presetCategories('family') };
  const student = { categories: presetCategories('student') };
  const nhom = (t, ctx) => parseQuick(t, ctx).nhom;
  assert.equal(nhom('cafe 35', owner), 'Cà phê, nước uống');
  assert.equal(nhom('cafe 35', fresh), 'Cà phê, nước uống');
  assert.equal(nhom('cơm 90', owner), 'Ăn trưa');
  assert.equal(nhom('cơm 90', fresh), 'Ăn uống');
  assert.equal(nhom('cát mèo 65', owner), 'Mèo');
  assert.equal(nhom('cát mèo 65', fresh), null, 'không có nhóm thú cưng');
  assert.equal(nhom('đi chợ 200', fresh), 'Đi chợ, siêu thị');
  assert.equal(nhom('đi chợ 200', owner), 'Ăn tối, đi chợ');
  assert.equal(nhom('ăn với bạn 150', fresh), 'Ăn uống');
  assert.equal(nhom('nhậu 300', fresh), 'Bạn bè');
  assert.equal(nhom('tiền trọ 2tr', student), 'Nhà, điện nước');
  assert.equal(nhom('tiền nước 100', fresh), 'Nhà, điện nước');
  assert.notEqual(nhom('trà sữa 45', family), 'Con cái', 'gia đình không chọn sẵn nhóm cà phê');
  assert.equal(nhom('sữa bột 300', family), 'Con cái');
  assert.equal(nhom('bỉm sữa 300', family), 'Con cái');
  assert.equal(nhom('học thêm 500', family), 'Con cái');
  assert.equal(nhom('học phí 3tr', student), 'Học tập');
  assert.equal(nhom('quà sinh nhật 300', fresh), 'Hiếu hỉ, quà');
  assert.equal(nhom('thuốc 80', family), 'Sức khoẻ');
  assert.equal(nhom('thuốc 80', owner), 'Phát sinh (quà, đám cưới…)');
});

test('gõ nhanh: cụm dễ trùng khi gõ không dấu không rơi nhầm nhóm', () => {
  const single = { categories: presetCategories('single') };
  const family = { categories: presetCategories('family') };
  const owner = { categories: [...OWNER_BUDGETS.map((b) => b.nhom), 'Khác'] };
  const nhom = (t, ctx) => parseQuick(t, ctx).nhom;
  assert.equal(nhom('bánh mì thịt 25', single), 'Ăn uống');
  assert.equal(nhom('bún thịt nướng 40', family), 'Ăn uống');
  assert.equal(nhom('cơm rau 35', single), 'Ăn uống');
  assert.equal(nhom('sữa cho con 300', family), 'Con cái');
  assert.equal(nhom('do choi cho con 200', family), 'Con cái');
  assert.equal(nhom('grab qua app 40', single), 'Đi lại, xăng xe');
  assert.equal(nhom('banh mi cho em 20', { categories: [...presetCategories('single'), 'Thú cưng'] }), 'Ăn uống');
  assert.equal(nhom('đồ ăn mèo 50', { categories: [...presetCategories('single'), 'Thú cưng'] }), 'Thú cưng');
  assert.equal(nhom('tro choi 100', owner), null);
});

test('gõ nhanh: nguồn mới "Tài khoản ngân hàng" nhận "ck"', () => {
  const ctx = { categories: ['Khác'], sources: ['Tài khoản ngân hàng', 'Tiền mặt'] };
  assert.equal(parseQuick('điện 500 ck', ctx).nguon, 'Tài khoản ngân hàng');
  assert.equal(parseQuick('cafe 30 chuyển khoản', { ...ctx, sources: ['Tài khoản chính'] }).nguon, 'Tài khoản chính');
});

test('quy tắc từ khoá: mọi nhóm danh mục (trừ "Khác") có quy tắc', () => {
  const ruled = new Set(CATEGORY_RULES.map(([n]) => n));
  names.filter((n) => n !== 'Khác').forEach((n) => assert.ok(ruled.has(n), n));
});
