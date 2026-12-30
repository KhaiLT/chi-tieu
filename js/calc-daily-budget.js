// Mức được tiêu trong ngày, có dồn ngày: chia đều phần còn lại cho các ngày còn lại của tháng.
// Mức hôm nay chốt từ đầu ngày nên không tụt theo từng khoản vừa ghi; tiêu dư hay thiếu thì
// sang ngày mai phần còn lại được chia lại (dư → mức mai cao hơn, vượt → mức mai thấp hơn).
import { owedToMe } from './calc-debt.js';
import { daysBetween, sumAmount as sum } from './format.js';
import { periodRange, periodOf, inPeriod, incomeFor } from './calc-pay-period.js';


/**
 * Khoản cho mượn / chia bill còn tính là "đã dùng" vào thời điểm đầu ngày `today`:
 * chưa trả, hoặc trả đúng hôm nay (tiền về hôm nay được dồn cho ngày mai, không làm mức hôm nay nhảy).
 */
const unpaidAtDayStart = (d, today) => !d.da_tra || String(d.ngay_tra || '') >= today;

/**
 * @param {{tx:object[], debts:object[], settings:object}} data
 * @param {string} today yyyy-mm-dd
 * @param {{reserve?: number, payday?: number}} opt reserve: khoản cố định kỳ này chưa ghi (giữ chỗ trước, khỏi chia
 *   vào ngày); payday: ngày nhận lương khi chia theo kỳ lương (1 = theo tháng dương lịch)
 */
export function dailyBudget({ tx, debts, settings }, today, { reserve = 0, payday = 1 } = {}) {
  const period = periodRange(periodOf(today, payday), payday);
  const allowed = incomeFor(settings, period.ym) - (Number(settings.tiet_kiem) || 0);
  const txs = inPeriod(tx, period);
  const debtsM = inPeriod(owedToMe(debts), period); // khoản tôi nợ không phải tiền đã ra khỏi túi

  // Khoản cố định trừ thẳng vào cả tháng dù ghi ngày nào: không tính là "tiêu hôm nay"
  const fixed = sum(txs.filter((r) => r.co_dinh)) + Math.max(0, reserve);
  // Khoản ghi trước cho ngày sau trong tháng (từ Sheet / app cũ) coi như đã cam kết: trừ trước, khỏi dồn cục vào ngày đó
  const before = sum(txs.filter((r) => !r.co_dinh && r.ngay !== today))
    + sum(debtsM.filter((d) => d.ngay !== today && unpaidAtDayStart(d, today)));
  const repaidToday = sum(debtsM.filter((d) => d.ngay !== today && d.da_tra && String(d.ngay_tra || '') === today));
  const spentToday = sum(txs.filter((r) => !r.co_dinh && r.ngay === today))
    + sum(debtsM.filter((d) => d.ngay === today && !d.da_tra));

  const daysLeft = daysBetween(today, period.end) + 1; // tính cả hôm nay
  const pool = allowed - fixed - before; // còn lại lúc đầu ngày
  const base = pool > 0 ? pool / daysLeft : 0;
  const leftToday = base - spentToday;
  const afterToday = pool - spentToday + repaidToday; // tiền nợ về hôm nay dồn cho ngày mai
  const tomorrow = daysLeft > 1 ? Math.max(0, afterToday) / (daysLeft - 1) : null;

  return {
    pool, daysLeft, base, spentToday, leftToday, tomorrow,
    // >0: hôm nay dư, mai được tiêu nhiều hơn; <0: hôm nay vượt, mai bớt lại
    carry: tomorrow === null ? 0 : tomorrow - base,
    exhausted: pool <= 0, // hết tiền của tháng từ trước hôm nay
  };
}
