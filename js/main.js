// Khởi động giao diện mới: điều hướng theo hash (#tong-quan, #no, #lich-su, #cai-dat, #ghi), thanh tab, vẽ lại khi dữ liệu đổi.
import {
  state, view, subscribe, notify, loadCache, saveNow, startSync, retryRejected, refresh, todayISO,
  viewPeriod, goPeriod, setCycleView,
  addFixedForMonth, debtorGroups, fmtShort, isLoggedIn, isAuthBlocked, onAuthLost, pendingCount, onStorageFull,
} from './core.js';
import { $, $$, initActs, onAct } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { initToast, toast, isToastShown } from './ui/toast.js';
import { initSheet, closeSheet, isSheetOpen } from './ui/sheet.js';
import { initHelp } from './ui/help-tip.js';
import { initAddSheet, openAdd } from './sheets/add-sheet.js';
import { openCards } from './sheets/quick-cards-sheet.js';
import { renderOverview } from './screens/overview.js';
import { renderDebts, initDebts } from './screens/debts.js';
import { initRepay } from './sheets/repay-sheet.js';
import { renderHistory, initHistory } from './screens/history.js';
import { renderSettings, initSettings, openSettingsEditor } from './screens/settings.js';
import { openReport } from './screens/report.js';
import { initCreditSheet, openCreditSheet } from './sheets/credit-cards-sheet.js';
import { initAccountsSheet } from './sheets/accounts-sheet.js';
import { initCashFlowSheet } from './sheets/cash-flow-sheet.js';
import { initCardForm } from './sheets/credit-card-form.js';
import { initReminders } from './sheets/reminders-sheet.js';
import { initAdminUsers, openAdminUsers } from './sheets/admin-users-sheet.js';
import { checkReminders } from './card-reminders.js';
import { syncCalendar } from './card-calendar.js';
import { initOnboarding, openOnboarding, needsOnboarding, isOnboardingOpen } from './screens/onboarding.js';
import { initLogin, openLogin, isLoginOpen } from './screens/login.js';

const ROUTES = {
  'tong-quan': { render: renderOverview, label: 'Tổng quan', ic: 'gauge' },
  no: { render: renderDebts, label: 'Nợ', ic: 'people' },
  'lich-su': { render: renderHistory, label: 'Lịch sử', ic: 'ledger' },
  'cai-dat': { render: renderSettings, label: 'Cài đặt', ic: 'sliders' },
};
let current = 'tong-quan';

function tabHTML(key) {
  const r = ROUTES[key];
  return `<a class="tab" href="#${key}" data-route="${key}">${icon(r.ic)}<span>${r.label}</span>${key === 'no' ? '<b class="tab-badge" hidden></b>' : ''}</a>`;
}

function drawTabbar() {
  $('#tabbar').innerHTML = `${tabHTML('tong-quan')}${tabHTML('no')}
    <button class="tab-add" type="button" data-act="open-entry" aria-label="Ghi khoản chi">${icon('plus')}</button>
    ${tabHTML('lich-su')}${tabHTML('cai-dat')}`;
}

function updateTabs() {
  $$('.tab').forEach((t) => {
    if (t.dataset.route === current) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  const n = debtorGroups(state.debts).length;
  const badge = $('.tab-badge');
  badge.hidden = !n;
  badge.textContent = n;
  badge.closest('.tab').setAttribute('aria-label', n ? `Nợ, ${n} người đang nợ bạn` : 'Nợ');
}

function render() {
  viewPeriod();
  try { ROUTES[current].render($(`#v-${current}`)); } catch (e) { console.error('Lỗi vẽ màn hình', current, e); }
  updateTabs();
}

function go(route) {
  const changed = route !== current;
  current = ROUTES[route] ? route : 'tong-quan';
  document.body.dataset.route = current;
  $$('.view').forEach((v) => { v.hidden = v.id !== `v-${current}`; });
  if (changed) window.scrollTo(0, 0);
  render();
}

function onHash() {
  let h = location.hash.slice(1);
  try { h = decodeURIComponent(h); } catch { h = ''; }
  if (h === 'ghi') {
    // Phím tắt "Thêm vào Màn hình chính" trỏ tới #ghi: mở thẳng sheet ghi chi tiêu
    history.replaceState(null, '', `#${current}`);
    go(current);
    openAdd('chi', { focus: true });
    return;
  }
  if (h.startsWith('the-tin-dung')) {
    // Chạm thông báo nhắc hạn: #the-tin-dung/<id thẻ>[/tra] mở sheet thẻ (mở sẵn phần xác nhận tất toán)
    const [, cardId = '', act = ''] = h.split('/');
    history.replaceState(null, '', `#${current}`);
    go(current);
    openCreditSheet({ cardId, pay: act === 'tra' });
    return;
  }
  closeSheet();
  go(h || 'tong-quan');
}

/** Phiên hết hạn / bị khoá giữa chừng: mời đăng nhập lại, vẫn cho dùng tiếp trên máy (thao tác nằm trong hàng đợi). */
function relogin(code) {
  const n = pendingCount();
  const reason = code === 'account_locked'
    ? 'Tài khoản đã bị khoá. Hãy liên hệ quản trị viên.'
    : `Phiên đăng nhập đã hết. Đăng nhập lại để tiếp tục đồng bộ${n ? `, ${n} khoản đang chờ sẽ được gửi` : ''}.`;
  openLogin({ reason, dismissible: true });
}

function initShellActs() {
  onAct({
    month: (el) => goPeriod(Number(el.dataset.step)),
    'pay-cycle': (el) => setCycleView(el.dataset.on === '1'),
    'sync-now': () => { if (isAuthBlocked()) relogin(); else { retryRejected(); refresh(); } },
    'open-login': () => (isAuthBlocked() ? relogin() : openLogin({ dismissible: true })),
    'add-fixed': () => {
      const r = addFixedForMonth(viewPeriod());
      if (r.count) toast(`Đã thêm <b>${r.count} khoản cố định</b> · ${fmtShort(r.total)}`, { undo: r.undo });
    },
    'open-report': () => openReport(viewPeriod()),
    'scroll-to': (el) => document.getElementById(el.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    'close-sheet-go': (el) => { closeSheet(); location.hash = `#${el.dataset.to}`; },
  });
  // Chạm lại tab đang mở: cuộn lên đầu (thói quen iOS)
  $('#tabbar').addEventListener('click', (e) => {
    const t = e.target.closest('.tab');
    if (t?.dataset.route === current) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });
}

let today = todayISO();

/** App để mở qua nửa đêm: mức tiêu của ngày (và kỳ đang xem, nếu là kỳ hiện tại) chuyển sang hôm nay. */
function checkDayChange() {
  const now = todayISO();
  if (now === today) return;
  today = now;
  notify();
}

const isUserBusy = () => isSheetOpen() || isLoginOpen() || isOnboardingOpen() || isToastShown();

function reloadWhenIdle() {
  if (isUserBusy()) { setTimeout(reloadWhenIdle, 1000); return; }
  saveNow();
  location.reload();
}

function checkForUpdateOnReturn(registration) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {});
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  // Có bản mới đã cài xong → tải lại trang một lần để dùng trọn bộ file mới
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    reloadWhenIdle();
  });
  // Chạm thông báo khi app đang mở: service worker gửi link (#the-tin-dung/…) sang trang
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'open' && String(e.data.hash).startsWith('#')) location.hash = e.data.hash;
  });
  navigator.serviceWorker.register('sw.js').then(checkForUpdateOnReturn).catch((e) => console.warn('Không đăng ký được service worker', e));
}

async function boot() {
  const params = new URLSearchParams(location.search);
  const theme = params.get('theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  if (params.has('wire')) document.documentElement.classList.add('wire');

  drawTabbar();
  initActs(); initToast(); initSheet(); initHelp(); initAddSheet(); initShellActs();
  initDebts($('#v-no')); initRepay(); initHistory($('#v-lich-su')); initSettings(); initOnboarding();
  initCreditSheet(); initAccountsSheet();
  initCashFlowSheet(); initCardForm(); initReminders(); initLogin(); initAdminUsers();
  subscribe(render);
  let warnedFull = false;
  onStorageFull(() => {
    if (warnedFull) return;
    warnedFull = true;
    toast('Bộ nhớ trên máy đã đầy. Hãy giữ kết nối mạng để khoản vừa ghi được gửi lên Sheet.', { ms: 9000 });
  });

  const demo = params.has('demo') ? await import('./demo-seed.js') : null;
  const loggedIn = isLoggedIn();
  if (demo) demo.seed(params);
  else if (!loggedIn) registerServiceWorker();
  else {
    onAuthLost((e) => relogin(e.code));
    loadCache(); startSync(); registerServiceWorker();
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { checkDayChange(); checkReminders(); syncCalendar(); } });
    setInterval(checkDayChange, 60000);
    // Nhắc hạn thẻ: kiểm tra khi mở app và sau mỗi lần dữ liệu đổi (đồng bộ xong, vừa tất toán…)
    let remindTimer = 0;
    // Ghi chi / tất toán / sửa thẻ: cập nhật nhắc trên máy và Google Lịch (chỉ gửi khi danh sách hạn đổi)
    subscribe(() => { clearTimeout(remindTimer); remindTimer = setTimeout(() => { checkReminders(); syncCalendar(); }, 1500); });
  }

  window.addEventListener('hashchange', onHash);
  onHash();
  if (demo) demo.show(params, { openAdd, openReport, openOnboarding, openLogin, go, openCards, openSettingsEditor, openCreditSheet, openAdminUsers });
  else if (!loggedIn) openLogin();
  else if (needsOnboarding()) openOnboarding();
}

boot();
