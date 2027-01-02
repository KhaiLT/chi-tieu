// Thao tác nghiệp vụ. Mỗi hàm ghi qua hàng đợi và trả về hàm hoàn tác.
import { state, fixedForView } from './store.js';
import { enqueue } from './sync.js';
import { uid, todayISO } from './format.js';
import { nowStamp } from './calc-habits.js';
import { estimateNote } from './calc-month.js';
import { splitBill, isMyDebt, repaidDebtOf, repaidFromMark } from './calc-debt.js';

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

/** Khoản nợ "trả hộ" còn chưa trả đi kèm khoản chi này (nếu có). */
export const linkedMyDebt = (txId) => state.debts.find((d) => d.loai === 'tra_ho' && !d.da_tra && d.nhom_bill === txId);

/**
 * Sửa khoản chi. Khoản chi "trả hộ": số tiền, ngày đổi theo sang khoản nợ; nguồn giữ "<người> trả hộ",
 * vì đổi sang tài khoản thì lúc trả nợ tiền bị trừ hai lần. Đã trả rồi: số tiền, ngày vẫn đổi theo; đổi nguồn là đổi tài khoản đã trả.
 */
export function updateTx(id, patch) {
  const old = findTx(id);
  if (!old) return null;
  const owe = linkedMyDebt(id);
  const repaid = repaidDebtOf(old, state.debts);
  const row = { ...old, ...patch, ...(owe || repaid ? { nguon: old.nguon } : {}) };
  const ops = [upsert('tx', row)];
  const newAccount = repaid && patch.nguon && patch.nguon !== old.nguon ? patch.nguon : repaid?.nguon;
  const repaidChanged = repaid && (newAccount !== repaid.nguon || row.so_tien !== old.so_tien || row.ngay !== old.ngay);
  if (repaidChanged) ops.push(upsert('debt', { ...repaid, nguon: newAccount, so_tien: row.so_tien, ngay: row.ngay }));
  if (owe) ops.push(upsert('debt', { ...owe, so_tien: row.so_tien, ngay: row.ngay }));
  enqueue(ops);
  const oldDebt = owe || (repaidChanged ? repaid : null);
  return () => enqueue([upsert('tx', old), ...(oldDebt ? [upsert('debt', oldDebt)] : [])]);
}

/** Xoá khoản chi; khoản chi "trả hộ" chưa trả thì xoá cả khoản nợ đi kèm. */
export function deleteTx(id) {
  const old = findTx(id);
  if (!old) return null;
  const owe = linkedMyDebt(id);
  enqueue([del('tx', id), ...(owe ? [del('debt', owe.id)] : [])]);
  return () => enqueue([upsert('tx', old), ...(owe ? [upsert('debt', owe)] : [])]);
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

/**
 * Tôi nợ người khác. kind 'tra_ho': người khác trả hộ một khoản chi của tôi → ghi thêm khoản chi (nhóm `nhom`,
 * nguồn "<người> trả hộ", không trừ tài khoản nào), khoản nợ giữ id khoản chi đó ở nhom_bill để xoá cùng nhau.
 * kind 'di_vay': tôi vay tiền, nhận vào `nguon`; không phải chi tiêu. Cả hai: trả nợ thì trừ `nguon`.
 */
export function addMyDebt({ kind, nguoi, so_tien, ghi_chu, nguon, ngay, nhom }) {
  const ops = [];
  let txId = '';
  if (kind === 'tra_ho') {
    const tx = txRow({ ngay, so_tien, nhom, nguon: `${nguoi} trả hộ`, ghi_chu: ghi_chu || `${nguoi} trả hộ` });
    txId = tx.id;
    ops.push(upsert('tx', tx));
  }
  const row = debtRow({ nguoi, so_tien, ghi_chu, nguon, ngay, loai: kind, nhom_bill: txId });
  ops.push(upsert('debt', row));
  enqueue(ops);
  return () => enqueue([del('debt', row.id), ...(txId ? [del('tx', txId)] : [])]);
}

function repaidWith(d, account) {
  if (!account || !isMyDebt(d)) return {};
  return d.loai === 'tra_ho' ? { nguon: account } : { nhom_bill: repaidFromMark(d, account) };
}

/** Đánh dấu đã trả một hoặc nhiều khoản. `account`: tài khoản tôi thật sự dùng để trả (khoản tôi nợ). */
export function markPaid(ids, account = '') {
  const olds = ids.map(findDebt).filter(Boolean);
  const day = todayISO();
  const stamp = nowStamp();
  // Khoản tôi nợ lưu cả giờ trả (cột là văn bản nên Sheet giữ nguyên): so được với lúc nhập số dư cùng ngày
  enqueue(olds.map((d) => upsert('debt', {
    ...d, da_tra: true, ngay_tra: isMyDebt(d) ? stamp : day, ...repaidWith(d, account),
  })));
  return () => enqueue(olds.map((d) => upsert('debt', d)));
}

/** Xoá khoản ghi nhầm; khoản "trả hộ" xoá luôn khoản chi đi kèm. */
export function deleteDebt(id) {
  const old = findDebt(id);
  if (!old) return null;
  const tx = old.loai === 'tra_ho' && old.nhom_bill ? findTx(old.nhom_bill) : null;
  enqueue([del('debt', id), ...(tx ? [del('tx', tx.id)] : [])]);
  return () => enqueue([upsert('debt', old), ...(tx ? [upsert('tx', tx)] : [])]);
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
