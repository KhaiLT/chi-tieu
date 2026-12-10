// Tính toán số liệu theo tháng (hàm thuần, không đụng DOM).
import { monthOf, daysInMonth, todayISO } from './format.js';
import { creditMatcher } from './calc-credit-cards.js';

export const sumAmount = (rows) => rows.reduce((s, r) => s + (Number(r.so_tien) || 0), 0);
const inMonth = (rows, ym) => rows.filter((r) => monthOf(r.ngay) === ym);

/**
 * Tổng quan tháng.
 * Còn được tiêu = thu nhập − tiết kiệm − đã chi − tiền cho vay/chia bill chưa thu của tháng.
 */
export function monthStats({ tx, debts, settings }, ym, today = todayISO()) {
  const txs = inMonth(tx, ym);
  const debtsMonth = inMonth(debts, ym);
  const spent = sumAmount(txs);
  const unpaidMonth = sumAmount(debtsMonth.filter((d) => !d.da_tra));
  const allowed = (Number(settings.thu_nhap) || 0) - (Number(settings.tiet_kiem) || 0);
  const used = spent + unpaidMonth;
  const remaining = allowed - used;
  const isCredit = creditMatcher(settings);

  const dim = daysInMonth(ym);
  const curYm = monthOf(today);
  const phase = ym === curYm ? 'current' : ym < curYm ? 'past' : 'future';
  const dayNum = phase === 'current' ? Number(today.slice(8, 10)) : phase === 'past' ? dim : 0;
  const expected = allowed * (dayNum / dim);
  const daysLeft = phase === 'current' ? dim - dayNum + 1 : phase === 'future' ? dim : 0;

  return {
    ym, phase, txs, spent, unpaidMonth, allowed, used, remaining,
    dim, dayNum, expected, daysLeft,
    pace: used - expected, // > 0: chi nhanh hơn kế hoạch
    perDay: daysLeft > 0 ? Math.max(0, remaining) / daysLeft : 0,
    owedAll: sumAmount(debts.filter((d) => !d.da_tra)),
    credit: sumAmount(txs.filter((r) => isCredit(r.nguon)))
      + sumAmount(debtsMonth.filter((d) => isCredit(d.nguon))),
    creditForOthers: sumAmount(debtsMonth.filter((d) => isCredit(d.nguon))),
  };
}

/** Mức cảnh báo của một nhóm: ok (đen) · warn (> 85%, cam) · over (vượt, đỏ). */
export function budgetLevel(spent, budget) {
  if (spent > budget) return 'over';
  if (budget > 0 && spent / budget > 0.85) return 'warn';
  return 'ok';
}

export function byCategory({ tx }, ym, budgets) {
  const txs = inMonth(tx, ym);
  const totals = new Map();
  txs.forEach((r) => totals.set(r.nhom, (totals.get(r.nhom) || 0) + r.so_tien));
  const rows = budgets.map((b) => ({ nhom: b.nhom, budget: b.ngan_sach_thang, spent: totals.get(b.nhom) || 0 }));
  totals.forEach((spent, nhom) => {
    if (!rows.some((r) => r.nhom === nhom)) rows.push({ nhom, budget: 0, spent });
  });
  return rows
    .filter((r) => r.budget > 0 || r.spent > 0)
    .map((r) => ({ ...r, level: budgetLevel(r.spent, r.budget), left: r.budget - r.spent }));
}

export function bySource({ tx, settings = {} }, ym, sources) {
  const isCredit = creditMatcher(settings);
  const txs = inMonth(tx, ym);
  const total = sumAmount(txs);
  const names = [...sources];
  txs.forEach((r) => { if (r.nguon && !names.includes(r.nguon)) names.push(r.nguon); });
  return names.map((nguon) => {
    const t = sumAmount(txs.filter((r) => r.nguon === nguon));
    return { nguon, total: t, pct: total ? t / total : 0, credit: isCredit(nguon) };
  });
}

/** Báo cáo cuối tháng. */
export function monthReport(data, ym, budgets) {
  const spent = sumAmount(inMonth(data.tx, ym));
  const income = Number(data.settings.thu_nhap) || 0;
  const target = Number(data.settings.tiet_kiem) || 0;
  const actualSaving = income - spent;
  const topOver = byCategory(data, ym, budgets)
    .filter((r) => r.spent > r.budget)
    .sort((a, b) => (b.spent - b.budget) - (a.spent - a.budget))
    .slice(0, 3);
  return {
    spent, income, target, actualSaving, savingDiff: actualSaving - target, topOver,
    owedAll: sumAmount(data.debts.filter((d) => !d.da_tra)),
  };
}

/** Khoản cố định của tháng nào đã được thêm (so theo ghi chú, chỉ xét dòng co_dinh). */
export function fixedStatus({ tx }, ym, items) {
  const added = new Set(inMonth(tx, ym).filter((r) => r.co_dinh).map((r) => r.ghi_chu));
  return items.map((it) => ({ ...it, added: added.has(it.ten) }));
}

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCSV(rows) {
  const head = ['ngay', 'so_tien', 'nhom', 'nguon', 'ghi_chu', 'co_dinh', 'nhom_bill'];
  const lines = [...rows]
    .sort((a, b) => a.ngay.localeCompare(b.ngay))
    .map((r) => head.map((k) => csvCell(k === 'co_dinh' ? (r.co_dinh ? 'TRUE' : 'FALSE') : r[k])).join(','));
  return [head.join(','), ...lines].join('\n');
}
