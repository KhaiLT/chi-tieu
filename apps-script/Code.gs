/**
 * Chi tiêu — backend Google Apps Script.
 * Dán toàn bộ file này vào Tiện ích mở rộng → Apps Script của Google Sheet, chạy setup() một lần,
 * đặt SECRET_TOKEN trong Script Properties rồi Deploy dạng Web App.
 *
 * GET  ?action=all|ping&token=…        → { ok, data: { tx, debts, payments, settings, budgets } }
 * POST (text/plain) { token, ops: [...] } → { ok, applied, skipped }
 * POST { token, action:'calendar', events:[{ key, title, start, end, desc, rem }] } → { ok, calendar, created, updated, deleted }
 *   Đồng bộ hạn thẻ vào lịch riêng "Hạn thẻ tín dụng" (chạy setupCalendar() một lần để cấp quyền Google Lịch).
 *   op: { op:'upsert', sheet:'tx'|'debt'|'pay', row } | { op:'delete', sheet, id }
 *       { op:'settings', data:{…} } | { op:'budgets', data:[{ nhom, ngan_sach_thang }] }
 * Mọi thao tác đều lặp lại được an toàn (gửi lại sau khi mất mạng không tạo dòng trùng).
 */

var SHEETS = {
  tx: {
    name: 'GiaoDich',
    headers: ['id', 'ngay', 'so_tien', 'nhom', 'nguon', 'ghi_chu', 'co_dinh', 'nhom_bill', 'tao_luc'],
  },
  debt: {
    name: 'CongNo',
    headers: ['id', 'nhom_bill', 'nguoi', 'so_tien', 'ghi_chu', 'ngay', 'loai', 'nguon', 'da_tra', 'ngay_tra', 'tao_luc'],
  },
  // Lần tất toán thẻ tín dụng: không phải khoản chi (đã tính lúc quẹt thẻ), chỉ trừ số dư tài khoản trả.
  // ky = ngày chốt sao kê đã trả xong. Sheet tự tạo khi ghi lần đầu, Sheet cũ không cần chạy lại setup().
  pay: {
    name: 'TatToan',
    headers: ['id', 'the', 'ten_the', 'ky', 'so_tien', 'nguon', 'ngay', 'tao_luc'],
    optional: true,
  },
};
var BOOL_FIELDS = { co_dinh: true, da_tra: true };
var NUMBER_SETTINGS = { thu_nhap: true, tiet_kiem: true };
// the_nhanh: thẻ ghi nhanh người dùng tự sửa, mỗi dòng "Tên | số tiền | nhóm | nguồn" (không có dòng = lưới tự học)
// the_tin_dung: thẻ tín dụng, mỗi dòng "id | tên | ngày tất toán | miễn lãi | ngày chốt | hạn mức | màu | viết tắt | bắt đầu | tên cũ"
// so_du: số dư tài khoản nhập tay, mỗi dòng "Nguồn | số dư | lúc cập nhật"
/** Tăng khi thêm bảng/khoá mới; máy dùng nó để biết bản Web App đang chạy có hiểu thao tác mới không. */
var API_VERSION = 3;
var SETTING_KEYS = ['thu_nhap', 'tiet_kiem', 'danh_sach_nguon', 'khoan_co_dinh', 'the_nhanh', 'the_tin_dung', 'so_du'];
var MAX_SETTING_LEN = 5000; // danh sách nhiều dòng (khoản cố định, thẻ ghi nhanh) dài hơn hẳn một ô giao dịch
var MAX_OPS = 100;

var DEFAULT_SETTINGS = [
  ['thu_nhap', 21000000],
  ['tiet_kiem', 5000000],
  ['danh_sach_nguon', 'Tài khoản chính, Thẻ tín dụng, Tiền mặt, Ví điện tử'],
  ['khoan_co_dinh', [
    'Tiền nhà, điện nước | 2900000 | Nhà, điện nước | Tài khoản chính',
    'Netflix | 65000 | Dịch vụ, đăng ký | Tài khoản chính',
    'iCloud gia đình (2/5) | 100000 | Dịch vụ, đăng ký | Tài khoản chính',
    'Google AI Plus | 132000 | Dịch vụ, đăng ký | Tài khoản chính',
    'Trả góp TikTok | 720000 | Trả góp | Tài khoản chính',
  ].join('\n')],
];

var DEFAULT_BUDGETS = [
  ['Nhà, điện nước', 2900000], ['Ăn trưa', 1890000], ['Ăn tối, đi chợ', 1800000],
  ['Ăn với bạn gái', 1350000], ['Bạn bè', 600000], ['Cà phê, nước uống', 460000],
  ['Xăng xe', 520000], ['Cầu lông', 870000], ['Mèo', 430000],
  ['Mua online (Shopee/TikTok)', 1000000], ['Trả góp', 720000], ['Dịch vụ, đăng ký', 300000],
  ['Phát sinh (quà, đám cưới…)', 2000000], ['Khác', 0],
];

/* ───────────── Web App ───────────── */

function doGet(e) {
  return respond_(function () {
    var p = (e && e.parameter) || {};
    checkToken_(p.token);
    if (p.action === 'ping') return { ok: true };
    return { ok: true, data: readAll_() };
  });
}

function doPost(e) {
  return respond_(function () {
    var body;
    try { body = JSON.parse(e.postData.contents); } catch (err) {
      throw apiError_('bad_request', 'Dữ liệu gửi lên không hợp lệ');
    }
    checkToken_(body && body.token);
    if (body.action === 'calendar') return withLock_(function () { return syncCalendar_(body.events); });
    var ops = body.ops;
    if (!Array.isArray(ops) || ops.length > MAX_OPS) throw apiError_('bad_request', 'Danh sách thao tác không hợp lệ');
    return withLock_(function () {
      var skipped = applyOps_(ops);
      return { ok: true, applied: ops.length - skipped.length, skipped: skipped };
    });
  });
}

/** Tránh 2 lần ghi chồng nhau (2 máy gửi cùng lúc). */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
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

function checkToken_(token) {
  var secret = PropertiesService.getScriptProperties().getProperty('SECRET_TOKEN');
  if (!secret) throw apiError_('no_secret', 'Chưa đặt SECRET_TOKEN trong Script Properties');
  if (typeof token !== 'string' || !safeEqual_(token, secret)) throw apiError_('unauthorized', 'Sai token');
}

/** So sánh không dừng sớm, để không lộ token qua thời gian phản hồi. */
function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ───────────── Ghi dữ liệu ───────────── */

/**
 * Áp từng thao tác. Chỉ thao tác có dữ liệu sai (bad_op) bị bỏ qua để không chặn cả hàng đợi;
 * lỗi tạm thời của Google (hết giờ, dịch vụ bận…) làm cả lần gửi thất bại để máy gửi lại.
 */
function applyOps_(ops) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tables = {};
  var skipped = [];
  ops.forEach(function (op, i) {
    try {
      if (!op || typeof op !== 'object') throw apiError_('bad_op', 'Thao tác rỗng');
      if (op.op === 'upsert' || op.op === 'delete') {
        if (!SHEETS[op.sheet]) throw apiError_('bad_op', 'Bảng không hợp lệ');
        if (!tables[op.sheet]) tables[op.sheet] = openTable_(ss, op.sheet);
        if (op.op === 'upsert') tables[op.sheet].upsert(op.row || {});
        else tables[op.sheet].remove(op.id);
      } else if (op.op === 'settings') writeSettings_(ss, op.data || {});
      else if (op.op === 'budgets') writeBudgets_(ss, op.data);
      else throw apiError_('bad_op', 'Thao tác không hỗ trợ');
    } catch (err) {
      if (err.code !== 'bad_op') throw err;
      skipped.push({ index: i, message: String(err.message || err) });
    }
  });
  return skipped;
}

function sheetOrThrow_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) throw apiError_('not_setup', 'Thiếu sheet "' + name + '" — hãy chạy setup()');
  return sh;
}

function columnFormat_(h) {
  if (h === 'so_tien') return '#,##0';
  return BOOL_FIELDS[h] ? 'General' : '@'; // '@' = văn bản thuần, giữ nguyên "2026-12-09"
}

function openTable_(ss, key) {
  var cfg = SHEETS[key];
  var sh = cfg.optional && !ss.getSheetByName(cfg.name) ? createTable_(ss, cfg) : sheetOrThrow_(ss, cfg.name);
  var last = sh.getLastRow();
  var ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var formats = cfg.headers.map(columnFormat_);
  return {
    upsert: function (row) {
      var id = validId_(row.id);
      var values = cfg.headers.map(function (h) { return toCell_(h, row[h]); });
      var idx = ids.indexOf(id);
      var r = idx >= 0 ? idx + 2 : ids.length + 2;
      if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 200);
      var range = sh.getRange(r, 1, 1, values.length);
      range.setNumberFormats([formats]);
      range.setValues([values]);
      if (idx < 0) ids.push(id);
    },
    remove: function (id) {
      var idx = ids.indexOf(String(id));
      if (idx < 0) return; // đã xoá rồi → coi như xong
      sh.deleteRow(idx + 2);
      ids.splice(idx, 1);
    },
  };
}

function createTable_(ss, cfg) {
  var sh = ensureSheet_(ss, cfg.name, cfg.headers);
  cfg.headers.forEach(function (h, i) {
    sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1).setNumberFormat(columnFormat_(h));
  });
  return sh;
}

function validId_(id) {
  var s = String(id === undefined || id === null ? '' : id).trim();
  if (!s || s.length > 100 || /[\r\n\t]/.test(s)) throw apiError_('bad_op', 'id không hợp lệ');
  return s;
}

function toCell_(h, v, maxLen) {
  if (h === 'so_tien') {
    var n = Math.round(Number(v));
    if (!isFinite(n)) throw apiError_('bad_op', 'Số tiền không hợp lệ');
    return n;
  }
  if (BOOL_FIELDS[h]) return v === true || v === 'TRUE' || v === 'true';
  var s = v === null || v === undefined ? '' : String(v).slice(0, maxLen || 500);
  return /^[=+\-@]/.test(s) ? "'" + s : s; // không để ghi chú bị hiểu là công thức
}

/** Danh sách quá dài thì bỏ các dòng cuối, không cắt giữa một dòng ("Tiền nhà | 2900000" thành "… | 29"). */
function cutAtLine_(v, maxLen) {
  var s = v === null || v === undefined ? '' : String(v);
  if (s.length <= maxLen - 1) return s; // chừa 1 ký tự cho dấu ' chống công thức
  var cut = s.slice(0, maxLen - 1);
  var nl = cut.lastIndexOf('\n');
  return nl > 0 ? cut.slice(0, nl) : cut;
}

function writeSettings_(ss, data) {
  var sh = sheetOrThrow_(ss, 'CaiDat');
  var values = sh.getDataRange().getValues();
  SETTING_KEYS.forEach(function (k) {
    if (!Object.prototype.hasOwnProperty.call(data, k)) return;
    var v = NUMBER_SETTINGS[k] ? (Math.round(Number(data[k])) || 0) : toCell_(k, cutAtLine_(data[k], MAX_SETTING_LEN), MAX_SETTING_LEN);
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][0]) === k) { sh.getRange(i + 1, 2).setValue(v); return; }
    }
    sh.getRange(values.length + 1, 1, 1, 2).setValues([[k, v]]);
    values.push([k, v]);
  });
}

/** Cập nhật ngân sách theo tên nhóm; nhóm chưa có thì thêm cuối. Không xoá nhóm nào. */
function writeBudgets_(ss, list) {
  if (!Array.isArray(list)) throw apiError_('bad_op', 'Ngân sách không hợp lệ');
  var sh = sheetOrThrow_(ss, 'NganSach');
  var names = sh.getDataRange().getValues().map(function (r) { return String(r[0]).trim(); });
  list.slice(0, 100).forEach(function (b) {
    var nhom = String((b && b.nhom) || '').trim();
    if (!nhom) return;
    var amount = Math.max(0, Math.round(Number(b.ngan_sach_thang) || 0));
    var idx = names.indexOf(nhom);
    if (idx >= 1) { sh.getRange(idx + 1, 2).setValue(amount); return; }
    sh.getRange(names.length + 1, 1, 1, 2).setValues([[toCell_('nhom', nhom), amount]]);
    names.push(nhom);
  });
}

/* ───────────── Đọc dữ liệu ───────────── */

function readAll_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return {
    tx: readTable_(ss, 'tx'), debts: readTable_(ss, 'debt'), payments: readTable_(ss, 'pay'),
    settings: readSettings_(ss), budgets: readBudgets_(ss),
  };
}

function fromCell_(h, v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), h === 'tao_luc' ? 'yyyy-MM-dd HH:mm:ss' : 'yyyy-MM-dd');
  }
  if (h === 'so_tien') return Number(v) || 0;
  if (BOOL_FIELDS[h]) return v === true || String(v).toUpperCase() === 'TRUE';
  var s = String(v);
  return /^'[=+\-@]/.test(s) ? s.slice(1) : s;
}

function readTable_(ss, key) {
  var cfg = SHEETS[key];
  if (cfg.optional && !ss.getSheetByName(cfg.name)) return [];
  var values = sheetOrThrow_(ss, cfg.name).getDataRange().getValues();
  return values.slice(1).filter(function (r) { return String(r[0]) !== ''; }).map(function (r) {
    var o = {};
    cfg.headers.forEach(function (h, i) { o[h] = fromCell_(h, r[i] === undefined ? '' : r[i]); });
    return o;
  });
}

function readSettings_(ss) {
  var out = {};
  sheetOrThrow_(ss, 'CaiDat').getDataRange().getValues().slice(1).forEach(function (r) {
    if (String(r[0])) out[String(r[0])] = NUMBER_SETTINGS[r[0]] ? Number(r[1]) || 0 : fromCell_('', r[1]);
  });
  return out;
}

function readBudgets_(ss) {
  return sheetOrThrow_(ss, 'NganSach').getDataRange().getValues().slice(1)
    .filter(function (r) { return String(r[0]).trim(); })
    .map(function (r) { return { nhom: String(r[0]).trim(), ngan_sach_thang: Number(r[1]) || 0 }; });
}

/* ───────────── Cài đặt lần đầu ───────────── */

/**
 * Tạo các sheet, tiêu đề, dữ liệu mặc định và bảng TongHop.
 * Chạy lại bao nhiêu lần cũng được: không xoá dữ liệu đã có.
 */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (key) { createTable_(ss, SHEETS[key]); });

  var cd = ensureSheet_(ss, 'CaiDat', ['khoa', 'gia_tri']);
  var existing = cd.getDataRange().getValues().map(function (r) { return String(r[0]); });
  DEFAULT_SETTINGS.forEach(function (kv) {
    if (existing.indexOf(kv[0]) < 0) { cd.getRange(cd.getLastRow() + 1, 1, 1, 2).setValues([kv]); }
  });
  cd.setColumnWidth(2, 520);

  var ns = ensureSheet_(ss, 'NganSach', ['nhom', 'ngan_sach_thang']);
  if (ns.getLastRow() < 2) ns.getRange(2, 1, DEFAULT_BUDGETS.length, 2).setValues(DEFAULT_BUDGETS);
  ns.getRange(2, 2, ns.getMaxRows() - 1, 1).setNumberFormat('#,##0');

  buildSummary_(ss);
  removeBlankDefaultSheet_(ss);

  var hasToken = Boolean(PropertiesService.getScriptProperties().getProperty('SECRET_TOKEN'));
  Logger.log(hasToken
    ? 'Xong! Sheet đã sẵn sàng và SECRET_TOKEN đã được đặt.'
    : 'Xong! Bước tiếp theo: Project Settings → Script Properties → thêm SECRET_TOKEN.');
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sh.setFrozenRows(1);
  return sh;
}

/** Xoá sheet trống mặc định ("Sheet1"/"Trang tính1") cho gọn. */
function removeBlankDefaultSheet_(ss) {
  ['Sheet1', 'Trang tính1'].forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}

/** Bảng TongHop bằng công thức: tháng × nhóm, tháng × nguồn, công nợ chưa trả theo người. */
function buildSummary_(ss) {
  var sh = ss.getSheetByName('TongHop') || ss.insertSheet('TongHop');
  sh.clear();
  var MONTH_COLS = 'BCDEFGHIJKLM'.split('');
  var CAT_ROWS = 40;
  var SRC_ROWS = 8;
  var rows = [];
  var push = function (cells) { rows.push(cells.concat(new Array(15 - cells.length).fill(''))); };

  push(['Năm', new Date().getFullYear(), '← đổi năm để xem năm khác']);
  push([]);
  push(['CHI TIÊU THEO NHÓM × THÁNG']);
  var catHead = rows.length + 1;
  push(['Nhóm'].concat(MONTH_COLS.map(function (c, i) { return '=$B$1&"-"&TEXT(' + (i + 1) + ',"00")'; }), ['Cả năm', 'Ngân sách/tháng']));
  for (var k = 0; k < CAT_ROWS; k++) {
    var r = rows.length + 1;
    var src = 'NganSach!A' + (k + 2);
    push(['=IF(' + src + '="","",' + src + ')'].concat(MONTH_COLS.map(function (c) {
      return '=IF($A' + r + '="","",SUMIFS(GiaoDich!$C:$C,GiaoDich!$D:$D,$A' + r + ',GiaoDich!$B:$B,' + c + '$' + catHead + '&"*"))';
    }), ['=IF($A' + r + '="","",SUM(B' + r + ':M' + r + '))', '=IF($A' + r + '="","",NganSach!B' + (k + 2) + ')']));
  }
  var totalRow = rows.length + 1;
  push(['Tổng chi'].concat(MONTH_COLS.map(function (c) {
    return '=SUMIFS(GiaoDich!$C:$C,GiaoDich!$B:$B,' + c + '$' + catHead + '&"*")';
  }), ['=SUM(B' + totalRow + ':M' + totalRow + ')']));
  push([]);

  push(['CHI TIÊU THEO NGUỒN × THÁNG']);
  var srcHead = rows.length + 1;
  push(['Nguồn'].concat(MONTH_COLS.map(function (c) { return '=' + c + '$' + catHead; }), ['Cả năm']));
  for (var j = 1; j <= SRC_ROWS; j++) {
    var sr = rows.length + 1;
    push(['=IFERROR(TRIM(INDEX(SPLIT(VLOOKUP("danh_sach_nguon",CaiDat!$A:$B,2,FALSE),","),1,' + j + ')),"")']
      .concat(MONTH_COLS.map(function (c) {
        return '=IF($A' + sr + '="","",SUMIFS(GiaoDich!$C:$C,GiaoDich!$E:$E,$A' + sr + ',GiaoDich!$B:$B,' + c + '$' + srcHead + '&"*"))';
      }), ['=IF($A' + sr + '="","",SUM(B' + sr + ':M' + sr + '))']));
  }
  push([]);
  push(['CÔNG NỢ CHƯA TRẢ THEO NGƯỜI']);
  push(['=IFERROR(QUERY(CongNo!A:K,"select C, sum(D) where I = false and C <> \'\' group by C order by sum(D) desc label C \'Người\', sum(D) \'Còn nợ\'",1),"Chưa ai nợ")']);

  var isFormula = function (v) { return typeof v === 'string' && v.charAt(0) === '='; };
  var writeFormulas = function (convert) {
    sh.getRange(1, 1, rows.length, 15).setFormulas(rows.map(function (r) {
      return r.map(function (v) { return isFormula(v) ? convert(v) : ''; });
    }));
  };
  writeFormulas(function (f) { return f; });
  rows.forEach(function (r, i) {
    r.forEach(function (v, j) { if (v !== '' && !isFormula(v)) sh.getRange(i + 1, j + 1).setValue(v); });
  });
  // Sheet ở khu vực dùng dấu ; (vd. Việt Nam) có thể không đọc được công thức viết bằng dấu ,
  // và hiện #ERROR!. Ô tiêu đề tháng chỉ là phép nối chuỗi nên không bao giờ lỗi khi cú pháp đúng:
  // nếu nó lỗi thì ghi lại toàn bộ công thức bằng dấu ;.
  var probe = sh.getRange(catHead, 2);
  SpreadsheetApp.flush();
  if (probe.getDisplayValue() === '#ERROR!') {
    writeFormulas(toSemicolonSeparators_);
    SpreadsheetApp.flush();
    Logger.log(probe.getDisplayValue() === '#ERROR!'
      ? 'TongHop vẫn lỗi công thức — kiểm tra lại khu vực của Sheet (Tệp → Cài đặt).'
      : 'TongHop: đã ghi công thức theo dấu ; cho khớp khu vực của Sheet.');
  }
  sh.getRange(2, 2, rows.length, 14).setNumberFormat('#,##0');
  sh.getRange(1, 2).setNumberFormat('0');
  [3, catHead, totalRow, srcHead - 1, srcHead, rows.length - 1].forEach(function (r) {
    sh.getRange(r, 1, 1, 15).setFontWeight('bold');
  });
  sh.setFrozenColumns(1);
  sh.setColumnWidth(1, 220);
}

/** Đổi dấu , ngăn cách tham số thành ; — bỏ qua dấu , nằm trong chuỗi "…". */
function toSemicolonSeparators_(formula) {
  var out = '';
  var inString = false;
  for (var i = 0; i < formula.length; i++) {
    var ch = formula.charAt(i);
    if (ch === '"') inString = !inString;
    out += (ch === ',' && !inString) ? ';' : ch;
  }
  return out;
}

/** Tiện ích: in ra một token ngẫu nhiên để dán vào Script Properties (không tự lưu). */
function taoTokenNgauNhien() {
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  Logger.log('Token của bạn (chép vào Script Properties → SECRET_TOKEN): ' + token);
}

/* ───────────── Google Lịch: hạn thẻ tín dụng ───────────── */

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
function syncCalendar_(events) {
  if (!Array.isArray(events) || events.length > MAX_EVENTS) throw apiError_('bad_request', 'Danh sách sự kiện không hợp lệ');
  var list = events.map(calEvent_);
  var cal = cardCalendar_();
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
