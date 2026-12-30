// Dữ liệu mẫu cho bản thiết kế (?demo=…&screen=…). Chỉ chạy trong bộ nhớ tạm — index.html đã thay localStorage.
// Ngày tính lùi từ hôm nay để màn hình luôn "đang giữa tháng".
import { setData, writeJSON, view, todayISO, addDays, addMonths, monthOf, setCycleView } from './core.js';
import { DEMO_SETTINGS, DEMO_BUDGETS } from './demo-sample-data.js';
import { setStatusOverride } from './ui/parts.js';
import { $, runAct } from './ui/dom.js';
import { toast } from './ui/toast.js';

const T = todayISO();
const ym = monthOf(T);
let n = 0;
const tx = (ngay, so_tien, nhom, nguon, ghi_chu, time = '12:10', extra = {}) => ({
  id: `t_demo${++n}`, ngay, so_tien, nhom, nguon, ghi_chu, co_dinh: false, nhom_bill: '', tao_luc: `${ngay} ${time}:00`, ...extra,
});
const debt = (ngay, nguoi, so_tien, loai, ghi_chu, nguon, nhom_bill = '', paidOn = '') => ({
  id: `n_demo${++n}`, nhom_bill, nguoi, so_tien, ghi_chu, ngay, loai, nguon, da_tra: Boolean(paidOn), ngay_tra: paidOn, tao_luc: `${ngay} 21:05:00`,
});
const ago = (d) => addDays(T, -d);
const TK = 'Tài khoản chính'; const CC = 'Thẻ tín dụng'; const CASH = 'Tiền mặt'; const VI = 'Ví điện tử';
const TCB = 'Techcombank mùng 10';
// Hai thẻ: VIB (tên cũ "Thẻ tín dụng" — dữ liệu từ trước khi có nhiều thẻ) và Techcombank. Ngày bắt đầu để trống: tự tính theo hôm nay.
const CREDIT = ['c_vib | VIB mùng 5 | 5 | 55 | 10 | 30000000 | xanh | VIB |  | Thẻ tín dụng',
  'c_tcb | Techcombank mùng 10 | 10 | 45 | 25 | 20000000 | do | TCB |  | '].join('\n');
const BALANCES = [`${TK} | 24500000 | ${addDays(T, -1)} 07:00:00`, `${CASH} | 1200000 | ${addDays(T, -1)} 07:00:00`].join('\n');

function fixed(month, names) {
  const all = [['Tiền nhà, điện nước', 2900000, 'Nhà, điện nước'], ['Netflix', 65000, 'Dịch vụ, đăng ký'],
    ['iCloud gia đình (2/5)', 100000, 'Dịch vụ, đăng ký'], ['Google AI Plus', 132000, 'Dịch vụ, đăng ký'], ['Trả góp TikTok', 720000, 'Trả góp']];
  return all.filter(([ten]) => !names || names.includes(ten))
    .map(([ten, v, nhom]) => tx(`${month}-01`, v, nhom, TK, ten, '07:30', { co_dinh: true }));
}

function thisMonth() {
  const rows = [
    [8, 35000, 'Cà phê, nước uống', VI, 'Cà phê', '08:40'], [8, 90000, 'Ăn trưa', TK, 'Cơm trưa', '12:14'], [8, 80000, 'Ăn tối, đi chợ', CASH, 'Ăn tối', '19:32'],
    [7, 90000, 'Ăn trưa', TK, 'Cơm trưa'], [7, 45000, 'Cà phê, nước uống', VI, 'Cà phê', '09:05'], [7, 80000, 'Xăng xe', CASH, 'Đổ xăng', '18:10'],
    [7, 320000, 'Mua online (Shopee/TikTok)', VI, 'Shopee kệ sách', '22:41'],
    [6, 90000, 'Ăn trưa', TK, 'Cơm trưa'], [6, 100000, 'Cầu lông', CC, 'Cầu lông', '20:05'], [6, 45000, 'Cà phê, nước uống', VI, 'Trà sữa', '15:20'],
    [5, 90000, 'Ăn trưa', TK, 'Cơm trưa'], [5, 189000, 'Mua online (Shopee/TikTok)', CC, 'Shopee ốp lưng', '23:02'], [5, 35000, 'Cà phê, nước uống', VI, 'Cà phê', '08:31'],
    [4, 45000, 'Cà phê, nước uống', VI, 'Cà phê', '08:50'],
    [3, 450000, 'Ăn với bạn gái', CC, 'Ăn với bạn gái', '20:40'], [3, 65000, 'Mèo', VI, 'Cát mèo', '10:12'], [3, 35000, 'Cà phê, nước uống', VI, 'Cà phê', '16:02'],
    [2, 214000, 'Ăn tối, đi chợ', CASH, 'Đi chợ', '18:25'], [2, 45000, 'Cà phê, nước uống', VI, 'Cà phê', '09:15'], [2, 540000, 'Mua online (Shopee/TikTok)', TCB, 'TikTok áo khoác', '21:48'],
    [1, 90000, 'Ăn trưa', TK, 'Cơm trưa'], [1, 100000, 'Cầu lông', CC, 'Cầu lông', '20:10'], [1, 40000, 'Cà phê, nước uống', CASH, 'Nước uống', '17:44'], [1, 45000, 'Cà phê, nước uống', VI, 'Cà phê', '08:47'],
    [0, 45000, 'Cà phê, nước uống', VI, 'Cà phê', '08:52'], [0, 90000, 'Ăn trưa', TK, 'Cơm trưa', '12:20'],
  ];
  const list = rows.map(([d, ...r]) => tx(ago(d), ...r)).filter((r) => monthOf(r.ngay) === ym);
  const billDay = ago(4);
  list.push(tx(billDay, 300000, 'Bạn bè', CC, 'Lẩu Manwah', '21:30', { nhom_bill: 'b_demo1' }));
  return [...fixed(ym, ['Tiền nhà, điện nước', 'Netflix', 'iCloud gia đình (2/5)']), ...list];
}

function lastMonth() {
  const pm = addMonths(ym, -1);
  const [y, m] = pm.split('-').map(Number);
  const dim = new Date(y, m, 0).getDate();
  const rows = [...fixed(pm)];
  const pad = (d) => `${pm}-${String(d).padStart(2, '0')}`;
  for (let d = 1; d <= dim; d++) {
    const wd = new Date(y, m - 1, d).getDay();
    if (wd > 0 && wd < 6) rows.push(tx(pad(d), 90000, 'Ăn trưa', TK, 'Cơm trưa'));
    rows.push(tx(pad(d), d % 3 ? 45000 : 35000, 'Cà phê, nước uống', VI, 'Cà phê', '08:45'));
    if (d % 2) rows.push(tx(pad(d), d % 4 === 1 ? 214000 : 80000, 'Ăn tối, đi chợ', CASH, d % 4 === 1 ? 'Đi chợ' : 'Ăn tối', '19:20'));
    if (wd === 2 || wd === 5) rows.push(tx(pad(d), 100000, 'Cầu lông', CC, 'Cầu lông', '20:00'));
    if (wd === 6) rows.push(tx(pad(d), 450000, 'Ăn với bạn gái', TCB, 'Ăn với bạn gái', '20:30'));
    if (d % 6 === 0) rows.push(tx(pad(d), 80000, 'Xăng xe', CASH, 'Đổ xăng', '18:00'));
  }
  rows.push(tx(pad(9), 1500000, 'Phát sinh (quà, đám cưới…)', TK, 'Quà cưới Hùng', '10:00'),
    tx(pad(14), 65000, 'Mèo', VI, 'Cát mèo'), tx(pad(15), 410000, 'Mèo', VI, 'Pate + khám mèo'),
    tx(pad(18), 1240000, 'Mua online (Shopee/TikTok)', CC, 'Shopee 12.12 sớm', '23:10'),
    tx(pad(22), 300000, 'Bạn bè', TK, 'Nhậu cuối tuần', '22:00'), tx(pad(27), 300000, 'Bạn bè', CC, 'Phần của tôi', '21:00', { nhom_bill: 'b_demo0' }));
  return rows;
}

function debts() {
  const pm = addMonths(ym, -1);
  return [
    debt(ago(4), 'Minh', 300000, 'chia_bill', 'Lẩu Manwah', CC, 'b_demo1'),
    debt(ago(4), 'Tuấn', 300000, 'chia_bill', 'Lẩu Manwah', CC, 'b_demo1'),
    debt(`${pm}-27`, 'Minh', 300000, 'chia_bill', 'Nướng Gogi', CC, 'b_demo0'),
    debt(`${pm}-27`, 'Linh', 300000, 'chia_bill', 'Nướng Gogi', CC, 'b_demo0', ago(7)),
    debt(`${pm}-27`, 'Tuấn', 300000, 'chia_bill', 'Nướng Gogi', CC, 'b_demo0', `${pm}-29`),
    debt(ago(17), 'Hà', 500000, 'cho_vay', 'Mượn đóng học', TK),
  ];
}

function overspend() {
  return [tx(ago(3), 3800000, 'Phát sinh (quà, đám cưới…)', CC, 'Sửa xe máy', '11:20'),
    tx(ago(2), 4600000, 'Khác', CC, 'Vé máy bay Tết', '22:15'), tx(ago(1), 1500000, 'Phát sinh (quà, đám cưới…)', TK, 'Quà cưới Thảo', '09:30')]
    .filter((r) => monthOf(r.ngay) === ym);
}

const STATUS = {
  ok: { kind: 'ok', text: 'Đã đồng bộ', pending: 0 },
  offline: { kind: 'offline', text: 'Ngoại tuyến · 3 chờ đồng bộ', pending: 3 },
  error: { kind: 'error', text: 'Cần đăng nhập lại · 2 chờ đồng bộ', pending: 2 },
  syncing: { kind: 'syncing', text: 'Đang tải…', pending: 0 },
};

export function seed(params) {
  if (!window.__demo) throw new Error('Chế độ demo chưa thay localStorage, dừng để không ghi đè dữ liệu thật');
  const kind = params.get('demo') || 'default';
  setStatusOverride(STATUS[params.get('sync')] || STATUS[kind] || STATUS.ok);
  // Tài khoản mẫu không có token: app không gọi máy chủ trong bản thiết kế
  const role = params.has('admin') || params.get('screen') === 'admin-users' ? 'admin' : 'user';
  writeJSON('ct.session', { token: '', uid: '', email: 'minh.an@gmail.com', role, ten: 'Minh An', onboarded: kind !== 'onboarding', sheetUrl: '#' });
  if (kind === 'onboarding' || kind === 'syncing') return;
  writeJSON('ct.ui.onboarded', true);
  // &payday=10: ngày nhận lương 10, có nút Tháng | Kỳ lương; &cycle: mở sẵn cách xem theo kỳ lương
  const payday = params.get('payday') ? { ngay_luong: Number(params.get('payday')) } : {};
  const settings = { ...DEMO_SETTINGS, ...payday, danh_sach_nguon: `${TK}, ${CASH}, ${VI}` };
  const base = { settings: params.has('legacy') ? { ...DEMO_SETTINGS } : { ...settings, the_tin_dung: CREDIT, so_du: BALANCES }, budgets: DEMO_BUDGETS };
  if (kind === 'empty') { setData({ ...base, tx: lastMonth(), debts: [] }); return; }
  const extra = kind === 'over' ? overspend() : [];
  setData({ ...base, tx: [...lastMonth(), ...thisMonth(), ...extra], debts: debts() });
  if (params.has('cycle')) setCycleView(true);
}

const fire = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };

/** Giả lập bàn phím iOS (336px gồm thanh gợi ý) để xem sheet khi đang gõ. */
function fakeKeyboard() {
  const kb = document.createElement('div');
  kb.setAttribute('aria-hidden', 'true');
  kb.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:336px;z-index:80;display:grid;place-items:center;'
    + 'background:light-dark(#d3d6db,#2b2c2f);color:light-dark(#6b6f76,#8d9198);font:500 15px var(--font)';
  kb.textContent = 'Bàn phím iOS';
  document.body.append(kb);
  document.documentElement.style.setProperty('--kb', '336px');
  document.documentElement.classList.add('has-kb');
}

/** Mở đúng màn/trạng thái để chụp. */
export function show(params, api) {
  const screen = params.get('screen') || 'overview';
  const route = { debts: 'no', history: 'lich-su', edit: 'lich-su', settings: 'cai-dat' }[screen];
  if (route) location.hash = `#${route}`;
  if (screen === 'login') { api.openLogin(); return; }
  if (screen === 'login-expired') {
    api.openLogin({ reason: 'Phiên đăng nhập đã hết. Đăng nhập lại để tiếp tục đồng bộ, 2 khoản đang chờ sẽ được gửi.', dismissible: true });
    return;
  }
  if (screen === 'onboarding' || params.get('demo') === 'onboarding') {
    api.openOnboarding();
    // Đi tới bước cần xem: kiểu sống "đi làm", thu nhập 21tr, để dành 5tr, chọn sẵn tiền nhà
    const step = Number(params.get('step') || 0);
    if (step >= 1) $('[data-act=ob-life][data-id=single]').click();
    if (step >= 2) { fire($('#ob-inc'), '21'); fire($('#ob-save'), '5'); }
    for (let i = 2; i <= step; i++) {
      if (i === 5) $('#ob-fixed [data-fi]')?.click();
      $('[data-act=ob-next]').click();
    }
    return;
  }
  if (screen === 'entry') api.openAdd('chi');
  if (screen === 'entry-type') { api.openAdd('chi'); fire($('#q'), params.get('typed') || 'cafe 4'); }
  if (screen === 'entry-detail') {
    api.openAdd('chi', { detail: true });
    const sel = $('#d-nhom'); sel.value = 'Cà phê, nước uống'; sel.dispatchEvent(new Event('change'));
    fire($('#d-amt'), params.get('typed') || '35');
  }
  if (screen === 'bill') {
    api.openAdd('bill'); fire($('#b-amt'), '900');
    ['Minh', 'Tuấn'].forEach((name) => $(`[data-act=bill-person][data-name="${name}"]`)?.click()); // chip vẽ lại sau mỗi chạm
    $('#b-note').value = 'Lẩu Manwah';
  }
  if (screen === 'owe') { api.openAdd('owe'); $('[data-act=loan-person][data-name="Minh"]')?.click(); fire($('#o-amt'), '250'); }
  if (screen === 'loan') { api.openAdd('loan'); $('[data-act=loan-person][data-name="Hà"]')?.click(); fire($('#l-amt'), '500'); }
  if (screen === 'edit') setTimeout(() => $('#v-lich-su [data-act=edit-tx]')?.click(), 60);
  if (screen === 'report') { view.ym = addMonths(ym, -1); view.atNow = false; api.go('tong-quan'); api.openReport(view.ym); }
  if (screen === 'cards') api.openCards({ from: 'entry' });
  if (screen === 'accounts') runAct('open-accounts');
  if (screen === 'transfer') runAct('acct-xfer');
  if (screen === 'salary') runAct('salary-open');
  if (screen === 'cashflow') runAct('open-cashflow');
  if (screen === 'reconcile') { runAct('open-accounts'); $(`[data-act=acct-recon][data-src="${CASH}"]`)?.click(); fire($('#r-amt'), '1150000'); }
  if (screen === 'credit') api.openCreditSheet({ cardId: params.get('card') || '', pay: params.has('pay') });
  if (screen === 'credit-form') { api.openCreditSheet(); $('[data-act=cc-edit]')?.click(); }
  if (screen === 'credit-new') { api.openCreditSheet(); $('[data-act=cc-add]')?.click(); }
  if (screen === 'admin-users') {
    location.hash = '#cai-dat';
    const u = (email, ten, created, lastLogin, extra = {}) => ({ email, ten, role: 'user', status: 'active', onboarded: true, created, lastLogin, sheetUrl: 'https://docs.google.com/spreadsheets/d/demo/edit', ...extra });
    setTimeout(() => api.openAdminUsers({ max: 30, users: [
      u('minh.an@gmail.com', 'Minh An', '2026-12-01 08:00:00', addDays(T, -0) + ' 08:00:00', { role: 'admin' }),
      u('lan.tran@gmail.com', 'Lan', addDays(T, -6) + ' 20:11:00', addDays(T, -1) + ' 07:42:00'),
      u('hoang.sv@gmail.com', '', addDays(T, -2) + ' 09:30:00', addDays(T, -2) + ' 09:30:00', { onboarded: false }),
      u('spam123@mailinator.com', '', addDays(T, -1) + ' 03:14:00', '', { status: 'locked', onboarded: false }),
    ] }), 60);
    if (params.has('confirm')) setTimeout(() => $('[data-act=adm-ask][data-email="lan.tran@gmail.com"]')?.click(), 160);
    return;
  }
  if (screen === 'reminders') { location.hash = '#cai-dat'; setTimeout(() => $('[data-act=open-reminders]')?.click(), 60); }
  if (screen === 'card-edit') { api.openCards({ from: 'entry' }); $('[data-act=card-edit]').click(); }
  if (screen.startsWith('set-')) { location.hash = '#cai-dat'; setTimeout(() => api.openSettingsEditor(screen.slice(4)), 60); }
  if (params.has('kb')) fakeKeyboard();
  if (screen === 'toast') setTimeout(() => toast('Đã ghi <b>35K</b> · Cà phê', { undo: () => {}, ms: 60000 }), 300);
}
