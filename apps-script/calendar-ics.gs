/**
 * Lịch đăng ký (ICS) cho người không phải quản trị viên: Apps Script chạy dưới tài khoản quản trị viên nên không ghi
 * được vào lịch của người khác. Thay vào đó máy gửi danh sách hạn thẻ lên (lưu trong Sheet riêng của người đó), và
 * lịch iPhone / Google Lịch của họ tự tải link GET ?action=ics&k=<khoá> định kỳ.
 * Khoá bí mật theo người, giữ nguyên qua các lần bật/tắt để lịch đã đăng ký trên mọi máy vẫn dùng tiếp; gỡ khỏi lịch chỉ làm
 * rỗng danh sách. Link bị lộ thì người dùng tự đổi khoá (renewIcs_). Script Properties chỉ giữ bản băm → email.
 */

var ICS_SHEET = '_LichThe';
var ICS_PROP = 'ICS_';
var ICS_CACHE_S = 300; // khoá tài khoản thì tối đa ngần này lâu sau lịch mới rỗng
var ICS_MAX_JSON = 45000; // một ô Sheet chứa tối đa 50.000 ký tự

function icsLookupKey_(key) { return ICS_PROP + sha256Hex_('ics:' + key).slice(0, 40); }

function icsSheet_(ss) {
  var sh = ss.getSheetByName(ICS_SHEET);
  if (!sh) {
    sh = ss.insertSheet(ICS_SHEET);
    sh.getRange(1, 1, 2, 1).setNumberFormat('@');
    sh.hideSheet();
  }
  return sh;
}

/** Lưu danh sách sự kiện của người dùng; trả khoá link lịch (tạo nếu chưa có). off: chỉ làm rỗng lịch, khoá giữ nguyên. */
function syncIcs_(user, events, off) {
  if (!Array.isArray(events) || events.length > MAX_EVENTS) throw apiError_('bad_request', 'Danh sách sự kiện không hợp lệ');
  // UID kèm phần riêng của người: hai người cùng mẫu thẻ, đăng ký chung một tài khoản lịch vẫn không bị gộp sự kiện
  var salt = sha256Hex_('uid:' + user.email).slice(0, 8);
  var list = off ? [] : events.map(calEvent_).map(function (e) {
    return { key: e.key + '-' + salt, title: e.title, desc: e.desc, start: e.start.getTime(), end: e.end.getTime(), rem: e.rem };
  });
  var json = JSON.stringify(list);
  if (json.length > ICS_MAX_JSON) throw apiError_('bad_request', 'Danh sách sự kiện quá dài');
  var sh = icsSheet_(userSpreadsheet_(user));
  var key = String(sh.getRange(1, 1).getValue() || '');
  if (!/^[a-f0-9]{64}$/.test(key)) {
    key = newToken_();
    sh.getRange(1, 1).setValue(key);
  }
  PropertiesService.getScriptProperties().setProperty(icsLookupKey_(key), user.email);
  sh.getRange(2, 1).setValue(json);
  // Ghi xong hẳn rồi mới xoá bộ nhớ đệm, để một lần tải lịch chen giữa không giữ lại bản cũ
  SpreadsheetApp.flush();
  CacheService.getScriptCache().remove(icsLookupKey_(key));
  return { ok: true, mode: 'ics', calendar: CAL_NAME, total: list.length, key: key };
}

/** Đổi khoá khi link bị lộ: link cũ thành rỗng ngay, danh sách sự kiện giữ nguyên cho link mới. */
function renewIcs_(user) {
  if (user.vai_tro === 'admin') throw apiError_('bad_request', 'Quản trị viên dùng Google Lịch, không có link lịch');
  var cell = icsSheet_(userSpreadsheet_(user)).getRange(1, 1);
  var old = String(cell.getValue() || '');
  var key = newToken_();
  cell.setValue(key);
  SpreadsheetApp.flush();
  var props = PropertiesService.getScriptProperties();
  props.setProperty(icsLookupKey_(key), user.email);
  if (old) {
    props.deleteProperty(icsLookupKey_(old));
    CacheService.getScriptCache().remove(icsLookupKey_(old));
  }
  return { ok: true, key: key };
}

/** Nội dung lịch cho GET; khoá sai / bị huỷ / tài khoản bị khoá → lịch rỗng (không lộ khoá nào còn hiệu lực). */
function icsText_(key) {
  var events = [];
  if (/^[a-f0-9]{64}$/.test(String(key || ''))) {
    var lookup = icsLookupKey_(key);
    var cache = CacheService.getScriptCache();
    var hit = cache.get(lookup);
    if (hit) return hit;
    var email = PropertiesService.getScriptProperties().getProperty(lookup);
    // Chỉ đọc bộ nhớ đệm tài khoản, không ghi: ghi từ ngoài khoá có thể đè trạng thái vừa bị khoá.
    var cachedUser = email ? cache.get('usr:' + email) : null;
    var user = cachedUser ? JSON.parse(cachedUser) : email ? findUser_(email) : null;
    if (user && user.trang_thai !== 'locked') {
      var sh = userSpreadsheet_(user).getSheetByName(ICS_SHEET);
      if (sh && safeEqual_(String(sh.getRange(1, 1).getValue()), key)) {
        try { events = JSON.parse(String(sh.getRange(2, 1).getValue() || '[]')); } catch (err) { events = []; }
      }
    }
    var text = buildIcs_(events);
    if (user) { try { cache.put(lookup, text, ICS_CACHE_S); } catch (err) { /* quá giới hạn bộ nhớ đệm: lần sau đọc lại Sheet */ } }
    return text;
  }
  return buildIcs_(events);
}

/** Lỗi tạm thời (Sheet chưa mở được…) trả lỗi chung, không lộ chi tiết; app lịch giữ bản cũ và thử lại lần sau. */
function icsResponse_(key) {
  try {
    return ContentService.createTextOutput(icsText_(key)).setMimeType(ContentService.MimeType.ICAL);
  } catch (err) {
    return ContentService.createTextOutput('error').setMimeType(ContentService.MimeType.TEXT);
  }
}

function icsEscape_(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n').replace(/[\x00-\x08\x0B-\x1F\x7F]/g, '');
}

function utf8Len_(ch) {
  var c = ch.codePointAt(0);
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
}

/** Gập dòng dài theo RFC 5545: tối đa 75 byte UTF-8 mỗi dòng, không cắt giữa một ký tự (tiếng Việt nhiều byte). */
function icsFold_(line) {
  var out = [];
  var cur = '';
  var bytes = 0;
  Array.from(line).forEach(function (ch) {
    var n = utf8Len_(ch);
    if (bytes + n > 75) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += n;
  });
  out.push(cur);
  return out.join('\r\n');
}

function icsTime_(ms) { return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }

function buildIcs_(events) {
  var now = icsTime_(Date.now());
  var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chi tieu//Han the tin dung//VI', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsEscape_(CAL_NAME), 'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  events.forEach(function (e) {
    lines.push('BEGIN:VEVENT', 'UID:' + icsEscape_(e.key) + '@chi-tieu', 'DTSTAMP:' + now,
      'DTSTART:' + icsTime_(e.start), 'DTEND:' + icsTime_(e.end),
      'SUMMARY:' + icsEscape_(e.title), 'DESCRIPTION:' + icsEscape_(e.desc));
    (e.rem || []).forEach(function (m) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape_(e.title), 'TRIGGER:-PT' + Math.round(m) + 'M', 'END:VALARM');
    });
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.map(icsFold_).join('\r\n') + '\r\n';
}
