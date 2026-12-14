/** Quản trị người dùng: xem danh sách, khoá/mở tài khoản. Chỉ vai trò admin gọi được. */

function requireAdmin_(token) {
  var u = requireSession_(token);
  // So cả với ADMIN_EMAIL hiện tại: đổi email quản trị thì người cũ mất quyền ngay, không phải chờ chạy setup().
  if (u.vai_tro !== 'admin' || u.email !== adminEmail_()) throw apiError_('forbidden', 'Chỉ quản trị viên làm được việc này');
  return u;
}

function adminUsers_() {
  var users = readUsers_().map(function (u) {
    return {
      email: u.email, ten: u.ten, role: u.vai_tro, status: u.trang_thai === 'locked' ? 'locked' : 'active',
      onboarded: u.da_thiet_lap, created: u.tao_luc, lastLogin: u.lan_cuoi,
      sheetUrl: u.sheet_id ? 'https://docs.google.com/spreadsheets/d/' + u.sheet_id + '/edit' : '',
    };
  });
  return { ok: true, users: users, max: maxUsers_() };
}

/**
 * Khoá: lần gọi tiếp theo của người đó (mọi máy) nhận account_locked, vì mỗi yêu cầu đều kiểm tra trạng thái và bộ nhớ đệm
 * người dùng bị xoá khi ghi. Phiên được giữ trong lúc khoá để họ thấy đúng lý do thay vì "phiên đã hết".
 * Mở khoá: xoá mọi phiên cũ, nên phải đăng nhập lại bằng mã mới (phiên lộ ra trước lúc khoá không dùng lại được).
 * Không khoá được tài khoản quản trị viên (kể cả chính mình).
 */
function adminSet_(body) {
  var email = normEmail_(body.email);
  var status = body.status;
  if (!email || (status !== 'locked' && status !== 'active')) throw apiError_('bad_request', 'Yêu cầu không hợp lệ');
  var u = findUser_(email);
  if (!u) throw apiError_('not_found', 'Không có tài khoản này');
  if (u.vai_tro === 'admin') throw apiError_('forbidden', 'Không khoá được tài khoản quản trị viên');
  u.trang_thai = status;
  writeUser_(u);
  if (status === 'locked') forgetIcsCache_(u);
  else {
    var sh = sessionsSheet_();
    deleteSessions_(sh, readSessions_(sh).filter(function (x) { return x.email === email; }));
  }
  return { ok: true, email: email, status: status };
}

/** Lịch đăng ký đang được giữ trong bộ nhớ đệm: xoá để tài khoản vừa khoá không còn được phát lịch. */
function forgetIcsCache_(user) {
  try {
    var sh = userSpreadsheet_(user).getSheetByName(ICS_SHEET);
    var key = sh ? String(sh.getRange(1, 1).getValue() || '') : '';
    if (key) CacheService.getScriptCache().remove(icsLookupKey_(key));
  } catch (err) { /* Sheet của người đó không mở được: bộ nhớ đệm tự hết hạn sau vài phút */ }
}
