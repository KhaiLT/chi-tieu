/** Bảng dữ liệu của một người dùng: ghi theo thao tác, đọc toàn bộ. Mọi hàm nhận `ss` = Google Sheet của người đó. */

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
var SETTING_KEYS = ['thu_nhap', 'tiet_kiem', 'danh_sach_nguon', 'khoan_co_dinh', 'the_nhanh', 'the_tin_dung', 'so_du'];
var MAX_SETTING_LEN = 5000; // danh sách nhiều dòng (khoản cố định, thẻ ghi nhanh) dài hơn hẳn một ô giao dịch
var MAX_OPS = 100;

/**
 * Áp từng thao tác. Chỉ thao tác có dữ liệu sai (bad_op) bị bỏ qua để không chặn cả hàng đợi;
 * lỗi tạm thời của Google (hết giờ, dịch vụ bận…) làm cả lần gửi thất bại để máy gửi lại.
 */
function applyOps_(ss, ops, user) {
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
      else if (op.op === 'profile') updateProfile_(user, op.data || {});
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
  if (!sh) throw apiError_('not_setup', 'Thiếu sheet "' + name + '" — quản trị viên hãy chạy setup()');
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

function readAll_(ss) {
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
