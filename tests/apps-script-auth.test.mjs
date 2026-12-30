import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAppsScript } from '../tools/fake-apps-script.mjs';

const ADMIN = 'admin@example.com';
const MIN = 60e3;
const DAY = 864e5;
const tx = (id, so_tien = 35000) => ({
  id, ngay: '2026-12-09', so_tien, nhom: 'Khác', nguon: 'Tiền mặt', ghi_chu: '', co_dinh: false, nhom_bill: '', tao_luc: '2026-12-09 08:00:00',
});

function fresh(opts) {
  const app = loadAppsScript(opts);
  app.ctx.setup();
  return app;
}
const all = (app, session) => app.post({ action: 'all', session });
/** Đăng nhập rồi tua qua thời gian chờ gửi lại mã, để test đăng nhập liên tiếp không vướng giới hạn tần suất. */
const loginNext = (app, email) => { const r = app.login(email); app.advance(61 * MIN); return r; };

test('đăng nhập quản trị viên: thư có mã 6 số, nhận phiên và đúng Sheet chính', () => {
  const app = fresh();
  assert.deepEqual(app.post({ action: 'login_start', email: '  Admin@Example.com ' }), { ok: true, v: 8 });
  assert.equal(app.mails.length, 1);
  assert.equal(app.mails[0].to, ADMIN, 'email chuẩn hoá chữ thường');
  const code = app.lastCode(ADMIN);
  assert.match(code, /^\d{6}$/);
  assert.match(app.mails[0].body, new RegExp(code));
  const r = app.post({ action: 'login_verify', email: ADMIN, code, device: 'iPhone' });
  assert.equal(r.ok, true);
  assert.match(r.session, /^[a-f0-9]{64}$/);
  assert.deepEqual(r.user, {
    email: ADMIN, ten: '', role: 'admin', onboarded: true, sheetUrl: 'https://docs.google.com/spreadsheets/d/ss_bound/edit',
  });
  const sessions = app.ss.getSheetByName('_PhienDangNhap').getDataRange().getValues().flat().map(String);
  assert.ok(!sessions.includes(r.session), 'không lưu token gốc');
  assert.ok(![...app.cache.store.values()].some((e) => e.v.includes(code)), 'không lưu mã gốc trong cache');
  assert.equal(app.post({ action: 'login_verify', email: ADMIN, code }).error, 'code_expired', 'mỗi mã dùng một lần');
});

test('quản trị viên giữ nguyên dữ liệu đang có trên Sheet chính sau khi nâng cấp', () => {
  const app = loadAppsScript();
  app.ctx.setup();
  const sh = app.ss.getSheetByName('GiaoDich');
  sh.getRange(2, 1, 1, 9).setValues([['cu1', '2026-11-01', 90000, 'Ăn trưa', 'Tiền mặt', 'cơm', false, '', '2026-11-01 12:00:00']]);
  app.ss.getSheetByName('CaiDat').getRange(2, 2).setValue(21000000);
  app.ctx.setup(); // chạy lại setup sau khi dán Code.gs mới
  const data = all(app, app.login().session).data;
  assert.deepEqual(data.tx.map((r) => [r.id, r.so_tien, r.nhom]), [['cu1', 90000, 'Ăn trưa']]);
  assert.equal(data.settings.thu_nhap, 21000000, 'không ghi đè cài đặt đang dùng');
});

test('mã sai: báo bad_code; sai 5 lần thì huỷ mã; hết hạn sau 10 phút', () => {
  const app = fresh();
  app.post({ action: 'login_start', email: ADMIN });
  const code = app.lastCode(ADMIN);
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal(app.post({ action: 'login_verify', email: ADMIN, code: '12' }).error, 'bad_code');
  for (let i = 0; i < 4; i++) assert.equal(app.post({ action: 'login_verify', email: ADMIN, code: wrong }).error, 'bad_code');
  assert.equal(app.post({ action: 'login_verify', email: ADMIN, code: wrong }).error, 'code_expired');
  assert.equal(app.post({ action: 'login_verify', email: ADMIN, code }).error, 'code_expired', 'mã đúng cũng hết dùng được');

  app.advance(61 * MIN);
  app.post({ action: 'login_start', email: ADMIN });
  app.advance(10 * MIN + 1000);
  assert.equal(app.post({ action: 'login_verify', email: ADMIN, code: app.lastCode(ADMIN) }).error, 'code_expired');
});

test('giới hạn gửi mã: 1 lần / phút, 5 lần / giờ; email sai; thiếu ADMIN_EMAIL; hết quota Gmail', () => {
  const app = fresh();
  const start = () => app.post({ action: 'login_start', email: 'an@gmail.com' });
  assert.equal(start().ok, true);
  assert.equal(start().error, 'rate_limited');
  for (let i = 0; i < 4; i++) { app.advance(61e3); assert.equal(start().ok, true); }
  app.advance(61e3);
  assert.equal(start().error, 'rate_limited', 'quá 5 mã trong 1 giờ');
  assert.equal(app.post({ action: 'login_start', email: 'khong-phai-email' }).error, 'bad_email');
  assert.equal(app.post({ action: 'login_start', email: '=cmd@x.com' }).error, 'bad_email', 'không để email thành công thức');

  app.mail.quota = 3;
  assert.equal(app.post({ action: 'login_start', email: 'binh@gmail.com' }).error, 'mail_quota');

  const noAdmin = fresh({ adminEmail: null });
  assert.equal(noAdmin.post({ action: 'login_start', email: ADMIN }).error, 'no_admin');
});

test('người mới: tự tạo Sheet riêng, chia sẻ quyền xem; dữ liệu hai người tách biệt hoàn toàn', () => {
  const app = fresh();
  const admin = loginNext(app, ADMIN).session;
  const an = loginNext(app, 'an@gmail.com');
  assert.equal(an.user.role, 'user');
  assert.equal(an.user.onboarded, false, 'người mới cần làm bước thiết lập ban đầu');
  const book = app.books.get('ss_1');
  assert.equal(book.getName(), 'Chi tiêu – an@gmail.com');
  assert.deepEqual(book.viewers, ['an@gmail.com']);
  assert.equal(an.user.sheetUrl, book.getUrl());
  assert.deepEqual(book.getSheets().map((s) => s.getName()), ['GiaoDich', 'CongNo', 'TatToan', 'ChuyenTien', 'CaiDat', 'NganSach', 'TongHop']);

  app.post({ session: admin, ops: [{ op: 'upsert', sheet: 'tx', row: tx('cua-admin') }] });
  app.post({ session: an.session, ops: [{ op: 'upsert', sheet: 'tx', row: tx('cua-an', 50000) }, { op: 'delete', sheet: 'tx', id: 'cua-admin' }] });
  assert.deepEqual(all(app, admin).data.tx.map((r) => r.id), ['cua-admin'], 'người khác không xoá được dữ liệu của quản trị viên');
  assert.deepEqual(all(app, an.session).data.tx.map((r) => r.id), ['cua-an']);
  assert.equal(all(app, an.session).data.budgets.length, 1, 'không thấy ngân sách của quản trị viên');

  // Email không phải tài khoản Google: không chia sẻ được nhưng vẫn đăng ký bình thường
  const binh = loginNext(app, 'binh@congty.vn');
  assert.equal(binh.ok, true);
  assert.deepEqual(app.books.get('ss_2').viewers, []);
});

test('thao tác profile: lưu tên gọi và đã thiết lập xong', () => {
  const app = fresh();
  const an = loginNext(app, 'an@gmail.com').session;
  const r = app.post({ session: an, ops: [{ op: 'profile', data: { ten: '  An Nguyễn ', onboarded: true } }] });
  assert.equal(r.applied, 1);
  assert.deepEqual(all(app, an).user, {
    email: 'an@gmail.com', ten: 'An Nguyễn', role: 'user', onboarded: true, sheetUrl: 'https://docs.google.com/spreadsheets/d/ss_1/edit',
  });
  app.post({ session: an, ops: [{ op: 'profile', data: { ten: '=HYPERLINK("x")' } }] });
  assert.equal(all(app, an).user.ten, '=HYPERLINK("x")', 'tên dạng công thức được giữ nguyên chữ');
  assert.equal(loginNext(app, 'an@gmail.com').user.onboarded, true, 'đăng nhập lại trên máy khác không phải thiết lập lại');
});

test('đủ MAX_USERS thì không nhận người mới; người cũ và quản trị viên vẫn đăng nhập được', () => {
  const app = fresh({ maxUsers: 2 });
  loginNext(app, ADMIN);
  assert.equal(loginNext(app, 'an@gmail.com').ok, true);
  assert.equal(app.post({ action: 'login_start', email: 'binh@gmail.com' }).error, 'closed');
  assert.equal(loginNext(app, 'an@gmail.com').ok, true);
  assert.equal(loginNext(app, ADMIN).ok, true);
});

test('tài khoản bị khoá: phiên đang dùng bị từ chối, không gửi mã mới', () => {
  const app = fresh();
  const an = loginNext(app, 'an@gmail.com').session;
  const users = app.ss.getSheetByName('_NguoiDung');
  const row = users.getDataRange().getValues().findIndex((r) => r[0] === 'an@gmail.com') + 1;
  users.getRange(row, 5).setValue('locked');
  app.cache.remove('usr:an@gmail.com'); // quản trị viên khoá qua app sẽ xoá cache này (giai đoạn màn quản trị)
  assert.equal(all(app, an).error, 'account_locked');
  assert.equal(app.post({ session: an, ops: [{ op: 'upsert', sheet: 'tx', row: tx('x') }] }).error, 'account_locked');
  assert.equal(app.post({ action: 'login_start', email: 'an@gmail.com' }).error, 'account_locked');
});

test('phiên: đăng xuất vô hiệu ngay; hết hạn sau 90 ngày không dùng; dùng thường xuyên thì tự gia hạn', () => {
  const app = fresh();
  const a = loginNext(app, ADMIN).session;
  const b = loginNext(app, ADMIN).session;
  assert.deepEqual(app.post({ action: 'logout', session: a }), { ok: true, v: 8 });
  assert.equal(all(app, a).error, 'session_expired', 'cache phiên cũng bị xoá');
  assert.equal(all(app, b).ok, true, 'máy khác vẫn đăng nhập');
  assert.equal(app.post({ action: 'logout', session: 'rác' }).ok, true);

  for (let i = 0; i < 4; i++) { app.advance(40 * DAY); assert.equal(all(app, b).ok, true, `ngày ${(i + 1) * 40}`); }
  app.advance(91 * DAY);
  assert.equal(all(app, b).error, 'session_expired');
});

test('mỗi người tối đa 10 phiên: đăng nhập máy thứ 11 thì phiên cũ nhất bị đăng xuất', () => {
  const app = fresh();
  const list = [];
  for (let i = 0; i < 11; i++) { list.push(app.login(ADMIN).session); app.advance(6 * 3600e3 + 1000); } // quá giới hạn mã mỗi 6 giờ
  app.advance(7 * 3600e3); // cache phiên hết hạn → kiểm tra lại trên bảng
  assert.equal(all(app, list[0]).error, 'session_expired');
  assert.ok(list.slice(1).every((s) => all(app, s).ok));
});

test('người không phải quản trị viên: lịch đăng ký riêng, không tạo sự kiện trong lịch quản trị viên', () => {
  const app = fresh();
  const an = loginNext(app, 'an@gmail.com').session;
  const r = app.post({ action: 'calendar', session: an, events: [] });
  assert.equal(r.mode, 'ics');
  assert.match(r.key, /^[a-f0-9]{64}$/);
  assert.equal(app.calendar.calendars.length, 0, 'không tạo lịch trong tài khoản quản trị viên');
});

test('chống đốt quota Gmail: email lạ bị giới hạn chung theo giờ và phải chừa quota cho người đã có tài khoản', () => {
  const app = fresh();
  loginNext(app, 'an@gmail.com');
  for (let i = 0; i < 10; i++) assert.equal(app.post({ action: 'login_start', email: `rac${i}@x.com` }).ok, true);
  assert.equal(app.post({ action: 'login_start', email: 'rac99@x.com' }).error, 'rate_limited', 'quá 10 mã/giờ cho email lạ');
  assert.equal(app.post({ action: 'login_start', email: 'an@gmail.com' }).ok, true, 'người đã đăng ký không bị chặn');

  app.advance(3601e3);
  app.mail.quota = 5;
  assert.equal(app.post({ action: 'login_start', email: 'moi@x.com' }).error, 'mail_quota');
  assert.equal(app.post({ action: 'login_start', email: ADMIN }).ok, true, 'quản trị viên vẫn đăng nhập được khi quota sắp hết');
});

test('đổi ADMIN_EMAIL: quản trị viên cũ bị hạ quyền và khoá; email đã có Sheet riêng không bị trỏ sang Sheet chính', () => {
  const app = fresh();
  const old = loginNext(app, ADMIN).session;
  const an = loginNext(app, 'an@gmail.com').session;
  app.post({ session: an, ops: [{ op: 'upsert', sheet: 'tx', row: tx('cua-an') }] });

  app.props.set('ADMIN_EMAIL', 'an@gmail.com');
  app.ctx.setup();
  app.cache.remove(`usr:${ADMIN}`);
  assert.equal(all(app, old).error, 'account_locked', 'quản trị viên cũ không còn vào Sheet chính');
  const anData = all(app, an);
  assert.equal(anData.user.role, 'user', 'không được nâng quyền vì đã có Sheet riêng');
  assert.deepEqual(anData.data.tx.map((r) => r.id), ['cua-an'], 'vẫn thấy đúng dữ liệu của mình');

  app.props.set('ADMIN_EMAIL', 'chu-moi@gmail.com');
  const neo = loginNext(app, 'chu-moi@gmail.com');
  assert.equal(neo.user.role, 'admin');
  assert.equal(neo.user.sheetUrl, 'https://docs.google.com/spreadsheets/d/ss_bound/edit');
});

test('tên gọi dạng công thức không bao giờ thành công thức trong bảng người dùng, kể cả sau khi đăng nhập lại', () => {
  const app = fresh();
  const an = loginNext(app, 'an@gmail.com').session;
  app.post({ session: an, ops: [{ op: 'profile', data: { ten: '=IMPORTXML("http://x","//a")' } }] });
  loginNext(app, 'an@gmail.com'); // ghi lại cả dòng từ giá trị vừa đọc
  const users = app.ss.getSheetByName('_NguoiDung');
  assert.equal(users.formulaInjections || 0, 0);
  assert.equal(all(app, an).user.ten, '=IMPORTXML("http://x","//a")');
});

test('nhiều yêu cầu gửi mã chồng nhau cho một email: chỉ một thư được gửi', () => {
  const app = fresh();
  const quota = app.ctx.MailApp.getRemainingDailyQuota;
  let n = 0;
  // Yêu cầu khác chen vào đúng lúc yêu cầu trước đang kiểm tra giới hạn, chưa kịp ghi dấu chờ
  app.ctx.MailApp.getRemainingDailyQuota = () => {
    if (++n < 20) app.post({ action: 'login_start', email: 'an@gmail.com' });
    return quota();
  };
  assert.equal(app.post({ action: 'login_start', email: 'an@gmail.com' }).ok, true);
  assert.equal(app.mails.length, 1);
});

test('gửi thư đăng nhập ngoài khoá chung: thư chậm không chặn người khác ghi', () => {
  const app = fresh();
  const send = app.ctx.MailApp.sendEmail;
  let held = null;
  app.ctx.MailApp.sendEmail = (o) => { held = app.lock.held; send(o); };
  assert.equal(app.post({ action: 'login_start', email: ADMIN }).ok, true);
  assert.equal(held, false);
});

test('một email đã đăng ký không đốt hết quota Gmail trong ngày dù xin mã liên tục', () => {
  const app = fresh();
  for (let i = 0; i < 24 * 60; i++) { app.post({ action: 'login_start', email: ADMIN }); app.advance(61e3); }
  assert.ok(app.mails.length <= 40, `đã gửi ${app.mails.length} thư`);
  app.advance(6 * 3600e3 + 1000);
  assert.equal(app.post({ action: 'login_start', email: ADMIN }).ok, true, 'ngừng một lúc thì lại xin được mã');
});

test('mọi thay đổi trên Sheet được ghi hẳn trước khi nhả khoá, kể cả khi thao tác lỗi giữa chừng', () => {
  const app = fresh();
  const an = loginNext(app, 'an@gmail.com').session;
  const admin = loginNext(app, ADMIN).session;
  const lastTwo = (body) => { app.lock.trace.length = 0; const r = app.post(body); return [r, app.lock.trace.slice(-2)]; };
  assert.deepEqual(lastTwo({ session: an, ops: [{ op: 'upsert', sheet: 'tx', row: tx('a') }] })[1], ['flush', 'release']);
  assert.deepEqual(lastTwo({ action: 'admin_set', session: admin, email: 'an@gmail.com', status: 'locked' })[1], ['flush', 'release']);
  const [bad, trace] = lastTwo({ session: an, ops: [] });
  assert.equal(bad.error, 'account_locked', 'giữ đúng mã lỗi gốc');
  assert.deepEqual(trace, ['flush', 'release']);

  app.ctx.SpreadsheetApp.flush = () => { throw new Error('Service Spreadsheets timed out'); };
  assert.equal(app.post({ session: admin, ops: [{ op: 'upsert', sheet: 'tx', row: tx('b') }] }).ok, false, 'ghi chưa chắc xong thì máy phải gửi lại');
  assert.equal(app.lock.held, false, 'ghi lỗi vẫn nhả khoá');
});
