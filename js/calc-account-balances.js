// Số dư tài khoản nhập tay và "tiền thực sự khả dụng" (hàm thuần).
// Số dư chỉ cần nhập lại khi có tiền vào (lương…): khoản chi và khoản trả thẻ ghi sau đó tự trừ.
const sum = (rows) => rows.reduce((s, r) => s + (Number(r.so_tien) || 0), 0);
const clean = (s) => String(s ?? '').replace(/[|\n]/g, ' ').replace(/\s+/g, ' ').trim();

/** Số dư nhập tay: mỗi dòng "Nguồn | số dư | lúc cập nhật (yyyy-mm-dd HH:MM:SS)". */
export function parseBalances(text) {
  return String(text || '').split('\n').map((line) => {
    const [nguon, v, luc] = line.split('|').map((s) => (s || '').trim());
    return { nguon, so_du: Math.round(Number(String(v).replace(/[^\d-]/g, ''))) || 0, luc: luc || '' };
  }).filter((b) => b.nguon);
}

export const serializeBalances = (list) => list.map((b) => [clean(b.nguon), Math.round(b.so_du), b.luc].join(' | ')).join('\n');

/** Số dư hiện tại = số nhập tay − khoản chi và khoản trả thẻ từ nguồn đó được ghi sau lúc nhập. */
export function currentBalance(b, { tx = [], debts = [], payments = [] }) {
  const after = (r) => r.nguon === b.nguon && String(r.tao_luc || '') > b.luc;
  return b.so_du - sum(tx.filter(after)) - sum(debts.filter(after)) - sum(payments.filter(after));
}

/** Tiền thực sự khả dụng = số dư các tài khoản − dư nợ mọi thẻ − tiền để dành mục tiêu. */
export function availableCash(balances, statuses, saving) {
  const cash = balances.reduce((s, b) => s + b.current, 0);
  const debt = statuses.reduce((s, x) => s + x.total, 0);
  return { cash, debt, saving: Math.max(0, Number(saving) || 0), value: cash - debt - Math.max(0, Number(saving) || 0) };
}
