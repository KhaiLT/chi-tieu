// Đồng bộ hạn thẻ lên Google Lịch qua Apps Script: Google Lịch tự nhắc đúng giờ kể cả khi không mở app.
// Bật/tắt theo từng máy; danh sách sự kiện chỉ gửi khi đổi so với lần gửi thành công trước.
import { state, cardStatuses, calendarEvents, hashEvents, readJSON, writeJSON, notify } from './core.js';
import { callApi, isConfigured } from './sync.js';
import { isAdmin } from './auth.js';

const KEY = 'ct.cal';
const RETRY_MS = 10 * 60e3; // lỗi thì chờ rồi mới thử lại cùng danh sách, tránh gọi liên tục mỗi lần giao diện vẽ lại
let running = null;

/** @returns {{on:boolean, hash?:string, failHash?:string, at?:number, err?:string, code?:string, name?:string, n?:number}} */
export const calendarState = () => readJSON(KEY, { on: false });
const save = (patch) => { writeJSON(KEY, { ...calendarState(), ...patch }); notify(); };
export const isCalendarBusy = () => Boolean(running);

const appUrl = () => (typeof location === 'undefined' ? '' : location.href.split(/[?#]/)[0]);

function errorOf(e) {
  if (e.code === 'calendar_auth') return { code: e.code, err: 'Apps Script chưa được cấp quyền Google Lịch' };
  if (e.code === 'calendar_unavailable') return { code: e.code, err: e.message };
  // Code.gs cũ không hiểu action=calendar nên báo danh sách thao tác không hợp lệ
  if (e.code === 'bad_request' && /thao tác/i.test(e.message)) return { code: 'outdated', err: 'Apps Script cần cập nhật Code.gs' };
  return { code: e.code || 'error', err: e.message || 'Không đồng bộ được' };
}

async function send(events, hash) {
  try {
    const r = await callApi({ action: 'calendar', events });
    save({ hash, failHash: '', at: Date.now(), err: '', code: '', name: r.calendar, n: r.total ?? events.length });
    return true;
  } catch (e) {
    save({ failHash: hash, at: Date.now(), ...errorOf(e) });
    return false;
  }
}

/** Gửi danh sách sự kiện nếu khác lần trước. force: gửi lại ngay kể cả không đổi / vừa lỗi. */
export function syncCalendar({ force = false, now = new Date() } = {}) {
  const st = calendarState();
  // Lịch nằm trong tài khoản Google chạy Apps Script, nên chỉ quản trị viên đồng bộ được (người khác: nhắc trên máy).
  if (!st.on || !state.hasData || !isConfigured() || !isAdmin() || running) return running || Promise.resolve(false);
  const events = calendarEvents(cardStatuses(), now, appUrl());
  const hash = hashEvents(events);
  if (!force && (hash === st.hash || (hash === st.failHash && Date.now() - (st.at || 0) < RETRY_MS))) return Promise.resolve(false);
  running = send(events, hash).finally(() => { running = null; notify(); });
  notify();
  return running;
}

export function enableCalendar() {
  save({ on: true, hash: '', failHash: '', err: '', code: '' });
  return syncCalendar({ force: true });
}

/** Tắt và gỡ các sự kiện sắp tới khỏi lịch (sự kiện đã qua giữ lại). */
export async function disableCalendar() {
  await running;
  let removed = true;
  try { await callApi({ action: 'calendar', events: [] }); } catch { removed = false; }
  writeJSON(KEY, { on: false });
  notify();
  return removed;
}
