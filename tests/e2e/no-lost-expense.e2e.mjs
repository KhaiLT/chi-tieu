// Khoản vừa ghi không bị mất: chạm đúp nút Ghi, tải lại trang ngay sau khi chạm, hai tab cùng mất mạng;
// và máy chủ lỗi không làm trang tràn ngang, đẩy nút Lưu ra ngoài màn hình.
// Chạy: npm run e2e:no-loss (máy chủ thử + Sheet giả trong bộ nhớ; cần Google Chrome)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PORT = 9800 + Math.floor(Math.random() * 200); // tránh 10080: fetch và Chrome chặn cổng này
const BASE = `http://localhost:${PORT}`;
const ADMIN = 'dev@example.com';
const server = spawn(process.execPath, ['tools/dev-server.mjs'], {
  cwd: ROOT, env: { ...process.env, PORT: String(PORT), ADMIN_EMAIL: ADMIN, DELAY_MS: '100' }, stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => { if (String(d).includes(BASE)) resolve(); });
  server.on('exit', (code) => reject(new Error(`Máy chủ thử dừng (mã ${code})`)));
});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'],
});
const results = [];
const errors = [];
const step = async (name, fn) => {
  try { await fn(); results.push(['ok', name]); } catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 6).join('\n    ')]); }
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (path) => (await fetch(BASE + path)).text();
const rows = async () => JSON.parse(await api(`/__dump?email=${ADMIN}`)).data.tx;
const setOffline = (on) => api(`/__offline?on=${on ? 1 : 0}`);

async function newPage(context, [width, height] = [390, 844]) {
  const p = await context.newPage();
  await p.setViewport({ width, height, isMobile: true, hasTouch: true });
  p.on('pageerror', (e) => errors.push(e.message));
  return p;
}
/** Sheet trống + người dùng vừa đăng nhập trong một phiên trình duyệt riêng. */
async function fresh(size) {
  await setOffline(false);
  await api('/__reject');
  await api('/__reset');
  const context = await browser.createBrowserContext();
  const p = await newPage(context, size);
  await p.goto(BASE, { waitUntil: 'networkidle0' });
  await p.waitForSelector('#login:not([hidden]) #lg-email');
  await p.type('#lg-email', ADMIN);
  await p.click('#lg-submit');
  await p.waitForSelector('#lg-code');
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle0' }), p.type('#lg-code', await api(`/__otp?email=${ADMIN}`))]);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await pause(500);
  return { context, p };
}
async function openAdd(p) { await p.bringToFront(); await p.tap('.tab-add'); await p.waitForSelector('.sheet.is-open'); await pause(450); }
async function typeLine(p, line) { await openAdd(p); await p.type('#q', line); await p.tap('#q-save'); await pause(600); }
const centre = (p, sel) => p.$eval(sel, (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });

for (const gap of [0, 80, 250, 400]) {
  await step(`chạm đúp nút Ghi (cách ${gap} ms): còn đúng 1 khoản, không bị hoàn tác`, async () => {
    const { context, p } = await fresh();
    await openAdd(p);
    await p.type('#q', 'cafe 47');
    const at = await centre(p, '#q-save');
    await p.touchscreen.tap(...at);
    await pause(gap);
    await p.touchscreen.tap(...at);
    await pause(1500);
    assert.equal((await rows()).length, 1);
    await context.close();
  });
}

for (const delay of [0, 100]) {
  await step(`chạm thẻ nhanh rồi tải lại trang sau ${delay} ms: khoản vẫn được gửi`, async () => {
    const { context, p } = await fresh();
    await openAdd(p);
    await p.tap('.qbtn');
    await pause(delay);
    await p.reload({ waitUntil: 'networkidle0' });
    await pause(1000);
    assert.equal((await rows()).length, 1);
    await context.close();
  });
}

await step('hai tab cùng mất kết nối, mỗi tab một khoản, tải lại cả hai: đủ 2 khoản, cả hai hiện trong Lịch sử', async () => {
  const { context, p: a } = await fresh();
  const b = await newPage(context);
  await b.goto(BASE, { waitUntil: 'networkidle0' });
  await setOffline(true);
  await typeLine(a, 'taba 41');
  await typeLine(b, 'tabb 42');
  for (const p of [a, b]) {
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.tab-add');
    await p.evaluate(() => { location.hash = '#lich-su'; });
    await pause(400);
    assert.equal((await p.$$('#hist-list .tx')).length, 2);
  }
  await setOffline(false);
  await b.tap('.view:not([hidden]) .sync');
  await pause(1500);
  const tx = await rows();
  assert.deepEqual(tx.map((r) => r.so_tien).sort(), [41000, 42000]);
  await a.bringToFront(); // tab ẩn không vẽ lại cho tới khi được mở ra
  await pause(200);
  assert.equal(await a.$eval('.view:not([hidden]) .sync', (el) => el.textContent), 'Đã đồng bộ', 'tab kia biết đã gửi xong');
  await context.close();
});

await step('đóng tab đang có khoản chờ khi máy chủ lỗi: tab còn lại gửi hộ', async () => {
  const { context, p: a } = await fresh();
  const b = await newPage(context);
  await b.goto(BASE, { waitUntil: 'networkidle0' });
  await setOffline(true);
  await typeLine(a, 'taba 41');
  await typeLine(b, 'tabb 42');
  await a.close();
  await setOffline(false);
  await b.tap('.view:not([hidden]) .sync');
  await pause(1500);
  assert.deepEqual((await rows()).map((r) => r.so_tien).sort(), [41000, 42000]);
  await context.close();
});

await step('hai tab cùng có mạng lại một lúc: mỗi khoản chỉ được gửi một lần', async () => {
  const { context, p: a } = await fresh();
  const b = await newPage(context);
  await b.goto(BASE, { waitUntil: 'networkidle0' });
  await setOffline(true);
  await typeLine(a, 'taba 41');
  await pause(300);
  await setOffline(false);
  let sends = 0;
  for (const p of [a, b]) p.on('request', (r) => { if (r.url().endsWith('/exec') && r.postData()?.includes('"ops"')) sends++; });
  await Promise.all([a, b].map((p) => p.evaluate(() => { window.dispatchEvent(new Event('online')); })));
  await pause(1500);
  assert.equal((await rows()).length, 1);
  assert.equal(sends, 1);
  await context.close();
});

await step('một tab ghi khoản mới đúng lúc tab kia bỏ khoản vừa gửi khỏi hàng đợi: không mất, không sót', async () => {
  const { context, p: a } = await fresh();
  const b = await newPage(context);
  await b.goto(BASE, { waitUntil: 'networkidle0' });
  await setOffline(true);
  for (const p of [a, b]) await p.evaluate(async () => { window.q = await import('/js/sync-queue.js'); });
  const bad = [];
  for (let i = 0; i < 20; i++) {
    const op = (id) => ({ op: 'upsert', sheet: 'tx', uid: id, seq: Date.now(), row: { id, ngay: '2026-12-10', so_tien: 1000, nhom: 'Khác', nguon: '' } });
    await a.evaluate((o) => window.q.addToQueue([o]), op(`a${i}`));
    await pause(60);
    const at = Date.now() + 60;
    const run = (p, kind, o, t) => p.evaluate(async (k, x, when) => {
      await new Promise((r) => { setTimeout(r, when - Date.now() - 5); });
      while (Date.now() < when) { /* chờ đúng thời điểm */ }
      if (k === 'sent') window.q.removeSent([x]); else window.q.addToQueue([x]);
    }, kind, o, t);
    await Promise.all([run(a, 'sent', op(`a${i}`), at), run(b, 'add', op(`b${i}`), at + (i % 5) - 2)]);
    await pause(60);
    const left = await a.evaluate(() => { window.q.pullQueue(); return window.q.queued().map((o) => o.uid); });
    if (!left.includes(`b${i}`)) bad.push(`mất b${i}`);
    if (left.includes(`a${i}`)) bad.push(`a${i} quay lại`);
  }
  assert.deepEqual(bad, []);
  await context.close();
});

await step('đóng tab ngay khi đang gửi: tab còn lại tự gửi tiếp trong vài giây, đúng 1 dòng', async () => {
  const { context, p: a } = await fresh();
  const b = await newPage(context);
  await b.goto(BASE, { waitUntil: 'networkidle0' });
  await a.bringToFront();
  const client = await a.createCDPSession();
  await client.send('Fetch.enable', { patterns: [{ urlPattern: '*/exec', requestStage: 'Request' }] });
  const held = new Promise((r) => { client.on('Fetch.requestPaused', r); }); // yêu cầu bị giữ lại, chưa tới máy chủ
  await openAdd(a);
  await a.type('#q', 'taba 41');
  await a.tap('#q-save');
  await held;
  assert.equal((await rows()).length, 0);
  await a.close();
  await pause(4000);
  assert.deepEqual((await rows()).map((r) => r.so_tien), [41000]);
  assert.equal(await b.evaluate(async () => (await import('/js/sync.js')).pendingCount()), 0);
  await context.close();
});

await step('Sheet từ chối khoản do tab kia gửi hộ: cả hai tab báo chưa lưu được, tải lại vẫn còn, Thử lại thì lưu được', async () => {
  const { context, p: a } = await fresh();
  const b = await newPage(context);
  await b.goto(BASE, { waitUntil: 'networkidle0' });
  await setOffline(true);
  await typeLine(a, 'xin 41');
  await typeLine(a, 'tot 42');
  await api('/__reject?note=Xin');
  await setOffline(false);
  await b.bringToFront();
  await b.tap('.view:not([hidden]) .sync');
  await pause(1500);
  assert.deepEqual((await rows()).map((r) => r.so_tien), [42000]);
  const check = async (p, when) => {
    await p.bringToFront();
    await p.evaluate(() => { location.hash = '#lich-su'; });
    await pause(400);
    assert.equal(await p.$eval('.view:not([hidden]) .sync', (el) => el.dataset.kind), 'error', `${when}: nhãn trạng thái`);
    assert.match(await p.$eval('#hist-banner', (el) => el.textContent), /1 khoản chưa lưu được.*Xin/s, `${when}: dải báo`);
    const list = await p.$$eval('#hist-list .tx', (els) => els.map((el) => [el.querySelector('.tx-title').textContent, el.textContent.includes('Chưa lưu')]));
    assert.deepEqual(list.sort(), [['Tot', false], ['Xin', true]], `${when}: đủ khoản, đánh dấu đúng khoản`);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390, `${when}: không tràn ngang`);
  };
  await check(a, 'tab A');
  await check(b, 'tab B');
  for (const p of [a, b]) { await p.bringToFront(); await p.reload({ waitUntil: 'networkidle0' }); }
  await check(a, 'tab A tải lại');
  await check(b, 'tab B tải lại');
  await api('/__reject');
  await b.tap('#hist-banner [data-act=sync-now]');
  await pause(1500);
  assert.deepEqual((await rows()).map((r) => r.so_tien).sort(), [41000, 42000]);
  for (const p of [a, b]) {
    await p.bringToFront();
    await pause(300);
    assert.equal(await p.$eval('.view:not([hidden]) .sync', (el) => el.textContent), 'Đã đồng bộ');
  }
  await context.close();
});

for (const size of [[320, 568], [390, 844]]) {
  await step(`máy chủ lỗi, màn ${size.join('×')}: không tràn ngang, chạm được + và nút Lưu`, async () => {
    const { context, p } = await fresh(size);
    await setOffline(true);
    await typeLine(p, 'cafe 47');
    await p.waitForFunction(() => document.querySelector('.view:not([hidden]) .sync').dataset.kind === 'error');
    for (const route of ['tong-quan', 'no', 'lich-su', 'cai-dat']) {
      await p.evaluate((r) => { location.hash = `#${r}`; }, route);
      await pause(200);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), size[0], `màn ${route}`);
      assert.equal(await p.evaluate(() => innerWidth), size[0], `khung nhìn màn ${route}`);
    }
    await p.evaluate(() => { location.hash = '#tong-quan'; });
    await openAdd(p);
    await p.tap('[data-act=spend-detail]');
    await pause(450);
    await p.type('#d-amt', '48');
    await p.select('#d-nhom', 'Khác');
    const [x, y] = await centre(p, '#d-save');
    assert.ok(x < size[0] && y < size[1], `nút Lưu ở ${x},${y}`);
    await p.touchscreen.tap(x, y);
    await pause(400);
    await setOffline(false);
    await p.waitForFunction(() => document.querySelector('.view:not([hidden]) .sync')?.textContent === 'Đã đồng bộ', { timeout: 40000 });
    assert.equal((await rows()).length, 2);
    await context.close();
  });
}

await step('không có lỗi JavaScript', async () => { assert.deepEqual(errors, []); });
await browser.close();
server.removeAllListeners('exit');
server.kill();
for (const [s, name, msg] of results) console.log(s === 'ok' ? `✓ ${name}` : `✗ ${name}\n    ${msg}`);
const ok = results.filter((r) => r[0] === 'ok').length;
console.log(`\n${ok}/${results.length} bước đạt`);
process.exit(ok === results.length ? 0 : 1);
