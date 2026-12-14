// Lần đầu mở: 3 bước — thu nhập, để dành, khoản cố định. Nút chính luôn ở đáy (vùng ngón cái).
import {
  state, fixedItems, saveSettings, readJSON, writeJSON, fmtVND, fmtShort, getSession, updateUser, enqueue,
} from '../core.js';
import { $, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { amountFieldHTML, bindAmountField, readAmount } from '../ui/amount-field.js';
import { toast } from '../ui/toast.js';

const FLAG = 'ct.ui.onboarded';
let step = 0;
let lastNext = 0;
const data = { thu_nhap: 0, tiet_kiem: 0, fixed: [] };

/** Người mới (máy chủ báo chưa thiết lập). Cờ trên máy chặn mở lại khi thao tác "đã xong" còn nằm trong hàng đợi. */
export const needsOnboarding = () => getSession()?.onboarded === false && !readJSON(FLAG, false);

/** Đánh dấu xong trên máy chủ (qua hàng đợi, mất mạng vẫn được) để máy khác của người này không hỏi lại. */
function markDone() {
  writeJSON(FLAG, true);
  enqueue([{ op: 'profile', data: { onboarded: true } }]);
  updateUser({ onboarded: true });
}

function stepHTML() {
  if (step === 0) {
    return `<h1>Mỗi tháng bạn nhận về bao nhiêu?</h1><p>Gõ 21 là 21 triệu.</p>
      ${amountFieldHTML({ id: 'ob-amt', value: data.thu_nhap, label: 'Thu nhập mỗi tháng', unit: 1e6 })}`;
  }
  if (step === 1) {
    return `<h1>Muốn để dành bao nhiêu?</h1><p>Cất riêng từ đầu tháng, chỉ tiêu phần còn lại.</p>
      ${amountFieldHTML({ id: 'ob-amt', value: data.tiet_kiem, label: 'Để dành mỗi tháng', unit: 1e6 })}
      <p class="onboard-calc" id="ob-calc" aria-live="polite"></p>`;
  }
  const rows = data.fixed.map((f, i) => `<label><input type="checkbox" data-i="${i}" ${f.on ? 'checked' : ''}>
      <span>${esc(f.ten)}</span><span class="money">${fmtShort(f.so_tien)}</span></label>`).join('');
  return `<h1>Khoản nào tháng nào cũng phải trả?</h1><p>Đầu tháng thêm tất cả bằng một nút.</p>
    <div class="fixed-pick" id="ob-fixed">${rows}</div><p class="onboard-calc" id="ob-calc" aria-live="polite"></p>`;
}

function updateCalc() {
  const calc = $('#ob-calc');
  if (!calc) return;
  if (step === 1) {
    const save = readAmount('ob-amt', 1e6);
    const left = data.thu_nhap - save;
    calc.innerHTML = left > 0
      ? `Còn được tiêu <b>${fmtVND(left)}</b> mỗi tháng, khoảng <b>${fmtShort(left / 30)}</b> mỗi ngày.`
      : 'Số để dành đang lớn hơn thu nhập.';
  } else {
    const on = data.fixed.filter((f) => f.on);
    calc.innerHTML = `${on.length} khoản · <b>${fmtVND(on.reduce((a, f) => a + f.so_tien, 0))}</b> mỗi tháng`;
  }
}

function draw() {
  const el = $('#onboard');
  const last = step === 2;
  el.innerHTML = `<div class="onboard-top"><span class="eyebrow">Bước ${step + 1}/3</span>
      ${step ? `<button class="link-btn" type="button" data-act="ob-back">${icon('chev-l')}Quay lại</button>` : '<span></span>'}</div>
    <div class="onboard-steps" aria-hidden="true">${[0, 1, 2].map((i) => `<i class="${i <= step ? 'is-done' : ''}"></i>`).join('')}</div>
    <main class="onboard-main">${stepHTML()}</main>
    <div class="onboard-foot">
      <button class="btn btn--primary btn--lg btn--block" type="button" data-act="ob-next">${last ? 'Bắt đầu ghi chi tiêu' : 'Tiếp tục'}</button>
      ${step === 0 ? '<button class="btn btn--ghost" type="button" data-act="ob-skip">Để sau, tự cài trong Cài đặt</button>' : ''}
    </div>`;
  if (step < 2) {
    bindAmountField('ob-amt', { unit: 1e6, empty: 'Ví dụ: 21 là 21.000.000đ', onChange: updateCalc });
    $('#ob-amt').focus({ preventScroll: true });
  } else {
    $('#ob-fixed').addEventListener('change', (e) => { data.fixed[Number(e.target.dataset.i)].on = e.target.checked; updateCalc(); });
  }
  updateCalc();
}

function finish() {
  const lines = data.fixed.filter((f) => f.on).map((f) => [f.ten, f.so_tien, f.nhom, f.nguon].join(' | ')).join('\n');
  saveSettings({ thu_nhap: data.thu_nhap, tiet_kiem: data.tiet_kiem, khoan_co_dinh: lines }, state.budgets);
  if (getSession()?.onboarded === false) markDone(); else writeJSON(FLAG, true);
  close();
  toast(`Sẵn sàng. Tháng này được tiêu <b>${fmtShort(data.thu_nhap - data.tiet_kiem)}</b>.`);
}

const BEHIND = '.app-main, .tabbar, .toast';
function close() { $('#onboard').hidden = true; document.querySelectorAll(BEHIND).forEach((el) => el.removeAttribute('inert')); }

export function openOnboarding() {
  step = 0;
  Object.assign(data, {
    thu_nhap: state.settings.thu_nhap, tiet_kiem: state.settings.tiet_kiem,
    fixed: fixedItems().map((f) => ({ ...f, on: true })),
  });
  $('#onboard').hidden = false;
  document.querySelectorAll(BEHIND).forEach((el) => el.setAttribute('inert', ''));
  draw();
}

export function initOnboarding() {
  onAct({
    'ob-next': () => {
      const now = Date.now();
      if (now - lastNext < 400) return; // chạm 2 lần sẽ bỏ qua bước Để dành
      lastNext = now;
      if (step < 2) {
        const v = readAmount('ob-amt', 1e6);
        if (!v && step === 0) { $('#ob-amt').focus(); return; } // để dành = 0 vẫn hợp lệ
        data[step === 0 ? 'thu_nhap' : 'tiet_kiem'] = v;
        step++; draw();
      } else finish();
    },
    'ob-back': () => { step = Math.max(0, step - 1); draw(); },
    'ob-skip': () => { if (getSession()?.onboarded === false) markDone(); close(); },
    'onboard-again': openOnboarding,
  });
}
