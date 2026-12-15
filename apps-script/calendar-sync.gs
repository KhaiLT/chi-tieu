/** Google Lịch: hạn thẻ tín dụng (chỉ quản trị viên: lịch nằm trong tài khoản chạy Apps Script). */

var CAL_NAME = 'Hạn thẻ tín dụng';
var CAL_PROP = 'CALENDAR_ID';
var MAX_EVENTS = 60;
var MAX_REMINDER_MIN = 40320; // Google Lịch cho nhắc trước tối đa 4 tuần

/** Chạy một lần trong trình soạn Apps Script: cấp quyền Google Lịch và tạo lịch riêng. */
function setupCalendar() {
  Logger.log('Lịch "' + cardCalendar_().getName() + '" đã sẵn sàng. Nhớ Deploy → Manage deployments → New version.');
}

/** Lịch riêng cho hạn thẻ: tắt/ẩn/xoá được mà không đụng lịch chính. Bị xoá tay thì tạo lại. */
function cardCalendar_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var id = props.getProperty(CAL_PROP);
    var cal = id ? CalendarApp.getCalendarById(id) : null;
    if (!cal) {
      cal = CalendarApp.createCalendar(CAL_NAME, { color: '#F4511E', selected: true });
      props.setProperty(CAL_PROP, cal.getId());
    }
    return cal;
  } catch (err) {
    if (/permission|authori[sz]|scope|quyền/i.test(String((err && err.message) || err))) {
      throw apiError_('calendar_auth', 'Apps Script chưa được cấp quyền Google Lịch');
    }
    throw err;
  }
}

function calEvent_(e) {
  if (!e || typeof e !== 'object') throw apiError_('bad_request', 'Sự kiện không hợp lệ');
  var key = String(e.key || '');
  var start = Number(e.start);
  var end = Number(e.end);
  var now = Date.now();
  if (!/^[\w.:-]{1,120}$/.test(key)) throw apiError_('bad_request', 'Khoá sự kiện không hợp lệ');
  if (!isFinite(start) || !isFinite(end) || end <= start || end - start > 864e5
    || start < now - 2 * 864e5 || start > now + 400 * 864e5) throw apiError_('bad_request', 'Giờ sự kiện không hợp lệ');
  var rem = Array.isArray(e.rem) ? e.rem.slice(0, 5).map(Number) : [];
  if (rem.some(function (m) { return !isFinite(m) || m < 0 || m > MAX_REMINDER_MIN; })) throw apiError_('bad_request', 'Nhắc không hợp lệ');
  return {
    key: key, title: String(e.title || '').slice(0, 200), desc: String(e.desc || '').slice(0, 2000),
    start: new Date(start), end: new Date(end), rem: rem.map(Math.round),
  };
}

/**
 * Đưa lịch về đúng danh sách máy gửi lên: tạo sự kiện mới, sửa sự kiện đổi nội dung, xoá sự kiện sắp tới
 * không còn trong danh sách (đã tất toán, đổi ngày, xoá thẻ). Sự kiện đã qua giữ lại làm lịch sử;
 * sự kiện người dùng tự thêm vào lịch này (không có thẻ ct_key) không bị đụng tới.
 */
function syncCalendar_(events, cal) {
  if (!Array.isArray(events) || events.length > MAX_EVENTS) throw apiError_('bad_request', 'Danh sách sự kiện không hợp lệ');
  var list = events.map(calEvent_);
  cal = cal || cardCalendar_();
  var now = new Date();
  var n = { created: 0, updated: 0, deleted: 0 };
  var found = {};
  cal.getEvents(new Date(now.getTime() - 2 * 864e5), new Date(now.getTime() + 400 * 864e5)).forEach(function (ev) {
    var k = ev.getTag('ct_key');
    if (!k) return;
    if (found[k]) { ev.deleteEvent(); n.deleted++; } else found[k] = ev;
  });
  list.forEach(function (e) {
    var ev = found[e.key];
    delete found[e.key];
    var sig = JSON.stringify([e.title, e.desc, e.start.getTime(), e.end.getTime(), e.rem]);
    if (ev && ev.getTag('ct_sig') === sig) return;
    if (ev) {
      ev.setTitle(e.title);
      ev.setDescription(e.desc);
      ev.setTime(e.start, e.end);
      ev.removeAllReminders();
      n.updated++;
    } else {
      ev = cal.createEvent(e.title, e.start, e.end, { description: e.desc });
      ev.setTag('ct_key', e.key);
      n.created++;
    }
    e.rem.forEach(function (m) { ev.addPopupReminder(m); });
    ev.setTag('ct_sig', sig);
  });
  Object.keys(found).forEach(function (k) {
    if (found[k].getEndTime() > now) { found[k].deleteEvent(); n.deleted++; }
  });
  return { ok: true, calendar: cal.getName(), total: list.length, created: n.created, updated: n.updated, deleted: n.deleted };
}
