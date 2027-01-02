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
  const file = path === '/' ? '/index.html' : path;
  try {
    const body = await readFile(join(ROOT, file));
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const results = [];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * `today` (yyyy-mm-dd) cố định đồng hồ của trang: hạn thẻ tính theo ngày trong tháng, còn dữ liệu mẫu tính lùi từ hôm nay,
 * nên có khoản chờ tất toán hay không tuỳ ngày chạy. Đồng hồ vẫn chạy tiếp từ mốc đó.
 */
async function open(query = 'demo', { today } = {}) {
  const page = await browser.newPage();
  if (today) {
    await page.evaluateOnNewDocument((iso) => {
      const Real = Date;
      const offset = new Real(`${iso}T10:00:00`).getTime() - Real.now();
      globalThis.Date = class extends Real {
        constructor(...a) { super(...(a.length ? a : [Real.now() + offset])); }
        static now() { return Real.now() + offset; }
      };
    }, today);
  }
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
  const p = await open('demo', { today: '2026-12-10' });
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

await step('Gõ 1 dòng (dữ liệu cũ, một nguồn "Thẻ tín dụng"): "cafe 35 thẻ" → xem trước đúng nhóm, nguồn; Enter để lưu', async () => {
  const p = await open('demo&legacy');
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
  // Không đoán được nhóm: ô Danh mục phải nói trước là sẽ vào "Khác"
  await p.click('#q', { clickCount: 3 });
  await p.type('#q', 'xyz 35');
  assert.equal(await p.$eval('#q-nhom', (el) => el.closest('.chip').querySelector('.chip-v').textContent), 'Khác');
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
  await pause(800);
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
  assert.match(await p.$eval('.plan-bar', (el) => el.getAttribute('aria-label')), /trên 18tr được tiêu/);
});

await step('Đã trả: gom theo tháng, xoá một khoản hoặc cả tháng, số dư giữ nguyên, hoàn tác được', async () => {
  const p = await open('demo&screen=debts', { today: '2026-12-10' });
  const balances = () => p.evaluate(async () => (await import('/js/core.js')).balances().map((b) => b.current));
  await p.evaluate(async () => {
    const c = await import('/js/core.js');
    c.addMyDebt({ kind: 'di_vay', nguoi: 'Tú', so_tien: 2000000, nguon: 'Tài khoản chính', ngay: c.todayISO() });
  });
  await pause(400);
  await openSheetBy(p, '[data-act=pay-all][data-key="me:tú"]');
  await p.click('[data-act=repay-from][data-src="Tiền mặt"]');
  await pause(600);
  assert.match(await text(p, '#toast-msg'), /Đã trả Tú hết 2tr từ Tiền mặt/, 'khoản vay cũng chọn được tài khoản trả');
  const money = await balances();
  assert.deepEqual(await p.$$eval('.paid-month > summary', (els) => els.map((e) => e.innerText.match(/Tháng \d+\/\d+ · \d+ khoản/)[0])), ['Tháng 12/2026 · 2 khoản', 'Tháng 11/2026 · 1 khoản']);
  await p.$eval('.paid-month > summary', (el) => { el.scrollIntoView({ block: 'center' }); el.click(); });
  await p.$eval('.paid-month [data-act=paid-detail]', (el) => el.click());
  await p.waitForSelector('.sheet.is-open');
  await pause(450);
  assert.match(await text(p, '.sheet'), /Bạn trả Tú 2\.000\.000đ[\s\S]*từ Tiền mặt/);
  await p.click('[data-act=paid-delete]');
  await pause(1200);
  assert.match(await text(p, '#toast-msg'), /Đã xoá 1 khoản/);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.act), 'paid-detail', 'focus sang khoản kế tiếp');
  assert.doesNotMatch(await text(p, '.paid-list'), /Tú/);
  assert.deepEqual(await balances(), money, 'xoá không đổi số dư');
  await pause(700);
  await p.click('#toast-undo');
  await pause(500);
  assert.match(await text(p, '.paid-list'), /Tú/);
  assert.deepEqual(await balances(), money);
  await p.$eval('.paid-month [data-act=paid-month-delete]', (el) => el.click());
  await pause(500);
  assert.doesNotMatch(await text(p, '.paid-list'), /Tú/);
  assert.deepEqual(p.errors, []);
});

await step('Cài đặt đang mở mà dữ liệu máy khác về: Lưu chỉ đổi ô đã sửa', async () => {
  const p = await open('demo&screen=settings');
  const saveAfterSync = (kind) => p.evaluate(async (k) => {
    const { state, setData } = await import('/js/store.js');
    const { openSettingsEditor } = await import('/js/screens/settings.js');
    openSettingsEditor(k);
    const synced = structuredClone(state);
    synced.budgets[1].ngan_sach_thang = 7777000;
    synced.settings.khoan_co_dinh = 'Internet | 250000 | Khác | Tiền mặt';
    setData(synced);
    const input = document.querySelector('[data-bud="0"]');
    if (input) { input.value = '1234000'; input.dispatchEvent(new Event('input', { bubbles: true })); }
    document.querySelector('[data-act=set-save]').click();
    return { budgets: state.budgets.slice(0, 2).map((b) => b.ngan_sach_thang), fixed: state.settings.khoan_co_dinh };
  }, kind);
  assert.deepEqual((await saveAfterSync('budgets')).budgets, [1234000, 7777000]);
  await pause(500);
  assert.equal((await saveAfterSync('fixed')).fixed, 'Internet | 250000 | Khác | Tiền mặt', 'không sửa khoản cố định thì không gửi bản cũ');
  assert.deepEqual(p.errors, []);
});

await step('Có bản mới khi đang đăng nhập: không tải lại giữa chừng; hết việc dở mới tải lại', async () => {
  const context = await browser.createBrowserContext();
  const p = await context.newPage();
  await p.goto(base, { waitUntil: 'load' });
  await p.evaluate(() => navigator.serviceWorker.ready);
  await pause(1000);
  await p.reload({ waitUntil: 'load' });
  await p.waitForSelector('#lg-email');
  await p.type('#lg-email', 'a@example.com');
  await p.evaluate(() => { window.sameLoad = true; navigator.serviceWorker.dispatchEvent(new Event('controllerchange')); });
  await pause(1600);
  assert.equal(await p.evaluate(() => window.sameLoad), true, 'đang gõ email thì chưa tải lại');
  assert.equal(await p.$eval('#lg-email', (el) => el.value), 'a@example.com');
  await p.evaluate(() => { document.querySelector('#login').hidden = true; document.querySelector('#toast').classList.add('is-on'); });
  await pause(1600);
  assert.equal(await p.evaluate(() => window.sameLoad), true, 'còn nút Hoàn tác thì chưa tải lại');
  await p.evaluate(() => document.querySelector('#toast').classList.remove('is-on'));
  await pause(2500);
  assert.equal(await p.evaluate(() => window.sameLoad), undefined, 'xong việc thì tải lại');
  await context.close();
});

await step('Chỉ có một tài khoản: trả nợ cũ trừ vào tài khoản đó dù khoản nợ ghi tên tài khoản đã bỏ', async () => {
  const p = await open('demo&screen=debts', { today: '2026-12-10' });
  await p.evaluate(async () => {
    const c = await import('/js/core.js');
    c.state.settings.danh_sach_nguon = 'VCB';
    c.state.settings.so_du = 'VCB | 5000000 | 2020-01-01 00:00:00';
    c.addMyDebt({ kind: 'tra_ho', nguoi: 'Tú', so_tien: 300000, nguon: 'TEC', nhom: 'Ăn trưa', ngay: c.todayISO() });
  });
  await pause(400);
  await p.$eval('[data-act=pay-all][data-key="me:tú"]', (el) => el.click());
  await pause(600);
  assert.match(await text(p, '#toast-msg'), /Đã trả Tú hết 300K từ VCB/);
  assert.equal(await p.evaluate(async () => (await import('/js/core.js')).balances()[0].current), 4700000);
});

await step('Khoản đã trả mà khoản chi đã bị xoá: nói rõ và cho trả tiền về tài khoản', async () => {
  const p = await open('demo&screen=debts', { today: '2026-12-10' });
  const start = await p.evaluate(async () => {
    const c = await import('/js/core.js');
    const current = c.balances()[0].current;
    c.addMyDebt({ kind: 'tra_ho', nguoi: 'Tú', so_tien: 300000, nguon: c.balances()[0].nguon, nhom: 'Ăn trưa', ngay: c.todayISO() });
    const debt = c.state.debts.at(-1);
    c.markPaid([debt.id], c.balances()[0].nguon);
    c.deleteTx(debt.nhom_bill);
    return current;
  });
  const current = () => p.evaluate(async () => (await import('/js/core.js')).balances()[0].current);
  await pause(400);
  assert.equal(await current(), start - 300000);
  const row = await p.evaluateHandle(() => [...document.querySelectorAll('[data-act=paid-detail]')].find((el) => el.textContent.includes('Tú')));
  await row.evaluate((el) => el.click());
  await p.waitForSelector('.sheet.is-open');
  await pause(450);
  assert.match(await text(p, '.sheet'), /Khoản chi đi kèm không còn ở Lịch sử/);
  const described = (act) => p.$eval(`[data-act=${act}]`, (el) => document.getElementById(el.getAttribute('aria-describedby'))?.innerText);
  assert.match(await described('paid-mistake'), /như chưa từng trả/);
  assert.match(await described('paid-delete'), /Số dư tài khoản không đổi/);
  assert.match(await text(p, '[data-act=paid-delete]'), /Đã trả thật, chỉ xoá khỏi danh sách/);
  await p.click('[data-act=paid-mistake]');
  await pause(1200);
  assert.equal(await current(), start);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'h-paid', 'không còn dòng nào đang mở: focus về tiêu đề Đã trả');
});

await step('Ghi nhanh: mở sẵn bàn phím số; ABC đổi sang chữ, giữ câu đang gõ; lần sau vẫn mở số', async () => {
  const p = await open('demo', { today: '2026-12-10' });
  const keys = () => p.evaluate(() => ({ mode: document.querySelector('#q').inputMode, focused: document.activeElement.id, name: document.querySelector('#q-keys').getAttribute('aria-label') }));
  await openSheetBy(p, '.tab-add');
  assert.deepEqual(await keys(), { mode: 'decimal', focused: 'q', name: 'ABC, đổi sang bàn phím chữ' });
  await p.type('#q', '35');
  assert.match(await text(p, '#q-save'), /Ghi 35K/);
  await p.evaluate(() => { window.numberInput = document.querySelector('#q'); });
  await p.click('#q-keys');
  assert.equal(await p.evaluate(() => document.activeElement !== window.numberInput && !window.numberInput.isConnected), true, 'chuyển sang ô khác: iOS chỉ đổi bàn phím khi tiêu điểm sang ô mới');
  assert.deepEqual(await keys(), { mode: 'text', focused: 'q', name: '123, đổi sang bàn phím số' });
  await p.type('#q', ' cafe');
  assert.equal(await p.$eval('#q', (el) => el.value), '35 cafe');
  assert.match(await text(p, '#q-save'), /Ghi 35K/);
  assert.match(await text(p, '.entry-chips'), /Cà phê/, 'ô mới vẫn đoán danh mục khi gõ');
  await p.click('#q-keys');
  assert.deepEqual([(await keys()).mode, await p.$eval('#q', (el) => el.value)], ['decimal', '35 cafe']);
  await p.click('#q-keys');
  await p.click('[data-act=close-sheet]');
  await pause(500);
  await openSheetBy(p, '.tab-add');
  assert.equal((await keys()).mode, 'decimal', 'bấm + luôn mở bàn phím số');
  assert.deepEqual(p.errors, []);
});

await step('Cài đặt: hiện phiên bản đang chạy', async () => {
  const p = await open('demo&screen=settings');
  const { APP_VERSION } = await import(`file://${ROOT}js/app-version.js`);
  assert.match(await text(p, '[data-act=app-update]'), new RegExp(`Phiên bản ${APP_VERSION}$`));
  await p.$eval('[data-act=app-update]', (el) => el.click());
  await pause(400);
  assert.match(await text(p, '#toast-msg'), new RegExp(APP_VERSION));
});

await step('Cài đặt: gõ 500 ở ô tiền đủ số thì hỏi lại trước khi lưu; bấm lần nữa mới lưu', async () => {
  const p = await open('demo&screen=settings');
  await openSheetBy(p, '[data-act=set-open][data-kind=plan]');
  await p.click('#s-save', { clickCount: 3 });
  await p.type('#s-save', '500');
  await p.click('[data-act=set-save]');
  await pause(300);
  assert.equal(await p.$eval('#sheet', (el) => el.classList.contains('is-open')), true, 'chưa lưu');
  assert.match(await text(p, '.money-low'), /Đang là 500đ.*500\.000đ/);
  assert.equal(await text(p, '[data-act=set-save]'), 'Vẫn lưu');
  await p.type('#s-save', '000');
  assert.equal(await p.$('.money-low'), null, 'sửa số thì hết cảnh báo');
  assert.equal(await text(p, '[data-act=set-save]'), 'Lưu');
  await p.click('#s-save', { clickCount: 3 });
  await p.type('#s-save', '500');
  await p.click('[data-act=set-save]');
  await pause(200);
  await p.click('[data-act=set-save]');
  await pause(600);
  assert.equal(await p.$eval('#sheet', (el) => el.classList.contains('is-open')), false, 'đúng ý thì vẫn lưu được');
  assert.deepEqual(p.errors, []);
});

await step('Đầu tháng chưa chi: Tổng quan vẫn có ngân sách, Lịch sử ẩn ô tìm và bộ lọc, dấu cộng cùng màu chữ nút', async () => {
  const p = await open('demo=empty', { today: '2026-12-01' });
  assert.match(await text(p, '.buds'), /Chưa chi khoản nào trong tháng này[\s\S]*\d+ danh mục/);
  assert.equal(await p.$('.report-link'), null, 'chưa có gì để báo cáo');
  await p.click('.tab[data-route="lich-su"]');
  await pause(600);
  assert.match(await text(p, '#hist-list'), /chưa có khoản nào/);
  assert.equal(await p.$eval('.search', (el) => el.checkVisibility()), false);
  const [plus, label, width] = await p.$eval('.empty .btn', (b) => {
    const svg = b.querySelector('svg');
    return [getComputedStyle(svg).color, getComputedStyle(b).color, svg.getBoundingClientRect().width];
  });
  assert.equal(plus, label);
  assert.ok(width <= 24, `dấu cộng rộng ${width}px`);
  await p.click('#v-lich-su [data-act=month][data-step="-1"]');
  await pause(600);
  assert.equal(await p.$eval('.search', (el) => el.checkVisibility()), true, 'tháng có khoản thì ô tìm hiện lại');
  assert.deepEqual(p.errors, []);
});

await step('Tháng đã qua: không giao việc thêm khoản cố định, gọi đúng tên tháng, tiêu đề không tràn ở màn hẹp', async () => {
  for (const query of ['demo', 'demo=error']) {
    const p = await open(query, { today: '2027-01-12' });
    await p.setViewport({ width: 320, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: false });
    await p.evaluate(async () => {
      const { state, saveSettings } = await import('/js/core.js');
      const khoan_co_dinh = `${state.settings.khoan_co_dinh}\nGửi xe | 2700000 | Khác | Tiền mặt`;
      saveSettings({ ...state.settings, khoan_co_dinh }, []);
    });
    await pause(400);
    assert.match(await text(p, '.todo'), /khoản cố định chưa thêm/, 'tháng này thì vẫn nhắc');
    await p.evaluate(() => document.querySelector('[data-act=month][data-step="-1"]').click());
    await pause(400);
    assert.match(await text(p, '.month-switch h1'), /Tháng 12\s*2026/);
    assert.match(await text(p, '#hero-label'), /^Tháng 12 /);
    assert.equal(await p.$('[data-act=add-fixed]'), null, 'tháng đã xong thì không nhắc nữa');
    const [pill, head] = await p.evaluate(() => ['.vhead .sync', '.vhead'].map((q) => document.querySelector(q).getBoundingClientRect().right));
    assert.ok(pill <= head + 1, `${query}: nút đồng bộ tràn ${pill - head}px`);
    assert.deepEqual(p.errors, []);
  }
});

await step('Tổng quan: tiền trả trước cho người khác được nói rõ ở phần cả tháng', async () => {
  const p = await open('demo', { today: '2026-12-10' });
  assert.match(await text(p, '.period-card .plan-lent'), /Đã trừ 600K trả trước, đang chờ thu/);
  assert.deepEqual(p.errors, []);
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
  assert.deepEqual(rows, ['Tiền mặt', 'Ví điện tử', 'Thẻ VIB']);
  await p.click('[data-act=set-save]');
  await pause(600);
  assert.match(await text(p, '[data-kind=sources]'), /3 tài khoản/);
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
  const p = await open('demo', { today: '2026-12-10' }); // cuối tháng mức ngày lên tới hàng triệu, hoặc không còn "ngày mai"
  const base = await text(p, '#today-base');
  const left = num(await text(p, '#hero-num'));
  await openSheetBy(p, '.tab-add');
  await p.type('#q', 'cafe 30');
  await p.click('#q-save');
  await pause(1200);
  assert.equal(await text(p, '#hero-label'), 'Hôm nay còn được tiêu');
  assert.equal(await text(p, '#today-base'), base);
  assert.equal(num(await text(p, '#hero-num')), left - 30000);
});

await step('Chuyển tháng và phím tắt #ghi', async () => {
  const p = await open();
  await p.click('[data-act=month][data-step="-1"]');
  await pause(200);
  assert.match(await text(p, '.month-switch h1'), /^Tháng \d+/);
  assert.match(await text(p, '#hero-label'), /^Tháng \d+ (còn dư|đã tiêu quá)/);
  await p.evaluate(() => { location.hash = '#ghi'; });
  await pause(500);
  assert.equal(await p.$eval('#sheet', (el) => el.classList.contains('is-open')), true);
});

// Thẻ mẫu Techcombank chốt ngày 25, hạn mùng 10: ngày 6 thì kỳ chốt 25 tháng trước đang chờ tất toán, còn 4 ngày.
const CARD_DUE_DAY = '2026-12-06';

await step('Thẻ tín dụng: tất toán trừ số dư tài khoản, không cộng trùng chi tiêu tháng; hoàn tác', async () => {
  const p = await open('demo', { today: CARD_DUE_DAY });
  const hero = await text(p, '#hero-num');
  assert.match(await text(p, '.nudge--due'), /^Techcombank mùng 10 Mùng 10: 1,4tr, còn 4 ngày/);
  const cashBefore = await text(p, '.cash-v');
  const balBefore = await p.evaluate(() => import('./js/core.js').then((m) => m.balances()[0].current));
  await openSheetBy(p, '[data-act=open-credit]');
  const tcb = '#cc-c_tcb';
  assert.match(await text(p, `${tcb} .cc-row`), /^Chờ tất toán .*1\.350\.000đ$/);
  await p.click(`${tcb} [data-act=cc-pay-open]`);
  await pause(150);
  assert.match(await text(p, '.cc-paybox [aria-pressed=true]'), /Tài khoản chính/);
  await p.click('[data-act=cc-pay-ok]');
  await pause(800);
  assert.match(await text(p, '#toast-msg'), /Đã tất toán Techcombank mùng 10 · 1,4tr từ Tài khoản chính/);
  assert.equal(await text(p, '#hero-num'), hero, 'tất toán không làm đổi số còn được tiêu');
  assert.equal(await p.$('.nudge--due'), null, 'hết đếm ngược hạn trả');
  await p.click('#toast-undo');
  await pause(600);
  assert.match(await text(p, '.nudge--due'), /Mùng 10: 1,4tr/, 'hoàn tác: kỳ lại chờ tất toán');
  // Tất toán lại từ link thông báo (mở sẵn phần xác nhận), rồi xem chi tiết thẻ và số dư
  await p.evaluate(() => { location.hash = '#the-tin-dung/c_tcb/tra'; });
  await pause(600);
  await p.click('[data-act=cc-pay-ok]');
  await pause(600);
  await openSheetBy(p, '[data-act=open-credit]');
  assert.match(await text(p, `${tcb} .cc-row`), /0đ$/);
  assert.equal(await p.$(`${tcb} [data-act=cc-pay-open]`), null);
  const balAfter = await p.evaluate(() => import('./js/core.js').then((m) => m.balances()[0].current));
  assert.equal(balBefore - balAfter, 1350000, 'số dư Tài khoản chính bị trừ khoản trả thẻ');
  assert.equal(await text(p, '.sheet .cash-v'), cashBefore, 'tiền khả dụng không đổi: tiền ra khỏi tài khoản, dư nợ thẻ giảm bằng đó');
  assert.deepEqual(p.errors, []);
});

await step('Thêm thẻ: ngày chốt tự gợi ý, sửa tay thì giữ; thẻ mới dùng được khi gõ nhanh', async () => {
  const p = await open();
  await openSheetBy(p, '[data-act=open-credit]');
  await p.click('[data-act=cc-add]');
  await pause(450);
  await p.type('#ccf-ten', 'HSBC Visa');
  await p.$eval('#ccf-han', (el) => { el.value = ''; });
  await p.type('#ccf-han', '10');
  await p.click('[data-act=ccf-grace][data-g="45"]');
  await pause(100);
  assert.equal(await p.$eval('#ccf-chot', (el) => el.value), '25', 'tất toán mùng 10 + 45 ngày → chốt 25');
  await p.$eval('#ccf-chot', (el) => { el.value = ''; });
  await p.type('#ccf-chot', '24');
  await p.$eval('#ccf-han', (el) => { el.value = ''; });
  await p.type('#ccf-han', '11');
  assert.equal(await p.$eval('#ccf-chot', (el) => el.value), '24', 'đã sửa tay thì không tự đổi');
  assert.match(await text(p, '#ccf-hint'), /Gợi ý chốt ngày 26 \(đang sửa tay\)/);
  await p.click('#ccf [type=submit]');
  await pause(600);
  assert.match(await text(p, '#cc-c_hsbcvisa .cc-name'), /HSBC Visa Ngày 11 · chốt ngày 24 · 45 ngày/);
  await p.click('[data-act=close-sheet]');
  await pause(400);
  await openSheetBy(p, '.tab-add');
  await p.type('#q', 'cafe 35 hsbc');
  await pause(100);
  assert.match(await text(p, '#q-preview'), /HSBC Visa/, 'viết tắt tự đặt (HSBC) chọn đúng thẻ');
  assert.equal(await p.$eval('#q-cc', (el) => el.hidden), false);
  assert.equal(await p.$$eval('#q-cc .cc-chip', (els) => els.length), 3);
});

await step('Ghi bằng thẻ: chip hiện số ngày miễn lãi, chạm chip đổi thẻ, khoản lưu đúng thẻ', async () => {
  const p = await open();
  await openSheetBy(p, '.tab-add');
  await p.type('#q', 'cafe 35 thẻ');
  await pause(100);
  const chips = await p.$$eval('#q-cc .cc-chip', (els) => els.map((e) => [e.dataset.card, e.getAttribute('aria-pressed'), e.innerText.replace(/\s+/g, ' ')]));
  assert.equal(chips.length, 2);
  chips.forEach(([, , t]) => assert.match(t, /Miễn lãi \d+ ngày/));
  const days = (t) => Number(t.match(/Miễn lãi (\d+)/)[1]);
  const best = chips.reduce((b, c) => (days(c[2]) > days(b[2]) ? c : b));
  assert.equal(best[1], 'true', '"thẻ" chung chung chọn thẻ miễn lãi lâu nhất');
  const other = chips.find((c) => c !== best);
  await p.click(`#q-cc .cc-chip[data-card="${other[0]}"]`);
  await pause(100);
  assert.match(await text(p, '#q-preview'), new RegExp(other[0]));
  await p.click('#q-save');
  await pause(500);
  const saved = await p.evaluate(() => import('./js/core.js').then((m) => m.state.tx.at(-1)));
  assert.equal(saved.nguon, other[0]);
  assert.equal(saved.so_tien, 35000);
});

await step('Link từ thông báo #the-tin-dung/<thẻ>/tra mở sẵn phần xác nhận tất toán', async () => {
  const p = await open('demo', { today: CARD_DUE_DAY });
  await p.evaluate(() => { location.hash = '#the-tin-dung/c_tcb/tra'; });
  await pause(600);
  assert.equal(await p.$eval('#sheet', (el) => el.classList.contains('is-open')), true);
  assert.ok(await p.$('#cc-c_tcb .cc-paybox'));
  assert.equal(await p.evaluate(() => location.hash), '#tong-quan');
});

await step('Kỳ lương: ngày lương 10 → nút Tháng | Kỳ lương, kỳ 10/12 – 9/1; lương thực nhận của kỳ đổi số còn được tiêu', async () => {
  const p = await open('demo&payday=10&screen=settings', { today: '2026-12-20' });
  await p.click('.tab[data-route="tong-quan"]');
  await pause(900);
  assert.equal(await text(p, '.period-range'), '1/12 – 31/12');
  await p.click('[data-act=pay-cycle][data-on="1"]');
  await pause(900);
  assert.match(await text(p, '.month-switch h1'), /^Kỳ 12/);
  assert.equal(await text(p, '.period-range'), '10/12 – 9/1');
  assert.equal((await text(p, '.plan-legend')).endsWith('còn 21 ngày'), true, '20/12 → 9/1');
  const periodLeft = async () => Number((await text(p, '#period-left')).replace('tr', '').replace(',', '.'));
  const before = await periodLeft();
  await p.click('[data-act=month][data-step="-1"]');
  await pause(300);
  assert.equal(await text(p, '.period-range'), '10/11 – 9/12');
  await p.click('[data-act=month][data-step="0"]');
  await pause(300);
  await p.click('.tab[data-route="cai-dat"]');
  await pause(500);
  await openSheetBy(p, '[data-act=set-open][data-kind=plan]');
  assert.match(await text(p, 'label[for=s-income-ky]'), /Lương thực nhận kỳ 12/);
  await p.type('#s-income-ky', '23000000');
  assert.match(await text(p, '#s-allowed'), /18\.000\.000/, '23tr − 5tr để dành');
  await p.click('[data-act=set-save]');
  await pause(600);
  await p.click('.tab[data-route="tong-quan"]');
  await pause(1200);
  assert.equal(Math.round((await periodLeft() - before) * 10), 20, 'lương kỳ này cao hơn mặc định 2tr');
  assert.deepEqual(p.errors, []);
});

await step('Khoản thay đổi mỗi tháng, trả ngày 27: thêm ghi số tạm tính vào 27/12, Tổng quan nhắc, nhập số thật ở sheet Sửa thì hết nhắc', async () => {
  const p = await open('demo&screen=settings', { today: '2026-12-20' });
  await openSheetBy(p, '[data-act=set-open][data-kind=fixed]');
  await p.click('[data-act=set-fx-add]');
  await pause(200);
  const i = await p.$$eval('.set-row--fixed', (rows) => rows.length - 1);
  await p.type(`#s-fx-name-${i}`, 'Điện nước');
  await p.type(`#s-fx-amt-${i}`, '597000');
  await p.click(`[data-fx="${i}"][data-k=bien_dong]`);
  await p.type(`[data-fx="${i}"][data-k=han]`, '27');
  await p.click('[data-act=set-save]');
  await pause(600);
  await p.click('.tab[data-route="tong-quan"]');
  await pause(900);
  await p.$eval('[data-act=add-fixed]', (b) => b.scrollIntoView({ block: 'center' }));
  await p.click('[data-act=add-fixed]');
  await pause(900);
  const nudge = await p.$$eval('.nudge', (els) => els.map((el) => el.innerText.replace(/\s+/g, ' ')).find((t) => /tạm tính/.test(t)) || '');
  assert.match(nudge, /Điện nước tháng 12 đang tạm tính 597K/);
  await openSheetBy(p, '.nudge [data-act=edit-tx]');
  assert.equal(await p.$eval('#d-note', (el) => el.value), 'Điện nước', 'ô ghi chú không hiện đuôi tạm tính');
  assert.equal(await p.$eval('#d-ngay', (el) => el.value), '2026-12-27', 'ghi vào ngày trả, kể cả khi ngày đó chưa tới');
  assert.match(await text(p, '#sheet'), /Số đang là tạm tính/);
  await p.click('#d-amt', { clickCount: 3 });
  await p.type('#d-amt', '612');
  await p.click('#d-form [type=submit]');
  await pause(900);
  assert.equal(await p.$$eval('.nudge', (els) => els.some((el) => /tạm tính/.test(el.innerText))), false, 'đã chốt thì hết nhắc');
  assert.doesNotMatch(await text(p, '.nudges, #v-tong-quan'), /khoản cố định chưa thêm/, 'không nhắc thêm lại Điện nước');
  assert.deepEqual(p.errors, []);
});

await step('Khoản cố định mới: gõ tên thì tự đoán nhóm; đã tự chọn nhóm thì không đổi nữa', async () => {
  const p = await open('demo&screen=settings');
  await openSheetBy(p, '[data-act=set-open][data-kind=fixed]');
  await p.click('[data-act=set-fx-add]');
  await pause(200);
  const i = await p.$$eval('.set-row--fixed', (rows) => rows.length - 1);
  const group = () => p.$eval(`select[data-fx="${i}"][data-k=nhom]`, (el) => el.value);
  await p.type(`#s-fx-name-${i}`, 'Spotify');
  assert.equal(await group(), 'Dịch vụ, đăng ký');
  await p.select(`select[data-fx="${i}"][data-k=nhom]`, 'Bạn bè');
  await p.click(`#s-fx-name-${i}`, { clickCount: 3 });
  await p.type(`#s-fx-name-${i}`, 'Tiền điện');
  assert.equal(await group(), 'Bạn bè', 'giữ nhóm người dùng đã chọn');
  await p.type(`#s-fx-amt-${i}`, '59000');
  await p.click('[data-act=set-save]');
  await pause(600);
  await openSheetBy(p, '[data-act=set-open][data-kind=fixed]');
  assert.equal(await group(), 'Bạn bè', 'lưu đúng nhóm đã chọn');
  assert.deepEqual(p.errors, []);
});

await step('Ô Danh mục / Nguồn tiền / Ngày hiện trọn viền, không phải cuộn ngang (390 và 320px, cả ba kiểu ghi)', async () => {
  const p = await open();
  for (const width of [390, 320]) {
    await p.setViewport({ width, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: false });
    await openSheetBy(p, '.tab-add');
    for (const mode of ['chi', 'bill', 'loan']) {
      await p.click(`[data-act=add-mode][data-mode=${mode}]`);
      await pause(100);
      // Mọi khung cha có cuộn/cắt trong sheet phải chừa ít nhất 1px quanh chip
      const cut = await p.$$eval('.entry-chips .chip', (chips) => chips.filter((c) => {
        const r = c.getBoundingClientRect();
        for (let el = c.parentElement; el && el.id !== 'sheet-body'; el = el.parentElement) {
          if (getComputedStyle(el).overflowY === 'visible') continue;
          const b = el.getBoundingClientRect();
          if (r.top - b.top < 1 || b.bottom - r.bottom < 1) return true;
        }
        return r.left < 0 || r.right > innerWidth;
      }).map((c) => c.innerText));
      assert.deepEqual(cut, [], `${mode} ${width}px`);
    }
    await p.click('[data-act=close-sheet]');
    await pause(450);
  }
});

await step('Giải thích ẩn sẵn, chạm "?" mới hiện; khoản cố định thu gọn, mở từng dòng để sửa', async () => {
  const p = await open('demo&screen=settings');
  await openSheetBy(p, '[data-act=set-open][data-kind=plan]');
  assert.equal(await p.$eval('#s-payday-note', (el) => el.hidden), true);
  await p.click('[aria-controls=s-payday-note]');
  assert.equal(await p.$eval('#s-payday-note', (el) => el.hidden), false);
  assert.equal(await p.$eval('[aria-controls=s-payday-note]', (el) => el.getAttribute('aria-expanded')), 'true');
  await p.click('[data-act=close-sheet]');
  await pause(450);
  await openSheetBy(p, '[data-act=set-open][data-kind=fixed]');
  assert.equal(await p.$$eval('.set-row--fixed[open]', (els) => els.length), 0);
  await p.click('[data-fx-row="1"] > summary');
  await p.click('#s-fx-amt-1', { clickCount: 3 });
  await p.type('#s-fx-amt-1', '70000');
  assert.match(await text(p, '[data-fx-row="1"] > summary'), /Netflix.*70\.000đ/, 'dòng tóm tắt đổi theo khi gõ');
  const n = await p.$$eval('.set-row--fixed', (els) => els.length);
  await p.click('[data-fx-row="1"] [data-act=set-fx-del]');
  await pause(200);
  assert.equal(await p.$$eval('.set-row--fixed', (els) => els.length), n - 1);
  assert.doesNotMatch(await text(p, '.sheet'), /Netflix/);
  assert.deepEqual(p.errors, []);
});

await step('Tôi nợ: trả hộ thành khoản chi của tôi, hiện ở "Tôi đang nợ", trả xong thì hết; vay tiền trừ sẵn vào tiền khả dụng', async () => {
  const p = await open('demo&screen=debts');
  await openSheetBy(p, '[data-act=open-owe]');
  assert.equal(await p.$eval('#tab-owe', (el) => el.getAttribute('aria-selected')), 'true');
  await p.type('#p-name', 'Lan');
  await p.click('[data-act=add-person]');
  await p.type('#o-amt', '250');
  await p.click('#o-save');
  assert.match(await text(p, '#o-msg'), /Chọn danh mục/, 'trả hộ cần danh mục');
  await p.select('#o-nhom', 'Ăn trưa');
  await p.click('#o-save');
  await pause(700);
  assert.match(await text(p, '#toast-msg'), /Đã ghi bạn nợ Lan 250K/);
  assert.match(await text(p, '#my-debts'), /Lan[\s\S]*250\.000/);
  assert.doesNotMatch(await text(p, '#debtors'), /Lan/, 'không lẫn vào phần người nợ tôi');
  await p.click('.tab[data-route="lich-su"]');
  await pause(600);
  assert.match(await text(p, '#v-lich-su'), /Ăn trưa · Lan trả hộ/);
  await p.click('.tab[data-route="no"]');
  await pause(600);
  await openSheetBy(p, '[data-act=pay-all][data-key="me:lan"]');
  assert.match(await text(p, '.sheet'), /Bạn trả bằng tài khoản nào/);
  await p.click('[data-act=close-sheet]');
  await pause(500);
  assert.notEqual(await p.$('#my-debts'), null, 'đóng mà chưa chọn thì vẫn còn nợ');
  await openSheetBy(p, '[data-act=pay-all][data-key="me:lan"]');
  await p.click('[data-act=repay-from][data-src="Tiền mặt"]');
  await pause(700);
  assert.match(await text(p, '#toast-msg'), /Đã trả Lan hết 250K từ Tiền mặt/);
  assert.equal(await p.$('#my-debts'), null);
  await p.click('.tab[data-route="lich-su"]');
  await pause(600);
  assert.match(await text(p, '#v-lich-su'), /Ăn trưa · Tiền mặt/, 'khoản chi hiện tài khoản đã trả');
  const lan = await p.evaluateHandle(() => [...document.querySelectorAll('[data-act=edit-tx]')].find((b) => b.innerText.includes('Lan trả hộ')));
  await lan.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await lan.click();
  await pause(600);
  assert.equal(await p.$eval('#d-nguon', (el) => el.getAttribute('aria-label')), 'Đã trả bằng', 'tên đọc lên trùng nhãn đang hiện');
  assert.match(await text(p, '.sheet'), /Ghi nhầm thì xoá xong vào Nợ/);
  await p.select('#d-nguon', 'Tài khoản chính');
  await p.click('#d-save');
  await pause(700);
  assert.match(await text(p, '#v-lich-su'), /Lan trả hộ Ăn trưa · Tài khoản chính/, 'chọn nhầm thì đổi được');

  await p.click('.tab[data-route="tong-quan"]');
  await pause(700);
  const cashBefore = num(await text(p, '.cash-v'));
  await openSheetBy(p, '[data-act=open-entry]');
  await p.click('#tab-owe');
  await pause(200);
  await p.click('[data-act=owe-kind][data-kind=di_vay]');
  assert.equal(await p.$('#o-nhom'), null, 'vay tiền không có nhóm');
  await p.type('#p-name', 'Tú');
  await p.click('[data-act=add-person]');
  await p.type('#o-amt', '2000000');
  await p.click('#o-save');
  await pause(900);
  await p.click('.cash summary');
  await pause(200);
  assert.match(await text(p, '.cash-eq'), /Đang nợ người khác −2\.000\.000/);
  assert.equal(num(await text(p, '.cash-v')), cashBefore, 'tiền vay vào tài khoản bằng đúng phần phải trả');
  assert.deepEqual(p.errors, []);
});

await step('Tài khoản: chuyển tiền đổi số dư hai tài khoản mà không thành khoản chi; xoá được; đối soát ghi chi chưa rõ và nhập số dư mới', async () => {
  const p = await open('demo', { today: '2026-12-10' });
  const hero = await text(p, '#hero-num');
  const bal = async (name) => num(await p.$eval(`[data-act=acct-recon][data-src="${name}"]`, (b) => b.closest('.acct').querySelector('.acct-v')?.textContent || ''));
  const openAccts = async () => {
    if (!await p.$eval('.cash', (d) => d.open)) { await p.click('.cash summary'); await pause(200); }
    await p.$eval('.cash [data-act=open-accounts]', (b) => b.scrollIntoView({ block: 'center' })); // toast ở đáy che nút
    await openSheetBy(p, '.cash [data-act=open-accounts]');
  };
  await openAccts();
  const tk0 = await bal('Tài khoản chính');
  const cash0 = await bal('Tiền mặt');
  assert.match(await text(p, '.accts'), /Ví điện tử Chưa nhập số dư/);
  await p.click('[data-act=acct-xfer]');
  await pause(200);
  await p.click('[data-act=x-from][data-src="Tài khoản chính"]');
  await p.click('[data-act=x-to][data-src="Tiền mặt"]');
  assert.equal(await p.$eval('[data-act=x-to][data-src="Tài khoản chính"]', (b) => b.disabled), true, 'không chuyển vào chính nó');
  await p.click('#x-form [type=submit]');
  assert.match(await text(p, '#x-msg'), /Nhập số tiền/);
  await p.type('#x-amt', '500');
  await p.click('#x-form [type=submit]');
  await pause(700);
  assert.match(await text(p, '#toast-msg'), /Đã chuyển 500K từ Tài khoản chính sang Tiền mặt/);
  assert.equal(await text(p, '#hero-num'), hero, 'chuyển tiền không phải khoản chi');
  await openAccts();
  assert.deepEqual([await bal('Tài khoản chính'), await bal('Tiền mặt')], [tk0 - 500000, cash0 + 500000]);
  assert.match(await text(p, '.xfers'), /Tài khoản chính → Tiền mặt 500\.000/);
  await p.click('[data-act=acct-xfer-del]');
  await pause(500);
  assert.equal(await p.evaluate(() => document.querySelector('#sheet').contains(document.activeElement) && !document.activeElement.matches('[data-act=acct-xfer-del]')), true,
    'xoá xong tiêu điểm ở lại trong sheet, không nhảy sang nút xoá khác');
  assert.deepEqual([await bal('Tài khoản chính'), await bal('Tiền mặt')], [tk0, cash0], 'xoá lần chuyển thì số dư trở lại');
  assert.equal(await p.$('.xfers'), null);

  await p.click('[data-act=acct-recon][data-src="Tiền mặt"]');
  await pause(200);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'r-amt', 'mở đối soát thì con trỏ ở ô số dư');
  for (const bad of ['1.150.00', '1,150,000.00']) {
    await p.type('#r-amt', bad);
    assert.equal(await p.$eval('#r-btns', (el) => el.children.length), 0, `gõ sai "${bad}" không được hiểu là 0đ`);
    await p.$eval('#r-amt', (el) => { el.value = ''; el.dispatchEvent(new Event('input')); });
  }
  await p.type('#r-amt', '0');
  assert.match(await text(p, '#r-btns'), /Ghi 1,2tr là chi chưa rõ/, 'gõ 0 là ví rỗng thật');
  await p.$eval('#r-amt', (el) => { el.value = ''; el.dispatchEvent(new Event('input')); });
  await p.type('#r-amt', String(cash0 - 50000));
  assert.match(await text(p, '#r-diff'), /Ít hơn app 50\.000/);
  await p.click('[data-act=r-spend]');
  await pause(700);
  assert.match(await text(p, '#toast-msg'), /Đã ghi 50K chi chưa rõ từ Tiền mặt/);
  await openAccts();
  assert.equal(await bal('Tiền mặt'), cash0 - 50000, 'số app tính khớp số thật');
  assert.match(await text(p, '.acct-sum'), /Chi chưa rõ kỳ này 50K/);
  await p.click('[data-act=acct-recon][data-src="Ví điện tử"]');
  await pause(200);
  await p.type('#r-amt', '300');
  await p.click('[data-act=r-set]');
  await pause(700);
  await openAccts();
  assert.equal(await bal('Ví điện tử'), 300000, 'tài khoản chưa có số dư: đối soát là nhập số dư');
  assert.deepEqual(p.errors, []);
});

await step('Chia lương: thẻ nhắc mở form, chặn chia quá lương, ghi lương vào tài khoản nhận và chia sang tài khoản khác', async () => {
  const p = await open('demo', { today: '2026-12-20' });
  assert.match(await text(p, '.nudge'), /Lương kỳ tháng \d+ đã về\?/);
  const clear = (sel) => p.$eval(sel, (el) => { el.value = ''; el.dispatchEvent(new Event('input')); });
  const bal = async (name) => num(await p.$eval(`[data-act=acct-recon][data-src="${name}"]`, (b) => b.closest('.acct').querySelector('.acct-v')?.textContent || ''));
  const openAccts = async () => {
    if (!await p.$eval('.cash', (d) => d.open)) { await p.click('.cash summary'); await pause(200); }
    await p.$eval('.cash [data-act=open-accounts]', (b) => b.scrollIntoView({ block: 'center' }));
    await openSheetBy(p, '.cash [data-act=open-accounts]');
  };
  await openAccts();
  const [tk0, cash0] = [await bal('Tài khoản chính'), await bal('Tiền mặt')];
  await p.click('[data-act=close-sheet]');
  await pause(450);
  await p.$eval('.nudge [data-act=salary-open]', (b) => b.scrollIntoView({ block: 'center' }));
  await openSheetBy(p, '.nudge [data-act=salary-open]');
  assert.equal(await p.$eval('#s-amt', (el) => el.value), '21.000.000', 'điền sẵn thu nhập mặc định');
  await clear('#s-amt');
  await p.type('#s-amt', '20000000');
  await p.type('#s-p1', '25000000');
  assert.match(await text(p, '#s-left'), /Chia nhiều hơn lương 5\.000\.000/);
  await p.click('#s-form [type=submit]');
  assert.match(await text(p, '#s-msg'), /nhiều hơn lương/);
  await clear('#s-p1');
  await p.type('#s-p1', '1.150.00');
  await p.click('#s-form [type=submit]');
  assert.match(await text(p, '#s-msg'), /Chưa đọc được số chia sang Tiền mặt/, 'số chia gõ sai không bị bỏ qua');
  await clear('#s-p1');
  await p.type('#s-p1', '1000000');
  await p.type('#s-p2', '500000');
  assert.match(await text(p, '#s-left'), /Còn lại ở Tài khoản chính 18\.500\.000/);
  await p.click('[data-act=s-src][data-src="Tiền mặt"]');
  assert.equal(await p.$('#s-p1'), null, 'tài khoản nhận lương không có ô chia');
  assert.equal(await p.$eval('#s-p2', (el) => el.value), '500', 'đổi tài khoản nhận vẫn giữ số đã gõ');
  await p.click('[data-act=s-src][data-src="Tài khoản chính"]');
  assert.equal(await p.$eval('#s-p1', (el) => el.value), '1.000.000');
  await p.click('#s-form [type=submit]');
  await pause(700);
  assert.match(await text(p, '#toast-msg'), /Đã ghi lương 20tr vào Tài khoản chính và chia sang 2 tài khoản/);
  assert.equal(await p.$$eval('.nudge', (els) => els.some((e) => /Lương kỳ/.test(e.innerText))), false, 'ghi xong thì hết nhắc');
  await openAccts();
  assert.deepEqual([await bal('Tài khoản chính'), await bal('Tiền mặt')], [tk0 + 18500000, cash0 + 1000000]);
  assert.match(await text(p, '.xfers'), /Lương → Tài khoản chính Lương kỳ tháng \d+\/\d{4} 20\.000\.000/);
  assert.match(await text(p, '.xfers'), /Tài khoản chính → Tiền mặt Chia lương kỳ tháng \d+\/\d{4} 1\.000\.000/);
  await p.click('[data-act=salary-open]');
  await pause(200);
  assert.match(await text(p, '#s-form'), /Kỳ tháng 12 đã ghi lương/);
  assert.deepEqual([await p.$eval('#s-amt', (el) => el.value), await p.$eval('#s-p1', (el) => el.value)], ['20.000.000', '1.000.000'], 'lần sau điền sẵn theo lần trước');
  assert.deepEqual(p.errors, []);
});

await step('Chia lương về sớm: trong 3 ngày trước ngày lương không nhắc, form cho chọn kỳ tới (mặc định) hoặc kỳ hiện tại', async () => {
  const p = await open('demo&payday=10', { today: '2026-12-08' });
  assert.equal(await p.$$eval('.nudge', (els) => els.some((e) => /Lương kỳ/.test(e.innerText))), false);
  await p.evaluate(() => document.querySelector('[data-act=open-accounts]')?.click());
  await p.waitForSelector('.sheet.is-open');
  await pause(450);
  await p.click('[data-act=salary-open]');
  await pause(200);
  assert.equal(await p.$eval('[data-act=s-ym][aria-pressed=true]', (b) => b.dataset.ym), '2026-12');
  await p.click('[data-act=s-ym][data-ym="2026-11"]');
  assert.match(await text(p, '#s-form'), /Lương thực nhận kỳ tháng 11/);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.ym), '2026-11', 'đổi kỳ giữ tiêu điểm ở nút kỳ');
  assert.deepEqual(p.errors, []);
});

await step('Dòng tiền: luồng lương và chuyển tiền, vào / ra từng tài khoản, chuyển kỳ giữ tiêu điểm, mở từ Báo cáo', async () => {
  const p = await open('demo&screen=accounts', { today: '2026-12-20' });
  await p.click('.sheet [data-act=salary-open]');
  await pause(200);
  await p.type('#s-p1', '1000000');
  await p.click('#s-form [type=submit]');
  await pause(700);
  await p.evaluate(() => document.querySelector('.cash [data-act=open-accounts]')?.click());
  await p.waitForSelector('.sheet.is-open');
  await pause(450);
  await p.click('[data-act=open-cashflow]');
  await pause(300);
  assert.match(await text(p, '#sheet-title'), /Dòng tiền tháng 12\/2026/);
  assert.match(await text(p, '.cf-edges'), /Lương → Tài khoản chính 21tr/);
  assert.match(await text(p, '.cf-edges'), /Tài khoản chính → Tiền mặt 1tr/);
  const card = (name) => p.$eval(`.cf-acct[aria-label="${name}"]`, (el) => el.innerText.replace(/\s+/g, ' '));
  assert.match(await card('Tài khoản chính'), /Vào 21tr Lương 21\.000\.000đ/);
  assert.match(await card('Tài khoản chính'), /Sang Tiền mặt 1\.000\.000đ/);
  assert.match(await card('Tiền mặt'), /Từ Tài khoản chính 1\.000\.000đ/);
  assert.match(await card('Tiền mặt'), /Đầu kỳ ≈ .* cuối kỳ ≈/);
  assert.equal(await p.$eval('[data-act=cf-step][data-step="1"]', (b) => b.disabled), true, 'không xem kỳ tương lai');
  await p.click('[data-act=cf-step][data-step="-1"]');
  await pause(200);
  assert.match(await text(p, '#sheet-title'), /Dòng tiền tháng 11\/2026/);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.step), '-1', 'chuyển kỳ giữ tiêu điểm ở nút');
  await p.click('[data-act=cf-step][data-step="1"]');
  await pause(200);
  assert.match(await text(p, '#sheet-title'), /tháng 12\/2026/);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.step), '-1', 'nút Kỳ sau vừa bị tắt: tiêu điểm sang nút Kỳ trước');
  await p.click('[data-act=close-sheet]');
  await pause(450);
  await p.evaluate(() => import('./js/screens/report.js').then((m) => m.openReport('2026-12')));
  await pause(450);
  await p.click('.sheet [data-act=open-cashflow]');
  await pause(300);
  assert.match(await text(p, '#sheet-title'), /Dòng tiền tháng 12\/2026/);
  assert.deepEqual(p.errors, []);
});

await step('Lịch sử: lọc theo nhóm, trả bằng, ngày; kết hợp với ô tìm; Bỏ lọc; đổi tháng thì bỏ lọc ngày', async () => {
  const p = await open('demo&screen=history', { today: '2026-12-20' });
  const count = async () => num((await text(p, '.hist-sum span')).split('khoản')[0]);
  const all = await count();
  const firstValue = (sel) => p.$eval(`${sel} option:nth-child(2)`, (o) => [o.value, Number(o.textContent.split('·').pop())]);
  const [nhom, nNhom] = await firstValue('#hf-nhom');
  await p.focus('#hf-nhom');
  await p.evaluate(() => {
    window.pickedSelect = document.querySelector('#hf-nhom');
    window.selectFocusCalls = 0;
    const nativeFocus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function focus(...args) {
      if (this.tagName === 'SELECT') window.selectFocusCalls += 1;
      return nativeFocus.apply(this, args);
    };
  });
  await p.select('#hf-nhom', nhom);
  await pause(150);
  assert.equal(await p.evaluate(() => window.pickedSelect.isConnected), true, 'ô chọn không bị thay khi vừa chọn xong');
  assert.equal(await text(p, '.chip:has(#hf-nhom) .chip-v'), nhom);
  assert.equal(await p.$eval('.chip:has(#hf-nhom)', (el) => el.classList.contains('is-on')), true);
  assert.equal(await count(), nNhom, 'số khoản khớp đúng số ghi trong lựa chọn');
  assert.match(await text(p, '.hist-sum'), /khoản khớp Bỏ lọc/);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'hf-nhom', 'chọn xong tiêu điểm ở lại chip');
  assert.equal(await p.$$eval('.rows .tx-meta', (els, n) => els.every((e) => e.textContent.startsWith(n)), nhom), true);
  const [day] = await firstValue('#hf-ngay');
  await p.select('#hf-ngay', day);
  await pause(150);
  assert.equal(await p.$$eval('.day', (els) => els.length), 1, 'lọc ngày chỉ còn một ngày');
  await p.type('#hist-q', 'zzzz');
  await pause(150);
  assert.match(await text(p, '#hist-list'), /Không có khoản nào khớp bộ lọc/);
  await p.$eval('#hist-q', (el) => { el.value = ''; el.dispatchEvent(new Event('input')); });
  await p.click('.hist-sum [data-act=hist-clear]');
  await pause(150);
  assert.equal(await count(), all, 'bỏ lọc thì hiện lại đủ');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'hist-list', 'bỏ lọc xong tiêu điểm ở danh sách');
  assert.equal(await text(p, '.chip:has(#hf-nhom)').then((t) => t.startsWith('Danh mục')), true);
  assert.equal(await p.evaluate(() => window.selectFocusCalls), 0, 'không tự focus ô chọn, nếu không bảng chọn bật lại');
  const [src, nSrc] = await firstValue('#hf-nguon');
  await p.select('#hf-nguon', src);
  await p.select('#hf-ngay', day);
  await pause(150);
  await p.click('#hist-head [data-act=month][data-step="-1"]');
  await pause(400);
  assert.equal(await p.$eval('#hf-ngay', (el) => el.value), '', 'sang tháng khác thì bỏ lọc ngày');
  assert.equal(await p.$eval('#hf-nguon', (el) => el.value), src, 'lọc trả bằng giữ nguyên');
  assert.ok(nSrc > 0);
  assert.deepEqual(p.errors, []);
});

await step('Báo cáo: chạm danh mục ở "Vượt ngân sách" / "Tiền đi đâu" mở các khoản chi kèm ngày, tổng khớp', async () => {
  const p = await open('demo', { today: '2026-12-20' });
  await p.evaluate(async () => {
    const { state } = await import('./js/core.js');
    const spent = state.tx.find((r) => r.ngay.startsWith('2026-12')).nhom;
    state.budgets = state.budgets.map((b) => (b.nhom === spent ? { ...b, ngan_sach_thang: 1000 } : b));
    (await import('./js/screens/report.js')).openReport('2026-12');
  });
  await pause(450);
  const items = await p.$$('.sheet .rank-item');
  const sections = await p.$$eval('.sheet .rank', (els) => els.map((el) => el.querySelectorAll('.rank-item').length));
  assert.equal(sections.length, 2);
  assert.ok(sections.every((n) => n > 0));
  assert.equal(await p.$$eval('.sheet .rank-item[open]', (els) => els.length), 0, 'mặc định thu gọn');
  for (const item of items) {
    await item.$eval('summary', (el) => el.scrollIntoView({ block: 'center' }));
    await (await item.$('summary')).click();
    const got = await item.evaluate((el) => {
      const amount = (node) => Number(node.textContent.replace(/[^\d]/g, ''));
      const rows = [...el.querySelectorAll('.rank-tx')];
      return {
        open: el.open,
        category: el.dataset.category,
        visible: rows.length > 0 && rows.every((x) => x.checkVisibility({ contentVisibilityAuto: true })),
        dated: rows.every((x) => /^\d+\/12$/.test(x.querySelector('.rank-tx-date').textContent)),
        total: rows.reduce((a, x) => a + amount(x.querySelector('.money')), 0),
        overflow: el.scrollWidth > el.clientWidth,
      };
    });
    const expected = await p.evaluate(async (nhom) => (await import('./js/core.js')).state.tx
      .filter((r) => r.nhom === nhom && r.ngay.startsWith('2026-12')).reduce((a, r) => a + r.so_tien, 0), got.category);
    assert.deepEqual(got, { open: true, category: got.category, visible: true, dated: true, total: expected, overflow: false });
  }
  assert.deepEqual(p.errors, []);
});

await step('Hoàn tác: hiện 10 giây, dừng đếm khi đang focus, ẩn rồi thì không còn nhận Tab', async () => {
  const p = await open();
  const shown = () => p.$eval('#toast', (el) => el.classList.contains('is-on'));
  const defaultMs = await p.evaluate(async () => {
    const { toast } = await import('./js/ui/toast.js');
    const native = window.setTimeout;
    let ms = 0;
    window.setTimeout = (fn, wait, ...args) => { ms = Math.max(ms, wait || 0); return native(fn, wait, ...args); };
    toast('Thử', { undo: () => {} });
    window.setTimeout = native;
    toast('Thử', { undo: () => {}, ms: 300 });
    document.querySelector('#toast-undo').focus();
    return ms;
  });
  assert.equal(defaultMs, 10000);
  await pause(700);
  assert.equal(await shown(), true, 'đang focus thì không tự ẩn');
  await p.evaluate(() => document.activeElement.blur());
  await pause(800);
  assert.equal(await shown(), false);
  assert.equal(await p.$eval('#toast', (el) => getComputedStyle(el).visibility), 'hidden');
  await p.evaluate(async () => {
    (await import('./js/ui/toast.js')).toast('Thử', { undo: () => {}, ms: 300 });
    document.querySelector('#toast').dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
  });
  await pause(600);
  assert.equal(await shown(), false, 'chạm vào toast trên cảm ứng vẫn tự ẩn');
  assert.deepEqual(p.errors, []);
});

await step('Bàn phím và trình đọc màn hình: mũi tên đổi kiểu ghi, lọc Lịch sử đọc số khoản', async () => {
  const p = await open('demo&screen=entry');
  await p.focus('#tab-chi');
  const active = () => p.evaluate(() => [document.activeElement.id, document.querySelector('[role=tab][aria-selected=true]').id]);
  await p.keyboard.press('ArrowRight');
  assert.deepEqual(await active(), ['tab-bill', 'tab-bill']);
  await p.keyboard.press('End');
  assert.deepEqual(await active(), ['tab-owe', 'tab-owe']);
  await p.keyboard.press('ArrowRight');
  assert.deepEqual(await active(), ['tab-chi', 'tab-chi']);
  const h = await open('demo&screen=history');
  await h.type('#hist-q', 'zzzz');
  assert.equal(await text(h, '#hist-status'), 'Không có khoản nào khớp');
  await h.$eval('#hist-q', (el) => { el.value = 'com'; el.dispatchEvent(new Event('input')); });
  assert.match(await h.$eval('#hist-status', (el) => el.textContent), /^\d+ khoản, tổng /);
  assert.deepEqual([...p.errors, ...h.errors], []);
});

await step('Màn hẹp: nhãn tab và nút Nợ một dòng, đủ ba chip lọc; chữ to 125% không tràn ngang', async () => {
  const p = await open();
  const oneLine = (sel) => p.$$eval(sel, (els) => els.every((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].filter((r) => r.width > 1 && r.height < 30).map((r) => Math.round(r.bottom / 12)));
    return lines.size <= 1 && el.scrollWidth <= el.clientWidth + 1;
  }));
  const noOverflow = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  for (const width of [320, 360, 375, 390]) {
    await p.setViewport({ width, height: 844, deviceScaleFactor: 1, isMobile: true });
    await p.evaluate(() => { location.hash = '#no'; });
    await pause(150);
    assert.equal(await oneLine('.tab > span'), true, `nhãn tab ở ${width}px`);
    assert.equal(await oneLine('.debt-actions .btn'), true, `nút Nợ ở ${width}px`);
    await p.evaluate(() => { location.hash = '#lich-su'; });
    await pause(150);
    assert.ok(await p.$eval('#hist-filters', (el) => el.scrollWidth <= el.clientWidth), `chip Ngày ở ${width}px`);
  }
  await p.evaluate(() => { document.documentElement.style.fontSize = '125%'; });
  for (const route of ['tong-quan', 'no', 'lich-su', 'cai-dat']) {
    await p.evaluate((r) => { location.hash = `#${r}`; }, route);
    await pause(150);
    assert.equal(await noOverflow(), true, `chữ 125% ở ${route}`);
  }
  assert.deepEqual(p.errors, []);
});

await step('Báo cáo: mở giữa tháng từ Tổng quan thì ghi tạm tính; đỏ chỉ khi chi vượt thu nhập; xem đủ danh mục vượt', async () => {
  const p = await open('demo', { today: '2026-12-15' });
  await p.$eval('.report-link', (el) => el.scrollIntoView({ block: 'center' }));
  await openSheetBy(p, '.report-link');
  assert.match(await text(p, '.report-hero'), /Đang còn lại.*Tạm tính, còn 17 ngày/);
  const barIsRed = () => p.$eval('.report-split > i', (el) => el.classList.contains('is-over'));
  const reopenWith = (income, saving) => p.evaluate(async (thu_nhap, tiet_kiem) => {
    const { state } = await import('./js/core.js');
    state.settings = { ...state.settings, thu_nhap, tiet_kiem };
    state.budgets = state.budgets.map((b) => ({ ...b, ngan_sach_thang: 1000 }));
    (await import('./js/screens/report.js')).openReport('2026-11');
  }, income, saving);
  await reopenWith(21000000, 20000000);
  assert.match(await text(p, '.report-hero'), /Để dành được.*Thiếu/);
  assert.equal(await barIsRed(), false, 'thiếu mục tiêu nhưng vẫn để dành được thì không đỏ');
  assert.equal(await p.$$eval('#report-over > .rank-item', (els) => els.length), 3);
  await p.$eval('.rank-more > summary', (el) => el.scrollIntoView({ block: 'center' }));
  const hidden = num(await text(p, '.rank-more > summary'));
  await p.click('.rank-more > summary');
  assert.ok(hidden > 0);
  assert.equal(await p.$$eval('.rank-more > .rank-item', (els) => els.filter((el) => el.checkVisibility({ contentVisibilityAuto: true })).length), hidden);
  assert.equal(num(await text(p, '.block:has(#report-over) .block-head .small')), hidden + 3);
  assert.equal(await p.$$eval('.report-foot .btn--primary', (els) => els.length), 0);
  await reopenWith(1000000, 0);
  assert.match(await text(p, '.report-hero'), /Chi vượt thu nhập/);
  assert.equal(await barIsRed(), true);
  assert.deepEqual(p.errors, []);
});

await step('Tổng quan: số hôm nay, cả tháng, việc cần làm, ngân sách rồi mới tới Tiền của tôi; tháng cũ và lúc hết tiền dùng số cả tháng', async () => {
  const p = await open('demo', { today: '2026-12-06' });
  const order = await p.evaluate(() => ['.hero', '.period-card', '.todo', '.buds', '.mine', '.by-source'].map((sel) => document.querySelector(sel).getBoundingClientRect().top));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const shown = num(await text(p, '#h-todo'));
  assert.equal(await p.$$eval('.todo .nudge', (els) => els.length), shown);
  assert.equal(await p.$eval('.todo li', (el) => el.classList.contains('nudge--due')), true, 'thẻ sắp tới hạn đứng đầu');
  assert.doesNotMatch(await text(p, '#v-tong-quan'), /Chuỗi ghi/);
  assert.equal(await p.$eval('.by-source', (el) => el.open), false);
  await p.click('[data-act=month][data-step="-1"]');
  await pause(300);
  assert.match(await text(p, '#hero-label'), /Tháng 11 (còn dư|đã tiêu quá)/);
  assert.equal(await p.$('.period-card'), null);
  assert.match(await text(p, '.plan-legend'), /^Đã dùng/);
  const over = await open('demo=over', { today: '2026-12-15' });
  assert.equal(await text(over, '#hero-label'), 'Đã tiêu quá kế hoạch');
  assert.equal(await over.$('.period-card'), null);
  assert.equal(await over.$eval('.plan', (el) => el.classList.contains('is-over')), true);
  const day = await open('demo', { today: '2026-12-15' });
  await openSheetBy(day, '.tab-add');
  await day.type('#q', 'cafe 900');
  await day.click('#q-save');
  await pause(1200);
  assert.equal(await text(day, '#hero-label'), 'Hôm nay đã tiêu quá');
  assert.equal(await day.$eval('#hero-num', (el) => el.classList.contains('is-over')), true);
  assert.match(await text(day, '#h-period'), /Tháng này còn/);
  assert.deepEqual([...p.errors, ...over.errors, ...day.errors], []);
});

await browser.close();
server.close();
for (const [s, name, err] of results) console.log(`${s === 'ok' ? '✓' : '✗'} ${name}${err ? `\n    ${err}` : ''}`);
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed}/${results.length} luồng đạt`);
process.exit(failed ? 1 : 0);
