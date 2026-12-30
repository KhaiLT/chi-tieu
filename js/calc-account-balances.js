// Số dư tài khoản nhập tay và "tiền thực sự khả dụng" (hàm thuần).
// Số dư chỉ cần nhập lại khi có tiền vào (lương…): khoản chi và khoản trả thẻ ghi sau đó tự trừ.
import { sumAmount as sum } from './format.js';
import { isMyDebt } from './calc-debt.js';
const clean = (s) => String(s ?? '').replace(/[|\n]/g, ' ').replace(/\s+/g, ' ').trim();

/** Số dư nhập tay: mỗi dòng "Nguồn | số dư | lúc cập nhật (yyyy-mm-dd HH:MM:SS)". */
export function parseBalances(text) {
  return String(text || '').split('\n').map((line) => {
    const [nguon, v, luc] = line.split('|').map((s) => (s || '').trim());
    return { nguon, so_du: Math.round(Number(String(v).replace(/[^\d-]/g, ''))) || 0, luc: luc || '' };
  }).filter((b) => b.nguon);
}

export const serializeBalances = (list) => list.map((b) => [clean(b.nguon), Math.round(b.so_du), b.luc].join(' | ')).join('\n');

/**
 * Số dư hiện tại = số nhập tay − khoản chi, cho vay, trả thẻ từ nguồn đó được ghi sau lúc nhập
 * + tiền vay nhận vào − tiền trả nợ sau lúc nhập. Lúc trả nợ có giờ ("yyyy-mm-dd HH:MM:SS"); dữ liệu chỉ có ngày
 * thì coi như trả cuối ngày đó (thà thấy ít tiền hơn còn hơn tiêu lố).
 */
export function currentBalance(b, { tx = [], debts = [], payments = [] }) {
  const here = (r) => r.nguon === b.nguon;
  const after = (r) => here(r) && String(r.tao_luc || '') > b.luc;
  const mine = debts.filter(isMyDebt);
  const borrowed = sum(mine.filter((d) => d.loai === 'di_vay' && after(d)));
  const paidAt = (d) => { const t = String(d.ngay_tra || ''); return t.length > 10 ? t : `${t} 23:59:59`; };
  const repaid = sum(mine.filter((d) => here(d) && d.da_tra && paidAt(d) > b.luc));
  return b.so_du - sum(tx.filter(after)) - sum(debts.filter((d) => !isMyDebt(d) && after(d))) - sum(payments.filter(after))
    + borrowed - repaid;
}

/** Tiền thực sự khả dụng = số dư các tài khoản − dư nợ mọi thẻ − tiền để dành mục tiêu − tiền tôi còn nợ người khác. */
export function availableCash(balances, statuses, saving, owing = 0) {
  const cash = balances.reduce((s, b) => s + b.current, 0);
  const debt = statuses.reduce((s, x) => s + x.total, 0);
  const keep = Math.max(0, Number(saving) || 0);
  const owe = Math.max(0, Number(owing) || 0);
  return { cash, debt, saving: keep, owing: owe, value: cash - debt - keep - owe };
}
