import { state, creditCards } from './store.js';
import { enqueue } from './sync.js';
import { todayISO } from './format.js';
import { saveSettings } from './actions.js';
import { balances } from './credit-cards.js';
import { parseBalances, serializeBalances } from './calc-account-balances.js';
import { cardOfSource, cardStatus } from './calc-credit-cards.js';
import { isMyDebt, repaidDebtOf } from './calc-debt.js';

const upsert = (sheet, row) => ({ op: 'upsert', sheet, row: { ...row } });
const currentBalances = () => new Map(balances().map((b) => [b.nguon, b.current]));

function stillOnCard(debt) {
  const card = isMyDebt(debt) ? null : cardOfSource(creditCards(), debt.nguon);
  if (!card) return false;
  const today = todayISO();
  const without = { ...state, debts: state.debts.filter((d) => d.id !== debt.id) };
  return cardStatus(card, state, today).total !== cardStatus(card, without, today).total;
}

function keepBalancesAt(before) {
  const after = currentBalances();
  const so_du = serializeBalances(parseBalances(state.settings.so_du).map((b) => (before.has(b.nguon)
    ? { ...b, so_du: b.so_du + before.get(b.nguon) - after.get(b.nguon) } : b)));
  return saveSettings({ ...state.settings, so_du }, []);
}

export function deletePaidDebts(ids) {
  const paid = state.debts.filter((d) => d.da_tra && ids.includes(d.id));
  const gone = paid.filter((d) => !stillOnCard(d)).map((d) => ({ ...d }));
  const kept = paid.length - gone.length;
  if (!gone.length) return { count: 0, kept, undo: null };
  const expenses = state.tx.filter((t) => repaidDebtOf(t, gone)).map((t) => ({ ...t }));
  const before = currentBalances();
  enqueue([
    ...expenses.map((t) => upsert('tx', { ...t, nguon: repaidDebtOf(t, gone).nguon })),
    ...gone.map((d) => ({ op: 'delete', sheet: 'debt', id: d.id })),
  ]);
  const undoBalances = keepBalancesAt(before);
  return {
    count: gone.length, kept,
    undo: () => {
      enqueue([...expenses.map((t) => upsert('tx', t)), ...gone.map((d) => upsert('debt', d))]);
      undoBalances?.();
    },
  };
}

export const isExpenseGone = (d) => d.loai === 'tra_ho' && !state.tx.some((t) => t.id === d.nhom_bill);

export function deleteMistakenRepayment(id) {
  const old = state.debts.find((d) => d.id === id && d.da_tra);
  if (!old) return null;
  enqueue([{ op: 'delete', sheet: 'debt', id }]);
  return () => enqueue([upsert('debt', old)]);
}

export function markUnpaid(id) {
  const old = state.debts.find((d) => d.id === id && d.da_tra);
  if (!old) return null;
  enqueue([upsert('debt', { ...old, da_tra: false, ngay_tra: '', nhom_bill: old.loai === 'di_vay' ? '' : old.nhom_bill })]);
  return () => enqueue([upsert('debt', old)]);
}
