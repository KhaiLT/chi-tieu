import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAppsScript } from '../tools/fake-apps-script.mjs';

const ADMIN = 'admin@example.com';
function setup() {
  const app = loadAppsScript({ maxUsers: 5 });
  app.ctx.setup();
  const next = (email) => { const r = app.login(email); app.advance(61 * 60e3); return r.session; };
  return { app, admin: next(ADMIN), an: next('an@gmail.com'), binh: next('binh@gmail.com') };
}

test('quản trị viên xem danh sách người dùng và giới hạn', () => {
  const { app, admin } = setup();
  const r = app.post({ action: 'admin_users', session: admin });
  assert.equal(r.ok, true);
  assert.equal(r.max, 5);
  assert.deepEqual(r.users.map((u) => u.email).sort(), [ADMIN, 'an@gmail.com', 'binh@gmail.com']);
  const an = r.users.find((u) => u.email === 'an@gmail.com');
  assert.deepEqual([an.role, an.status, an.onboarded], ['user', 'active', false]);
  assert.match(an.sheetUrl, /^https:\/\/docs\.google\.com\/spreadsheets\/d\/ss_\d+\/edit$/);
  assert.match(an.created, /^\d{4}-\d{2}-\d{2} /);
  assert.ok(!('sheet_id' in an));
});

test('người thường gọi thao tác quản trị → forbidden; chưa đăng nhập → unauthorized', () => {
  const { app, an } = setup();
  assert.equal(app.post({ action: 'admin_users', session: an }).error, 'forbidden');
  assert.equal(app.post({ action: 'admin_set', session: an, email: 'binh@gmail.com', status: 'locked' }).error, 'forbidden');
  assert.equal(app.post({ action: 'admin_users', session: 'x' }).error, 'unauthorized');
});

test('đổi ADMIN_EMAIL: quản trị viên cũ mất quyền ngay, chưa cần chạy lại setup()', () => {
  const { app, admin } = setup();
  app.ctx.PropertiesService.getScriptProperties().setProperty('ADMIN_EMAIL', 'moi@example.com');
  assert.equal(app.post({ action: 'admin_users', session: admin }).error, 'forbidden');
  assert.equal(app.post({ action: 'admin_set', session: admin, email: 'an@gmail.com', status: 'locked' }).error, 'forbidden');
});

test('khoá tài khoản: lần gọi tiếp theo báo bị khoá, không đăng nhập lại được; mở khoá thì phải đăng nhập lại', () => {
  const { app, admin, an, binh } = setup();
  assert.equal(app.post({ action: 'all', session: an }).ok, true); // phiên đang nằm trong bộ nhớ đệm
  const r = app.post({ action: 'admin_set', session: admin, email: 'An@Gmail.com', status: 'locked' });
  assert.deepEqual([r.ok, r.status], [true, 'locked']);
  assert.equal(app.post({ action: 'all', session: an }).error, 'account_locked', 'thấy đúng lý do, kể cả phiên đang trong bộ nhớ đệm');
  assert.equal(app.post({ session: an, ops: [] }).error, 'account_locked');
  assert.equal(app.post({ action: 'all', session: binh }).ok, true, 'người khác không ảnh hưởng');
  assert.equal(app.post({ action: 'login_start', email: 'an@gmail.com' }).error, 'account_locked');
  app.post({ action: 'admin_set', session: admin, email: 'an@gmail.com', status: 'active' });
  assert.equal(app.post({ action: 'all', session: an }).error, 'session_expired', 'phiên cũ không dùng lại được');
  app.advance(61 * 60e3);
  assert.equal(app.login('an@gmail.com').ok, true);
});

test('khoá: không khoá được quản trị viên; email lạ, trạng thái sai bị từ chối', () => {
  const { app, admin } = setup();
  assert.equal(app.post({ action: 'admin_set', session: admin, email: ADMIN, status: 'locked' }).error, 'forbidden');
  assert.equal(app.post({ action: 'admin_set', session: admin, email: 'ai@gmail.com', status: 'locked' }).error, 'not_found');
  assert.equal(app.post({ action: 'admin_set', session: admin, email: 'an@gmail.com', status: 'xoa' }).error, 'bad_request');
  assert.equal(app.post({ action: 'admin_set', session: admin, email: 'abc', status: 'locked' }).error, 'bad_email');
});

test('khoá: lịch đăng ký của người đó thành rỗng ngay (không chờ bộ nhớ đệm)', () => {
  const { app, admin, an } = setup();
  const t0 = Date.now() + 3 * 864e5;
  const key = app.post({ action: 'calendar', session: an, events: [{ key: 'a', title: 'Tất toán VIB', start: t0, end: t0 + 9e5, desc: '', rem: [0] }] }).key;
  const ics = () => app.ctx.doGet({ parameter: { action: 'ics', k: key } }).getContent();
  assert.match(ics(), /VEVENT/);
  app.post({ action: 'admin_set', session: admin, email: 'an@gmail.com', status: 'locked' });
  assert.doesNotMatch(ics(), /VEVENT/);
});
