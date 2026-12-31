/** Cài đặt lần đầu: bảng dữ liệu, giá trị mặc định chung, bảng TongHop; bảng quản trị người dùng trên Sheet chính. */

// Mặc định chung cho Sheet mới; mỗi người tự chọn nhóm, nguồn, khoản cố định ở bước thiết lập ban đầu trong app.
var DEFAULT_SETTINGS = [
  ['thu_nhap', 0],
  ['tiet_kiem', 0],
  ['danh_sach_nguon', 'Tài khoản ngân hàng, Tiền mặt, Ví điện tử'],
  ['khoan_co_dinh', ''],
];
var DEFAULT_BUDGETS = [['Khác', 0]];

/**
 * Chạy trong trình soạn Apps Script trên Sheet chính (của quản trị viên).
 * Chạy lại bao nhiêu lần cũng được: không xoá dữ liệu đã có, không ghi đè cài đặt/ngân sách đang dùng.
 */
function setup() {
  requireAllPermissions_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  initDataSpreadsheet_(ss);
  ensureRegistry_();
  var admin = ensureAdmin_();
  Logger.log(admin
    ? 'Xong! Quản trị viên: ' + admin.email + '. Bước tiếp theo: Deploy → Manage deployments → New version.'
    : 'Xong phần bảng. Bước tiếp theo: Project Settings → Script Properties → thêm ADMIN_EMAIL rồi chạy lại setup().');
}

/**
 * Màn hình cấp quyền của Google cho bỏ chọn từng quyền, và lần chạy sau không tự hỏi lại. Web App chạy bằng quyền
 * của quản trị viên nên thiếu quyền gửi thư là không ai nhận được mã đăng nhập: buộc hỏi đủ mọi quyền, rồi thử thật.
 */
function requireAllPermissions_() {
  if (typeof ScriptApp !== 'undefined' && ScriptApp.requireAllScopes) ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  Logger.log('Quyền gửi thư: OK, hôm nay còn gửi được ' + MailApp.getRemainingDailyQuota() + ' thư.');
}

/** Tạo bảng dữ liệu + CaiDat + NganSach + TongHop cho một Google Sheet (Sheet chính hoặc Sheet người dùng mới). */
function initDataSpreadsheet_(ss) {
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

/** Bảng TongHop bằng công thức: tháng × danh mục, tháng × nguồn tiền, công nợ chưa trả theo người (ai nợ mình, mình nợ ai). */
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
  push(['CHI TIÊU THEO DANH MỤC × THÁNG']);
  var catHead = rows.length + 1;
  push(['Danh mục'].concat(MONTH_COLS.map(function (c, i) { return '=$B$1&"-"&TEXT(' + (i + 1) + ',"00")'; }), ['Cả năm', 'Ngân sách/tháng']));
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

  push(['CHI TIÊU THEO NGUỒN TIỀN × THÁNG']);
  var srcHead = rows.length + 1;
  push(['Nguồn tiền'].concat(MONTH_COLS.map(function (c) { return '=' + c + '$' + catHead; }), ['Cả năm']));
  for (var j = 1; j <= SRC_ROWS; j++) {
    var sr = rows.length + 1;
    push(['=IFERROR(TRIM(INDEX(SPLIT(VLOOKUP("danh_sach_nguon",CaiDat!$A:$B,2,FALSE),","),1,' + j + ')),"")']
      .concat(MONTH_COLS.map(function (c) {
        return '=IF($A' + sr + '="","",SUMIFS(GiaoDich!$C:$C,GiaoDich!$E:$E,$A' + sr + ',GiaoDich!$B:$B,' + c + '$' + srcHead + '&"*"))';
      }), ['=IF($A' + sr + '="","",SUM(B' + sr + ':M' + sr + '))']));
  }
  push([]);
  // Cột G (loai): tra_ho, di_vay là mình nợ người khác. Hai bảng đặt cạnh nhau vì kết quả QUERY tràn xuống dưới.
  push(['AI ĐANG NỢ MÌNH', '', '', 'MÌNH ĐANG NỢ']);
  push([
    '=IFERROR(QUERY(CongNo!A:K,"select C, sum(D) where I = false and C <> \'\' and G <> \'tra_ho\' and G <> \'di_vay\' group by C order by sum(D) desc label C \'Người\', sum(D) \'Còn nợ\'",1),"Chưa ai nợ")',
    '', '',
    '=IFERROR(QUERY(CongNo!A:K,"select C, sum(D) where I = false and C <> \'\' and (G = \'tra_ho\' or G = \'di_vay\') group by C order by sum(D) desc label C \'Người\', sum(D) \'Mình còn nợ\'",1),"Không nợ ai")',
  ]);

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

