// Google Lịch: danh sách sự kiện tính trên máy, chỉ gửi khi đổi; lỗi thì không gọi lại liên tục.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } };
mem['ct.config'] = JSON.stringify({ url: 'https://example.test/exec' });
mem['ct.session'] = JSON.stringify({ token: 'a'.repeat(64), uid: 'u1', email: 'admin@example.com', role: 'admin', onboarded: true });

const calls = [];
let reply = () => ({ ok: true, v: 3, calendar: 'Hạn thẻ tín dụng', total: 0 });
globalThis.fetch = async (_url, opts = {}) => {
  const body = JSON.parse(opts.body || '{}');
  if (body.action === 'calendar') calls.push(body.events);
  return { text: async () => JSON.stringify(reply(body)) };
};

const { calendarEvents, hashEvents, setData, state } = await import('../js/core.js');
const cal = await import('../js/card-calendar.js');
const { apiUrl } = await import('../js/api.js');

const VIB = 'c_vib | VIB mùng 5 | 5 | 55 | 10 | | xanh | VIB | 2026-11-11';
const swipe = (id, ngay, so_tien) => ({ id, ngay, so_tien, nhom: 'Ăn trưa', nguon: 'VIB mùng 5', tao_luc: `${ngay} 12:00:00` });

test('sự kiện: chốt kỳ đang tích lũy, hạn kỳ đã chốt, hạn kỳ sau tạm tính; bỏ sự kiện đã qua', () => {
  const s = {
    card: { id: 'c_vib', ten: 'VIB mùng 5' }, pending: 2800000, accumulating: 450000,
    lastClose: '2026-12-10', currentDue: '2027-01-05', nextClose: '2027-01-10', nextDue: '2027-02-05',
  };
  const now = new Date(2026, 11, 20, 10, 0);
  const ev = calendarEvents([s], now, 'https://app.test/');
  assert.deepEqual(ev.map((e) => e.key), ['c_vib:due:2027-01-05', 'c_vib:close:2027-01-10', 'c_vib:due:2027-02-05']);
  const [due, close, next] = ev;
  assert.equal(due.title, 'Tất toán VIB mùng 5: 2,8tr');
  assert.equal(new Date(due.start).getHours(), 8);
  assert.deepEqual(due.rem, [0, 4290], '8:30 hôm đó và 9:00 ba ngày trước');
  assert.deepEqual(close.rem, [2880]);
  assert.match(next.title, /~450K \(tạm tính\)/);
  assert.match(due.desc, /https:\/\/app\.test\/#the-tin-dung\/c_vib\/tra/);
  // Qua hạn 5/1 thì sự kiện hạn đó không gửi nữa
  assert.equal(calendarEvents([s], new Date(2027, 0, 5, 9, 0), '').some((e) => e.key === 'c_vib:due:2027-01-05'), false);
  // Đã tất toán và không quẹt thêm: không có sự kiện nào
  assert.deepEqual(calendarEvents([{ ...s, pending: 0, accumulating: 0 }], now), []);
  assert.notEqual(hashEvents(ev), hashEvents(ev.slice(1)));
});

test('chỉ gửi khi danh sách đổi; lỗi quyền Lịch không gọi lại liên tục; Thử lại thì gửi ngay', async () => {
  const today = new Date().toISOString().slice(0, 10);
  setData({ tx: [swipe('t1', today, 300000)], debts: [], payments: [], settings: { the_tin_dung: VIB }, budgets: [] });
  assert.equal(await cal.syncCalendar(), false, 'chưa bật thì không gửi');

  assert.equal(await cal.enableCalendar(), true);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].length >= 1);
  assert.equal(await cal.syncCalendar(), false, 'không đổi: không gửi');
  assert.equal(calls.length, 1);

  reply = () => ({ ok: false, error: 'calendar_auth', message: 'Apps Script chưa được cấp quyền Google Lịch' });
  state.tx.push(swipe('t2', today, 100000));
  assert.equal(await cal.syncCalendar(), false);
  assert.equal(calls.length, 2);
  assert.equal(cal.calendarState().code, 'calendar_auth');
  await cal.syncCalendar();
  assert.equal(calls.length, 2, 'cùng danh sách vừa lỗi: chờ, không gọi lại ngay');

  reply = () => ({ ok: true, v: 3, calendar: 'Hạn thẻ tín dụng', total: 2 });
  assert.equal(await cal.syncCalendar({ force: true }), true);
  assert.equal(calls.length, 3);
  assert.equal(cal.calendarState().err, '');

  reply = () => ({ ok: false, error: 'bad_request', message: 'Danh sách thao tác không hợp lệ' }); // Code.gs cũ
  state.tx.push(swipe('t3', today, 50000));
  await cal.syncCalendar();
  assert.equal(cal.calendarState().code, 'outdated');

  reply = () => ({ ok: true, v: 3, calendar: 'Hạn thẻ tín dụng', total: 0 });
  assert.equal(await cal.disableCalendar(), true);
  assert.deepEqual(calls.at(-1), [], 'tắt: gửi danh sách rỗng để gỡ các hạn sắp tới');
  assert.equal(cal.calendarState().on, false);
});

test('người không phải quản trị viên: nhận link lịch đăng ký; tắt thì báo máy chủ huỷ link', async () => {
  mem['ct.session'] = JSON.stringify({ token: 'b'.repeat(64), uid: 'u1', email: 'an@gmail.com', role: 'user', onboarded: true });
  const today = new Date().toISOString().slice(0, 10);
  setData({ tx: [swipe('t1', today, 300000)], debts: [], payments: [], settings: { the_tin_dung: VIB }, budgets: [] });
  let last = null;
  reply = (body) => { last = body; return { ok: true, v: 5, mode: 'ics', calendar: 'Hạn thẻ tín dụng', total: 1, key: 'f'.repeat(64) }; };
  assert.equal(await cal.enableCalendar(), true);
  const url = cal.calendarState().ics;
  const base = apiUrl(); // URL thật trong js/app-config.js, hoặc ct.config khi để trống
  assert.equal(url, `${base}?action=ics&k=${'f'.repeat(64)}`);
  assert.equal(cal.webcalUrl(url), `${base.replace(/^https:/, 'webcal:')}?action=ics&k=${'f'.repeat(64)}`);
  assert.ok(last.events.length >= 1);
  reply = (body) => { last = body; return { ok: true, v: 5, mode: 'ics', total: 0 }; };
  assert.equal(await cal.disableCalendar(), true);
  assert.equal(last.off, true);
  assert.deepEqual(cal.calendarState(), { on: false });
});

test('tắt lúc mất mạng: lần sau có mạng tự gửi lại yêu cầu gỡ', async () => {
  let sent = 0;
  reply = (body) => { if (body.off) sent++; return { ok: false, error: 'network', message: 'mất mạng' }; };
  globalThis.fetch = async (_url, opts = {}) => {
    const body = JSON.parse(opts.body || '{}');
    if (body.off) { sent++; throw new TypeError('Failed to fetch'); }
    return { text: async () => JSON.stringify(reply(body)) };
  };
  mem['ct.cal'] = JSON.stringify({ on: true });
  assert.equal(await cal.disableCalendar(), false);
  assert.deepEqual(cal.calendarState(), { on: false, pendingOff: true });
  globalThis.fetch = async (_url, opts = {}) => {
    const body = JSON.parse(opts.body || '{}');
    if (body.off) sent++;
    return { text: async () => JSON.stringify({ ok: true, v: 5, mode: 'ics', total: 0 }) };
  };
  await cal.syncCalendar();
  assert.equal(sent, 2);
  assert.deepEqual(cal.calendarState(), { on: false });
});
