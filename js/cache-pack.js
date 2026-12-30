// Bản sao dữ liệu dạng gọn trong localStorage: mỗi danh sách là tên cột một lần + mảng giá trị từng dòng.
// Nhỏ hơn khoảng 40% so với lưu nguyên từng đối tượng (tên khoá lặp lại ở mỗi dòng).

export const PACKED = 2;

/** [{a:1,b:2},{a:3}] → { cols:['a','b'], rows:[[1,2],[3,null]] } (null = dòng đó không có khoá này). */
export function packRows(list = []) {
  const cols = [];
  const seen = new Set();
  list.forEach((r) => Object.keys(r).forEach((k) => { if (!seen.has(k)) { seen.add(k); cols.push(k); } }));
  return { cols, rows: list.map((r) => cols.map((k) => (k in r ? r[k] : null))) };
}

export function unpackRows(packed) {
  if (Array.isArray(packed)) return packed; // bản sao kiểu cũ: mảng đối tượng
  const { cols = [], rows = [] } = packed || {};
  return rows.map((vals) => {
    const r = {};
    cols.forEach((k, i) => { if (vals[i] !== null && vals[i] !== undefined) r[k] = vals[i]; });
    return r;
  });
}

const LISTS = ['tx', 'debts', 'payments', 'transfers'];

export function packCache(data) {
  const out = { f: PACKED, settings: data.settings, budgets: data.budgets, fetchedAt: data.fetchedAt };
  LISTS.forEach((k) => { out[k] = packRows(data[k]); });
  return out;
}

/** Đọc được cả bản sao kiểu cũ (trước khi có dạng gọn). */
export function unpackCache(c) {
  if (!c) return null;
  const out = { ...c };
  LISTS.forEach((k) => { out[k] = unpackRows(c[k]); });
  delete out.f;
  return out;
}
