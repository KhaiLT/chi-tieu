// Giả lập tối thiểu môi trường Google Apps Script để chạy Code.gs trong Node
// (dùng cho kiểm thử và máy chủ thử nghiệm cục bộ). Mô phỏng cả việc Sheets tự đổi
// chuỗi "yyyy-mm-dd" thành ngày khi ô không ở định dạng văn bản '@'.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps-script', 'Code.gs');

class FakeRange {
  constructor(sheet, row, col, nr, nc) { Object.assign(this, { sheet, row, col, nr, nc }); }
  cells(fn) {
    for (let r = 0; r < this.nr; r++) for (let c = 0; c < this.nc; c++) fn(this.row + r, this.col + c, r, c);
  }
  getValues() {
    const out = Array.from({ length: this.nr }, () => new Array(this.nc).fill(''));
    this.cells((R, C, r, c) => { out[r][c] = this.sheet.get(R, C); });
    return out;
  }
  setValues(v) {
    if (v.length !== this.nr || v.some((row) => row.length !== this.nc)) throw new Error('Kích thước không khớp');
    this.cells((R, C, r, c) => this.sheet.set(R, C, v[r][c]));
    return this;
  }
  setValue(v) { this.sheet.set(this.row, this.col, v); return this; }
  getDisplayValue() {
    const v = this.sheet.get(this.row, this.col);
    if (typeof v !== 'string' || !v.startsWith('=')) return String(v);
    // Khu vực dùng dấu ; không đọc được dấu , ngăn cách tham số (ngoài chuỗi "…") và ngược lại.
    const bare = v.replace(/"[^"]*"/g, '');
    const wrong = this.sheet.ss.separator === ';' ? ',' : ';';
    return bare.includes(wrong) ? '#ERROR!' : v;
  }
  setFormulas(f) {
    if (f.length !== this.nr || f.some((row) => row.length !== this.nc)) throw new Error('Kích thước không khớp');
    this.cells((R, C, r, c) => this.sheet.set(R, C, f[r][c], true));
    return this;
  }
  setNumberFormat(f) { this.cells((R, C) => this.sheet.formats.set(`${R}:${C}`, f)); return this; }
  setNumberFormats(f) { this.cells((R, C, r, c) => this.sheet.formats.set(`${R}:${C}`, f[r][c])); return this; }
  setFontWeight() { return this; }
  clearContent() { this.cells((R, C) => this.sheet.set(R, C, '', true)); return this; }
}

class FakeSheet {
  constructor(name) { this.name = name; this.rows = []; this.formats = new Map(); this.maxRows = 1000; }
  getName() { return this.name; }
  get(r, c) { return this.rows[r - 1]?.[c - 1] ?? ''; }
  set(r, c, v, raw = false) {
    if (r > this.maxRows) throw new Error('Phạm vi nằm ngoài kích thước sheet');
    while (this.rows.length < r) this.rows.push([]);
    let val = v;
    if (!raw && typeof v === 'string') {
      if (v.startsWith("'")) val = v.slice(1);
      else if (this.formats.get(`${r}:${c}`) !== '@' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
        const [y, m, d] = v.split('-').map(Number);
        val = new Date(y, m - 1, d);
      }
    }
    this.rows[r - 1][c - 1] = val;
  }
  getRange(row, col, nr = 1, nc = 1) { return new FakeRange(this, row, col, nr, nc); }
  getLastRow() {
    for (let i = this.rows.length; i > 0; i--) if (this.rows[i - 1].some((v) => v !== '' && v != null)) return i;
    return 0;
  }
  getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(_after, n) { this.maxRows += n; }
  deleteRow(r) {
    this.rows.splice(r - 1, 1);
    const next = new Map();
    this.formats.forEach((f, k) => {
      const [R, C] = k.split(':').map(Number);
      if (R < r) next.set(k, f); else if (R > r) next.set(`${R - 1}:${C}`, f);
    });
    this.formats = next;
  }
  getDataRange() { return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  clear() { this.rows = []; this.formats.clear(); }
  setFrozenRows() {} setFrozenColumns() {} setColumnWidth() {}
}

class FakeSpreadsheet {
  constructor(separator = ',') { this.separator = separator; this.sheets = [this.makeSheet('Sheet1')]; }
  makeSheet(n) { const s = new FakeSheet(n); s.ss = this; return s; }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { const s = this.makeSheet(n); this.sheets.push(s); return s; }
  getSheets() { return [...this.sheets]; }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
}

/** Google Lịch giả: đủ các hàm Code.gs dùng; calendarAuth=false giả lập chưa cấp quyền. */
class FakeEvent {
  constructor(cal, title, start, end, opt = {}) {
    Object.assign(this, { cal, title, start, end, desc: opt.description || '', tags: {}, reminders: [] });
  }
  getTag(k) { return this.tags[k] ?? null; }
  setTag(k, v) { this.tags[k] = String(v); return this; }
  setTitle(t) { this.title = t; return this; }
  setDescription(d) { this.desc = d; return this; }
  setTime(s, e) { this.start = s; this.end = e; return this; }
  getEndTime() { return this.end; }
  removeAllReminders() { this.reminders = []; return this; }
  addPopupReminder(m) { this.reminders.push(m); return this; }
  deleteEvent() { this.cal.events = this.cal.events.filter((x) => x !== this); }
}

class FakeCalendar {
  constructor(id, name) { Object.assign(this, { id, name, events: [] }); }
  getId() { return this.id; }
  getName() { return this.name; }
  createEvent(title, start, end, opt) { const ev = new FakeEvent(this, title, start, end, opt); this.events.push(ev); return ev; }
  getEvents(from, to) { return this.events.filter((e) => e.end > from && e.start < to); }
}

function fakeCalendarApp(state) {
  const guard = () => { if (!state.calendarAuth) throw new Error('You do not have permission to call CalendarApp.getCalendarById. Required permissions: https://www.googleapis.com/auth/calendar'); };
  return {
    getCalendarById(id) { guard(); return state.calendars.find((c) => c.id === id) || null; },
    createCalendar(name) { guard(); const c = new FakeCalendar(`cal${state.calendars.length + 1}`, name); state.calendars.push(c); return c; },
  };
}

const pad = (x) => String(x).padStart(2, '0');

/** Tạo một "dự án Apps Script" giả: trả về các hàm global trong Code.gs + spreadsheet. */
export function loadAppsScript({ token = 'test-token', separator = ',' } = {}) {
  const ss = new FakeSpreadsheet(separator);
  const props = new Map(token ? [['SECRET_TOKEN', token]] : []);
  const logs = [];
  const calendar = { calendarAuth: true, calendars: [] };
  const ctx = vm.createContext({
    CalendarApp: fakeCalendarApp(calendar),
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s) => ({ content: s, setMimeType() { return this; }, getContent() { return this.content; } }),
    },
    Utilities: {
      formatDate: (d, _tz, fmt) => fmt
        .replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate()))
        .replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds())),
    },
    Session: { getScriptTimeZone: () => 'Asia/Ho_Chi_Minh' },
    Logger: { log: (m) => logs.push(m) },
    Date, JSON, Math, Number, String, Object, Array, Error, isFinite,
  });
  vm.runInContext(fs.readFileSync(CODE_PATH, 'utf8'), ctx, { filename: 'Code.gs' });
  const get = (params) => JSON.parse(ctx.doGet({ parameter: params }).getContent());
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).getContent());
  return { ctx, ss, props, logs, get, post, calendar };
}
