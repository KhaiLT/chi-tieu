export const FILTER_KEYS = ['nhom', 'nguon', 'ngay'];

export const emptyFilters = () => ({ nhom: '', nguon: '', ngay: '' });

export const hasFilters = (f) => FILTER_KEYS.some((k) => f[k]);

export const applyFilters = (rows, f) => rows.filter((r) => FILTER_KEYS.every((k) => !f[k] || r[k] === f[k]));

function countBy(rows, key) {
  const m = new Map();
  rows.forEach((r) => { if (r[key]) m.set(r[key], (m.get(r[key]) || 0) + 1); });
  return m;
}

/** Lựa chọn của mỗi bộ lọc: chỉ giá trị có trong kỳ, kèm số khoản; ngày mới nhất trước, còn lại nhiều khoản trước. */
export function filterOptions(rows) {
  const ranked = (key) => [...countBy(rows, key)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'))
    .map(([value, count]) => ({ value, count }));
  const days = [...countBy(rows, 'ngay')].sort((a, b) => b[0].localeCompare(a[0])).map(([value, count]) => ({ value, count }));
  return { nhom: ranked('nhom'), nguon: ranked('nguon'), ngay: days };
}
