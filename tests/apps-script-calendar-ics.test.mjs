import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAppsScript } from '../tools/fake-apps-script.mjs';

const DAY = 864e5;
function setupUser(email = 'an@gmail.com') {
  const app = loadAppsScript();
  app.ctx.setup();
  const session = app.login(email).session;
  app.advance(61 * 60e3);
  const ics = (k) => {
    const out = app.ctx.doGet({ parameter: { action: 'ics', k } });
    return { text: out.getContent(), mime: out.getMimeType() };
  };
  const send = (events, extra = {}) => app.post({ action: 'calendar', session, events, ...extra });
  return { app, session, ics, send };
}
const ev = (key, title, start, rem = [0, 4290], desc = 'Cần trả 1.200.000đ, kỳ chốt 5/12') => ({ key, title, start, end: start + 15 * 60e3, desc, rem });

test('lịch đăng ký: link theo khoá trả text/calendar có sự kiện và nhắc', () => {
  const { ics, send } = setupUser();
  const t0 = Date.now() + 5 * DAY;
  const r = send([ev('c_vib:due:2026-12-20', 'Tất toán VIB: 1,2tr', t0)]);
  assert.deepEqual([r.ok, r.mode, r.total], [true, 'ics', 1]);
  const { text, mime } = ics(r.key);
  assert.equal(mime, 'text/calendar');
  assert.match(text, /^BEGIN:VCALENDAR\r\n/);
  assert.match(text, /X-WR-CALNAME:Hạn thẻ tín dụng/);
  assert.match(text, /UID:c_vib:due:2026-12-20-[a-f0-9]{8}@chi-tieu/, 'UID kèm phần riêng của người dùng');
  assert.match(text, /SUMMARY:Tất toán VIB: 1\\,2tr/, 'dấu phẩy được thoát');
  assert.match(text, /TRIGGER:-PT4290M/);
  assert.equal((text.match(/BEGIN:VALARM/g) || []).length, 2);
  assert.match(text, /DTSTART:\d{8}T\d{6}Z/);
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  text.split('\r\n').forEach((l) => assert.ok(Buffer.byteLength(l) <= 75, `dòng quá 75 byte: ${l}`));
});

test('lịch đăng ký: gửi lại giữ nguyên khoá, nội dung cập nhật ngay (không dính bộ nhớ đệm)', () => {
  const { ics, send } = setupUser();
  const t0 = Date.now() + 3 * DAY;
  const k1 = send([ev('a', 'Chốt sao kê VIB', t0)]).key;
  assert.match(ics(k1).text, /Chốt sao kê VIB/);
  const k2 = send([ev('b', 'Tất toán TCB', t0)]).key;
  assert.equal(k1, k2);
  const t = ics(k1).text;
  assert.match(t, /Tất toán TCB/);
  assert.doesNotMatch(t, /Chốt sao kê VIB/);
});

test('lịch đăng ký: khoá sai, khoá đã huỷ, tài khoản bị khoá → lịch rỗng', () => {
  const { app, ics, send } = setupUser();
  const t0 = Date.now() + 3 * DAY;
  const key = send([ev('a', 'Tất toán VIB', t0)]).key;
  assert.doesNotMatch(ics('0'.repeat(64)).text, /VEVENT/);
  assert.doesNotMatch(ics('').text, /VEVENT/);
  assert.doesNotMatch(ics(key.slice(0, 63) + (key[63] === 'a' ? 'b' : 'a')).text, /VEVENT/);
  const off = send([ev('a', 'Tất toán VIB', t0)], { off: true });
  assert.deepEqual([off.ok, off.total, off.key], [true, 0, key]);
  assert.doesNotMatch(ics(key).text, /VEVENT/, 'gỡ khỏi lịch: lịch đăng ký thành rỗng');
  const key2 = send([ev('a', 'Tất toán VIB', t0)]).key;
  assert.equal(key2, key, 'bật lại (kể cả từ máy khác) giữ khoá: lịch đã đăng ký trên iPhone dùng tiếp');
  assert.match(ics(key2).text, /VEVENT/);
  const u = app.ctx.findUser_('an@gmail.com');
  u.trang_thai = 'locked';
  app.ctx.writeUser_(u);
  app.cache.store.clear();
  assert.doesNotMatch(ics(key2).text, /VEVENT/);
});

test('lịch đăng ký: mỗi người một link, không thấy sự kiện của người khác; sự kiện sai bị từ chối', () => {
  const a = setupUser('an@gmail.com');
  const t0 = Date.now() + 3 * DAY;
  const kA = a.send([ev('a', 'Thẻ của An', t0)]).key;
  const bSession = a.app.login('binh@gmail.com').session;
  const kB = a.app.post({ action: 'calendar', session: bSession, events: [ev('b', 'Thẻ của Bình', t0)] }).key;
  assert.notEqual(kA, kB);
  assert.doesNotMatch(a.ics(kB).text, /Thẻ của An/);
  assert.match(a.ics(kA).text, /Thẻ của An/);
  assert.equal(a.send([{ ...ev('x', 'y', t0), start: 'abc' }]).error, 'bad_request');
  assert.equal(a.send('x').error, 'bad_request');
  const long = 'Rất dài '.repeat(60);
  const k = a.send([ev('d', long, t0, [0], `Dòng 1\nDòng 2; có, dấu ${long}`)]).key;
  const text = a.ics(k).text;
  assert.ok(text.includes('Dòng 1\\nDòng 2\\; có\\, dấu'), 'xuống dòng, chấm phẩy, phẩy được thoát');
  text.split('\r\n').forEach((l) => assert.ok(Buffer.byteLength(l) <= 75));
});

test('lịch đăng ký: ký tự điều khiển bị bỏ, danh sách quá dài bị từ chối', () => {
  const { ics, send } = setupUser();
  const t0 = Date.now() + 3 * DAY;
  const k = send([ev('a', 'VIB\rmới\u0007', t0)]).key;
  const text = ics(k).text;
  assert.match(text, /SUMMARY:VIB\\nmới\r\n/);
  assert.ok(!/\u0007/.test(text));
  const huge = Array.from({ length: 60 }, (_, i) => ev(`k${i}`, 'x'.repeat(200), t0, [0], 'y'.repeat(1900)));
  assert.equal(send(huge).error, 'bad_request');
});

test('lịch đăng ký: tạo link mới thì link cũ rỗng ngay, link mới giữ đủ sự kiện và dùng tiếp ở lần gửi sau', () => {
  const { app, session, ics, send } = setupUser();
  const t0 = Date.now() + 3 * DAY;
  const old = send([ev('a', 'Tất toán VIB', t0)]).key;
  assert.match(ics(old).text, /VEVENT/); // link cũ đang nằm trong bộ nhớ đệm
  const r = app.post({ action: 'ics_renew', session });
  assert.equal(r.ok, true);
  assert.match(r.key, /^[a-f0-9]{64}$/);
  assert.notEqual(r.key, old);
  assert.doesNotMatch(ics(old).text, /VEVENT/);
  assert.match(ics(r.key).text, /Tất toán VIB/);
  assert.equal([...app.props.keys()].filter((k) => k.startsWith('ICS_')).length, 1, 'không để lại khoá cũ');
  assert.equal(send([ev('a', 'Tất toán VIB', t0)]).key, r.key);
});

test('lịch đăng ký: chỉ tạo link mới cho chính mình; cần đăng nhập; quản trị viên không có link', () => {
  const { app, session, ics, send } = setupUser();
  const t0 = Date.now() + 3 * DAY;
  const binh = app.login('binh@gmail.com').session;
  const kB = app.post({ action: 'calendar', session: binh, events: [ev('b', 'Thẻ của Bình', t0)] }).key;
  send([ev('a', 'Thẻ của An', t0)]);
  app.post({ action: 'ics_renew', session, email: 'binh@gmail.com' });
  assert.match(ics(kB).text, /Thẻ của Bình/);
  assert.equal(app.post({ action: 'ics_renew' }).error, 'unauthorized');
  assert.equal(app.post({ action: 'ics_renew', session: app.login().session }).error, 'bad_request');
});
