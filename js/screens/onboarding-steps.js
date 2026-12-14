// HTML từng bước của màn thiết lập ban đầu (chỉ dựng chuỗi từ bản nháp, sự kiện nằm ở onboarding.js).
import { fmtVND, fmtShort } from '../core.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { amountFieldHTML } from '../ui/amount-field.js';
import { LIFESTYLES, CATALOG, SUGGESTED_SOURCES, lifestyleOf } from '../onboarding-presets.js';
import { finalBudgets, spendable } from '../onboarding-result.js';
import { dots } from './settings-sections.js';

export const STEP_COUNT = 6;
const LIFE_ICON = { student: 'ledger', single: 'wallet', family: 'people' };

function nameLifeHTML(d) {
  const cards = LIFESTYLES.map((l) => `<button class="ob-life" type="button" data-act="ob-life" data-id="${l.id}" aria-pressed="${d.lifestyle === l.id}">
      ${icon(LIFE_ICON[l.id])}<span><b>${esc(l.ten)}</b><small>${esc(l.mo_ta)}</small></span>${icon('chev-r')}</button>`).join('');
  return `<h1>Chào bạn, mình gọi bạn là gì?</h1>
    <label class="field"><span>Tên gọi (không bắt buộc)</span>
      <input id="ob-ten" autocomplete="given-name" maxlength="60" enterkeyhint="next" value="${esc(d.ten)}" placeholder="Ví dụ: Minh"></label>
    <p>Bạn đang sống thế nào? Chọn một kiểu để có sẵn nhóm chi tiêu hợp với bạn.</p>
    <div class="ob-lifes" role="group" aria-label="Kiểu sống">${cards}</div>`;
}

const incomeHTML = (d) => `<h1>Thu nhập và để dành mỗi tháng</h1><p>Gõ 21 là 21 triệu. Để dành được cất riêng từ đầu tháng.</p>
  ${amountFieldHTML({ id: 'ob-inc', value: d.thu_nhap, label: 'Thu nhập mỗi tháng', unit: 1e6 })}
  ${amountFieldHTML({ id: 'ob-save', value: d.tiet_kiem, label: 'Để dành mỗi tháng', unit: 1e6 })}
  <p class="onboard-calc" id="ob-calc" aria-live="polite"></p>`;

/** Dòng tính ở bước thu nhập (gọi lại mỗi lần gõ). */
export function incomeCalc(inc, save) {
  if (!inc) return 'Nhập thu nhập để tính số được tiêu mỗi ngày.';
  const left = inc - save;
  return left > 0
    ? `Còn được tiêu <b>${fmtVND(left)}</b> mỗi tháng, khoảng <b>${fmtShort(left / 30)}</b> mỗi ngày.`
    : 'Số để dành đang lớn hơn thu nhập.';
}

function catsHTML(d) {
  const amounts = new Map(finalBudgets(d).map((b) => [b.nhom, b.ngan_sach_thang]));
  const all = [...new Set([...d.locked, ...CATALOG.map((c) => c.nhom), ...d.cats])];
  const chips = all.map((n) => {
    const on = d.cats.includes(n);
    const fixed = n === 'Khác' || d.locked.includes(n);
    return `<button class="chip ob-cat" type="button" data-act="ob-cat" data-n="${esc(n)}" aria-pressed="${on}" ${fixed ? 'aria-disabled="true"' : ''}>
      <span>${esc(n)}</span>${on ? `<small>${fmtShort(amounts.get(n) || 0)}</small>` : ''}</button>`;
  }).join('');
  const toggle = d.fresh ? '' : `<label class="ob-switch"><input type="checkbox" id="ob-resplit" ${d.resplit ? 'checked' : ''}>
      <span>Chia lại ngân sách theo thu nhập (đang giữ ngân sách cũ)</span></label>`;
  return `<h1>Bạn hay chi vào đâu?</h1><p>Chạm để bỏ hoặc thêm nhóm. Ngân sách được chia sẵn, sửa sau trong Cài đặt.</p>
    <div class="ob-chips" role="group" aria-label="Nhóm chi tiêu">${chips}</div>
    <div class="ob-add"><label class="sr-only" for="ob-new-cat">Tên nhóm mới</label>
      <input class="input" id="ob-new-cat" maxlength="40" placeholder="Nhóm khác, ví dụ Cây cảnh" enterkeyhint="done">
      <button class="btn btn--sm" type="button" data-act="ob-cat-add">${icon('plus')}Thêm</button></div>
    ${toggle}
    <p class="onboard-calc" aria-live="polite">${d.cats.length} nhóm · chia <b>${fmtVND(budgetTotal(d))}</b> mỗi tháng${d.locked.length ? '. Nhóm đang dùng được giữ nguyên.' : ''}</p>`;
}

const budgetTotal = (d) => finalBudgets(d).reduce((a, b) => a + b.ngan_sach_thang, 0);

function sourcesHTML(d) {
  const all = [...new Set([...SUGGESTED_SOURCES, ...d.allSources])];
  const chips = all.map((s) => `<button class="chip" type="button" data-act="ob-src" data-n="${esc(s)}" aria-pressed="${d.src.sources.includes(s)}">${esc(s)}</button>`).join('');
  const rows = d.src.sources.map((s) => `<label class="ob-bal"><span>${esc(s)}</span>
      <input class="input" inputmode="numeric" autocomplete="off" data-bal="${esc(s)}" value="${dots(d.src.bal[s] || 0)}" placeholder="Số dư" aria-label="Số dư hiện tại của ${esc(s)}"></label>`).join('');
  return `<h1>Bạn trả tiền bằng gì?</h1><p>Thẻ tín dụng thêm sau trong Cài đặt.</p>
    <div class="ob-chips" role="group" aria-label="Nguồn tiền">${chips}</div>
    <div class="ob-add"><label class="sr-only" for="ob-new-src">Tên tài khoản mới</label>
      <input class="input" id="ob-new-src" maxlength="40" placeholder="Tài khoản khác, ví dụ VCB" enterkeyhint="done">
      <button class="btn btn--sm" type="button" data-act="ob-src-add">${icon('plus')}Thêm</button></div>
    ${rows ? `<p class="eyebrow">Số dư hiện có (không bắt buộc, gõ đủ số đồng)</p><div class="group-box">${rows}</div>` : ''}`;
}

function fixedHTML(d) {
  const rows = d.fixed.map((f, i) => `<div class="ob-fixed-row">
      <label><input type="checkbox" data-fi="${i}" ${f.on ? 'checked' : ''}><span>${esc(f.ten)}</span></label>
      <input class="input" inputmode="numeric" autocomplete="off" data-fa="${i}" value="${dots(f.so_tien)}" aria-label="Số tiền ${esc(f.ten)}" ${f.on ? '' : 'disabled'}></div>`).join('');
  return `<h1>Khoản nào tháng nào cũng phải trả?</h1><p>Đầu tháng thêm tất cả bằng một nút. Sửa số tiền cho đúng của bạn.</p>
    <div class="fixed-pick" id="ob-fixed">${rows}</div><p class="onboard-calc" id="ob-calc" aria-live="polite">${fixedCalc(d)}</p>`;
}

export function fixedCalc(d) {
  const on = d.fixed.filter((f) => f.on && f.so_tien > 0);
  return `${on.length} khoản · <b>${fmtVND(on.reduce((a, f) => a + f.so_tien, 0))}</b> mỗi tháng`;
}

function summaryHTML(d) {
  const left = spendable(d);
  const buds = finalBudgets(d).filter((b) => b.ngan_sach_thang > 0)
    .map((b) => `<div class="set-row"><span>${esc(b.nhom)}</span><span class="money">${fmtShort(b.ngan_sach_thang)}</span></div>`).join('');
  const life = lifestyleOf(d.lifestyle);
  return `<h1>${d.ten ? `Xong rồi, ${esc(d.ten)}!` : 'Xong rồi!'}</h1>
    <p>${life ? `${esc(life.ten)} · ` : ''}được tiêu <b>${fmtVND(left)}</b> mỗi tháng, khoảng <b>${fmtShort(left / 30)}</b> mỗi ngày.</p>
    ${buds ? `<div class="group-box">${buds}</div>` : ''}
    <p class="onboard-calc">${d.src.sources.length} nguồn tiền · ${fixedCalc(d)}. Mọi thứ sửa lại được trong Cài đặt.</p>`;
}

export const stepHTML = (step, d) => [nameLifeHTML, incomeHTML, catsHTML, sourcesHTML, fixedHTML, summaryHTML][step](d);
