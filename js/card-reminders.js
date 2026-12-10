// Nhắc hạn thẻ bằng thông báo của iPhone (PWA ở Màn hình chính, iOS 16.4+).
// Web không được tự chạy nền trên iPhone, nên app kiểm tra các mốc mỗi lần được mở / quay lại,
// và hẹn giờ cho mốc kế tiếp khi app đang mở. Mỗi mốc chỉ nhắc một lần (nhớ theo thẻ + kỳ).
import {
  state, cardStatuses, cardMilestones, dueMilestones, nextMilestone, readJSON, writeJSON, fmtVND,
} from './core.js';

const ON_KEY = 'ct.remind.on';
const SENT_KEY = 'ct.remind.sent';
const KEEP_MS = 90 * 864e5;

export function reminderSupport() {
  const api = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const permission = api ? Notification.permission : 'unsupported';
  return { api, standalone, ios, permission, on: Boolean(readJSON(ON_KEY, false)) && permission === 'granted' };
}

export function reminderLabel() {
  const s = reminderSupport();
  if (s.on) return 'Đang bật';
  if (s.permission === 'denied') return 'Bị chặn';
  return 'Tắt';
}

/** Mở link trong app khi chạm thông báo: #the-tin-dung/<id>[/tra] */
const linkFor = (m) => `#the-tin-dung/${encodeURIComponent(m.cardId)}${m.kind === 'due0' ? '/tra' : ''}`;

async function show({ title, body, tag, hash }) {
  const opt = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { hash } };
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg) { await reg.showNotification(title, opt); return; }
  new Notification(title, opt); // eslint-disable-line no-new
}

/** Phải gọi ngay trong cú chạm của người dùng (iOS chỉ hỏi quyền khi có thao tác). */
export async function enableReminders() {
  const s = reminderSupport();
  if (!s.api) return 'unsupported';
  const p = await Notification.requestPermission();
  writeJSON(ON_KEY, p === 'granted');
  if (p === 'granted') checkReminders();
  return p;
}

export function disableReminders() { writeJSON(ON_KEY, false); clearTimeout(timer); }

/** Gửi thử ngay một thông báo mẫu (dùng số liệu thật của thẻ đầu tiên nếu có). */
export async function testReminder() {
  const s = cardStatuses()[0];
  const name = s?.card.ten || 'Thẻ tín dụng';
  await show({
    title: `Thử nhắc hạn: ${name}`,
    body: s ? `Chờ tất toán ${fmtVND(s.pending)}, đang tích lũy ${fmtVND(s.accumulating)}.` : 'Thông báo nhắc hạn thẻ sẽ hiện như thế này.',
    tag: 'ct-test', hash: s ? `#the-tin-dung/${encodeURIComponent(s.card.id)}` : '#the-tin-dung',
  });
}

/** Các mốc sắp tới của mọi thẻ (cho màn cài đặt). */
export const upcomingMilestones = (now = new Date(), n = 3) => cardStatuses().flatMap(cardMilestones)
  .filter((m) => m.until > now).sort((a, b) => a.at - b.at).slice(0, n);

let timer = 0;
const inflight = new Set(); // mốc đang hiện, để lần kiểm tra chồng lên không gửi trùng

/** Chỉ nhớ "đã nhắc" khi thông báo hiện được; lỗi thì lần mở app sau nhắc lại. */
function markSent(key, at) {
  const sent = readJSON(SENT_KEY, {});
  sent[key] = at;
  writeJSON(SENT_KEY, sent);
}

export function checkReminders(now = new Date()) {
  clearTimeout(timer);
  if (!state.hasData || !reminderSupport().on) return;
  const list = cardStatuses().flatMap(cardMilestones);
  const sent = readJSON(SENT_KEY, {});
  Object.keys(sent).forEach((k) => { if (now - sent[k] > KEEP_MS) delete sent[k]; });
  writeJSON(SENT_KEY, sent);
  const due = dueMilestones(list, now, new Set([...Object.keys(sent), ...inflight]));
  due.forEach((m) => {
    inflight.add(m.key);
    show({ title: m.title, body: m.body, tag: m.key, hash: linkFor(m) })
      .then(() => markSent(m.key, now.getTime()))
      .catch((e) => console.warn('Không gửi được thông báo', e))
      .finally(() => inflight.delete(m.key));
  });
  const next = nextMilestone(list, now);
  const wait = next ? next.at - now : Infinity;
  if (wait < 12 * 3600e3) timer = setTimeout(() => checkReminders(), wait + 1000);
}
