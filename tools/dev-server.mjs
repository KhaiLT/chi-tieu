// Máy chủ thử nghiệm cục bộ: phục vụ giao diện + giả lập Web App Apps Script tại /exec
// (chạy chính Code.gs trên một Google Sheet giả trong bộ nhớ).
// Chạy: npm run dev  → mở http://localhost:8787, Cài đặt: URL http://localhost:8787/exec, token dev-token
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAppsScript } from './fake-apps-script.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8787;
const TOKEN = process.env.TOKEN || 'dev-token';
const DELAY = Number(process.env.DELAY_MS ?? 600); // Apps Script thật chậm 1–2 giây
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

let app = loadAppsScript({ token: TOKEN });
app.ctx.setup();
let offline = false; // bật/tắt qua /__offline?on=1 để thử mất kết nối tới Web App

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
  if (url.pathname === '/__reset') {
    app = loadAppsScript({ token: TOKEN });
    app.ctx.setup();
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
  if (url.pathname === '/__dump') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(app.get({ action: 'all', token: TOKEN })));
    return;
  }
  if (url.pathname === '/exec') {
    if (offline) { req.socket.destroy(); return; }
    await new Promise((r) => setTimeout(r, DELAY));
    const body = req.method === 'POST' ? await readBody(req) : null;
    const out = req.method === 'POST'
      ? app.ctx.doPost({ postData: { contents: body } })
      : app.ctx.doGet({ parameter: Object.fromEntries(url.searchParams) });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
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
  console.log(`Cài đặt → URL Web App: http://localhost:${PORT}/exec · Token: ${TOKEN}`);
});
