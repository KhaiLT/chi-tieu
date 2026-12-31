import { fmtDayHeader } from '../core.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';

const CHIPS = [
  { key: 'nhom', k: 'Danh mục', name: 'Lọc theo danh mục' },
  { key: 'nguon', k: 'Nguồn tiền', name: 'Lọc theo nguồn tiền' },
  { key: 'ngay', k: 'Ngày', name: 'Lọc theo ngày' },
];

const labelOf = (key, v) => (key === 'ngay' ? fmtDayHeader(v) : v);
const optionHTML = (key, value, count, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(labelOf(key, value))} · ${count}</option>`;

const chipLabelHTML = (key, k, value) => (value
  ? `<span class="chip-k">${k}</span><span class="chip-v">${esc(labelOf(key, value))}</span>`
  : `<span class="chip-v">${k}</span>`);

function chipHTML({ key, k, name }, list, value, all) {
  const missing = value && !list.some((o) => o.value === value) ? optionHTML(key, value, 0, true) : '';
  return `<label class="chip${value ? ' is-on' : ''}"><span class="chip-label">${chipLabelHTML(key, k, value)}</span>${icon('chev-d')}
    <select id="hf-${key}" data-filter="${key}" aria-label="${name}"><option value=""${value ? '' : ' selected'}>${all}</option>${missing}
      ${list.map((o) => optionHTML(key, o.value, o.count, o.value === value)).join('')}</select></label>`;
}

export function showChosenFilter(select) {
  const { key, k } = CHIPS.find((c) => c.key === select.dataset.filter);
  const chip = select.closest('.chip');
  chip.classList.toggle('is-on', Boolean(select.value));
  chip.querySelector('.chip-label').innerHTML = chipLabelHTML(key, k, select.value);
}

/** @param {{nhom:object[], nguon:object[], ngay:object[]}} opts @param {string} wholePeriod "Cả tháng" / "Cả kỳ" */
export function filtersHTML(opts, f, wholePeriod) {
  const all = { nhom: 'Tất cả', nguon: 'Tất cả', ngay: wholePeriod };
  return CHIPS.map((c) => chipHTML(c, opts[c.key], f[c.key], all[c.key])).join('');
}
