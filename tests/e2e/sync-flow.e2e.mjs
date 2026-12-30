// Kiểm thử đầu-cuối đăng nhập + đồng bộ: Chrome thật + Web App giả chạy chính các file apps-script/*.gs (tools/dev-server.mjs).
// Chạy: npm run e2e   (tự bật máy chủ thử ở một cổng trống; cần Google Chrome)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PORT = 8800 + Math.floor(Math.random() * 900);
const BASE = `http://localhost:${PORT}`;
const ADMIN = 'dev@example.com';
const server = spawn(process.execPath, ['tools/dev-server.mjs'], {
  cwd: ROOT, env: { ...process.env, PORT: String(PORT), ADMIN_EMAIL: ADMIN, DELAY_MS: '150' }, stdio: ['ignore', 'pipe', 'inherit'],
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
const dump = async (email = ADMIN) => (await (await fetch(`${BASE}/__dump?email=${encodeURIComponent(email)}`)).json()).data;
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
/** Hàng đợi của người đang đăng nhập (localStorage tách theo người: mỗi thao tác một khoá ct.u.<uid>.op.*). */
const QUEUE = () => {
  const prefix = `ct.u.${JSON.parse(localStorage.getItem('ct.session') || '{}').uid}.op.`;
  return Object.keys(localStorage).filter((k) => k.startsWith(prefix)).map((k) => JSON.parse(localStorage.getItem(k)));
};
const queueLen = (p) => p.evaluate(`(${QUEUE})().length`);
const waitSynced = (p) => p.waitForFunction(`(${QUEUE})().length === 0
  && document.querySelector('.view:not([hidden]) .sync')?.textContent === 'Đã đồng bộ'`, { timeout: 15000 });
/** Sau một thao tác lưu: chờ thao tác vào hàng đợi (lưu 1 chạm có hiệu ứng nhấn trước) rồi chờ gửi xong. */
async function waitSent(p) {
  await p.waitForFunction(`(${QUEUE})().length > 0`, { timeout: 5000, polling: 10 });
  await waitSynced(p);
}
const sessionOf = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('ct.session') || '{}').token);
/** Đăng nhập qua màn đăng nhập: email → mã (đọc từ hộp thư giả) → trang tự tải lại. */
async function login(p, email = ADMIN) {
  await fetch(`${BASE}/__clear-limits`);
  await p.waitForSelector('#login:not([hidden]) #lg-email');
  await p.$eval('#lg-email', (el) => { el.value = ''; });
  await p.type('#lg-email', email);
  await p.click('#lg-submit');
  await p.waitForSelector('#lg-code', { timeout: 10000 });
  const code = await (await fetch(`${BASE}/__otp?email=${encodeURIComponent(email)}`)).text();
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle0', timeout: 30000 }), p.type('#lg-code', code)]);
}
async function openSheetBy(p, sel) { await p.click(sel); await p.waitForSelector('.sheet.is-open'); await pause(450); }
const go = async (p, route) => { await p.evaluate((r) => { location.hash = `#${r}`; }, route); await pause(300); };

const page = await newPhone();
await page.goto(BASE, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });

await step('chưa đăng nhập: chỉ hiện màn đăng nhập, app phía sau không nhận thao tác', async () => {
  assert.equal(await page.$eval('#login', (el) => el.hidden), false);
  assert.match(await text(page, '#login h1'), /Đăng nhập/);
  assert.equal(await page.$eval('.app-main', (el) => el.inert), true);
});

await step('email sai và mã sai báo lỗi ngay dưới ô nhập', async () => {
  await page.type('#lg-email', 'khong-phai-email');
  await page.click('#lg-submit');
  assert.match(await text(page, '#lg-err'), /Email chưa đúng/);
  await page.$eval('#lg-email', (el) => { el.value = ''; });
  await fetch(`${BASE}/__clear-limits`);
  await page.type('#lg-email', ADMIN);
  await page.click('#lg-submit');
  await page.waitForSelector('#lg-code', { timeout: 10000 });
  assert.match(await text(page, '#login'), new RegExp(`Đã gửi tới ${ADMIN}`));
  assert.match(await text(page, '#lg-resend'), /Gửi lại mã sau \d+ giây/);
  const code = await (await fetch(`${BASE}/__otp?email=${ADMIN}`)).text();
  await page.type('#lg-code', code === '000000' ? '111111' : '000000');
  await page.waitForFunction(() => /Mã không đúng/.test(document.querySelector('#lg-err').textContent), { timeout: 10000 });
  await page.click('[data-act=lg-change]');
});

await step('mã đúng: đăng nhập, dữ liệu Sheet chính của quản trị viên còn nguyên', async () => {
  await login(page);
  await waitSynced(page);
  assert.equal(await page.$eval('#login', (el) => el.hidden), true);
  await go(page, 'cai-dat');
  assert.match(await text(page, '[data-kind=plan]'), /16tr\/tháng/, 'thu nhập 21tr − tiết kiệm 5tr');
  assert.match(await text(page, '.set-account'), new RegExp(`${ADMIN}.*Quản trị viên`));
  assert.equal(await page.$eval('#onboard', (el) => el.hidden), true, 'quản trị viên không phải thiết lập lại');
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
  await pause(800); // Hoàn tác bỏ qua chạm đúp ngay sau khi lưu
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
  await login(p2);
  await waitSynced(p2);
  await openSheetBy(p2, '.tab-add');
  const names = await p2.$$eval('.qbtn .qbtn-name', (els) => els.map((e) => e.textContent));
  assert.ok(names.includes('Trà sữa'), `máy khác thấy: ${names.join(', ')}`);
  await other.close();
});

await step('lưu Kế hoạch chỉ gửi phần đổi: không đè nhóm và thẻ vừa sửa ở nơi khác', async () => {
  // Trong lúc app đang mở (chưa tải lại), nơi khác sửa ngân sách có sẵn, thêm nhóm và đổi thẻ ghi nhanh
  const otherCards = 'Bánh mì | 25000 | Ăn trưa | Tiền mặt';
  await fetch(`${BASE}/exec`, { method: 'POST', body: JSON.stringify({ session: await sessionOf(page), ops: [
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
async function tapCentered(sel, p = page) {
  await p.$eval(sel, (el) => el.scrollIntoView({ block: 'center' }));
  await pause(150);
  await p.click(sel);
}
/** Dòng "Nhắc hạn thẻ" nằm sát thanh tab: cuộn ra giữa trước khi chạm. */
async function openReminders(p = page) {
  await p.$eval('[data-act=open-reminders]', (el) => el.scrollIntoView({ block: 'center' }));
  await openSheetBy(p, '[data-act=open-reminders]');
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
  assert.equal(await queueLen(page), 1);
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

await step('phiên hết hạn: mời đăng nhập lại, khoản ghi trong lúc đó vẫn được gửi sau khi đăng nhập', async () => {
  await page.reload({ waitUntil: 'networkidle0' });
  await waitSynced(page);
  await fetch(`${BASE}/exec`, { method: 'POST', body: JSON.stringify({ action: 'logout', session: await sessionOf(page) }) });
  await openSheetBy(page, '.tab-add');
  await page.type('#q', 'phở 55');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#login:not([hidden])', { timeout: 10000 });
  assert.match(await text(page, '.login-note'), /Phiên đăng nhập đã hết.*1 khoản đang chờ/);
  await page.click('[data-act=lg-later]');
  assert.equal(await page.$eval('#login', (el) => el.hidden), true, '"Để sau" dùng tiếp trên máy');
  assert.equal(await queueLen(page), 1);
  assert.match(await pill(page), /Cần đăng nhập lại/);
  await page.click('.view:not([hidden]) .sync');
  await login(page);
  await waitSynced(page);
  assert.ok((await dump()).tx.some((r) => r.so_tien === 55000), 'khoản chờ đã lên Sheet');
});

await step('người dùng mới: Sheet riêng, hỏi thiết lập ban đầu, không thấy dữ liệu quản trị viên', async () => {
  const ctx = await browser.createBrowserContext();
  const p3 = await newPhone(ctx);
  await p3.goto(BASE, { waitUntil: 'networkidle0' });
  await login(p3, 'moi@example.com');
  await p3.waitForSelector('#onboard:not([hidden])', { timeout: 10000 });
  await p3.click('[data-act=ob-skip]');
  await waitSynced(p3);
  await go(p3, 'lich-su');
  assert.equal(await p3.$$eval('#v-lich-su .tx', (els) => els.length), 0, 'không có giao dịch của người khác');
  await openSheetBy(p3, '.tab-add');
  await p3.type('#q', 'bún 40');
  await p3.keyboard.press('Enter');
  await waitSent(p3);
  assert.deepEqual((await dump('moi@example.com')).tx.map((r) => r.so_tien), [40000]);
  assert.ok(!(await dump()).tx.some((r) => r.so_tien === 40000), 'Sheet quản trị viên không bị ghi');
  await p3.reload({ waitUntil: 'networkidle0' });
  assert.equal(await p3.$eval('#onboard', (el) => el.hidden), true, 'đã đánh dấu thiết lập xong trên máy chủ');
  await ctx.close();
});

await step('thiết lập ban đầu 6 bước: kiểu sống, thu nhập, nhóm, nguồn, khoản cố định → lên Sheet riêng', async () => {
  const ctx = await browser.createBrowserContext();
  const p4 = await newPhone(ctx);
  await p4.goto(BASE, { waitUntil: 'networkidle0' });
  await login(p4, 'sinhvien@example.com');
  await p4.waitForSelector('#onboard:not([hidden])', { timeout: 10000 });
  const next = async () => { await p4.click('[data-act=ob-next]'); await new Promise((r) => setTimeout(r, 450)); };
  await p4.type('#ob-ten', 'Hà');
  await p4.click('[data-act=ob-life][data-id=student]');
  await p4.type('#ob-inc', '6');
  await p4.type('#ob-save', '1');
  assert.match(await text(p4, '#ob-calc'), /5\.000\.000đ/);
  await next();
  const cats = await p4.$$eval('.ob-cat[aria-pressed=true] span', (els) => els.map((e) => e.textContent));
  assert.ok(cats.includes('Học tập') && !cats.includes('Con cái'), 'chọn sẵn theo kiểu sinh viên');
  await p4.click('.ob-cat[data-n="Giải trí"]');
  await p4.type('#ob-new-cat', 'Nuôi cá');
  await p4.click('[data-act=ob-cat-add]');
  await next();
  await p4.click('.chip[data-act=ob-src][data-n="Ví điện tử"]');
  await p4.type('[data-bal="Tiền mặt"]', '300000');
  await next();
  await p4.click('#ob-fixed [data-fi="0"]');
  await p4.$eval('#ob-fixed [data-fa="0"]', (el) => { el.value = ''; });
  await p4.type('#ob-fixed [data-fa="0"]', '1500000');
  await next();
  assert.match(await text(p4, '.onboard-main'), /Xong rồi, Hà!/);
  await p4.click('[data-act=ob-next]');
  await waitSynced(p4);
  const data = await dump('sinhvien@example.com');
  const names = data.budgets.map((b) => b.nhom);
  assert.ok(names.includes('Nuôi cá') && names.includes('Học tập') && !names.includes('Giải trí'));
  assert.equal(data.budgets.reduce((a, b) => a + Number(b.ngan_sach_thang), 0), 5000000, 'ngân sách chia đủ số tiêu được');
  assert.ok(Number(data.budgets.find((b) => b.nhom === 'Nhà, điện nước').ngan_sach_thang) >= 1500000);
  assert.equal(data.settings.thu_nhap, 6000000);
  assert.equal(data.settings.danh_sach_nguon, 'Tài khoản ngân hàng, Tiền mặt');
  assert.match(data.settings.so_du, /^Tiền mặt \| 300000 \|/);
  assert.match(data.settings.khoan_co_dinh, /^Tiền nhà \/ trọ \| 1500000 \| Nhà, điện nước \| Tài khoản ngân hàng$/);
  await p4.reload({ waitUntil: 'networkidle0' });
  assert.equal(await p4.$eval('#onboard', (el) => el.hidden), true);
  assert.equal(await p4.evaluate(() => JSON.parse(localStorage.getItem('ct.session')).ten), 'Hà');
  await openSheetBy(p4, '.tab-add');
  await p4.type('#q', 'học phí 2tr');
  assert.match(await text(p4, '#sheet-body'), /Học tập/, 'gõ nhanh nhận nhóm của chính người này');
  await ctx.close();
});

await step('người không phải quản trị viên: link lịch đăng ký riêng, tải về đúng hạn thẻ, gỡ thì link hết hiệu lực', async () => {
  const ctx = await browser.createBrowserContext();
  const p5 = await newPhone(ctx);
  await p5.goto(BASE, { waitUntil: 'networkidle0' });
  await login(p5, 'lich@example.com');
  await p5.waitForSelector('#onboard:not([hidden])', { timeout: 10000 });
  await p5.click('[data-act=ob-skip]');
  await waitSynced(p5);
  const session = await sessionOf(p5);
  const today = await p5.evaluate(() => new Date().toISOString().slice(0, 10));
  const card = 'c_an | Thẻ An | 5 | 55 | 10 | | xanh | AN | 2026-11-11';
  const swipe = { id: 't_lich1', ngay: today, so_tien: 450000, nhom: 'Khác', nguon: 'Thẻ An', ghi_chu: 'Áo', co_dinh: false, nhom_bill: '', tao_luc: `${today} 10:00:00` };
  await fetch(`${BASE}/exec`, { method: 'POST', body: JSON.stringify({ session, ops: [{ op: 'settings', data: { the_tin_dung: card } }, { op: 'upsert', sheet: 'tx', row: swipe }] }) });
  await p5.reload({ waitUntil: 'networkidle0' });
  await waitSynced(p5);
  await go(p5, 'cai-dat');
  await openReminders(p5);
  assert.match(await text(p5, '#sheet-body'), /Lịch trên điện thoại/);
  await tapCentered('[data-act=cal-on]', p5);
  await p5.waitForSelector('.cal-box a[href^="webcal:"]', { timeout: 8000 })
    .catch(async (e) => { throw new Error(`${e.message} | ${await text(p5, '.cal-box').catch(() => '-')}`); });
  const href = await p5.$eval('.cal-box a[href^="webcal:"]', (a) => a.getAttribute('href'));
  const url = href.replace(/^webcal:/, 'http:');
  const res = await fetch(url);
  assert.match(res.headers.get('content-type'), /text\/calendar/);
  const ics = await res.text();
  assert.match(ics, /SUMMARY:Chốt sao kê Thẻ An/);
  assert.match(await text(p5, '#sheet-body'), /Xoá cảnh báo/);
  assert.equal((await calendar()).length, 0, 'không ghi vào Google Lịch của quản trị viên');
  await tapCentered('[data-act=cal-new]', p5);
  await tapCentered('[data-act=cal-new-ok]', p5);
  await p5.waitForFunction((old) => { const a = document.querySelector('.cal-box a[href^="webcal:"]'); return a && a.getAttribute('href') !== old; }, { timeout: 8000 }, href);
  const url2 = (await p5.$eval('.cal-box a[href^="webcal:"]', (a) => a.getAttribute('href'))).replace(/^webcal:/, 'http:');
  assert.doesNotMatch(await (await fetch(url)).text(), /VEVENT/, 'link cũ thành rỗng');
  assert.match(await (await fetch(url2)).text(), /SUMMARY:Chốt sao kê Thẻ An/, 'link mới có đủ sự kiện');
  await tapCentered('[data-act=cal-off]', p5);
  await p5.waitForSelector('[data-act=cal-on]', { timeout: 8000 });
  assert.doesNotMatch(await (await fetch(url2)).text(), /VEVENT/, 'gỡ khỏi lịch: lịch đăng ký thành rỗng');
  await ctx.close();
});

await step('quản trị viên khoá tài khoản: người đó bị đăng xuất ở lần gọi tiếp theo; mở khoá thì dùng lại được', async () => {
  const ctx = await browser.createBrowserContext();
  const p6 = await newPhone(ctx);
  await p6.goto(BASE, { waitUntil: 'networkidle0' });
  await login(p6, 'khoa@example.com');
  await p6.waitForSelector('#onboard:not([hidden])', { timeout: 10000 });
  await p6.click('[data-act=ob-skip]');
  await waitSynced(p6);

  await go(page, 'cai-dat');
  await page.$eval('[data-act=open-admin-users]', (el) => el.scrollIntoView({ block: 'center' }));
  await openSheetBy(page, '[data-act=open-admin-users]');
  await page.waitForSelector('.adm-list', { timeout: 8000 });
  assert.match(await text(page, '.adm-count'), /\d+ \/ 30 tài khoản/);
  await page.click('[data-act=adm-ask][data-email="khoa@example.com"]');
  await page.click('[data-act=adm-set][data-email="khoa@example.com"][data-status=locked]');
  await page.waitForSelector('[data-act=adm-set][data-email="khoa@example.com"][data-status=active]', { timeout: 8000 });

  await openSheetBy(p6, '.tab-add');
  await p6.type('#q', 'cafe 30');
  await p6.keyboard.press('Enter');
  await p6.waitForSelector('#login:not([hidden])', { timeout: 10000 });
  assert.match(await text(p6, '.login-note'), /khoá/i);
  await p6.click('[data-act=lg-later]');

  await page.click('[data-act=adm-set][data-email="khoa@example.com"][data-status=active]');
  await page.waitForSelector('[data-act=adm-ask][data-email="khoa@example.com"]', { timeout: 8000 });
  await page.keyboard.press('Escape');
  await pause(400);
  await p6.click('.view:not([hidden]) .sync');
  await login(p6, 'khoa@example.com');
  await waitSynced(p6);
  assert.ok((await dump('khoa@example.com')).tx.some((r) => r.so_tien === 30000), 'mở khoá: khoản chờ được gửi');
  await ctx.close();
});

await step('đăng xuất: xác nhận, xoá dữ liệu trên máy, về màn đăng nhập', async () => {
  await go(page, 'cai-dat');
  await page.$eval('[data-act=logout]', (el) => el.scrollIntoView({ block: 'center' }));
  await openSheetBy(page, '[data-act=logout]');
  assert.match(await text(page, '#sheet-body'), /Dữ liệu đã nằm trên Google Sheet/);
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('[data-act=logout-confirm]')]);
  assert.equal(await page.$eval('#login', (el) => el.hidden), false);
  const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ct.u.') || k === 'ct.session'));
  assert.deepEqual(left, []);
});

await step('không có lỗi JavaScript', async () => { assert.deepEqual(errors, []); });

await browser.close();
server.kill();
for (const [s, name, err] of results) console.log(`${s === 'ok' ? '✓' : '✗'} ${name}${err ? `\n    ${err}` : ''}`);
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed}/${results.length} bước đạt`);
process.exit(failed ? 1 : 0);
