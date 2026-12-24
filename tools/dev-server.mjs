// Máy chủ thử nghiệm cục bộ: phục vụ giao diện + giả lập Web App Apps Script tại /exec
// (chạy chính Code.gs trên một Google Sheet giả trong bộ nhớ).
// Chạy: npm run dev  → mở http://localhost:8787, đăng nhập bằng ADMIN_EMAIL (mặc định dev@example.com);
// mã OTP không gửi thư thật: xem ở http://localhost:8787/__otp?email=… hoặc trong log máy chủ.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAppsScript } from './fake-apps-script.mjs';
import { seedOwnerSheet } from './dev-owner-sample-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8787;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'dev@example.com';
const DELAY = Number(process.env.DELAY_MS ?? 600); // Apps Script thật chậm 1–2 giây
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

const boot = () => {
  const a = loadAppsScript({ adminEmail: ADMIN_EMAIL, maxUsers: process.env.MAX_USERS || null });
  a.ctx.setup();
  if (process.env.DEV_FRESH !== '1') seedOwnerSheet(a); // DEV_FRESH=1: Sheet chính trống như người mới
  const send = a.ctx.MailApp.sendEmail;
  a.ctx.MailApp.sendEmail = (o) => { send(o); console.log(`[thư] ${o.to}: ${o.subject}`); };
  return a;
};
let app = boot();
let offline = false; // bật/tắt qua /__offline?on=1 để thử mất kết nối tới Web App
let rejectNote = ''; // đặt qua /__reject?note=…: khoản có ghi chú này bị bỏ mã dòng, nên Sheet từ chối như dữ liệu sai thật

function spoilRejected(text) {
  if (!rejectNote) return text;
  const body = JSON.parse(text);
  (body.ops || []).forEach((o) => { if (o.row?.ghi_chu === rejectNote) o.row.id = ''; });
  return JSON.stringify(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => { s += c; });
    req.on('end', () => resolve(s));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/__offline') {
    offline = url.searchParams.get('on') === '1';
    res.end(`offline=${offline}`);
    return;
  }
  if (url.pathname === '/__reject') {
    rejectNote = url.searchParams.get('note') || '';
    res.end(`reject=${rejectNote}`);
    return;
  }
  if (url.pathname === '/__reset') {
    app = boot();
    res.end('reset');
    return;
  }
  // Google Lịch giả: xem sự kiện, bật/tắt quyền (?auth=0 giả lập chưa chạy setupCalendar)
  if (url.pathname === '/__calendar') {
    if (url.searchParams.has('auth')) app.calendar.calendarAuth = url.searchParams.get('auth') === '1';
    const events = app.calendar.calendars.flatMap((c) => c.events.map((e) => ({
      calendar: c.name, title: e.title, start: e.start, key: e.getTag('ct_key'), reminders: e.reminders,
    })));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(events));
    return;
  }
  // Dữ liệu trong Sheet của một người (mặc định quản trị viên): ?email=…
  if (url.pathname === '/__dump') {
    const email = url.searchParams.get('email') || ADMIN_EMAIL;
    const user = app.ctx.findUser_(email);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(user ? { ok: true, data: app.ctx.readAll_(app.ctx.userSpreadsheet_(user)) } : { ok: false }));
    return;
  }
  // Bỏ giới hạn gửi mã (1 mã/phút…) để kiểm thử đăng nhập nhiều lần liên tiếp; phiên đăng nhập giữ nguyên
  if (url.pathname === '/__clear-limits') {
    [...app.cache.store.keys()].filter((k) => k.startsWith('otp')).forEach((k) => app.cache.store.delete(k));
    res.end('ok');
    return;
  }
  // Mã OTP gần nhất gửi tới email (thay cho hộp thư khi thử nghiệm)
  if (url.pathname === '/__otp') {
    res.end(app.lastCode(String(url.searchParams.get('email') || '').trim().toLowerCase()) || '');
    return;
  }
  // Giao diện gọi máy chủ thử nghiệm này thay cho Web App thật
  if (url.pathname === '/js/app-config.js') {
    res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-cache' });
    res.end("export const API_URL = '/exec';\n");
    return;
  }
  if (url.pathname === '/exec') {
    if (offline) { req.socket.destroy(); return; }
    await new Promise((r) => setTimeout(r, DELAY));
    const body = req.method === 'POST' ? spoilRejected(await readBody(req)) : null;
    const out = req.method === 'POST'
      ? app.ctx.doPost({ postData: { contents: body } })
      : app.ctx.doGet({ parameter: Object.fromEntries(url.searchParams) });
    res.writeHead(200, { 'Content-Type': `${out.getMimeType?.() || 'application/json'}; charset=utf-8`, 'Access-Control-Allow-Origin': '*' });
    res.end(out.getContent());
    return;
  }
  const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('Không tìm thấy'); return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, () => {
  console.log(`Chi tiêu (thử nghiệm): http://localhost:${PORT}`);
  console.log(`Đăng nhập: ${ADMIN_EMAIL} · mã OTP: http://localhost:${PORT}/__otp?email=${ADMIN_EMAIL}`);
});
