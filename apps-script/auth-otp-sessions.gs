/**
 * Đăng nhập bằng mã 6 số gửi qua email (không mật khẩu) và phiên đăng nhập 90 ngày.
 * Chỉ lưu bản băm SHA-256 của mã và của token phiên; mã nằm trong CacheService, phiên trong bảng ẩn _PhienDangNhap.
 */

var OTP_TTL_SEC = 600;
var OTP_MAX_TRIES = 5;
var OTP_COOLDOWN_SEC = 60;
var OTP_PER_HOUR = 5;
var OTP_PER_WINDOW = 8; // để một email không tự dùng hết khoảng 100 thư/ngày của Gmail
var OTP_WINDOW_SEC = 21600; // 6 giờ: CacheService không giữ được lâu hơn
var MIN_MAIL_QUOTA = 10; // email chưa đăng ký chỉ được gửi khi quota Gmail còn trên mức này: phần còn lại dành cho người đã có tài khoản
var NEW_EMAIL_OTP_PER_HOUR = 10; // tổng số mã gửi tới email chưa đăng ký mỗi giờ, chặn việc xoay vòng email rác để đốt quota
var DAY_MS = 864e5;
var SESSION_DAYS = 90;
var SESSION_RENEW_DAYS = 30; // còn ít hơn số ngày này thì tự gia hạn, nên người dùng thường xuyên không phải đăng nhập lại
var SESSION_CACHE_SEC = 21600; // ngắn hơn khoảng gia hạn: mỗi lần cache hết hạn là một lần kiểm tra/gia hạn trên bảng
var MAX_SESSIONS_PER_USER = 10;

/** Ký tự đầu là chữ/số nên email không bao giờ bị Sheets hiểu là công thức (=, +, -, @). */
function normEmail_(v) {
  var e = String(v || '').trim().toLowerCase();
  if (e.length > 254 || !/^[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e)) {
    throw apiError_('bad_email', 'Email không hợp lệ');
  }
  return e;
}

function sha256Hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

/** Mã 6 số lấy từ UUID ngẫu nhiên mật mã (Math.random không đủ an toàn để làm mã đăng nhập). */
function randomCode_() {
  var n = parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 1000000;
  return ('00000' + n).slice(-6);
}

function newToken_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }

function otpKey_(email) { return sha256Hex_('otp:' + email).slice(0, 40); }

function loginStart_(body) {
  var email = normEmail_(body.email);
  // Kiểm tra giới hạn và ghi bộ đếm trong khoá, nếu không nhiều yêu cầu cùng lúc đều thấy "chưa gửi". Gửi thư chậm nên để ngoài khoá.
  var code = withLock_(function () { return reserveCode_(email); });
  MailApp.sendEmail({
    to: email,
    name: 'Chi tiêu',
    subject: code + ' là mã đăng nhập Chi tiêu',
    body: 'Mã đăng nhập Chi tiêu của bạn: ' + code + '\n\nMã hết hạn sau 10 phút.\n'
      + 'Nếu bạn không yêu cầu đăng nhập, hãy bỏ qua email này.',
  });
  return { ok: true };
}

/** Kiểm tra mọi giới hạn, tăng bộ đếm và lưu mã mới; trả về mã để gửi thư. Phải gọi trong khoá. */
function reserveCode_(email) {
  var admin = adminEmail_();
  if (!admin) throw apiError_('no_admin', 'Quản trị viên chưa đặt ADMIN_EMAIL trong Script Properties');
  var cache = CacheService.getScriptCache();
  var key = otpKey_(email);
  if (cache.get('otpwait:' + key)) throw apiError_('rate_limited', 'Vừa gửi mã, đợi 1 phút rồi gửi lại');
  var sent = Number(cache.get('otpcount:' + key)) || 0;
  if (sent >= OTP_PER_HOUR) throw apiError_('rate_limited', 'Đã gửi quá nhiều mã, thử lại sau 1 giờ');
  var sentWindow = Number(cache.get('otpwindow:' + key)) || 0;
  if (sentWindow >= OTP_PER_WINDOW) throw apiError_('rate_limited', 'Đã gửi quá nhiều mã, thử lại sau 6 giờ');
  var user = findUser_(email);
  if (user && user.trang_thai === 'locked') throw apiError_('account_locked', 'Tài khoản đã bị khoá, hãy liên hệ quản trị viên');
  var known = Boolean(user) || email === admin;
  if (!known && readUsers_().length >= maxUsers_()) throw apiError_('closed', 'Đã đủ số người dùng, hãy liên hệ quản trị viên');
  var strangers = Number(cache.get('otpnew')) || 0;
  if (!known && strangers >= NEW_EMAIL_OTP_PER_HOUR) {
    throw apiError_('rate_limited', 'Đang có nhiều lượt đăng ký, hãy thử lại sau ít phút');
  }
  if (MailApp.getRemainingDailyQuota() < (known ? 1 : MIN_MAIL_QUOTA)) {
    throw apiError_('mail_quota', 'Hôm nay đã gửi quá nhiều mã, hãy thử lại vào ngày mai');
  }
  cache.put('otpwait:' + key, '1', OTP_COOLDOWN_SEC);
  cache.put('otpcount:' + key, String(sent + 1), 3600);
  cache.put('otpwindow:' + key, String(sentWindow + 1), OTP_WINDOW_SEC);
  if (!known) cache.put('otpnew', String(strangers + 1), 3600);
  var code = randomCode_();
  cache.put('otp:' + key, JSON.stringify({ h: sha256Hex_(code + ':' + email), n: 0 }), OTP_TTL_SEC);
  return code;
}

function loginVerify_(body) {
  var email = normEmail_(body.email);
  var code = String(body.code || '').replace(/\D/g, '');
  if (code.length !== 6) throw apiError_('bad_code', 'Mã gồm 6 chữ số');
  var cache = CacheService.getScriptCache();
  var key = 'otp:' + otpKey_(email);
  var rec = null;
  try { rec = JSON.parse(cache.get(key) || 'null'); } catch (err) { rec = null; }
  if (!rec) throw apiError_('code_expired', 'Mã đã hết hạn, hãy gửi mã mới');
  if (!safeEqual_(sha256Hex_(code + ':' + email), rec.h)) {
    rec.n = (Number(rec.n) || 0) + 1;
    if (rec.n >= OTP_MAX_TRIES) {
      cache.remove(key);
      throw apiError_('code_expired', 'Nhập sai ' + OTP_MAX_TRIES + ' lần, hãy gửi mã mới');
    }
    cache.put(key, JSON.stringify(rec), OTP_TTL_SEC);
    throw apiError_('bad_code', 'Mã không đúng');
  }
  cache.remove(key); // mỗi mã chỉ dùng được một lần

  ensureAdmin_();
  var user = findUser_(email) || createUser_(email);
  if (user.trang_thai === 'locked') throw apiError_('account_locked', 'Tài khoản đã bị khoá, hãy liên hệ quản trị viên');
  var token = newToken_();
  addSession_(token, email, body.device);
  user.lan_cuoi = nowText_();
  writeUser_(user);
  return { ok: true, session: token, user: publicUser_(user) };
}

function sessionsSheet_() {
  ensureRegistry_();
  return registryBook_().getSheetByName(SESSIONS_SHEET);
}

function readSessions_(sh) {
  return sh.getDataRange().getValues().slice(1).map(function (r, i) {
    return { row: i + 2, hash: String(r[0]), email: String(r[1]), tao: Number(r[2]) || 0, exp: Number(r[3]) || 0 };
  }).filter(function (s) { return s.hash; });
}

/** Xoá từ dưới lên để số dòng của các phiên còn lại không bị lệch. */
function deleteSessions_(sh, list) {
  var cache = CacheService.getScriptCache();
  list.slice().sort(function (a, b) { return b.row - a.row; }).forEach(function (s) {
    sh.deleteRow(s.row);
    cache.remove('ses:' + s.hash);
  });
}

/** Thêm phiên mới; dọn phiên hết hạn và phiên cũ nhất khi một người có quá nhiều máy. */
function addSession_(token, email, device) {
  var sh = sessionsSheet_();
  var now = Date.now();
  var all = readSessions_(sh);
  var mine = all.filter(function (s) { return s.email === email && s.exp > now; })
    .sort(function (a, b) { return a.tao - b.tao; });
  var drop = all.filter(function (s) { return s.exp <= now; })
    .concat(mine.slice(0, Math.max(0, mine.length - MAX_SESSIONS_PER_USER + 1)));
  deleteSessions_(sh, drop);
  sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, 1, SESSION_HEADERS.length).setValues([[
    sha256Hex_(token), email, String(now), String(now + SESSION_DAYS * DAY_MS), toCell_('thiet_bi', device, 80),
  ]]);
}

/** Người dùng của phiên; ném unauthorized / session_expired / account_locked để máy hiện màn đăng nhập. */
function requireSession_(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw apiError_('unauthorized', 'Cần đăng nhập');
  var hash = sha256Hex_(token);
  var cache = CacheService.getScriptCache();
  var email = cache.get('ses:' + hash);
  if (!email) {
    var sh = sessionsSheet_();
    var now = Date.now();
    var s = readSessions_(sh).filter(function (x) { return x.hash === hash; })[0];
    if (s && s.exp <= now) deleteSessions_(sh, [s]);
    if (!s || s.exp <= now) throw apiError_('session_expired', 'Phiên đăng nhập đã hết, hãy đăng nhập lại');
    if (s.exp - now < SESSION_RENEW_DAYS * DAY_MS) sh.getRange(s.row, 4).setValue(String(now + SESSION_DAYS * DAY_MS));
    email = s.email;
    cache.put('ses:' + hash, email, SESSION_CACHE_SEC);
  }
  var user = getUser_(email);
  if (!user) throw apiError_('session_expired', 'Phiên đăng nhập đã hết, hãy đăng nhập lại');
  if (user.trang_thai === 'locked') throw apiError_('account_locked', 'Tài khoản đã bị khoá, hãy liên hệ quản trị viên');
  return user;
}

/**
 * Phiên và tài khoản đều đang trong bộ nhớ đệm thì kiểm tra không cần đọc/ghi bảng, nên không cần khoá chung.
 * Thiếu một trong hai thì trả về null để kiểm tra đầy đủ trong khoá: đọc bảng ngoài khoá rồi ghi lại bộ nhớ đệm
 * có thể ghi đè trạng thái vừa bị khoá.
 */
function cachedSessionUser_(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  var cache = CacheService.getScriptCache();
  var email = cache.get('ses:' + sha256Hex_(token));
  var hit = email && cache.get('usr:' + email);
  if (!hit) return null;
  var user = JSON.parse(hit);
  if (user.trang_thai === 'locked') throw apiError_('account_locked', 'Tài khoản đã bị khoá, hãy liên hệ quản trị viên');
  return user;
}

function logout_(token) {
  if (typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)) {
    var hash = sha256Hex_(token);
    var sh = sessionsSheet_();
    deleteSessions_(sh, readSessions_(sh).filter(function (s) { return s.hash === hash; }));
  }
  return { ok: true };
}
