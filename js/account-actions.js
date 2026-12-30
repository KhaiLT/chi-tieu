// Thao tác với tài khoản của chính mình: chuyển tiền giữa hai tài khoản và đối soát số dư thật.
// Chuyển tiền không phải khoản chi (sheet ChuyenTien); đối soát chỉ ghi khoản chi khi người dùng chọn.
import { state, accounts } from './store.js';
import { enqueue } from './sync.js';
import { addTx, saveSettings } from './actions.js';
import { uid, todayISO } from './format.js';
import { nowStamp } from './calc-habits.js';
import { OTHER_CATEGORY } from './defaults.js';
import { parseBalances, serializeBalances, withBalance, RECONCILE_NOTE } from './calc-account-balances.js';

/** @returns {Function} hoàn tác */
export function addTransfer({ tu, den, so_tien, ghi_chu = '', ngay = todayISO() }) {
  const row = { id: uid('x'), tu, den, so_tien: Math.round(so_tien), ghi_chu: ghi_chu.trim(), ngay, tao_luc: nowStamp() };
  enqueue([{ op: 'upsert', sheet: 'xfer', row }]);
  return () => enqueue([{ op: 'delete', sheet: 'xfer', id: row.id }]);
}

export function deleteTransfer(id) {
  const old = state.transfers.find((t) => t.id === id);
  if (!old) return null;
  enqueue([{ op: 'delete', sheet: 'xfer', id }]);
  return () => enqueue([{ op: 'upsert', sheet: 'xfer', row: { ...old } }]);
}

/** Lần chuyển gần nhất còn hợp lệ (cả hai tài khoản vẫn còn): dùng làm lựa chọn sẵn cho lần sau. */
export function lastTransfer() {
  const names = new Set(accounts());
  return [...state.transfers].sort((a, b) => String(b.tao_luc).localeCompare(String(a.tao_luc)))
    .find((t) => names.has(t.tu) && names.has(t.den)) || null;
}

/** Đặt số dư thật cho một tài khoản, tính từ bây giờ. */
export function setBalance(nguon, so_du) {
  const list = withBalance(parseBalances(state.settings.so_du), nguon, so_du, nowStamp());
  return saveSettings({ ...state.settings, so_du: serializeBalances(list) }, []);
}

/**
 * Phần số dư thật ít hơn số app tính: ghi thành một khoản chi "chưa rõ" từ tài khoản đó.
 * Không đổi số dư nhập tay, nên số app tính trừ đi khoản này là khớp với số thật.
 */
export const recordUnknownSpend = (nguon, so_tien) => addTx({
  nhom: OTHER_CATEGORY, nguon, so_tien, ghi_chu: RECONCILE_NOTE, ngay: todayISO(),
});
