// Sheet "Kế hoạch": thu nhập, để dành, ngày nhận lương, lương thực nhận của tháng / kỳ đang xem.
import { state, view, fmtVND, paydayOf, periodIncomes, withPeriodIncome } from '../core.js';
import { helpBtn, helpText } from '../ui/help-tip.js';
import { dots, withDong, moneyInput } from './settings-sections.js';

/** Phần bản nháp của sheet Kế hoạch; luong_ky = null là tháng / kỳ đang xem dùng thu nhập mặc định. */
export const planDraft = () => ({
  ngay_luong: paydayOf(state.settings),
  ky: view.ym,
  cycle: view.cycle,
  luong_ky: periodIncomes(state.settings).get(view.ym) ?? null,
});

export function planBody(d) {
  const word = d.cycle && d.ngay_luong > 1 ? 'Kỳ' : 'Tháng';
  const ky = `${word.toLowerCase()} ${Number(d.ky.slice(5))}/${d.ky.slice(0, 4)}`; // có năm: kỳ đang xem có thể không phải kỳ này
  const thisOne = d.luong_ky === null ? '' : dots(d.luong_ky) || '0';
  return `<div class="set-total"><span>Được tiêu ${ky}</span><b class="money" id="s-allowed">${fmtVND((d.luong_ky ?? d.thu_nhap) - d.tiet_kiem)}</b></div>
    <div class="group-box">
      <div class="set-row"><label for="s-income">Thu nhập mỗi tháng</label>${moneyInput('s-income', d.thu_nhap, 'data-field="thu_nhap"')}</div>
      <div class="set-row"><label for="s-save">Để dành</label>${moneyInput('s-save', d.tiet_kiem, 'data-field="tiet_kiem"')}</div>
      <div class="set-row"><div class="set-k"><label for="s-payday">Ngày nhận lương</label>${helpBtn('s-payday-note', 'Ngày nhận lương')}</div>
        <input class="input input--day" id="s-payday" inputmode="numeric" autocomplete="off" value="${d.ngay_luong}" placeholder="1" maxlength="2" aria-describedby="s-payday-note" data-field="ngay_luong"></div>
      ${helpText('s-payday-note', 'Khác ngày 1 thì có thêm nút <b>Kỳ lương</b> ở Tổng quan và Lịch sử, tính từ ngày lương này tới trước ngày lương sau. Tháng ngắn hơn thì lấy ngày cuối tháng.')}
    </div>
    <div class="group-box">
      <div class="set-row"><div class="set-k"><label for="s-income-ky">Lương thực nhận ${ky}</label>${helpBtn('s-income-ky-note', 'Lương thực nhận')}</div>
        ${withDong(`<input class="input" id="s-income-ky" inputmode="numeric" autocomplete="off" value="${thisOne}" placeholder="${dots(d.thu_nhap)}" aria-describedby="s-income-ky-note" data-field="luong_ky">`)}</div>
      ${helpText('s-income-ky-note', 'Chỉ nhập khi lương lần này khác mọi tháng.')}
    </div>`;
}

/** Chỉ gửi ngày lương và lương từng kỳ khi thật sự đổi. */
export function planPatch(draft) {
  const out = { thu_nhap: draft.thu_nhap, tiet_kiem: draft.tiet_kiem };
  const day = Math.min(31, Math.max(1, draft.ngay_luong || 1));
  if (day !== paydayOf(state.settings)) out.ngay_luong = day;
  const cur = periodIncomes(state.settings).get(draft.ky) ?? null;
  if (draft.luong_ky !== cur) out.thu_nhap_ky = withPeriodIncome(state.settings, draft.ky, draft.luong_ky);
  return out;
}
