// Tính toán số liệu theo kỳ (hàm thuần, không đụng DOM). Kỳ `ym` là tháng dương lịch khi payday = 1,
// hoặc kỳ lương bắt đầu trong tháng ym (xem calc-pay-period.js).
import { monthOf, todayISO, sumAmount } from './format.js';
import { creditMatcher } from './calc-credit-cards.js';
import { owedToMe } from './calc-debt.js';
import { periodRange, periodOf, inPeriod, dayOfPeriod, incomeFor, dueDateIn } from './calc-pay-period.js';

const inMonth = (rows, ym) => rows.filter((r) => monthOf(r.ngay) === ym);
const inKy = (rows, ym, payday) => inPeriod(rows, periodRange(ym, payday));

/**
 * Tổng quan tháng.
 * Còn được tiêu = thu nhập − tiết kiệm − đã chi − tiền cho vay/chia bill chưa thu của tháng.
 */
export function monthStats({ tx, debts: all, settings }, ym, today = todayISO(), payday = 1) {
  const debts = owedToMe(all); // khoản tôi nợ: "trả hộ" đã là khoản chi, "vay" không phải chi tiêu
  const period = periodRange(ym, payday);
  const txs = inPeriod(tx, period);
  const debtsMonth = inPeriod(debts, period);
  const spent = sumAmount(txs);
  const unpaidMonth = sumAmount(debtsMonth.filter((d) => !d.da_tra));
  const income = incomeFor(settings, ym);
  const allowed = income - (Number(settings.tiet_kiem) || 0);
  const used = spent + unpaidMonth;
  const remaining = allowed - used;
  const isCredit = creditMatcher(settings);

  const dim = period.days;
  const curYm = periodOf(today, payday);
  const phase = ym === curYm ? 'current' : ym < curYm ? 'past' : 'future';
  const dayNum = phase === 'current' ? dayOfPeriod(period, today) : phase === 'past' ? dim : 0;
  const expected = allowed * (dayNum / dim);
  const daysLeft = phase === 'current' ? dim - dayNum + 1 : phase === 'future' ? dim : 0;

  return {
    ym, period, income, phase, txs, spent, unpaidMonth, allowed, used, remaining,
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

export function byCategory({ tx }, ym, budgets, payday = 1) {
  const txs = inKy(tx, ym, payday);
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

export function bySource({ tx, settings = {} }, ym, sources, payday = 1) {
  const isCredit = creditMatcher(settings);
  const txs = inKy(tx, ym, payday);
  const total = sumAmount(txs);
  const names = [...sources];
  txs.forEach((r) => { if (r.nguon && !names.includes(r.nguon)) names.push(r.nguon); });
  return names.map((nguon) => {
    const t = sumAmount(txs.filter((r) => r.nguon === nguon));
    return { nguon, total: t, pct: total ? t / total : 0, credit: isCredit(nguon) };
  });
}

/** Báo cáo cuối kỳ. */
export function monthReport(data, ym, budgets, payday = 1) {
  const spent = sumAmount(inKy(data.tx, ym, payday));
  const income = incomeFor(data.settings, ym);
  const target = Number(data.settings.tiet_kiem) || 0;
  const actualSaving = income - spent;
  const overBudget = byCategory(data, ym, budgets, payday)
    .filter((r) => r.spent > r.budget)
    .sort((a, b) => (b.spent - b.budget) - (a.spent - a.budget));
  return {
    spent, income, target, actualSaving, savingDiff: actualSaving - target,
    topOver: overBudget.slice(0, 3), moreOver: overBudget.slice(3),
    owedAll: sumAmount(owedToMe(data.debts).filter((d) => !d.da_tra)),
  };
}

/**
 * Khoản cố định của tháng / kỳ `ym`: mỗi khoản ghi vào ngày trả của nó trong kỳ (chưa đặt thì ngày nhận lương),
 * và đã thêm hay chưa xét theo tháng dương lịch chứa ngày đó (so theo ghi chú, chỉ dòng co_dinh). Một khoản mỗi tháng
 * dương lịch một lần nên không nhắc trùng giữa hai cách xem; dòng cũ ghi ngày 1 vẫn được nhận là đã thêm.
 */
export function fixedStatus({ tx }, ym, items, { payday = 1, defaultDue = 1 } = {}) {
  const p = periodRange(ym, payday);
  const byMonth = new Map();
  const rowsOf = (m) => {
    if (!byMonth.has(m)) byMonth.set(m, new Map(inMonth(tx, m).filter((r) => r.co_dinh).map((r) => [r.ghi_chu, r])));
    return byMonth.get(m);
  };
  return items.map((it) => {
    const ngay = dueDateIn(p, it.han || defaultDue, payday);
    const rows = rowsOf(monthOf(ngay));
    const estimate = rows.get(estimateNote(it.ten)) || null;
    return { ...it, ngay, added: rows.has(it.ten) || Boolean(estimate), estimate };
  });
}

/**
 * Khoản cố định thay đổi mỗi tháng (điện nước…) được ghi trước bằng số tạm tính, ghi chú có đuôi " (tạm tính)"
 * để vẫn giữ chỗ tiền mà không cần thêm cột mới trên Sheet. Lưu lại ở sheet Sửa là chốt số thật, đuôi tự bỏ.
 */
export const ESTIMATE_MARK = ' (tạm tính)';
export const estimateNote = (ten) => `${ten}${ESTIMATE_MARK}`;
export const withoutEstimateMark = (note = '') => (note.endsWith(ESTIMATE_MARK) ? note.slice(0, -ESTIMATE_MARK.length) : note);
export const isEstimate = (r) => Boolean(r?.co_dinh) && String(r.ghi_chu || '').endsWith(ESTIMATE_MARK);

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
