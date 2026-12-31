// Bảng token (đọc giá trị thật từ CSS ở cả 2 chế độ) và thư viện component (vẽ bằng chính hàm render của app).
import { icon } from '../js/ui/icons.js';
import { readout } from '../js/ui/dom.js';
import { suggestHTML, amountFieldHTML, bindAmountField } from '../js/ui/amount-field.js';
import { selectChip, dateChip } from '../js/ui/parts.js';
import { budRow } from '../js/screens/overview-sections.js';
import { rowHTML } from '../js/screens/history.js';
import { cardHTML } from '../js/screens/debts.js';
import { todayISO, addDays } from '../js/core.js';
import { todayHero, periodCardHTML } from '../js/screens/overview-today.js';

const COLORS = [
  ['--bg', 'Nền xám sáng'], ['--surface', 'Bề mặt thẻ'], ['--surface-2', 'Bề mặt chìm'], ['--raised', 'Sheet'],
  ['--line', 'Đường kẻ'], ['--line-strong', 'Viền nút'], ['--ink', 'Chữ chính'], ['--ink-2', 'Chữ phụ'], ['--muted', 'Chữ mờ'],
  ['--accent', 'Cam: hành động, kim'], ['--accent-text', 'Cam dạng chữ'], ['--danger', 'Đỏ: chỉ khi vượt'], ['--ok', 'Xanh: đã trả'],
];

const hex = (rgb) => `#${(rgb.match(/\d+/g) || []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;

function colorTokens() {
  const probe = (scheme, v) => {
    const el = document.createElement('div');
    el.style.cssText = `color-scheme:${scheme};background:var(${v});position:absolute;visibility:hidden`;
    document.body.append(el);
    const c = getComputedStyle(el).backgroundColor; el.remove(); return hex(c);
  };
  return COLORS.map(([v, label]) => `<div class="tok">
    <div class="tok-sw" style="color-scheme:light;background:var(${v})"></div><div class="tok-sw" style="color-scheme:dark;background:var(${v})"></div>
    <div class="tok-info"><b>${v}</b><span>${probe('light', v)} · ${probe('dark', v)}</span></div>
    <div class="tok-info" style="border-top:0;padding-top:0"><span>${label}</span></div></div>`).join('');
}

const TYPE = [
  ['--fs-hero', '44–60px / 600', 'Con số chính "Còn được tiêu"', '<span style="font-size:44px;font-weight:600;letter-spacing:-.045em">8.942<span class="ro-tail">.000đ</span></span>'],
  ['--fs-display', '40px / 600', 'Số lớn ở Nợ, Báo cáo, ô số tiền', '<span style="font-size:32px;font-weight:600;letter-spacing:-.035em">1.400.000đ</span>'],
  ['--fs-title', '22px / 650', 'Tiêu đề màn hình', '<span style="font-size:22px;font-weight:650">Ai đang nợ</span>'],
  ['--fs-head', '17px / 600', 'Tiêu đề khối', '<span style="font-size:17px;font-weight:600">Ngân sách nhóm</span>'],
  ['--fs-body', '16–17px / 400', 'Nội dung, ô nhập (≥ 16px)', '<span>Cơm trưa · Tài khoản chính</span>'],
  ['--fs-small', '13px / 500', 'Nhỏ nhất: nhãn, chú thích', '<span class="small muted">lâu nhất 12 ngày</span>'],
  ['--mono', '13px Geist Mono', 'Giờ ghi, ngày, mã', '<span class="mono">12:20 · 27/11</span>'],
];
const ROWS = (list) => list.map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<td><code>${c}</code></td>` : `<td>${c}</td>`)).join('')}</tr>`).join('');

function otherTokens() {
  return `<div style="margin-top:32px"><h3>Chữ · Geist</h3><table class="tok-table"><tr><th>Token</th><th>Cỡ</th><th>Dùng cho</th><th>Mẫu</th></tr>${ROWS(TYPE)}</table></div>
    <div class="tok-cols">
    <div><h3>Khoảng cách · lưới 4</h3><table class="tok-table"><tr><th>Token</th><th>Giá trị</th><th>Dùng cho</th></tr>${ROWS([
      ['--s1 / --s2', '4 / 8px', 'Khe trong chip, giữa icon và chữ'], ['--s3', '12px', 'Khe giữa các khối trong sheet'],
      ['--s4 / --gutter', '16px', 'Lề màn hình, đệm thẻ'], ['--s6', '24px', 'Giữa các khối nội dung'], ['--s8', '32px', 'Khoảng thở quanh thanh đo'],
      ['--tap', '44px', 'Vùng chạm nhỏ nhất (Apple HIG)'], ['--tabbar-h', '64px + safe-area', 'Thanh tab'],
    ])}</table></div>
    <div><h3>Bo góc</h3><table class="tok-table"><tr><th>Token</th><th>Giá trị</th><th>Dùng cho</th></tr>${ROWS([
      ['--r-xs', '6px', 'Focus ring'], ['--r-sm', '10px', 'Nút, ô nhập, gợi ý'], ['--r-md', '14px', 'Thẻ, nút 1 chạm, toast'],
      ['--r-lg', '20px', 'Thẻ người nợ'], ['--r-sheet', '26px', 'Góc trên bottom sheet'], ['tab-add', '22px', 'Nút + (squircle)'],
    ])}</table></div>
    <div><h3>Đổ bóng</h3><table class="tok-table"><tr><th>Token</th><th>Dùng cho</th></tr>${ROWS([
      ['--bevel', 'Viền sáng 1px phía trên: cảm giác kim loại phay'], ['--sh-1', 'Phân đoạn đang chọn'],
      ['--sh-float', 'Nút +, toast'], ['--sh-sheet', 'Bottom sheet, thanh Lưu'],
    ])}</table></div>
    <div><h3>Chuyển động</h3><table class="tok-table"><tr><th>Token</th><th>Giá trị</th><th>Dùng cho</th></tr>${ROWS([
      ['--dur-press', '120ms', 'Nút co lại khi chạm (scale .94–.96)'], ['--dur-state', '200ms', 'Đổi trạng thái, toast'],
      ['--dur-sheet', '340ms', 'Sheet trượt lên / xuống'], ['--dur-count', '650ms', 'Đếm số "Còn được tiêu", thanh đo'],
      ['--ease-out', 'cubic-bezier(.2,.8,.2,1)', 'Mặc định'], ['--ease-spring', 'cubic-bezier(.34,1.36,.64,1)', 'Toast, công tắc'],
      ['reduced-motion', '1ms', 'Tắt mọi hiệu ứng khi bật Giảm chuyển động'],
    ])}</table></div></div>`;
}

const T = todayISO();
const card = (title, cls, stage, note) => `<article class="spec-card"><header><h3>${title}</h3><code>${cls}</code></header>
  <div class="spec-stage">${stage}</div><footer>${note}</footer></article>`;

function library() {
  const tx = { id: 'x1', ngay: T, so_tien: 45000, nhom: 'Cà phê, nước uống', nguon: 'Ví điện tử', ghi_chu: 'Cà phê', tao_luc: `${T} 08:52:00` };
  const debtor = { nguoi: 'Minh', total: 600000, items: [
    { id: 'd1', ngay: addDays(T, -12), so_tien: 300000, loai: 'chia_bill', ghi_chu: 'Nướng Gogi', age: 12 },
    { id: 'd2', ngay: addDays(T, -4), so_tien: 300000, loai: 'chia_bill', ghi_chu: 'Lẩu Manwah', age: 4 }] };
  const period = { phase: 'current', used: 7100000, allowed: 16000000, unpaidMonth: 0, txs: [], remaining: 8900000, dayNum: 9, dim: 31, daysLeft: 23 };
  const heroHTML = (h) => `<section class="hero"><p class="eyebrow">${h.label}</p><p class="hero-num${h.over ? ' is-over' : ''}" style="font-size:44px">${readout(h.value)}</p><p class="hero-sub">${h.sub}</p></section>`;
  const day = (spent) => ({ daysLeft: 23, base: 358000, spentToday: spent, leftToday: 358000 - spent, tomorrow: (8234000 - spent) / 22, carry: (8234000 - spent) / 22 - 358000 });
  return [
    card('Nút 1 chạm', '.qbtn', `<div class="qgrid" style="grid-template-columns:repeat(2,1fr)"><button class="qbtn"><span class="qbtn-name">Cà phê</span><span class="qbtn-amt money">35K</span></button>
      <button class="qbtn is-saved"><span class="qbtn-name">Cơm trưa</span><span class="qbtn-amt money">90K</span></button></div>`,
    'Bên phải: trạng thái vừa chạm (đổi màu mực 140ms rồi lưu). Cao ≥ 62px, 4 cột vừa ngón cái.'),
    card('Nút', '.btn', `<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="btn btn--primary">Ghi 35K</button><button class="btn btn--ink">Ghi</button>
      <button class="btn">${icon('chat')}Nhắc nợ</button><button class="btn btn--ok">${icon('check')}Đã trả hết</button><button class="btn btn--danger">${icon('trash')}Xoá</button></div>`,
    'Cam chỉ cho hành động chính duy nhất trên màn. Mọi nút cao ≥ 44px, co 0.96 khi chạm.'),
    card('Chip', '.chip', `<div class="chip-row" style="flex-wrap:wrap">${selectChip({ id: 'c1', name: 'Nhóm', value: '', list: ['Ăn trưa'], placeholder: 'Nhóm: tự nhận', ic: 'tag' })}
      ${selectChip({ id: 'c2', name: 'Nguồn', value: 'Thẻ tín dụng', list: ['Thẻ tín dụng'], set: true, ic: 'wallet' })}${dateChip({ id: 'c3', value: T })}
      <button class="chip" aria-pressed="true">${icon('check')}Minh</button><button class="chip" aria-pressed="false">Tuấn</button></div>`,
    'Chip phủ &lt;select&gt; trong suốt: chạm mở bánh xe chọn gốc của iOS. Nền mực = người dùng đã tự chọn.'),
    card('Gợi ý số tiền', '.suggest', `<div class="suggest">${suggestHTML([{ value: 4000, primary: true }, { value: 45000, learned: true }, { value: 40000 }, { value: 400000 }])}</div>
      <div class="suggest">${suggestHTML([{ value: 1500 , primary: true }, { value: 1500000 }, { value: 15000 }])}</div>`,
    'Đậm = số sẽ lưu. Chấm = số hay dùng của nhóm. Gõ "1,5" → đưa 1,5tr lên ngay sau.'),
    card('Ô số tiền', '.amt', amountFieldHTML({ id: 'lib-amt', value: 35000 }), 'Gõ theo nghìn; đuôi ".000đ" mờ bám sát số. Chỉ hiện dòng quy đổi khi gõ số lẻ.'),
    card('Số hôm nay', '.hero', `${heroHTML(todayHero(day(135000)))}${heroHTML(todayHero(day(420000)))}`,
      'Mức hôm nay = còn lại đầu ngày ÷ số ngày còn lại, chốt suốt ngày. Vượt mức thì số chuyển đỏ; dư hay vượt đều chia lại cho các ngày sau.'),
    card('Quản lý thẻ ghi nhanh', '.cards', `<ul class="cards">
      <li class="card-row"><button class="card-main"><span class="card-txt"><span class="card-name">Cà phê</span><span class="card-sub">Cà phê, nước uống · Ví điện tử</span></span><b class="money">35K</b></button>
        <button class="icon-btn" aria-label="Xoá thẻ Cà phê">${icon('trash')}</button></li>
      <li class="card-undo"><span>Đã xoá <b>Cơm trưa</b></span><button class="btn btn--sm">Hoàn tác</button></li>
      <li class="card-row"><button class="card-main"><span class="card-txt"><span class="card-name">Cầu lông</span></span><b class="money">100K</b></button>
        <button class="icon-btn" aria-label="Xoá thẻ Cầu lông">${icon('trash')}</button></li></ul>`,
    'Chạm dòng = sửa, thùng rác = xoá. Hoàn tác hiện ngay tại chỗ (toast sẽ đè nút đáy sheet). Tối đa 8 thẻ = 2 hàng lưới.'),
    card('Dòng cài đặt', '.set-link', `<div class="group-box">
      <button class="set-link">${icon('tally')}<span class="set-link-k">Thẻ ghi nhanh</span><span class="set-link-v">8 thẻ</span>${icon('chev-r', 'set-chev')}</button>
      <button class="set-link">${icon('tag')}<span class="set-link-k">Ngân sách nhóm</span><span class="set-link-v"><span class="is-over">vượt 1,2tr</span></span>${icon('chev-r', 'set-chev')}</button></div>`,
    'Một dòng = một giá trị tóm tắt. Chạm mở sheet sửa riêng phần đó, có nút Lưu và Hoàn tác.'),
    card('Cả tháng còn', '.period-card', periodCardHTML(period),
      'Vạch cam = kế hoạch đến hôm nay (khoản cố định tính trọn từ ngày 1); vượt thì cả thanh chuyển đỏ.'),
    card('Thẻ nhóm', '.bud', `<ul class="buds">${budRow({ nhom: 'Mua online', spent: 1049000, budget: 1000000, left: -49000, level: 'over' }, 0.29)}
      ${budRow({ nhom: 'Cà phê, nước uống', spent: 415000, budget: 460000, left: 45000, level: 'warn' }, 0.29)}
      ${budRow({ nhom: 'Ăn trưa', spent: 540000, budget: 1890000, left: 1350000, level: 'ok' }, 0.29)}</ul>`,
    'Còn: mực đặc · Sắp hết (> 85%): vạch chéo · Vượt: đỏ + chữ "vượt". Một dòng chữ, chi tiết số để VoiceOver đọc.'),
    card('Dòng giao dịch', '.tx', `<ul class="rows">${rowHTML(tx)}</ul>`, 'Cột giờ ghi kiểu nhật ký. Vuốt trái = xoá, chạm = sửa.'),
    card('Thẻ người nợ', '.debtor', `<ul class="debtors" style="margin:0">${cardHTML(debtor)}</ul>`, 'Vuốt phải = đã trả hết. Mỗi khoản có nút ✓ riêng 44px.'),
    card('Bottom sheet', '.sheet', `<section class="sheet is-open" style="border-radius:26px;box-shadow:var(--sh-sheet)"><div class="sheet-grip"></div>
      <div class="sheet-body"><div class="sheet-head"><div class="seg"><button aria-selected="true">Chi tiêu</button><button aria-selected="false">Chia bill</button><button aria-selected="false">Cho vay</button></div>
      <button class="icon-btn" aria-label="Đóng">${icon('close')}</button></div></div></section>`,
    'Thanh kéo 38×5px: kéo xuống > 90px hoặc vuốt nhanh để đóng. Tự đẩy lên trên bàn phím.'),
    card('Toast', '.toast', `<div class="toast is-on"><span class="toast-msg">Đã ghi <b>35K</b> · Cà phê</span><button class="toast-undo">Hoàn tác</button></div>`,
      'Nằm ngay trên thanh tab, 5 giây. Mọi thao tác ghi / xoá / trả nợ đều hoàn tác được.'),
    card('Thanh tab', '.tabbar', `<nav class="tabbar" style="border-radius:16px">
      <a class="tab" aria-current="page">${icon('gauge')}<span>Tổng quan</span></a><a class="tab">${icon('people')}<span>Nợ</span><b class="tab-badge">3</b></a>
      <button class="tab-add" aria-label="Ghi khoản chi">${icon('plus')}</button><a class="tab">${icon('ledger')}<span>Lịch sử</span></a><a class="tab">${icon('sliders')}<span>Cài đặt</span></a></nav>`,
    'Nút + 64px ở chính giữa, nhô lên 14px: đúng chỗ ngón cái nghỉ khi cầm 1 tay.'),
  ].join('');
}

export function renderLibrary(tokRoot, libRoot) {
  tokRoot.innerHTML = `<div class="tok-grid">${colorTokens()}</div>${otherTokens()}`;
  libRoot.innerHTML = library();
  bindAmountField('lib-amt');
}
