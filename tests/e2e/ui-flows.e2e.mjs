// Kiểm tra luồng chính của giao diện mới trên Chrome headless, 390×844, chế độ ?demo (bộ nhớ tạm, không chạm dữ liệu thật).
// Chạy: npm run e2e:ui   (cần Google Chrome)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(join(ROOT, 'package.json'));
const puppeteer = require('puppeteer-core');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(await readFile(join(ROOT, path)));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const results = [];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(query = 'demo') {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: false });
  await page.goto(`${base}?${query}`, { waitUntil: 'networkidle0' });
  await pause(800);
  page.errors = errors;
  return page;
}
const text = (page, sel) => page.$eval(sel, (el) => el.innerText.replace(/\s+/g, ' ').trim());
/** Mở sheet và chờ hết hiệu ứng trượt lên (340ms) trước khi chạm. */
async function openSheetBy(page, sel) { await page.click(sel); await page.waitForSelector('.sheet.is-open'); await pause(450); }
const num = (s) => Number(String(s).replace(/[^\d]/g, ''));

async function step(name, fn) {
  try { await fn(); results.push(['ok', name]); } catch (e) { results.push(['FAIL', name, e.message]); }
}

await step('1 chạm: lưu ngay, số còn được tiêu giảm, Hoàn tác trả lại', async () => {
  const p = await open();
  const before = num(await text(p, '#hero-num'));
  await openSheetBy(p, '.tab-add');
  const amt = num(await text(p, '.qbtn .qbtn-amt')) * 1000;
  await p.click('.qbtn');
  await pause(1000);
  assert.match(await text(p, '#toast-msg'), /^Đã ghi/);
  assert.equal(await p.$eval('#sheet', (el) => el.classList.contains('is-open')), false, 'sheet đóng sau khi lưu');
  assert.equal(num(await text(p, '#hero-num')), before - amt);
  await p.click('#toast-undo');
  await pause(1000);
  assert.equal(num(await text(p, '#hero-num')), before);
  assert.deepEqual(p.errors, []);
});

await step('Gõ 1 dòng: "cafe 35 thẻ" → xem trước đúng nhóm, nguồn; Enter để lưu', async () => {
  const p = await open();
  await openSheetBy(p, '.tab-add');
  await p.type('#q', 'cafe 35 thẻ');
  const prev = await text(p, '#q-preview');
  assert.match(prev, /35\.000đ/);
  assert.match(prev, /Cà phê, nước uống/);
  assert.match(prev, /Thẻ tín dụng/);
  assert.equal(await text(p, '#q-save'), 'Ghi 35K');
  await p.keyboard.press('Enter');
  await pause(400);
  assert.match(await text(p, '#toast-msg'), /Đã ghi 35K · Cafe/);
});

await step('Gợi ý số tiền: gõ "cafe 4" → chạm 45K (hay dùng) thay đúng số trong câu', async () => {
  const p = await open();
  await openSheetBy(p, '.tab-add');
  await p.type('#q', 'cafe 4');
  const chips = await p.$$eval('#q-sug .sug', (els) => els.map((e) => e.textContent));
  assert.deepEqual(chips.slice(0, 2), ['4K', '45K']);
  await p.click('#q-sug .sug[data-value="45000"]');
  assert.equal(await p.$eval('#q', (el) => el.value), 'cafe 45k');
  assert.equal(await text(p, '#q-save'), 'Ghi 45K');
});

await step('Chia bill 900K với Minh + Tuấn (có tính tôi) → mỗi người 300K, tab Nợ tăng 600K', async () => {
  const p = await open('demo&screen=debts');
  const before = num(await text(p, '#debt-num'));
  await openSheetBy(p, '[data-act=open-bill]');
  await p.type('#b-amt', '900');
  await p.click('[data-act=bill-person][data-name="Minh"]');
  await p.click('[data-act=bill-person][data-name="Tuấn"]');
  assert.match(await text(p, '#b-split'), /Mỗi người trả bạn 300\.000đ/);
  await p.click('#b-save');
  await pause(1000);
  assert.equal(num(await text(p, '#debt-num')), before + 600000);
});

await step('Đánh dấu đã trả hết một người → biến khỏi danh sách, Hoàn tác đưa lại', async () => {
  const p = await open('demo&screen=debts');
  const cards = async () => p.$$eval('#debtors > li', (els) => els.length);
  const n = await cards();
  await p.click('#debtors [data-act=pay-all]');
  await pause(500);
  assert.equal(await cards(), n - 1);
  await p.click('#toast-undo');
  await pause(500);
  assert.equal(await cards(), n);
});

await step('Nợ: vuốt thẻ sang phải = đã trả hết', async () => {
  const p = await open('demo&screen=debts');
  const n = await p.$$eval('#debtors > li', (els) => els.length);
  const box = await (await p.$('#debtors .debtor-head')).boundingBox();
  const y = box.y + box.height / 2;
  await p.mouse.move(box.x + 40, y);
  await p.mouse.down();
  for (let x = 40; x <= 260; x += 20) await p.mouse.move(box.x + x, y);
  await p.mouse.up();
  await pause(700);
  assert.equal(await p.$$eval('#debtors > li', (els) => els.length), n - 1);
  assert.match(await text(p, '#toast-msg'), /đã trả hết/);
});

await step('Lịch sử: vuốt trái một dòng để xoá', async () => {
  const p = await open('demo&screen=history');
  const count = async () => p.$$eval('#hist-list .tx', (els) => els.length);
  const n = await count();
  const box = await (await p.$('#hist-list .swipe-face')).boundingBox();
  const y = box.y + box.height / 2;
  await p.mouse.move(box.x + 300, y);
  await p.mouse.down();
  for (let x = 300; x >= 100; x -= 20) await p.mouse.move(box.x + x, y);
  await p.mouse.up();
  await pause(700);
  assert.equal(await count(), n - 1);
  assert.match(await text(p, '#toast-msg'), /^Đã xoá/);
});

await step('Cài đặt: danh sách tóm tắt → sheet Kế hoạch → lưu → Tổng quan đổi theo', async () => {
  const p = await open('demo&screen=settings');
  assert.match(await text(p, '[data-kind=plan]'), /16tr\/tháng/);
  await openSheetBy(p, '[data-act=set-open][data-kind=plan]');
  await p.click('#s-income', { clickCount: 3 });
  await p.type('#s-income', '23000000');
  assert.equal(await p.$eval('#s-income', (el) => el.value), '23.000.000');
  assert.match(await text(p, '#s-allowed'), /18\.000\.000/);
  await p.click('[data-act=set-save]');
  await pause(600);
  assert.equal(await p.$eval('#sheet', (el) => el.classList.contains('is-open')), false);
  assert.match(await text(p, '[data-kind=plan]'), /18tr\/tháng/);
  await p.click('.tab[data-route="tong-quan"]');
  await pause(900);
  assert.match(await text(p, '.gauge-legend'), /Được tiêu 18tr/);
});

await step('Cài đặt: thêm/bỏ nguồn trong sheet không mất bản nháp', async () => {
  const p = await open('demo&screen=settings');
  await openSheetBy(p, '[data-act=set-open][data-kind=sources]');
  await p.type('#s-new-src', 'Thẻ VIB');
  await p.click('[data-act=set-src-add]');
  await pause(200);
  await p.click('[data-act=set-src-del][data-i="0"]');
  await pause(200);
  const rows = await p.$$eval('.sheet .set-row > span', (els) => els.map((e) => e.textContent));
  assert.deepEqual(rows, ['Thẻ tín dụng', 'Tiền mặt', 'Ví điện tử', 'Thẻ VIB']);
  await p.click('[data-act=set-save]');
  await pause(600);
  assert.match(await text(p, '[data-kind=sources]'), /4 nguồn/);
});

await step('Thẻ ghi nhanh: xoá + hoàn tác, sửa, thêm; lưới dùng đúng thẻ', async () => {
  const p = await open();
  await openSheetBy(p, '.tab-add');
  await p.click('[data-act=open-cards]');
  await pause(450);
  assert.equal((await p.$$('.card-row')).length, 8);
  await p.click('.card-row [data-act=card-del]');
  await pause(200);
  assert.equal((await p.$$('.card-row')).length, 7);
  assert.match(await text(p, '.card-undo'), /Đã xoá Cơm trưa/);
  await p.click('[data-act=card-undo]');
  await pause(200);
  assert.equal((await p.$$('.card-row')).length, 8);
  await p.click('.card-row [data-act=card-del]'); // bớt 1 để có chỗ thêm
  await pause(200);
  await p.click('.card-row [data-act=card-edit]');
  await pause(300);
  await p.click('#c-amt', { clickCount: 3 });
  await p.type('#c-amt', '50');
  await p.click('#c-form [type=submit]');
  await pause(300);
  assert.match(await text(p, '.card-row'), /Cà phê.*50K/);
  await p.click('[data-act=card-new]');
  await pause(300);
  await p.type('#c-name', 'bánh mì');
  await p.click('#c-form [type=submit]');
  await pause(200);
  assert.match(await text(p, '#c-msg'), /Nhập số tiền/);
  await p.type('#c-amt', '25');
  await p.$eval('#c-nhom', (el) => { el.value = 'Ăn trưa'; el.dispatchEvent(new Event('change')); });
  await p.click('#c-form [type=submit]');
  await pause(300);
  assert.match(await text(p, '.cards'), /bánh mì.*25K/);
  await p.click('[data-act=cards-back]');
  await pause(450);
  const names = await p.$$eval('.qbtn .qbtn-name', (els) => els.map((e) => e.textContent));
  assert.equal(names.length, 8);
  assert.equal(names[0], 'Cà phê');
  assert.equal(names.at(-1), 'bánh mì');
  await p.click('.qbtn:last-child');
  await pause(1000);
  assert.match(await text(p, '#toast-msg'), /Đã ghi 25K · bánh mì/);
  assert.deepEqual(p.errors, []);
});

await step('Hôm nay: ghi thêm làm số còn của ngày giảm đúng, mức ngày giữ nguyên', async () => {
  const p = await open();
  const of = await text(p, '.today-of');
  const left = num(await text(p, '#today-num'));
  await openSheetBy(p, '.tab-add');
  await p.type('#q', 'cafe 30');
  await p.click('#q-save');
  await pause(1200);
  assert.equal(await text(p, '.today-of'), of);
  assert.equal(num(await text(p, '#today-num')), left - 30);
  assert.match(await text(p, '.today-next'), /^Mai \d+K/);
});

await step('Chuyển tháng và phím tắt #ghi', async () => {
  const p = await open();
  await p.click('[data-act=month][data-step="-1"]');
  await pause(200);
  assert.match(await text(p, '.month-switch h1'), /^Tháng \d+/);
  assert.match(await text(p, '#hero-label'), /Tháng này/);
  await p.evaluate(() => { location.hash = '#ghi'; });
  await pause(500);
  assert.equal(await p.$eval('#sheet', (el) => el.classList.contains('is-open')), true);
});

await browser.close();
server.close();
for (const [s, name, err] of results) console.log(`${s === 'ok' ? '✓' : '✗'} ${name}${err ? `\n    ${err}` : ''}`);
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed}/${results.length} luồng đạt`);
process.exit(failed ? 1 : 0);
