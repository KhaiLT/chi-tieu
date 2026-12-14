// Màn đăng nhập: email → mã 6 số gửi qua email (không mật khẩu). Nút chính luôn ở đáy (vùng ngón cái).
// Đăng nhập xong trang tải lại để mọi module đọc đúng vùng dữ liệu của người vừa đăng nhập.
import { startLogin, verifyLogin, getSession, saveNow, pendingCount } from '../core.js';
import { $, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';

const RESEND_SEC = 60;
const BEHIND = '.app-main, .tabbar, .toast, #onboard';
let step = 'email';
let email = '';
let busy = false;
let resendAt = 0;
let timer = 0;
let opts = { reason: '', dismissible: false };
let switchOk = ''; // email khác đã được xác nhận dù người trước còn khoản chưa gửi

function errorText(e) {
  if (e.code === 'network') {
    return navigator.onLine === false ? 'Cần có mạng để đăng nhập.' : 'Không kết nối được máy chủ, thử lại sau ít phút.';
  }
  return e.message || 'Có lỗi, thử lại sau.';
}

function emailHTML() {
  return `<h1>Đăng nhập</h1>
    <p>Nhập email của bạn, app gửi mã 6 số để đăng nhập. Không cần mật khẩu.</p>
    ${opts.reason ? `<p class="login-note">${icon('info')}<span>${esc(opts.reason)}</span></p>` : ''}
    <label class="field"><span>Email</span>
      <input class="input" id="lg-email" type="email" inputmode="email" autocomplete="email" autocapitalize="off"
        spellcheck="false" enterkeyhint="send" value="${esc(email)}"></label>`;
}

function codeHTML() {
  return `<h1>Nhập mã 6 số</h1>
    <p>Đã gửi tới <b>${esc(email)}</b>. Mã hết hạn sau 10 phút; không thấy thư thì xem cả mục Spam.</p>
    <label class="field"><span>Mã đăng nhập</span>
      <input class="input login-code" id="lg-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"
        pattern="[0-9]*" enterkeyhint="go"></label>
    <div class="login-links">
      <button class="link-btn" type="button" data-act="lg-resend" id="lg-resend"></button>
      <button class="link-btn" type="button" data-act="lg-change">Đổi email</button>
    </div>`;
}

function updateResend() {
  const btn = $('#lg-resend');
  if (!btn) { clearInterval(timer); return; }
  const left = Math.ceil((resendAt - Date.now()) / 1000);
  btn.disabled = left > 0;
  btn.textContent = left > 0 ? `Gửi lại mã sau ${left} giây` : 'Gửi lại mã';
}

function draw() {
  const isEmail = step === 'email';
  $('#login').innerHTML = `<div class="onboard-top"><span class="eyebrow login-brand">${icon('mail')}Chi tiêu</span>
      ${opts.dismissible ? '<button class="link-btn" type="button" data-act="lg-later">Để sau</button>' : '<span></span>'}</div>
    <form class="login-form" id="lg-form" novalidate>
      <div class="onboard-main">${isEmail ? emailHTML() : codeHTML()}
        <p class="login-err" id="lg-err" role="alert" aria-live="assertive"></p></div>
      <div class="onboard-foot">
        <button class="btn btn--primary btn--lg btn--block" type="submit" id="lg-submit">${isEmail ? 'Gửi mã' : 'Đăng nhập'}</button>
        <p class="small login-privacy">Dữ liệu của bạn nằm trong một Google Sheet riêng, do quản trị viên của ứng dụng quản lý.</p>
      </div>
    </form>`;
  clearInterval(timer);
  if (!isEmail) { updateResend(); timer = setInterval(updateResend, 1000); }
  $(isEmail ? '#lg-email' : '#lg-code').focus({ preventScroll: true });
}

const showError = (msg) => { const el = $('#lg-err'); if (el) el.textContent = msg; };

/** Chạy một bước có gọi máy chủ: khoá nút, đổi nhãn (lâu thì đổi nhãn lần hai), lỗi thì hiện ngay dưới ô nhập. */
async function run(label, fn, slowLabel = '') {
  busy = true;
  const btn = $('#lg-submit');
  const idle = btn.textContent;
  btn.disabled = true; btn.textContent = label;
  const slow = slowLabel ? setTimeout(() => { if (btn.isConnected) btn.textContent = slowLabel; }, 3000) : 0;
  try {
    await fn();
  } catch (e) {
    if (btn.isConnected) { btn.disabled = false; btn.textContent = idle; }
    showError(errorText(e));
  } finally { busy = false; clearTimeout(slow); }
}

async function submit() {
  if (busy) return;
  showError('');
  if (step === 'email') {
    const v = $('#lg-email').value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { showError('Email chưa đúng định dạng.'); $('#lg-email').focus(); return; }
    const prev = getSession()?.email;
    const n = pendingCount();
    if (prev && v !== prev && n && switchOk !== v) {
      switchOk = v;
      showError(`${n} khoản của ${prev} chưa gửi lên Sheet sẽ chờ tới khi ${prev} đăng nhập lại trên máy này. Bấm "Gửi mã" lần nữa để tiếp tục.`);
      return;
    }
    await run('Đang gửi mã…', async () => {
      await startLogin(v);
      email = v; step = 'code'; resendAt = Date.now() + RESEND_SEC * 1000;
      draw();
    });
    return;
  }
  const code = $('#lg-code').value.replace(/\D/g, '');
  if (code.length !== 6) { showError('Mã gồm 6 chữ số.'); $('#lg-code').focus(); return; }
  // Người mới: máy chủ tạo Google Sheet riêng, có thể mất vài chục giây
  await run('Đang đăng nhập…', async () => {
    await verifyLogin(email, code);
    saveNow();
    location.reload();
  }, 'Đang chuẩn bị sổ chi tiêu của bạn…');
}

async function resend() {
  if (busy || Date.now() < resendAt) return;
  showError('');
  busy = true;
  try {
    await startLogin(email);
    resendAt = Date.now() + RESEND_SEC * 1000;
    updateResend();
    showError('Đã gửi mã mới.');
  } catch (e) { showError(errorText(e)); } finally { busy = false; }
}

function close() {
  clearInterval(timer);
  $('#login').hidden = true;
  $('#onboard').removeAttribute('inert');
  // Đang mở hướng dẫn thì phần phía sau vẫn bị khoá (hướng dẫn tự mở khoá khi đóng)
  if ($('#onboard').hidden) document.querySelectorAll(BEHIND).forEach((el) => el.removeAttribute('inert'));
}

/**
 * @param {{reason?:string, dismissible?:boolean}} o reason: vì sao phải đăng nhập (phiên hết hạn…);
 *   dismissible: cho đóng để dùng tiếp trên máy (dữ liệu vẫn chờ gửi) khi đã có dữ liệu.
 */
export function openLogin(o = {}) {
  opts = { reason: o.reason || '', dismissible: Boolean(o.dismissible) };
  email = email || getSession()?.email || '';
  step = 'email';
  $('#login').hidden = false;
  document.querySelectorAll(BEHIND).forEach((el) => el.setAttribute('inert', ''));
  draw();
}

export const isLoginOpen = () => !$('#login').hidden;

export function initLogin() {
  const root = $('#login');
  root.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  root.addEventListener('input', (e) => {
    if (e.target.id !== 'lg-code') return;
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6);
    if (e.target.value.length === 6) submit(); // iOS tự điền mã từ Mail: đăng nhập luôn
  });
  onAct({
    'lg-resend': resend,
    'lg-change': () => { step = 'email'; draw(); },
    'lg-later': close,
  });
}
