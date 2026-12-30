// Đưa hạn thẻ vào lịch: lịch tự nhắc đúng giờ kể cả khi không mở app.
// Quản trị viên: Apps Script ghi thẳng vào Google Lịch của tài khoản chạy nó. Người khác: Apps Script không ghi được vào
// lịch của họ, nên lưu danh sách lên Sheet riêng và trả link lịch đăng ký (ICS) để họ thêm vào lịch iPhone / Google Lịch.
// Bật/tắt theo từng máy; danh sách sự kiện chỉ gửi khi đổi so với lần gửi thành công trước.
import { state, cardStatuses, calendarEvents, hashEvents, readJSON, writeJSON, notify } from './core.js';
import { callApi, isConfigured } from './sync.js';
import { apiUrl } from './api.js';

const KEY = 'ct.cal';
const RETRY_MS = 10 * 60e3; // lỗi thì chờ rồi mới thử lại cùng danh sách, tránh gọi liên tục mỗi lần giao diện vẽ lại
let running = null;

/** @returns {{on:boolean, hash?:string, failHash?:string, at?:number, err?:string, code?:string, name?:string, n?:number, ics?:string}} */
export const calendarState = () => readJSON(KEY, { on: false });
const save = (patch) => { writeJSON(KEY, { ...calendarState(), ...patch }); notify(); };
export const isCalendarBusy = () => Boolean(running);

/** Link lịch đăng ký từ khoá máy chủ trả về (khoá giữ nguyên qua các lần bật/tắt nên lịch đã đăng ký không phải thêm lại). */
export function icsUrl(key) {
  if (!key) return '';
  const base = typeof location === 'undefined' ? undefined : location.href; // máy chủ thử dùng địa chỉ tương đối
  return new URL(`${apiUrl()}?action=ics&k=${encodeURIComponent(key)}`, base).href;
}
/** Cùng link nhưng mở thẳng app Lịch (iPhone/macOS hỏi "Đăng ký lịch này?"). */
export const webcalUrl = (url) => url.replace(/^https?:/, 'webcal:');

const appUrl = () => (typeof location === 'undefined' ? '' : location.href.split(/[?#]/)[0]);

function errorOf(e) {
  if (e.code === 'calendar_auth') return { code: e.code, err: 'Apps Script chưa được cấp quyền Google Lịch' };
  // Web App bản cũ chỉ cho quản trị viên dùng lịch
  if (e.code === 'calendar_unavailable') return { code: 'outdated', err: 'Quản trị viên cần cập nhật Apps Script để dùng lịch' };
  // Code.gs cũ không hiểu action=calendar nên báo danh sách thao tác không hợp lệ
  if (e.code === 'bad_request' && /thao tác/i.test(e.message)) return { code: 'outdated', err: 'Apps Script cần cập nhật Code.gs' };
  return { code: e.code || 'error', err: e.message || 'Không đồng bộ được' };
}

async function send(events, hash) {
  try {
    const r = await callApi({ action: 'calendar', events });
    save({
      hash, failHash: '', at: Date.now(), err: '', code: '', name: r.calendar, n: r.total ?? events.length, ics: icsUrl(r.key),
    });
    return true;
  } catch (e) {
    save({ failHash: hash, at: Date.now(), ...errorOf(e) });
    return false;
  }
}

/** Gửi danh sách sự kiện nếu khác lần trước. force: gửi lại ngay kể cả không đổi / vừa lỗi. */
export function syncCalendar({ force = false, now = new Date() } = {}) {
  const st = calendarState();
  if (!st.on && st.pendingOff && isConfigured() && !running) return retryOff();
  if (!st.on || !state.hasData || !isConfigured() || running) return running || Promise.resolve(false);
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

/** Link bị lộ: xin link mới, link cũ thành rỗng. Lỗi thì link đang dùng giữ nguyên. @returns {Promise<string>} lỗi, '' nếu xong */
export async function renewIcsLink() {
  await running;
  let err = '';
  running = callApi({ action: 'ics_renew' })
    .then((r) => { save({ ics: icsUrl(r.key) }); return true; }, (e) => { err = errorOf(e).err; return false; })
    .finally(() => { running = null; notify(); });
  await running;
  return err;
}

const sendOff = () => callApi({ action: 'calendar', events: [], off: true }).then(() => true, () => false);

/** Lần tắt trước chưa tới được máy chủ (mất mạng): gửi lại để lịch đã đăng ký không còn hiện hạn cũ. */
function retryOff() {
  running = sendOff().then((ok) => { if (ok) writeJSON(KEY, { on: false }); return false; }).finally(() => { running = null; });
  return running;
}

/** Tắt và gỡ các sự kiện sắp tới khỏi lịch (sự kiện đã qua giữ lại; lịch đăng ký thành rỗng). */
export async function disableCalendar() {
  await running;
  const removed = await sendOff();
  writeJSON(KEY, removed ? { on: false } : { on: false, pendingOff: true });
  notify();
  return removed;
}
