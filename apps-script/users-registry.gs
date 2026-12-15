/**
 * Bảng người dùng trên Sheet chính (bảng ẩn _NguoiDung): ai đăng nhập được, Google Sheet nào của ai,
 * vai trò, trạng thái. Người dùng không bao giờ gửi sheet_id: server tự tra theo phiên đăng nhập.
 */

var USERS_SHEET = '_NguoiDung';
var USER_HEADERS = ['email', 'ten', 'sheet_id', 'vai_tro', 'trang_thai', 'da_thiet_lap', 'tao_luc', 'lan_cuoi'];
var SESSIONS_SHEET = '_PhienDangNhap';
var SESSION_HEADERS = ['hash', 'email', 'tao_luc', 'het_han', 'thiet_bi'];
var DEFAULT_MAX_USERS = 30;
var USER_CACHE_SEC = 300;

function registryBook_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function nowText_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'); }

/** Tạo 2 bảng quản trị nếu chưa có; ẩn đi để bảng TongHop/GiaoDich của quản trị viên vẫn gọn. */
function ensureRegistry_() {
  var ss = registryBook_();
  [[USERS_SHEET, USER_HEADERS], [SESSIONS_SHEET, SESSION_HEADERS]].forEach(function (t) {
    if (ss.getSheetByName(t[0])) return;
    var sh = ensureSheet_(ss, t[0], t[1]);
    sh.getRange(2, 1, sh.getMaxRows() - 1, t[1].length).setNumberFormat('@');
    sh.hideSheet();
  });
}

function maxUsers_() {
  var n = Math.floor(Number(PropertiesService.getScriptProperties().getProperty('MAX_USERS')));
  return n > 0 ? n : DEFAULT_MAX_USERS;
}

/** Email quản trị viên trong Script Properties, '' nếu chưa đặt hoặc sai định dạng. */
function adminEmail_() {
  try { return normEmail_(PropertiesService.getScriptProperties().getProperty('ADMIN_EMAIL')); } catch (err) { return ''; }
}

function toUser_(r, row) {
  var u = { row: row };
  USER_HEADERS.forEach(function (h, i) { u[h] = String(r[i] === undefined || r[i] === null ? '' : r[i]).trim(); });
  u.email = u.email.toLowerCase();
  u.da_thiet_lap = u.da_thiet_lap.toUpperCase() === 'TRUE';
  return u;
}

function readUsers_() {
  var sh = registryBook_().getSheetByName(USERS_SHEET);
  if (!sh) return [];
  return sh.getDataRange().getValues().slice(1)
    .map(function (r, i) { return toUser_(r, i + 2); })
    .filter(function (u) { return u.email; });
}

/** Đọc thẳng từ bảng (dùng trước khi ghi). */
function findUser_(email) {
  var list = readUsers_();
  for (var i = 0; i < list.length; i++) if (list[i].email === email) return list[i];
  return null;
}

/** Bản ghi người dùng cho mỗi yêu cầu: cache 5 phút; mỗi lần ghi bảng đều xoá cache của người đó. */
function getUser_(email) {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('usr:' + email);
  if (hit) return JSON.parse(hit);
  var u = findUser_(email);
  if (u) cache.put('usr:' + email, JSON.stringify(u), USER_CACHE_SEC);
  return u;
}

/** Ghi một dòng người dùng (dòng mới nếu chưa có `row`). Không bao giờ xoá dòng, nên số dòng đã lưu luôn đúng. */
function writeUser_(u) {
  ensureRegistry_();
  var sh = registryBook_().getSheetByName(USERS_SHEET);
  var values = USER_HEADERS.map(function (h) {
    if (h === 'da_thiet_lap') return u.da_thiet_lap ? 'TRUE' : 'FALSE';
    // Sheets bỏ dấu ' khi đọc lại, nên mỗi lần ghi đều phải chống công thức lại (tên gọi do người dùng tự đặt).
    return toCell_(h, u[h], 254);
  });
  var row = u.row || Math.max(sh.getLastRow(), 1) + 1;
  sh.getRange(row, 1, 1, values.length).setValues([values]);
  u.row = row;
  CacheService.getScriptCache().remove('usr:' + u.email);
  return u;
}

/**
 * Dòng quản trị viên luôn trỏ tới Sheet chính, nên dữ liệu đang dùng trước khi có nhiều người dùng giữ nguyên.
 * Đổi ADMIN_EMAIL: quản trị viên cũ bị hạ quyền và khoá (họ đang trỏ tới Sheet chính); email mới đã có Sheet riêng
 * thì không bị trỏ sang Sheet chính (sẽ thấy dữ liệu của người khác) — trả về null và ghi nhật ký.
 * Trả về null nếu chưa đặt ADMIN_EMAIL.
 */
function ensureAdmin_() {
  var email = adminEmail_();
  if (!email) return null;
  ensureRegistry_();
  var bound = registryBook_().getId();
  readUsers_().forEach(function (o) {
    if (o.email === email || (o.vai_tro !== 'admin' && o.sheet_id !== bound)) return;
    o.vai_tro = 'user';
    o.trang_thai = 'locked';
    writeUser_(o);
  });
  var u = findUser_(email);
  if (u && u.vai_tro === 'admin' && u.sheet_id === bound) return u;
  if (u && u.sheet_id && u.sheet_id !== bound) {
    Logger.log('ADMIN_EMAIL ' + email + ' đã có Google Sheet riêng nên không được gán Sheet chính. Hãy chọn email khác.');
    return null;
  }
  u = u || { email: email, ten: '', tao_luc: nowText_(), lan_cuoi: '' };
  u.vai_tro = 'admin';
  u.trang_thai = 'active';
  u.da_thiet_lap = true;
  u.sheet_id = bound;
  return writeUser_(u);
}

/** Người mới: tạo Google Sheet riêng trong Drive quản trị viên, chia sẻ quyền xem cho chính họ. */
function createUser_(email) {
  if (readUsers_().length >= maxUsers_()) throw apiError_('closed', 'Đã đủ số người dùng, hãy liên hệ quản trị viên');
  var book = SpreadsheetApp.create('Chi tiêu – ' + email);
  initDataSpreadsheet_(book);
  try { book.addViewer(email); } catch (err) { /* email không phải tài khoản Google: vẫn dùng app bình thường */ }
  return writeUser_({
    email: email, ten: '', sheet_id: book.getId(), vai_tro: 'user', trang_thai: 'active',
    da_thiet_lap: false, tao_luc: nowText_(), lan_cuoi: '',
  });
}

function userSpreadsheet_(user) {
  var bound = registryBook_();
  if (user.sheet_id === bound.getId()) return bound;
  try { return SpreadsheetApp.openById(user.sheet_id); } catch (err) {
    // File bị xoá/mất quyền thì báo rõ; lỗi tạm thời của Google để nguyên cho máy gửi lại.
    if (/missing|deleted|not found|không tìm thấy/i.test(String((err && err.message) || err))) {
      throw apiError_('sheet_missing', 'Không mở được Google Sheet của tài khoản này, hãy liên hệ quản trị viên');
    }
    throw err;
  }
}

/** Thao tác { op:'profile' }: tên gọi và đã xong bước thiết lập ban đầu chưa. */
function updateProfile_(user, data) {
  var u = findUser_(user.email);
  if (!u) throw apiError_('bad_op', 'Không tìm thấy tài khoản');
  if (data.ten !== undefined) u.ten = String(data.ten).trim().slice(0, 60);
  if (data.onboarded !== undefined) u.da_thiet_lap = data.onboarded === true;
  writeUser_(u);
  user.ten = u.ten;
  user.da_thiet_lap = u.da_thiet_lap;
}

/** Phần thông tin tài khoản gửi về máy (không có sheet_id thô ngoài đường link mở Sheet). */
function publicUser_(u) {
  return {
    email: u.email, ten: u.ten, role: u.vai_tro, onboarded: u.da_thiet_lap,
    sheetUrl: 'https://docs.google.com/spreadsheets/d/' + u.sheet_id + '/edit',
  };
}
