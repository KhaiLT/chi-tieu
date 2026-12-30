/**
 * Chi tiêu — backend Google Apps Script cho nhiều người dùng.
 * Dự án gồm nhiều file .gs (dán đủ tất cả vào Tiện ích mở rộng → Apps Script của Google Sheet chính):
 *   Code.gs (điều phối) · auth-otp-sessions.gs · users-registry.gs · data-tables.gs · data-read.gs · setup-summary.gs
 *   · calendar-sync.gs · calendar-ics.gs · admin-users.gs
 * Script Properties: ADMIN_EMAIL (bắt buộc, email quản trị viên), MAX_USERS (tuỳ chọn, mặc định 30).
 * Chạy setup() một lần rồi Deploy dạng Web App (Execute as: Me · Who has access: Anyone).
 *
 * Mọi yêu cầu là POST text/plain JSON (GET chỉ có ?action=ping và lịch đăng ký ?action=ics):
 *   { action:'login_start', email }                  → { ok } (gửi mã 6 số qua email)
 *   { action:'login_verify', email, code, device }   → { ok, session, user }
 *   { action:'logout', session }                     → { ok }
 *   { action:'all', session }                        → { ok, data:{ tx, debts, payments, settings, budgets }, user }
 *   { session, ops:[...] }                           → { ok, applied, skipped }
 *     op: { op:'upsert', sheet:'tx'|'debt'|'pay', row } | { op:'delete', sheet, id }
 *         { op:'settings', data:{…} } | { op:'budgets', data:[{ nhom, ngan_sach_thang }] }
 *         { op:'profile', data:{ ten, onboarded } }
 *   { action:'calendar', session, events:[…], off? } → quản trị viên: { ok, calendar, created, updated, deleted } (Google Lịch)
 *                                                      người khác: { ok, mode:'ics', total, key } (link lịch đăng ký)
 *   { action:'ics_renew', session }                  → { ok, key } đổi link lịch đăng ký, link cũ thành rỗng (không dành cho quản trị viên)
 *   { action:'admin_users', session }                → { ok, users:[…], max } (chỉ quản trị viên)
 *   { action:'admin_set', session, email, status }   → { ok } status 'locked' | 'active'; mở khoá thì người đó phải đăng nhập lại
 *   GET ?action=ics&k=<khoá>                         → text/calendar (lịch đăng ký của người có khoá)
 * Mỗi người dùng có một Google Sheet riêng; Sheet chính (gắn với dự án) là Sheet của quản trị viên.
 * Mọi thao tác ghi đều lặp lại được an toàn (gửi lại sau khi mất mạng không tạo dòng trùng).
 */

/** Tăng khi thêm thao tác/khoá mới; máy dùng nó để biết bản Web App đang chạy có hiểu thao tác mới không. */
var API_VERSION = 8;

function doGet(e) {
  var q = (e && e.parameter) || {};
  if (q.action === 'ics') return icsResponse_(q.k);
  return respond_(function () {
    var p = q;
    if (p.action === 'ping') return { ok: true };
    // Bản app cũ (gửi token qua GET) nhận lỗi này và giữ nguyên hàng đợi cho tới khi app tự cập nhật.
    throw apiError_('unauthorized', 'Ứng dụng cần cập nhật và đăng nhập lại');
  });
}

function doPost(e) {
  return respond_(function () {
    var body;
    try { body = JSON.parse(e.postData.contents); } catch (err) { body = null; }
    if (!body || typeof body !== 'object') throw apiError_('bad_request', 'Dữ liệu gửi lên không hợp lệ');
    return route_(body);
  });
}

function route_(body) {
  var action = body.action;
  if (action === 'login_start') return loginStart_(body);
  if (action === 'login_verify') return withLock_(function () { return loginVerify_(body); });
  if (action === 'logout') return withLock_(function () { return logout_(body.session); });
  if (action === 'all') {
    var reader = cachedSessionUser_(body.session) || withLock_(function () { return requireSession_(body.session); });
    return { ok: true, data: readAll_(userSpreadsheet_(reader)), user: publicUser_(reader) };
  }
  if (action === 'calendar') {
    var cal = withLock_(function () {
      var u = requireSession_(body.session);
      return u.vai_tro === 'admin' ? cardCalendar_() : syncIcs_(u, body.events, body.off === true);
    });
    if (cal.ok) return cal; // người dùng khác: lịch đăng ký đã ghi xong trong khoá
    // Quản trị viên: mỗi lần gọi Google Lịch mất vài trăm ms nên đồng bộ ngoài khoá chung để người khác không phải chờ.
    // Hai lần đồng bộ chồng nhau có thể tạo sự kiện trùng hoặc lần cũ ghi đè nội dung mới; lần đồng bộ sau tự sửa lại.
    return syncCalendar_(body.events, cal);
  }
  if (action === 'ics_renew') return withLock_(function () { return renewIcs_(requireSession_(body.session)); });
  if (action === 'admin_users') return withLock_(function () { requireAdmin_(body.session); return adminUsers_(); });
  if (action === 'admin_set') return withLock_(function () { requireAdmin_(body.session); return adminSet_(body); });
  if (action) throw apiError_('bad_request', 'Thao tác không hỗ trợ');
  var ops = body.ops;
  if (!Array.isArray(ops) || ops.length > MAX_OPS) throw apiError_('bad_request', 'Danh sách thao tác không hợp lệ');
  // Mở Sheet của người dùng trước khi giữ khoá (openById chậm); trong khoá vẫn kiểm tra lại phiên.
  var pre = cachedSessionUser_(body.session);
  var preBook = pre ? userSpreadsheet_(pre) : null;
  return withLock_(function () {
    var user = requireSession_(body.session);
    var book = preBook && user.sheet_id === pre.sheet_id ? preBook : userSpreadsheet_(user);
    var skipped = applyOps_(book, ops, user);
    return { ok: true, applied: ops.length - skipped.length, skipped: skipped };
  });
}

/**
 * Tránh 2 lần ghi chồng nhau (2 máy gửi cùng lúc). Google gom các lần ghi Sheet lại để ghi sau, nên phải ghi hẳn trước khi
 * nhả khoá: nếu không, máy tiếp theo còn thấy dòng cuối cũ và ghi đè lên khoản vừa thêm.
 */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var out;
    try { out = fn(); } catch (err) {
      try { SpreadsheetApp.flush(); } catch (e) { /* giữ lỗi gốc để máy biết đúng lý do */ }
      throw err;
    }
    SpreadsheetApp.flush();
    return out;
  } finally { lock.releaseLock(); }
}

function respond_(fn) {
  var out;
  try { out = fn(); out.v = API_VERSION; } catch (err) {
    out = { ok: false, error: err.code || 'server', message: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function apiError_(code, message) {
  var e = new Error(message);
  e.code = code;
  return e;
}

/** So sánh không dừng sớm, để không lộ mã/token qua thời gian phản hồi. */
function safeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
