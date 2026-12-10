// Cài đặt → Tài khoản & số dư: danh sách nguồn không phải thẻ tín dụng, mỗi nguồn kèm số dư hiện tại (tuỳ chọn).
// Số dư chỉ ghi lại khi người dùng sửa ô đó (kèm thời điểm), để các khoản chi ghi sau đó tự trừ đúng.
import {
  state, accounts, balances, creditCards, cardNames, parseBalances, serializeBalances, legacyCardsPatch, nowStamp,
} from '../core.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { dots } from './settings-sections.js';

export function sourcesDraft() {
  return {
    sources: accounts(),
    bal: Object.fromEntries(balances().map((b) => [b.nguon, Math.max(0, b.current)])),
    balTouched: new Set(),
  };
}

export function sourcesBody(d) {
  const rows = d.sources.map((s, i) => `<div class="set-row"><span>${esc(s)}</span>
      <input class="input" id="s-bal-${i}" inputmode="numeric" autocomplete="off" data-bal="${esc(s)}" value="${dots(d.bal[s] || 0)}"
        placeholder="Số dư" aria-label="Số dư hiện tại của ${esc(s)}">
      ${d.sources.length > 1 ? `<button class="icon-btn" type="button" data-act="set-src-del" data-i="${i}" aria-label="Bỏ nguồn ${esc(s)}">${icon('close')}</button>` : ''}</div>`).join('');
  return `<div class="group-box">${rows}
      <div class="set-row"><label class="sr-only" for="s-new-src">Tên tài khoản mới</label>
        <input class="input input--wide" id="s-new-src" placeholder="Tài khoản mới, ví dụ VCB" enterkeyhint="done">
        <button class="btn btn--sm" type="button" data-act="set-src-add">Thêm</button></div>
    </div>
    <p class="group-note">Số dư dùng để tính tiền khả dụng. Khoản chi ghi sau lúc nhập tự trừ; có tiền vào thì nhập lại.</p>`;
}

/** Tên mới trùng tài khoản khác, tên thẻ tín dụng hoặc tên cũ của thẻ (khoản ghi bằng tên đó đang thuộc thẻ). */
export const sourceTaken = (d, name) => [...d.sources, ...creditCards().flatMap(cardNames)]
  .some((s) => s.toLowerCase() === name.toLowerCase());

/** Chỉ gửi khoá thật sự đổi: danh sách tài khoản, số dư (ô đã sửa), và chuyển thẻ kiểu cũ nếu còn. */
export function sourcesPatch(d) {
  const patch = {};
  if (d.sources.join('|') !== accounts().join('|')) {
    // Danh sách mới chỉ còn tài khoản: thẻ kiểu cũ ("Thẻ tín dụng") phải được ghi sang danh sách thẻ trước
    Object.assign(patch, legacyCardsPatch(), { danh_sach_nguon: d.sources.join(', ') });
  }
  const old = parseBalances(state.settings.so_du);
  const stamp = nowStamp();
  const next = d.sources.map((nguon) => {
    if (!d.balTouched.has(nguon)) return old.find((b) => b.nguon === nguon);
    const v = d.bal[nguon] || 0;
    return v > 0 ? { nguon, so_du: v, luc: stamp } : null;
  }).filter(Boolean);
  const text = serializeBalances(next);
  if (text !== serializeBalances(old)) patch.so_du = text;
  return patch;
}
