// Giả lập tối thiểu môi trường Google Apps Script để chạy Code.gs trong Node
// (dùng cho kiểm thử và máy chủ thử nghiệm cục bộ). Mô phỏng cả việc Sheets tự đổi
// chuỗi "yyyy-mm-dd" thành ngày khi ô không ở định dạng văn bản '@'.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const CODE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps-script');
/** Mọi file .gs của dự án (Apps Script nạp chung một không gian tên). Code.gs trước, còn lại theo tên. */
const codeFiles = () => fs.readdirSync(CODE_DIR).filter((f) => f.endsWith('.gs'))
  .sort((a, b) => (a === 'Code.gs' ? -1 : b === 'Code.gs' ? 1 : a.localeCompare(b)));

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
    this.sheet.writeCalls = (this.sheet.writeCalls || 0) + 1; // để test đếm số lần ghi
    this.cells((R, C, r, c) => this.sheet.set(R, C, v[r][c]));
    return this;
  }
  setValue(v) { this.sheet.set(this.row, this.col, v); return this; }
  getValue() { return this.sheet.get(this.row, this.col); }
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
      if (v.startsWith('=')) this.formulaInjections = (this.formulaInjections || 0) + 1; // setValues với "=…" thành công thức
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
  hideSheet() { this.hidden = true; return this; }
}

class FakeSpreadsheet {
  constructor(separator = ',', id = 'ss_bound', name = 'Chi tiêu') {
    Object.assign(this, { separator, id, name, viewers: [] });
    this.sheets = [this.makeSheet('Sheet1')];
  }
  getId() { return this.id; }
  getName() { return this.name; }
  getUrl() { return `https://docs.google.com/spreadsheets/d/${this.id}/edit`; }
  addViewer(email) {
    if (!/@gmail\.com$|@example\.com$/.test(email)) throw new Error('Invalid email: không phải tài khoản Google');
    this.viewers.push(email); return this;
  }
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

/** Đồng hồ chỉnh được: test tua nhanh để thử mã OTP / phiên hết hạn. */
function shiftedDate(clock) {
  const Real = Date;
  return class ShiftedDate extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + clock.offset); }
    static now() { return Real.now() + clock.offset; }
  };
}

/** CacheService giả: hết hạn theo đồng hồ chỉnh được. */
function fakeCache(clock) {
  const m = new Map();
  const live = (k) => { const e = m.get(k); if (e && e.exp <= Date.now() + clock.offset) m.delete(k); return m.get(k); };
  return {
    store: m,
    get: (k) => live(k)?.v ?? null,
    put: (k, v, ttl = 600) => { m.set(k, { v: String(v), exp: Date.now() + clock.offset + ttl * 1000 }); },
    remove: (k) => { m.delete(k); },
  };
}

/** Tạo một "dự án Apps Script" giả: trả về các hàm global trong các file .gs + spreadsheet gắn với dự án. */
export function loadAppsScript({ adminEmail = 'admin@example.com', separator = ',', maxUsers = null, props: extra = {} } = {}) {
  const ss = new FakeSpreadsheet(separator);
  const books = new Map([[ss.id, ss]]);
  const props = new Map(Object.entries({ ...(adminEmail ? { ADMIN_EMAIL: adminEmail } : {}), ...(maxUsers ? { MAX_USERS: String(maxUsers) } : {}), ...extra }));
  const logs = [];
  const mails = [];
  const clock = { offset: 0 };
  const cache = fakeCache(clock);
  const calendar = { calendarAuth: true, calendars: [] };
  const mail = { quota: 100 };
  const lock = { held: false, trace: [] };
  const ctx = vm.createContext({
    CalendarApp: fakeCalendarApp(calendar),
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      flush() { lock.trace.push('flush'); },
      create(name) { const b = new FakeSpreadsheet(separator, `ss_${books.size}`, name); books.set(b.id, b); return b; },
      openById(id) { const b = books.get(id); if (!b) throw new Error(`Không tìm thấy bảng tính ${id}`); return b; },
    },
    MailApp: {
      sendEmail(o) { if (mail.quota <= 0) throw new Error('Service invoked too many times for one day: email.'); mail.quota--; mails.push(o); },
      getRemainingDailyQuota: () => mail.quota,
    },
    CacheService: { getScriptCache: () => cache },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v), deleteProperty: (k) => props.delete(k) }) },
    // Một lần chạy khác đang giữ khoá thì không chờ được trong bộ giả (chạy tuần tự): báo hết giờ như Google
    LockService: { getScriptLock: () => ({
      waitLock() { if (lock.held) throw new Error('Lock timeout: another process was holding the lock for too long.'); lock.held = true; },
      releaseLock() { lock.held = false; lock.trace.push('release'); },
    }) },
    ContentService: {
      MimeType: { JSON: 'application/json', ICAL: 'text/calendar', TEXT: 'text/plain' },
      createTextOutput: (s) => ({ content: s, mime: 'text/plain', setMimeType(m) { this.mime = m; return this; }, getContent() { return this.content; }, getMimeType() { return this.mime; } }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, str) => [...crypto.createHash(alg).update(String(str), 'utf8').digest()].map((b) => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, _tz, fmt) => fmt
        .replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate()))
        .replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds())),
    },
    Session: { getScriptTimeZone: () => 'Asia/Ho_Chi_Minh' },
    Logger: { log: (m) => logs.push(m) },
    Date: shiftedDate(clock), JSON, Math, Number, String, Object, Array, Error, isFinite,
  });
  for (const f of codeFiles()) vm.runInContext(fs.readFileSync(path.join(CODE_DIR, f), 'utf8'), ctx, { filename: f });
  const get = (params) => JSON.parse(ctx.doGet({ parameter: params }).getContent());
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).getContent());
  /** Mã OTP trong thư gần nhất gửi tới email. */
  const lastCode = (email) => {
    const m = [...mails].reverse().find((x) => x.to === email);
    return m ? (m.subject.match(/\d{6}/) || [])[0] : null;
  };
  /** Đăng nhập trọn luồng (gửi mã → đọc thư → xác nhận); trả về kết quả login_verify. */
  const login = (email = adminEmail, device = 'test') => {
    const s = post({ action: 'login_start', email });
    if (!s.ok) return s;
    return post({ action: 'login_verify', email, code: lastCode(email), device });
  };
  const advance = (ms) => { clock.offset += ms; };
  return { ctx, ss, books, props, logs, mails, mail, lock, cache, clock, advance, get, post, login, lastCode, calendar };
}
