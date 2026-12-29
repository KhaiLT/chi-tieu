// Thao tác nghiệp vụ. Mỗi hàm ghi qua hàng đợi và trả về hàm hoàn tác.
import { state, fixedForView } from './store.js';
import { enqueue } from './sync.js';
import { uid, todayISO } from './format.js';
import { nowStamp } from './calc-habits.js';
import { estimateNote } from './calc-month.js';
import { splitBill } from './calc-debt.js';

const upsert = (sheet, row) => ({ op: 'upsert', sheet, row: { ...row } });
const del = (sheet, id) => ({ op: 'delete', sheet, id });
const findTx = (id) => state.tx.find((r) => r.id === id);
const findDebt = (id) => state.debts.find((r) => r.id === id);

function txRow(p) {
  return {
    id: uid('t'), ngay: p.ngay || todayISO(), so_tien: Math.round(p.so_tien),
    nhom: p.nhom, nguon: p.nguon, ghi_chu: (p.ghi_chu || '').trim(),
    co_dinh: Boolean(p.co_dinh), nhom_bill: p.nhom_bill || '', tao_luc: nowStamp(),
  };
}

export function addTx(p) {
  const row = txRow(p);
  enqueue([upsert('tx', row)]);
  return () => enqueue([del('tx', row.id)]);
}

export function updateTx(id, patch) {
  const old = findTx(id);
  if (!old) return null;
  enqueue([upsert('tx', { ...old, ...patch })]);
  return () => enqueue([upsert('tx', old)]);
}

export function deleteTx(id) {
  const old = findTx(id);
  if (!old) return null;
  enqueue([del('tx', id)]);
  return () => enqueue([upsert('tx', old)]);
}

/**
 * Thêm các khoản cố định còn thiếu của tháng `ym`, không thêm trùng. Ghi vào ngày nhận lương (ngày 1 nếu chưa đặt):
 * ngày đó thuộc cả tháng ym lẫn kỳ lương ym, nên đúng với cả hai cách xem.
 */
export function addFixedForMonth(ym) {
  const missing = fixedForView(ym).filter((f) => !f.added);
  const rows = missing.map((f) => txRow({
    ngay: f.ngay, so_tien: f.so_tien, nhom: f.nhom, nguon: f.nguon, ghi_chu: f.bien_dong ? estimateNote(f.ten) : f.ten, co_dinh: true,
  }));
  if (!rows.length) return { count: 0, total: 0, undo: null };
  enqueue(rows.map((r) => upsert('tx', r)));
  return {
    count: rows.length,
    total: rows.reduce((s, r) => s + r.so_tien, 0),
    undo: () => enqueue(rows.map((r) => del('tx', r.id))),
  };
}

function debtRow(p) {
  return {
    id: uid('n'), nhom_bill: p.nhom_bill || '', nguoi: p.nguoi, so_tien: Math.round(p.so_tien),
    ghi_chu: (p.ghi_chu || '').trim(), ngay: p.ngay || todayISO(), loai: p.loai,
    nguon: p.nguon, da_tra: false, ngay_tra: '', tao_luc: nowStamp(),
  };
}

/** Chia bill: phần của tôi vào GiaoDich, phần mỗi người vào CongNo. */
export function addBill({ total, names, includeMe, nhom, nguon, ghi_chu, ngay }) {
  const split = splitBill(total, names.length, includeMe);
  if (!split) return null;
  const billId = uid('b');
  const ops = [];
  if (split.mine > 0) {
    const note = ghi_chu || (includeMe ? 'Phần của tôi' : 'Phần lẻ chia bill');
    ops.push(upsert('tx', txRow({ ngay, so_tien: split.mine, nhom, nguon, ghi_chu: note, nhom_bill: billId })));
  }
  names.forEach((nguoi) => ops.push(upsert('debt', debtRow({
    nhom_bill: billId, nguoi, so_tien: split.per, ghi_chu, ngay, loai: 'chia_bill', nguon,
  }))));
  enqueue(ops);
  return { split, billId, undo: () => deleteBill(billId) };
}

/** Huỷ cả bill: xoá các khoản nợ lẫn phần chi tiêu của tôi thuộc bill đó. */
export function deleteBill(billId) {
  const txs = state.tx.filter((r) => r.nhom_bill === billId);
  const debts = state.debts.filter((r) => r.nhom_bill === billId);
  enqueue([...txs.map((r) => del('tx', r.id)), ...debts.map((r) => del('debt', r.id))]);
  return () => enqueue([...txs.map((r) => upsert('tx', r)), ...debts.map((r) => upsert('debt', r))]);
}

export function addLoan({ nguoi, so_tien, ghi_chu, nguon, ngay }) {
  const row = debtRow({ nguoi, so_tien, ghi_chu, nguon, ngay, loai: 'cho_vay' });
  enqueue([upsert('debt', row)]);
  return () => enqueue([del('debt', row.id)]);
}

/** Đánh dấu đã trả một hoặc nhiều khoản. */
export function markPaid(ids) {
  const olds = ids.map(findDebt).filter(Boolean);
  const day = todayISO();
  enqueue(olds.map((d) => upsert('debt', { ...d, da_tra: true, ngay_tra: day })));
  return () => enqueue(olds.map((d) => upsert('debt', d)));
}

export function deleteDebt(id) {
  const old = findDebt(id);
  if (!old) return null;
  enqueue([del('debt', id)]);
  return () => enqueue([upsert('debt', old)]);
}

/**
 * Chỉ gửi những gì thật sự đổi, để không ghi đè cài đặt/nhóm vừa sửa trực tiếp trên Sheet.
 * Sheet không xoá được khoá: khoá chưa từng có mà hoàn tác thì ghi giá trị trong `undoDefaults` (mặc định chuỗi rỗng),
 * nếu không bản hoàn tác chỉ nằm trên máy và lần tải lại sau sẽ đưa giá trị mới về.
 * @returns {(() => void)|null} hàm hoàn tác, hoặc null nếu không có gì thay đổi
 */
export function saveSettings(settings, budgets, undoDefaults = {}) {
  const keys = Object.keys(settings).filter((k) => settings[k] !== state.settings[k]);
  const changedB = budgets.filter((b) => {
    const cur = state.budgets.find((x) => x.nhom === b.nhom);
    return cur && cur.ngan_sach_thang !== b.ngan_sach_thang;
  });
  if (!keys.length && !changedB.length) return null;
  const pick = (src) => Object.fromEntries(keys.map((k) => [k, src[k]]));
  const oldS = Object.fromEntries(keys.map((k) => [k, state.settings[k] ?? undoDefaults[k] ?? '']));
  const oldB = changedB.map((b) => ({ ...state.budgets.find((x) => x.nhom === b.nhom) }));
  const ops = (s, b) => [
    ...(keys.length ? [{ op: 'settings', data: s }] : []),
    ...(b.length ? [{ op: 'budgets', data: b }] : []),
  ];
  enqueue(ops(pick(settings), changedB));
  return () => enqueue(ops(oldS, oldB));
}
