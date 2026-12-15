// Lần đầu mở: 6 bước — tên + kiểu sống, thu nhập, nhóm chi, nguồn tiền, khoản cố định, tóm tắt.
// Nút chính luôn ở đáy (vùng ngón cái). Kết quả gửi qua hàng đợi nên mất mạng vẫn xong được.
import {
  state, fixedItems, categories, readJSON, writeJSON, fmtShort, getSession, updateUser, enqueue, subscribe,
} from '../core.js';
import { $, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { bindAmountField, readAmount } from '../ui/amount-field.js';
import { toast } from '../ui/toast.js';
import { presetCategories, SUGGESTED_FIXED } from '../onboarding-presets.js';
import { isFreshBook, onboardingOps, spendable, snapshot } from '../onboarding-result.js';
import { sourcesDraft, sourceTaken } from './settings-sources.js';
import { undots, dots } from './settings-sections.js';
import { STEP_COUNT, stepHTML, incomeCalc, fixedCalc } from './onboarding-steps.js';

const FLAG = 'ct.ui.onboarded';
const LAST = STEP_COUNT - 1;
let step = 0; let drawnStep = -1; let lastNext = 0;
let d = null;

/** Người mới (máy chủ báo chưa thiết lập). Cờ trên máy chặn mở lại khi thao tác "đã xong" còn nằm trong hàng đợi. */
export const needsOnboarding = () => getSession()?.onboarded === false && !readJSON(FLAG, false);

/** Đánh dấu xong trên máy chủ (qua hàng đợi) để máy khác của người này không hỏi lại. */
function markDone() {
  writeJSON(FLAG, true);
  if (getSession()?.onboarded !== false) return;
  enqueue([{ op: 'profile', data: { onboarded: true } }]);
  updateUser({ onboarded: true });
}

function draft() {
  const fresh = isFreshBook();
  const current = fixedItems().map((f) => ({ ...f, on: true }));
  const have = new Set(current.map((f) => f.ten.toLowerCase()));
  const src = sourcesDraft();
  const d0 = {
    fresh, resplit: fresh, lifestyle: null, ten: getSession()?.ten || '', newUser: getSession()?.onboarded === false,
    thu_nhap: state.settings.thu_nhap, tiet_kiem: state.settings.tiet_kiem,
    locked: fresh ? [] : categories(),
    cats: fresh ? presetCategories(null) : categories(),
    src, allSources: [...src.sources],
    fixed: [...current, ...SUGGESTED_FIXED.filter((f) => !have.has(f.ten.toLowerCase())).map((f) => ({ ...f, nguon: '', on: false }))],
  };
  return { ...d0, src: { ...src, sources: [...src.sources] }, base: snapshot(d0) };
}

function draw() {
  const el = $('#onboard');
  el.innerHTML = `<div class="onboard-top"><span class="eyebrow">Bước ${step + 1}/${STEP_COUNT}</span>
      ${step ? `<button class="link-btn" type="button" data-act="ob-back">${icon('chev-l')}Quay lại</button>` : '<span></span>'}</div>
    <div class="onboard-steps" style="--n:${STEP_COUNT}" aria-hidden="true">${Array.from({ length: STEP_COUNT }, (_, i) => `<i class="${i <= step ? 'is-done' : ''}"></i>`).join('')}</div>
    <main class="onboard-main">${stepHTML(step, d)}<p class="ob-err" id="ob-err" role="alert"></p></main>
    <div class="onboard-foot">
      <button class="btn btn--primary btn--lg btn--block" type="button" data-act="ob-next">${step === LAST ? 'Bắt đầu ghi chi tiêu' : 'Tiếp tục'}</button>
      ${step === 0 ? '<button class="btn btn--ghost" type="button" data-act="ob-skip">Để sau, tự cài trong Cài đặt</button>' : ''}
    </div>`;
  const h1 = el.querySelector('h1');
  h1.tabIndex = -1;
  if (drawnStep !== step) { el.scrollTop = 0; h1.focus({ preventScroll: true }); }
  drawnStep = step; // vẽ lại trong cùng bước (chạm chip) thì giữ chỗ đang cuộn
  if (step === 1) {
    const calc = () => { $('#ob-calc').innerHTML = incomeCalc(readAmount('ob-inc', 1e6), readAmount('ob-save', 1e6)); };
    bindAmountField('ob-inc', { unit: 1e6, empty: 'Ví dụ: 21 là 21.000.000đ', onChange: calc });
    bindAmountField('ob-save', { unit: 1e6, empty: 'Không để dành thì để trống', onChange: calc });
    calc();
  }
}

/** Báo lỗi ngay trong màn (toast nằm dưới lớp phủ này nên không thấy được). */
const showErr = (msg) => { $('#ob-err').textContent = msg; };

/** Vẽ lại sau khi chạm chip, trả lại tiêu điểm đúng chip đó cho người dùng bàn phím. */
function redrawKeep(act, n) {
  draw();
  $(`#onboard [data-act="${act}"][data-n="${CSS.escape(n)}"]`)?.focus();
}

/** Đọc ô của bước đang mở vào bản nháp; false nếu còn thiếu thông tin bắt buộc. */
function collect() {
  if (step === 0) {
    d.ten = $('#ob-ten').value.trim();
    if (!d.lifestyle) { showErr('Chọn một kiểu sống gần với bạn nhất.'); return false; }
  } else if (step === 1) {
    const inc = readAmount('ob-inc', 1e6);
    if (!inc) { showErr('Nhập thu nhập mỗi tháng để chia ngân sách.'); $('#ob-inc').focus(); return false; }
    d.thu_nhap = inc;
    d.tiet_kiem = Math.min(readAmount('ob-save', 1e6), inc);
  }
  return true;
}

function pickLifestyle(id) {
  d.ten = $('#ob-ten')?.value.trim() ?? d.ten;
  if (d.fresh && d.lifestyle !== id) d.cats = presetCategories(id);
  d.lifestyle = id; step = 1; draw();
}

function addName(list, input) {
  const name = input.value.replace(/[|,\n]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name) { input.focus(); return false; }
  if (!list.some((n) => n.toLowerCase() === name.toLowerCase())) list.push(name);
  return name;
}

function finish() {
  const ops = onboardingOps(d);
  writeJSON(FLAG, true);
  if (ops.length) enqueue(ops);
  ops.filter((o) => o.op === 'profile').forEach((o) => updateUser(o.data));
  close();
  toast(`Sẵn sàng. Tháng này được tiêu <b>${fmtShort(spendable(d))}</b>.`);
}

const BEHIND = '.app-main, .tabbar, .toast';
const close = () => { $('#onboard').hidden = true; document.querySelectorAll(BEHIND).forEach((el) => el.removeAttribute('inert')); };

export function openOnboarding() {
  step = 0; drawnStep = -1;
  d = draft();
  $('#onboard').hidden = false;
  document.querySelectorAll(BEHIND).forEach((el) => el.setAttribute('inert', ''));
  draw();
}

function onInput(e) {
  const t = e.target;
  if (!d || !t.closest('#onboard')) return;
  if (t.dataset.bal !== undefined) {
    const v = undots(t.value); t.value = dots(v);
    d.src.bal[t.dataset.bal] = v; d.src.balTouched.add(t.dataset.bal);
  } else if (t.dataset.fa !== undefined) {
    const v = undots(t.value); t.value = dots(v);
    d.fixed[Number(t.dataset.fa)].so_tien = v;
    $('#ob-calc').innerHTML = fixedCalc(d);
  } else if (t.dataset.fi !== undefined) {
    const f = d.fixed[Number(t.dataset.fi)];
    f.on = t.checked;
    const amt = $(`[data-fa="${t.dataset.fi}"]`);
    amt.disabled = !f.on;
    if (f.on && !f.so_tien) amt.focus();
    $('#ob-calc').innerHTML = fixedCalc(d);
  } else if (t.id === 'ob-resplit') {
    d.resplit = t.checked; draw();
  }
}

export function initOnboarding() {
  const root = $('#onboard');
  // Người mới đã thiết lập xong ở máy khác (lần tải lại báo về): đóng, không gửi bản nháp cũ đè lên.
  subscribe(() => {
    if (d?.newUser && !root.hidden && getSession()?.onboarded === true) { writeJSON(FLAG, true); d = null; close(); }
  });
  root.addEventListener('input', (e) => { if (e.target.type !== 'checkbox') onInput(e); });
  root.addEventListener('change', (e) => { if (e.target.type === 'checkbox') onInput(e); });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const add = { 'ob-new-cat': 'ob-cat-add', 'ob-new-src': 'ob-src-add' }[e.target.id];
    if (add) { e.preventDefault(); root.querySelector(`[data-act="${add}"]`).click(); }
  });
  onAct({
    'ob-next': (el, e) => {
      const now = Date.now();
      if (e.isTrusted && now - lastNext < 400) return; // chạm 2 lần không được nhảy qua một bước
      lastNext = now;
      if (!collect()) return;
      if (step < LAST) { step++; draw(); } else finish();
    },
    'ob-back': () => { collect(); step = Math.max(0, step - 1); draw(); },
    'ob-skip': () => { markDone(); close(); },
    'ob-life': (el) => pickLifestyle(el.dataset.id),
    'ob-cat': (el) => {
      const n = el.dataset.n;
      d.cats = d.cats.includes(n) ? d.cats.filter((x) => x !== n) : [...d.cats.filter((x) => x !== 'Khác'), n, 'Khác'];
      redrawKeep('ob-cat', n);
    },
    'ob-cat-add': () => {
      const list = d.cats.filter((x) => x !== 'Khác');
      if (addName(list, $('#ob-new-cat'))) { d.cats = [...list, 'Khác']; draw(); $('#ob-new-cat').focus(); }
    },
    'ob-src': (el) => {
      const n = el.dataset.n; const s = d.src.sources;
      if (s.includes(n) && s.length === 1) { showErr('Cần ít nhất một nguồn tiền.'); return; }
      d.src.sources = s.includes(n) ? s.filter((x) => x !== n) : [...s, n];
      redrawKeep('ob-src', n);
    },
    'ob-src-add': () => {
      const input = $('#ob-new-src');
      const typed = input.value.trim();
      if (typed && !d.src.sources.some((x) => x.toLowerCase() === typed.toLowerCase()) && sourceTaken(d.src, typed)) {
        showErr('Tên này đang là tên một thẻ tín dụng.'); return;
      }
      const name = addName(d.src.sources, input);
      if (name && !d.allSources.includes(name)) d.allSources.push(name);
      if (name) { draw(); $('#ob-new-src').focus(); }
    },
    'onboard-again': openOnboarding,
  });
}
