// Cài đặt → Tài khoản & số dư: danh sách nguồn không phải thẻ tín dụng, mỗi nguồn kèm số dư hiện tại (tuỳ chọn).
// Số dư chỉ ghi lại khi người dùng sửa ô đó (kèm thời điểm), để các khoản chi ghi sau đó tự trừ đúng.
import {
  state, accounts, balances, creditCards, cardNames, parseBalances, serializeBalances, legacyCardsPatch, nowStamp,
} from '../core.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { helpBtn, helpText } from '../ui/help-tip.js';
import { moneyInput } from './settings-sections.js';

export function sourcesDraft() {
  return {
    sources: accounts(),
    openedSources: accounts(),
    bal: Object.fromEntries(balances().map((b) => [b.nguon, Math.max(0, b.current)])),
    balTouched: new Set(),
  };
}

export function sourcesBody(d) {
  const rows = d.sources.map((s, i) => `<div class="set-row"><span>${esc(s)}</span>
      ${moneyInput(`s-bal-${i}`, d.bal[s] || 0, `data-bal="${esc(s)}" aria-label="Số dư hiện tại của ${esc(s)}"`, 'Số dư')}
      ${d.sources.length > 1 ? `<button class="icon-btn" type="button" data-act="set-src-del" data-i="${i}" aria-label="Bỏ nguồn ${esc(s)}">${icon('close')}</button>` : ''}</div>`).join('');
  return `<div class="lbl"><span class="eyebrow">Số dư hiện tại</span>${helpBtn('s-bal-help', 'Số dư hiện tại')}</div>
    ${helpText('s-bal-help', 'Dùng để tính tiền khả dụng. App tự trừ khi bạn ghi chi; có tiền vào thì nhập lại số mới.')}
    <div class="group-box">${rows}
      <div class="set-row"><label class="sr-only" for="s-new-src">Tên tài khoản mới</label>
        <input class="input input--wide" id="s-new-src" placeholder="Tài khoản mới, ví dụ VCB" enterkeyhint="done">
        <button class="btn btn--sm" type="button" data-act="set-src-add">Thêm</button></div>
    </div>`;
}

/** Tên mới trùng tài khoản khác, tên thẻ tín dụng hoặc tên cũ của thẻ (khoản ghi bằng tên đó đang thuộc thẻ). */
export const sourceTaken = (d, name) => [...d.sources, ...creditCards().flatMap(cardNames)]
  .some((s) => s.toLowerCase() === name.toLowerCase());

function mergedSources(d) {
  const now = accounts();
  const addedHere = d.sources.filter((s) => !d.openedSources.includes(s) && !now.includes(s));
  return [...now.filter((s) => d.sources.includes(s) || !d.openedSources.includes(s)), ...addedHere];
}

/** Chỉ gửi khoá thật sự đổi: danh sách tài khoản, số dư (ô đã sửa), và chuyển thẻ kiểu cũ nếu còn. */
export function sourcesPatch(d) {
  const patch = {};
  const sources = mergedSources(d);
  if (sources.join('|') !== accounts().join('|')) {
    // Danh sách mới chỉ còn tài khoản: thẻ kiểu cũ ("Thẻ tín dụng") phải được ghi sang danh sách thẻ trước
    Object.assign(patch, legacyCardsPatch(), { danh_sach_nguon: sources.join(', ') });
  }
  const old = parseBalances(state.settings.so_du);
  const stamp = nowStamp();
  const next = sources.map((nguon) => {
    if (!d.balTouched.has(nguon)) return old.find((b) => b.nguon === nguon);
    const v = d.bal[nguon] || 0;
    return v > 0 ? { nguon, so_du: v, luc: stamp } : null;
  }).filter(Boolean);
  const text = serializeBalances(next);
  if (text !== serializeBalances(old)) patch.so_du = text;
  return patch;
}
