import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAppsScript } from '../tools/fake-apps-script.mjs';

const TOKEN = 'test-token';
const row = (id, extra = {}) => ({
  id, ngay: '2026-12-09', so_tien: 35000, nhom: 'Cà phê, nước uống', nguon: 'Thẻ tín dụng',
  ghi_chu: 'Cafe', co_dinh: false, nhom_bill: '', tao_luc: '2026-12-09 08:00:00', ...extra,
});

function fresh() {
  const app = loadAppsScript({ token: TOKEN });
  app.ctx.setup();
  return app;
}

test('setup tạo đủ sheet, tiêu đề, dữ liệu mặc định; chạy lại không mất dữ liệu', () => {
  const app = fresh();
  const names = app.ss.getSheets().map((s) => s.getName());
  assert.deepEqual(names, ['GiaoDich', 'CongNo', 'TatToan', 'CaiDat', 'NganSach', 'TongHop'], 'Sheet1 trống bị xoá');
  assert.deepEqual(app.ss.getSheetByName('GiaoDich').getRange(1, 1, 1, 9).getValues()[0],
    ['id', 'ngay', 'so_tien', 'nhom', 'nguon', 'ghi_chu', 'co_dinh', 'nhom_bill', 'tao_luc']);
  const data = app.get({ action: 'all', token: TOKEN }).data;
  assert.equal(data.settings.thu_nhap, 21000000);
  assert.equal(data.settings.tiet_kiem, 5000000);
  assert.equal(data.budgets.length, 14);
  assert.equal(data.budgets[0].nhom, 'Nhà, điện nước');

  app.post({ token: TOKEN, ops: [{ op: 'upsert', sheet: 'tx', row: row('t1') }] });
  app.ctx.setup();
  assert.equal(app.get({ action: 'all', token: TOKEN }).data.tx.length, 1);
  assert.equal(app.ss.getSheetByName('CaiDat').getLastRow(), 5, 'không nhân đôi cài đặt');
});

test('sai token hoặc chưa đặt token thì từ chối', () => {
  const app = fresh();
  assert.deepEqual(app.get({ action: 'all', token: 'sai' }), { ok: false, error: 'unauthorized', message: 'Sai token' });
  assert.equal(app.get({ action: 'all' }).error, 'unauthorized');
  assert.equal(app.post({ token: 'sai', ops: [] }).error, 'unauthorized');
  assert.equal(app.post('không phải json').error, 'bad_request');
  assert.deepEqual(app.get({ action: 'ping', token: TOKEN }), { ok: true, v: 3 });

  const noSecret = loadAppsScript({ token: null });
  noSecret.ctx.setup();
  assert.equal(noSecret.get({ action: 'all', token: '' }).error, 'no_secret');
});

test('upsert lặp lại không tạo dòng trùng; ngày giữ dạng văn bản', () => {
  const app = fresh();
  const ops = [{ op: 'upsert', sheet: 'tx', row: row('t1') }, { op: 'upsert', sheet: 'tx', row: row('t2', { so_tien: 90000 }) }];
  app.post({ token: TOKEN, ops });
  app.post({ token: TOKEN, ops }); // gửi lại sau khi mất mạng
  app.post({ token: TOKEN, ops: [{ op: 'upsert', sheet: 'tx', row: row('t1', { so_tien: 40000, co_dinh: true }) }] });
  const { tx } = app.get({ action: 'all', token: TOKEN }).data;
  assert.equal(tx.length, 2);
  assert.deepEqual(tx[0], row('t1', { so_tien: 40000, co_dinh: true }));
  const cell = app.ss.getSheetByName('GiaoDich').getRange(2, 2).getValues()[0][0];
  assert.equal(typeof cell, 'string', 'ô ngày không bị Sheets đổi thành Date');
});

test('xoá theo id, xoá lại không lỗi; ghi chú dạng công thức được giữ nguyên chữ', () => {
  const app = fresh();
  app.post({ token: TOKEN, ops: ['a', 'b', 'c'].map((id) => ({ op: 'upsert', sheet: 'tx', row: row(id, { ghi_chu: id === 'b' ? '=1+1' : id }) })) });
  assert.equal(app.get({ action: 'all', token: TOKEN }).data.tx[1].ghi_chu, '=1+1');
  const res = app.post({ token: TOKEN, ops: [{ op: 'delete', sheet: 'tx', id: 'b' }, { op: 'delete', sheet: 'tx', id: 'b' }] });
  assert.equal(res.ok, true);
  const ids = app.get({ action: 'all', token: TOKEN }).data.tx.map((r) => r.id);
  assert.deepEqual(ids, ['a', 'c']);
  app.post({ token: TOKEN, ops: [{ op: 'upsert', sheet: 'tx', row: row('d') }] });
  assert.deepEqual(app.get({ action: 'all', token: TOKEN }).data.tx.map((r) => r.id), ['a', 'c', 'd']);
});

test('công nợ: đánh dấu đã trả', () => {
  const app = fresh();
  const d = { id: 'n1', nhom_bill: 'b1', nguoi: 'An', so_tien: 150000, ghi_chu: '', ngay: '2026-12-09', loai: 'chia_bill', nguon: 'Thẻ tín dụng', da_tra: false, ngay_tra: '', tao_luc: '2026-12-09 20:00:00' };
  app.post({ token: TOKEN, ops: [{ op: 'upsert', sheet: 'debt', row: d }] });
  app.post({ token: TOKEN, ops: [{ op: 'upsert', sheet: 'debt', row: { ...d, da_tra: true, ngay_tra: '2026-12-12' } }] });
  const { debts } = app.get({ action: 'all', token: TOKEN }).data;
  assert.equal(debts.length, 1);
  assert.equal(debts[0].da_tra, true);
  assert.equal(debts[0].ngay_tra, '2026-12-12');
});

test('cài đặt và ngân sách', () => {
  const app = fresh();
  app.post({ token: TOKEN, ops: [
    { op: 'settings', data: { thu_nhap: 25000000, danh_sach_nguon: 'Tiền mặt, Thẻ tín dụng', khoa_la: 'x' } },
    { op: 'budgets', data: [{ nhom: 'Ăn trưa', ngan_sach_thang: 2000000 }, { nhom: 'Gym', ngan_sach_thang: 500000 }] },
  ] });
  const { settings, budgets } = app.get({ action: 'all', token: TOKEN }).data;
  assert.equal(settings.thu_nhap, 25000000);
  assert.equal(settings.tiet_kiem, 5000000);
  assert.equal(settings.danh_sach_nguon, 'Tiền mặt, Thẻ tín dụng');
  assert.equal(settings.khoa_la, undefined, 'khoá lạ bị bỏ qua');
  assert.equal(budgets.length, 15, 'gộp theo tên nhóm, không xoá nhóm khác');
  assert.deepEqual(budgets[1], { nhom: 'Ăn trưa', ngan_sach_thang: 2000000 });
  assert.deepEqual(budgets[0], { nhom: 'Nhà, điện nước', ngan_sach_thang: 2900000 });
  assert.deepEqual(budgets[14], { nhom: 'Gym', ngan_sach_thang: 500000 });
});

test('thẻ ghi nhanh (the_nhanh) và danh sách dài trên 500 ký tự lưu đủ', () => {
  const app = fresh();
  const cards = ['Cafe sáng | 35000 | Cà phê, nước uống | Thẻ tín dụng', 'Cơm trưa | 90000 | Ăn trưa | Tiền mặt'].join('\n');
  const fixed = Array.from({ length: 14 }, (_, i) => `Khoản cố định số ${i + 1} | ${100000 + i} | Dịch vụ, đăng ký | Tài khoản chính`).join('\n');
  assert.ok(fixed.length > 500);
  app.post({ token: TOKEN, ops: [{ op: 'settings', data: { the_nhanh: cards, khoan_co_dinh: fixed } }] });
  let { settings } = app.get({ action: 'all', token: TOKEN }).data;
  assert.equal(settings.the_nhanh, cards);
  assert.equal(settings.khoan_co_dinh, fixed, 'không bị cắt ở 500 ký tự');
  // Quá giới hạn: bỏ dòng cuối chứ không cắt giữa số tiền
  const huge = Array.from({ length: 120 }, (_, i) => `Khoản dài ${i} | ${2900000 + i} | Nhà, điện nước | Tài khoản chính`).join('\n');
  app.post({ token: TOKEN, ops: [{ op: 'settings', data: { khoan_co_dinh: huge } }] });
  ({ settings } = app.get({ action: 'all', token: TOKEN }).data);
  assert.ok(settings.khoan_co_dinh.length <= 5000);
  assert.ok(huge.startsWith(settings.khoan_co_dinh + '\n'), 'chỉ bỏ nguyên các dòng cuối');
  // Xoá hết thẻ vẫn giữ dòng (chuỗi rỗng) để máy khác biết người dùng đã chủ động để trống
  app.post({ token: TOKEN, ops: [{ op: 'settings', data: { the_nhanh: '' } }] });
  ({ settings } = app.get({ action: 'all', token: TOKEN }).data);
  assert.equal(settings.the_nhanh, '');
});

test('thao tác hỏng bị bỏ qua, không chặn thao tác khác', () => {
  const app = fresh();
  const res = app.post({ token: TOKEN, ops: [
    { op: 'upsert', sheet: 'tx', row: row('') },
    { op: 'upsert', sheet: 'khong_co', row: row('x') },
    { op: 'xoa_het' },
    { op: 'upsert', sheet: 'tx', row: row('ok1') },
  ] });
  assert.equal(res.applied, 1);
  assert.equal(res.skipped.length, 3);
  assert.deepEqual(app.get({ action: 'all', token: TOKEN }).data.tx.map((r) => r.id), ['ok1']);
});

test('lỗi tạm thời của Google làm cả lần gửi thất bại (để máy gửi lại), không bị bỏ qua', () => {
  const app = fresh();
  const sh = app.ss.getSheetByName('GiaoDich');
  const realGetRange = sh.getRange.bind(sh);
  sh.getRange = () => { throw new Error('Service Spreadsheets timed out while accessing document'); };
  const res = app.post({ token: TOKEN, ops: [{ op: 'upsert', sheet: 'tx', row: row('t1') }] });
  assert.equal(res.ok, false);
  assert.match(res.message, /timed out/);
  sh.getRange = realGetRange;
  assert.equal(app.post({ token: TOKEN, ops: [{ op: 'upsert', sheet: 'tx', row: row('t1') }] }).ok, true);
  assert.equal(app.get({ action: 'all', token: TOKEN }).data.tx.length, 1);
});

test('id gõ tay trên Sheet (có dấu, khoảng trắng) vẫn sửa được', () => {
  const app = fresh();
  app.post({ token: TOKEN, ops: [{ op: 'upsert', sheet: 'tx', row: row('cà phê 1') }] });
  app.post({ token: TOKEN, ops: [{ op: 'upsert', sheet: 'tx', row: row('cà phê 1', { so_tien: 1000 }) }] });
  const { tx } = app.get({ action: 'all', token: TOKEN }).data;
  assert.deepEqual(tx.map((r) => [r.id, r.so_tien]), [['cà phê 1', 1000]]);
});

test('ghi vượt số dòng tối đa của sheet thì tự thêm dòng', () => {
  const app = fresh();
  app.ss.getSheetByName('GiaoDich').maxRows = 3;
  app.post({ token: TOKEN, ops: ['a', 'b', 'c', 'd'].map((id) => ({ op: 'upsert', sheet: 'tx', row: row(id) })) });
  assert.equal(app.get({ action: 'all', token: TOKEN }).data.tx.length, 4);
});

test('TongHop có công thức SUMIFS theo tháng × nhóm, nguồn và QUERY công nợ', () => {
  const app = fresh();
  const sh = app.ss.getSheetByName('TongHop');
  const all = sh.getDataRange().getValues().flat().map(String);
  assert.ok(all.includes('=$B$1&"-"&TEXT(12,"00")'));
  assert.ok(all.some((v) => v.startsWith('=IF($A5="","",SUMIFS(GiaoDich!$C:$C,GiaoDich!$D:$D,$A5,GiaoDich!$B:$B,B$4&"*"))')));
  assert.ok(all.some((v) => v.includes('GiaoDich!$E:$E')), 'có bảng theo nguồn');
  assert.ok(all.some((v) => v.startsWith('=IFERROR(QUERY(CongNo!A:K')), 'có bảng công nợ');
});

test('TongHop tự ghi công thức bằng dấu ; khi Sheet ở khu vực Việt Nam', () => {
  const app = loadAppsScript({ token: TOKEN, separator: ';' });
  app.ctx.setup();
  const sh = app.ss.getSheetByName('TongHop');
  const all = sh.getDataRange().getValues().flat().map(String);
  assert.ok(all.includes('=$B$1&"-"&TEXT(12;"00")'));
  assert.ok(all.some((v) => v.startsWith('=IF($A5="";"";SUMIFS(GiaoDich!$C:$C;GiaoDich!$D:$D;$A5;GiaoDich!$B:$B;B$4&"*"))')));
  assert.ok(all.some((v) => v.includes('SPLIT(VLOOKUP("danh_sach_nguon";CaiDat!$A:$B;2;FALSE);",")')), 'dấu , trong chuỗi giữ nguyên');
  const errors = [];
  sh.rows.forEach((r, i) => r.forEach((_, j) => {
    if (sh.getRange(i + 1, j + 1).getDisplayValue() === '#ERROR!') errors.push(`${i + 1}:${j + 1}`);
  }));
  assert.deepEqual(errors, []);
});

test('tất toán thẻ (TatToan): Sheet cũ chưa có sheet thì tự tạo; thẻ tín dụng và số dư lưu trong CaiDat', () => {
  const app = fresh();
  app.ss.sheets = app.ss.sheets.filter((s) => s.name !== 'TatToan'); // Sheet tạo trước khi có tính năng thẻ
  assert.deepEqual(app.get({ action: 'all', token: TOKEN }).data.payments, []);
  const pay = { id: 'p1', the: 'c_vib', ten_the: 'VIB', ky: '2026-12-10', so_tien: 2850000, nguon: 'VCB', ngay: '2027-01-04', tao_luc: '2027-01-04 08:31:00' };
  const res = app.post({ token: TOKEN, ops: [
    { op: 'upsert', sheet: 'pay', row: pay },
    { op: 'settings', data: { the_tin_dung: 'c_vib | VIB | 5 | 55 | 10 | 0 | cam | VIB | 2026-11-11 | ', so_du: 'VCB | 25000000 | 2026-12-10 08:00:00' } },
  ] });
  assert.equal(res.applied, 2);
  const data = app.get({ action: 'all', token: TOKEN }).data;
  assert.deepEqual(data.payments, [pay]);
  assert.equal(data.settings.the_tin_dung, 'c_vib | VIB | 5 | 55 | 10 | 0 | cam | VIB | 2026-11-11 | ');
  assert.equal(data.settings.so_du, 'VCB | 25000000 | 2026-12-10 08:00:00');
  assert.equal(data.tx.length, 0, 'tất toán không thành khoản chi');
  app.post({ token: TOKEN, ops: [{ op: 'delete', sheet: 'pay', id: 'p1' }] });
  assert.deepEqual(app.get({ action: 'all', token: TOKEN }).data.payments, []);
});

test('Google Lịch: tạo lịch riêng, tạo/sửa/xoá sự kiện theo khoá; không đụng sự kiện đã qua hay tự thêm', () => {
  const app = fresh();
  const day = 864e5;
  const t0 = Date.now() + 5 * day;
  const ev = (key, title, start, rem = [0, 4290]) => ({ key, title, start, end: start + 15 * 60e3, desc: 'mô tả', rem });
  const send = (events) => app.post({ token: TOKEN, action: 'calendar', events });

  let r = send([ev('c_vib:due:a', 'Tất toán VIB: ~1tr (tạm tính)', t0), ev('c_vib:close:b', 'Chốt sao kê VIB', t0 + day, [2880])]);
  assert.deepEqual([r.ok, r.calendar, r.created, r.updated, r.deleted, r.v], [true, 'Hạn thẻ tín dụng', 2, 0, 0, 3]);
  const cal = app.calendar.calendars[0];
  assert.equal(app.props.get('CALENDAR_ID'), cal.id);
  assert.deepEqual(cal.events.map((e) => e.reminders), [[0, 4290], [2880]]);

  r = send([ev('c_vib:due:a', 'Tất toán VIB: ~1tr (tạm tính)', t0), ev('c_vib:close:b', 'Chốt sao kê VIB', t0 + day, [2880])]);
  assert.deepEqual([r.created, r.updated, r.deleted], [0, 0, 0], 'gửi lại y hệt: không ghi gì');

  const own = cal.createEvent('Sinh nhật mẹ', new Date(t0), new Date(t0 + 3600e3)); // người dùng tự thêm
  const past = cal.createEvent('Tất toán cũ', new Date(Date.now() - day), new Date(Date.now() - day + 900e3));
  past.setTag('ct_key', 'c_vib:due:old');
  r = send([ev('c_vib:due:a', 'Tất toán VIB: 1,2tr', t0)]);
  assert.deepEqual([r.created, r.updated, r.deleted], [0, 1, 1], 'số tạm tính thành số chốt; ngày chốt đã bỏ thì xoá');
  assert.deepEqual(cal.events.map((e) => e.title).sort(), ['Sinh nhật mẹ', 'Tất toán VIB: 1,2tr', 'Tất toán cũ'].sort());
  assert.deepEqual(cal.events.find((e) => e.title.startsWith('Tất toán VIB')).reminders, [0, 4290], 'nhắc không bị nhân đôi');
  assert.ok(cal.events.includes(own) && cal.events.includes(past));

  cal.events = []; app.calendar.calendars.length = 0; // người dùng xoá hẳn lịch: tạo lại
  assert.equal(send([ev('c_vib:due:a', 'x', t0)]).created, 1);
  assert.equal(app.calendar.calendars.length, 1);
});

test('Google Lịch: chưa cấp quyền báo calendar_auth; dữ liệu sai bị từ chối', () => {
  const app = fresh();
  app.calendar.calendarAuth = false;
  const start = Date.now() + 864e5;
  const ok = { key: 'k:due:1', title: 't', start, end: start + 900e3, rem: [0] };
  assert.equal(app.post({ token: TOKEN, action: 'calendar', events: [ok] }).error, 'calendar_auth');
  app.calendar.calendarAuth = true;
  const bad = (e) => app.post({ token: TOKEN, action: 'calendar', events: [{ ...ok, ...e }] }).error;
  assert.equal(bad({ key: 'có dấu cách' }), 'bad_request');
  assert.equal(bad({ end: start - 1 }), 'bad_request');
  assert.equal(bad({ start: 0, end: 900e3 }), 'bad_request');
  assert.equal(bad({ rem: [99999] }), 'bad_request');
  assert.equal(app.post({ token: TOKEN, action: 'calendar', events: 'x' }).error, 'bad_request');
  assert.equal(app.post({ token: 'sai', action: 'calendar', events: [] }).error, 'unauthorized');
});
