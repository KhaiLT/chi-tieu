import { sumAmount } from './format.js';
import { isMyDebt, repayAccountOf } from './calc-debt.js';
import { isReconcileTx } from './calc-account-balances.js';
import { cardNames } from './calc-credit-cards.js';

const TOP_CATEGORIES = 3;
const day = (v) => String(v || '').slice(0, 10);
const total = (lines) => lines.reduce((s, l) => s + l.amount, 0);

export const inPeriodBy = (p) => (r) => day(r.ngay) >= p.start && day(r.ngay) <= p.end;
const laterThan = (iso) => (r) => day(r.ngay) > iso;

function groupBy(rows, key) {
  const m = new Map();
  rows.forEach((r) => m.set(r[key], (m.get(r[key]) || 0) + (Number(r.so_tien) || 0)));
  return [...m].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
}

function categoryLines(rows) {
  const groups = groupBy(rows, 'nhom');
  const rest = groups.slice(TOP_CATEGORIES);
  const top = groups.slice(0, TOP_CATEGORIES).map((g) => ({ kind: 'spend', label: g.name, amount: g.amount }));
  return rest.length ? [...top, { kind: 'spend', label: `${rest.length} danh mục khác`, amount: total(rest) }] : top;
}

export function accountFlow(name, { tx = [], debts = [], payments = [], transfers = [] }, keep) {
  const mine = debts.filter(isMyDebt);
  const into = transfers.filter((t) => t.den === name && keep(t));
  const outof = transfers.filter((t) => t.tu === name && keep(t));
  const spent = tx.filter((t) => t.nguon === name && keep(t));
  const ins = [
    { kind: 'salary', label: 'Lương', amount: sumAmount(into.filter((t) => !t.tu)) },
    ...groupBy(into.filter((t) => t.tu), 'tu').map((g) => ({ kind: 'from', label: `Từ ${g.name}`, amount: g.amount })),
    { kind: 'borrow', label: 'Tiền vay', amount: sumAmount(mine.filter((d) => d.loai === 'di_vay' && d.nguon === name && keep(d))) },
  ].filter((l) => l.amount > 0);
  const outs = [
    ...categoryLines(spent.filter((t) => !isReconcileTx(t))),
    { kind: 'unknown', label: 'Chi chưa rõ', amount: sumAmount(spent.filter(isReconcileTx)) },
    { kind: 'card', label: 'Trả thẻ tín dụng', amount: sumAmount(payments.filter((p) => p.nguon === name && keep(p))) },
    ...groupBy(outof, 'den').map((g) => ({ kind: 'to', label: `Sang ${g.name}`, amount: g.amount })),
    { kind: 'lend', label: 'Cho vay, trả trước cho người khác', amount: sumAmount(debts.filter((d) => !isMyDebt(d) && d.nguon === name && keep(d))) },
    { kind: 'repay', label: 'Trả nợ', amount: sumAmount(mine.filter((d) => repayAccountOf(d) === name && d.da_tra && keep({ ngay: d.ngay_tra }))) },
  ].filter((l) => l.amount > 0);
  const totalIn = total(ins);
  const totalOut = total(outs);
  return { name, ins, outs, totalIn, totalOut, net: totalIn - totalOut };
}

/** Số dư cuối kỳ suy ra từ số dư hiện tại trừ ngược các khoản ghi sau kỳ; đầu kỳ = cuối kỳ − chênh lệch trong kỳ. */
export function estimateEdges(current, flow, name, data, period, today) {
  const end = period.end >= today ? current : current - accountFlow(name, data, laterThan(period.end)).net;
  return { start: end - flow.net, end };
}

export function transferEdges(transfers, keep, order = []) {
  const m = new Map();
  transfers.filter(keep).forEach((t) => {
    const from = t.tu || '';
    if (!m.has(from)) m.set(from, new Map());
    const tos = m.get(from);
    tos.set(t.den, (tos.get(t.den) || 0) + (Number(t.so_tien) || 0));
  });
  const rank = (from) => (from === '' ? -1 : order.includes(from) ? order.indexOf(from) : order.length);
  return [...m].sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([from, tos]) => ({ from, tos: [...tos].map(([to, amount]) => ({ to, amount })).sort((a, b) => b.amount - a.amount) }));
}

export function cardFlows(cards, { tx = [], payments = [] }, keep) {
  return cards.map((c) => {
    const names = cardNames(c);
    const paid = groupBy(payments.filter((p) => p.the === c.id && keep(p)), 'nguon');
    return { name: c.ten, spent: sumAmount(tx.filter((t) => names.includes(t.nguon) && keep(t))), paid };
  }).filter((c) => c.spent || c.paid.length);
}

/**
 * @param {{accounts:string[], balances:{nguon:string,current:number}[], cards:object[], today:string}} ctx
 */
export function cashFlowReport(data, period, { accounts, balances, cards, today }) {
  const keep = inPeriodBy(period);
  const known = new Map(balances.map((b) => [b.nguon, b.current]));
  const list = accounts.map((name) => {
    const flow = accountFlow(name, data, keep);
    const edges = known.has(name) ? estimateEdges(known.get(name), flow, name, data, period, today) : null;
    return { ...flow, edges };
  }).filter((a) => a.ins.length || a.outs.length || a.edges);
  return { edges: transferEdges(data.transfers || [], keep, accounts), accounts: list, cards: cardFlows(cards, data, keep) };
}
