// Kiểm thử đầu-cuối phần đồng bộ: Chrome thật + Web App giả chạy chính apps-script/Code.gs (tools/dev-server.mjs).
// Chạy: npm run e2e   (tự bật máy chủ thử ở một cổng trống; cần Google Chrome)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PORT = 8800 + Math.floor(Math.random() * 900);
const BASE = `http://localhost:${PORT}`;
const TOKEN = 'dev-token';
const server = spawn(process.execPath, ['tools/dev-server.mjs'], {
  cwd: ROOT, env: { ...process.env, PORT: String(PORT), TOKEN, DELAY_MS: '150' }, stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => { if (String(d).includes(BASE)) resolve(); });
  server.on('exit', (code) => reject(new Error(`Máy chủ thử dừng (mã ${code})`)));
});

const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(['ok', name]); } catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 6).join('\n    ')]); }
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const dump = async () => (await (await fetch(`${BASE}/__dump`)).json()).data;
const setOffline = (on) => fetch(`${BASE}/__offline?on=${on ? 1 : 0}`);

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];

async function newPhone(context = browser.defaultBrowserContext()) {
  const page = await context.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: false });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  return page;
}

const text = (p, sel) => p.$eval(sel, (el) => el.innerText.replace(/\s+/g, ' ').trim());
/** Nhãn trạng thái của màn đang mở (màn ẩn giữ HTML cũ nên phải lọc theo màn đang hiện). */
const pill = (p) => text(p, '.view:not([hidden]) .sync');
const waitSynced = (p) => p.waitForFunction(() => (localStorage.getItem('ct.queue') || '[]') === '[]'
  && document.querySelector('.view:not([hidden]) .sync')?.textContent === 'Đã đồng bộ', { timeout: 15000 });
/** Sau một thao tác lưu: chờ thao tác vào hàng đợi (lưu 1 chạm có hiệu ứng nhấn trước) rồi chờ gửi xong. */
async function waitSent(p) {
  await p.waitForFunction(() => (localStorage.getItem('ct.queue') || '[]') !== '[]', { timeout: 5000, polling: 10 });
  await waitSynced(p);
}
async function openSheetBy(p, sel) { await p.click(sel); await p.waitForSelector('.sheet.is-open'); await pause(450); }
const go = async (p, route) => { await p.evaluate((r) => { location.hash = `#${r}`; }, route); await pause(300); };

const page = await newPhone();
await page.goto(BASE, { waitUntil: 'networkidle0' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ct.ui.onboarded', 'true'); });
await page.reload({ waitUntil: 'networkidle0' });

await step('chưa kết nối: nhãn trạng thái và dải nhắc kết nối', async () => {
  assert.match(await pill(page), /Chưa kết nối/);
  assert.match(await text(page, '#v-tong-quan .banner'), /Kết nối Google Sheet/);
});

await step('token sai bị từ chối, cấu hình đang chạy giữ nguyên', async () => {
  await go(page, 'cai-dat');
  await openSheetBy(page, '[data-act=set-open][data-kind=sync]');
  await page.type('#s-url', `${BASE}/exec`);
  await page.type('#s-token', 'sai');
  await page.click('[data-act=sync-test]');
  await page.waitForFunction(() => /Sai token/.test(document.querySelector('#s-sync-msg').textContent), { timeout: 10000 });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.config') || '{"url":""}').url), '');
});

await step('token đúng: lưu kết nối, tải kế hoạch từ Sheet', async () => {
  await page.$eval('#s-token', (el) => { el.value = ''; });
  await page.type('#s-token', TOKEN);
  await page.click('[data-act=sync-save]');
  await waitSynced(page);
  assert.match(await text(page, '[data-kind=plan]'), /16tr\/tháng/, 'thu nhập 21tr − tiết kiệm 5tr');
  assert.match(await text(page, '[data-kind=sync]'), /Đã kết nối/);
});

await step('1 chạm: lưu lên Sheet; Hoàn tác xoá khỏi Sheet', async () => {
  await go(page, 'tong-quan');
  await openSheetBy(page, '.tab-add');
  const amt = Number((await text(page, '.qbtn .qbtn-amt')).replace(/\D/g, '')) * 1000;
  await page.click('.qbtn');
  await waitSent(page);
  let { tx } = await dump();
  assert.equal(tx.length, 1);
  assert.equal(tx[0].so_tien, amt);
  await page.click('#toast-undo');
  await waitSent(page);
  ({ tx } = await dump());
  assert.equal(tx.length, 0);
});

await step('gõ 1 dòng "cafe 35 thẻ": Sheet nhận đúng số tiền, nhóm, nguồn', async () => {
  await openSheetBy(page, '.tab-add');
  await page.type('#q', 'cafe 35 thẻ');
  await page.keyboard.press('Enter');
  await waitSent(page);
  const row = (await dump()).tx.find((r) => r.so_tien === 35000);
  assert.ok(row, 'có dòng 35.000đ');
  assert.equal(row.nhom, 'Cà phê, nước uống');
  assert.equal(row.nguon, 'Thẻ tín dụng');
});

await step('ô số tiền: gõ đủ "200000" lưu đúng 200.000đ (không thành 200tr)', async () => {
  await openSheetBy(page, '.tab-add');
  await page.click('[data-act=spend-detail]');
  await pause(400);
  await page.type('#d-amt', '200000');
  await page.$eval('#d-nhom', (el) => { el.value = 'Mua online (Shopee/TikTok)'; el.dispatchEvent(new Event('change')); });
  assert.equal(await text(page, '#d-save'), 'Lưu 200K');
  await page.click('#d-save');
  await waitSent(page);
  const amounts = (await dump()).tx.map((r) => r.so_tien);
  assert.ok(amounts.includes(200000), `Sheet có ${amounts.join(', ')}`);
  assert.ok(!amounts.includes(200000000));
});

await step('thẻ ghi nhanh: thêm thẻ → lên Sheet (the_nhanh), máy khác thấy cùng bộ thẻ', async () => {
  await openSheetBy(page, '.tab-add');
  await page.click('.sheet [data-act=open-cards]'); // màn Cài đặt (đang ẩn) cũng có nút này
  await pause(450);
  if (await page.$('[data-act=card-del]') && (await page.$$('.card-row')).length >= 8) {
    await page.click('.card-row [data-act=card-del]');
    await pause(200);
  }
  await page.click('[data-act=card-new]');
  await pause(300);
  await page.type('#c-name', 'Trà sữa');
  await page.type('#c-amt', '45');
  await page.$eval('#c-nhom', (el) => { el.value = 'Cà phê, nước uống'; el.dispatchEvent(new Event('change')); });
  await page.click('#c-form [type=submit]');
  await waitSent(page);
  const { settings } = await dump();
  assert.match(settings.the_nhanh || '', /^Trà sữa \| 45000 \| Cà phê, nước uống/m);

  const other = await browser.createBrowserContext();
  const p2 = await newPhone(other);
  await p2.goto(BASE, { waitUntil: 'networkidle0' });
  await p2.evaluate((cfg) => {
    localStorage.setItem('ct.config', JSON.stringify(cfg));
    localStorage.setItem('ct.ui.onboarded', 'true');
  }, { url: `${BASE}/exec`, token: TOKEN });
  await p2.reload({ waitUntil: 'networkidle0' });
  await waitSynced(p2);
  await openSheetBy(p2, '.tab-add');
  const names = await p2.$$eval('.qbtn .qbtn-name', (els) => els.map((e) => e.textContent));
  assert.ok(names.includes('Trà sữa'), `máy khác thấy: ${names.join(', ')}`);
  await other.close();
});

await step('lưu Kế hoạch chỉ gửi phần đổi: không đè nhóm và thẻ vừa sửa ở nơi khác', async () => {
  // Trong lúc app đang mở (chưa tải lại), nơi khác sửa ngân sách có sẵn, thêm nhóm và đổi thẻ ghi nhanh
  const otherCards = 'Bánh mì | 25000 | Ăn trưa | Tiền mặt';
  await fetch(`${BASE}/exec`, { method: 'POST', body: JSON.stringify({ token: TOKEN, ops: [
    { op: 'budgets', data: [{ nhom: 'Ăn trưa', ngan_sach_thang: 2000000 }, { nhom: 'Gym', ngan_sach_thang: 500000 }] },
    { op: 'settings', data: { the_nhanh: otherCards } },
  ] }) });
  await go(page, 'cai-dat');
  await openSheetBy(page, '[data-act=set-open][data-kind=plan]');
  await page.click('#s-income', { clickCount: 3 });
  await page.type('#s-income', '25000000');
  await page.click('[data-act=set-save]');
  await waitSent(page);
  const { settings, budgets } = await dump();
  assert.equal(Number(settings.thu_nhap), 25000000);
  assert.ok(budgets.some((b) => b.nhom === 'Gym'), 'nhóm thêm trên Sheet vẫn còn');
  assert.equal(budgets.find((b) => b.nhom === 'Ăn trưa').ngan_sach_thang, 2000000, 'ngân sách sửa ở nơi khác không bị đè');
  assert.equal(settings.the_nhanh, otherCards, 'thẻ ghi nhanh sửa ở nơi khác không bị đè');
});

/** Nút sát thanh tab / thanh nút ghim ở đáy sheet: cuộn ra giữa trước khi chạm (như người dùng cuộn tới). */
async function tapCentered(sel) {
  await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center' }));
  await pause(150);
  await page.click(sel);
}
/** Dòng "Nhắc hạn thẻ" nằm sát thanh tab: cuộn ra giữa trước khi chạm. */
async function openReminders() {
  await page.$eval('[data-act=open-reminders]', (el) => el.scrollIntoView({ block: 'center' }));
  await openSheetBy(page, '[data-act=open-reminders]');
}
const calendar = async (q = '') => (await fetch(`${BASE}/__calendar${q}`)).json();
await step('Google Lịch: chưa cấp quyền thì chỉ cách sửa; cấp xong đồng bộ; quẹt thêm tự cập nhật; gỡ thì xoá', async () => {
  await calendar('?auth=0');
  await go(page, 'cai-dat');
  await openReminders();
  await tapCentered('[data-act=cal-on]');
  await page.waitForSelector('.cal-fix', { timeout: 8000 }).catch(async (e) => { throw new Error(`${e.message} | ${await text(page, '#sheet-body').catch(() => '-')} | ${await page.evaluate(() => localStorage.getItem('ct.cal'))}`); });
  assert.match(await text(page, '.cal-box'), /chưa được cấp quyền Google Lịch.*setupCalendar/);

  await calendar('?auth=1');
  await tapCentered('[data-act=cal-sync]');
  await page.waitForFunction(() => /sự kiện sắp tới/.test(document.querySelector('.cal-status')?.textContent || ''), { timeout: 8000 })
    .catch(async (e) => { throw new Error(`${e.message} | ${await text(page, '.cal-box').catch(() => '-')}`); });
  const first = await calendar();
  assert.ok(first.length >= 1, 'có sự kiện trong lịch');
  assert.ok(first.every((e) => e.calendar === 'Hạn thẻ tín dụng' && e.key.startsWith('c_thetindung:')));
  const due = first.find((e) => e.key.includes(':due:'));
  assert.match(due.title, /^Tất toán Thẻ tín dụng: /);
  assert.deepEqual(due.reminders, [0, 4290]);
  await page.keyboard.press('Escape');
  await pause(400);

  await openSheetBy(page, '.tab-add');
  await page.type('#q', 'an trua 120 thẻ');
  await page.keyboard.press('Enter');
  await waitSent(page);
  const fresh = async () => (await calendar()).find((e) => e.key === due.key)?.title;
  for (let i = 0; i < 40 && (await fresh()) === due.title; i++) await pause(250); // chờ hết 1,5 giây gom thay đổi
  assert.notEqual(await fresh(), due.title, 'số tiền trong sự kiện đổi theo khoản vừa quẹt');
  assert.equal((await calendar()).length, first.length, 'sửa tại chỗ, không tạo trùng');

  await go(page, 'cai-dat');
  await openReminders();
  await tapCentered('[data-act=cal-off]');
  await page.waitForSelector('[data-act=cal-on]', { timeout: 8000 }).catch(async (e) => { throw new Error(`off: ${e.message} | ${await text(page, '#sheet-body').catch(() => '-')}`); });
  assert.deepEqual(await calendar(), [], 'gỡ hết hạn sắp tới');
  await page.keyboard.press('Escape');
  await pause(400);
});

await step('mất mạng: xếp hàng đợi, có mạng lại thì gửi', async () => {
  await go(page, 'tong-quan');
  await setOffline(true);
  await openSheetBy(page, '.tab-add');
  await page.type('#q', 'xăng 60');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /chờ đồng bộ/.test(document.querySelector('.view:not([hidden]) .sync')?.textContent || ''), { timeout: 15000 });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.queue')).length), 1);
  await setOffline(false);
  await page.click('.view:not([hidden]) .sync');
  await waitSynced(page);
  assert.ok((await dump()).tx.some((r) => r.so_tien === 60000 && r.nhom === 'Xăng xe'));
});

await step('mở lại app khi Web App không phản hồi: dữ liệu hiện ngay từ cache', async () => {
  await setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#hero-num');
  await go(page, 'lich-su');
  const rows = await page.$$eval('#v-lich-su .tx', (els) => els.length);
  assert.ok(rows >= 3, `thấy ${rows} giao dịch`);
  await setOffline(false);
});

await step('không có lỗi JavaScript', async () => { assert.deepEqual(errors, []); });

await browser.close();
server.kill();
for (const [s, name, err] of results) console.log(`${s === 'ok' ? '✓' : '✗'} ${name}${err ? `\n    ${err}` : ''}`);
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed}/${results.length} bước đạt`);
process.exit(failed ? 1 : 0);
