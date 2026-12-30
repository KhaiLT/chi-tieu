/** Đọc toàn bộ dữ liệu một người dùng (thao tác 'all'). Cấu trúc bảng ở data-tables.gs. */

function readAll_(ss) {
  return {
    tx: readTable_(ss, 'tx'), debts: readTable_(ss, 'debt'), payments: readTable_(ss, 'pay'),
    transfers: readTable_(ss, 'xfer'),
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
