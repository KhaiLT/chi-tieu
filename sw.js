// Service worker: cache giao diện để mở app tức thì và dùng được khi mất mạng.
// MỖI LẦN SỬA GIAO DIỆN, TĂNG VERSION (0.0.27 → 0.0.28…) ở đây và trong js/app-version.js. Mỗi phiên bản được cache trọn bộ cùng lúc,
// nên app không bao giờ chạy lẫn file cũ với file mới; trang tự tải lại khi bản mới sẵn sàng.
const VERSION = 'chi-tieu-0.0.29';
const FONT_CACHE = 'chi-tieu-fonts';
// demo-seed.js chỉ dùng cho bản thiết kế (?demo) nên không cache.
const SHELL = [
  './', 'index.html', 'manifest.json', 'css/tokens.css', 'css/base.css', 'css/shell.css', 'css/overview.css',
  'css/entry.css', 'css/lists.css', 'css/screens.css', 'css/cards.css', 'js/actions.js', 'js/api.js', 'js/app-config.js', 'js/app-version.js', 'js/auth.js', 'js/cache-pack.js', 'js/calc-account-balances.js',
  'js/calc-amount-suggest.js', 'js/calc-card-calendar.js', 'js/calc-card-pick.js', 'js/calc-card-reminders.js', 'js/calc-credit-cards.js',
  'js/calc-daily-budget.js', 'js/calc-debt.js', 'js/calc-habits.js', 'js/calc-month.js', 'js/calc-pay-period.js', 'js/calc-salary-split.js', 'js/calc-cash-flow.js', 'js/calc-history-filter.js',
  'js/card-calendar.js', 'js/card-reminders.js', 'js/core.js', 'js/credit-cards.js', 'js/account-actions.js', 'js/salary-actions.js', 'js/defaults.js', 'js/onboarding-presets.js', 'js/onboarding-result.js', 'js/format.js', 'js/local-storage.js', 'js/main.js',
  'js/quick-cards.js', 'js/quick-parse.js', 'js/screens/debts.js', 'js/screens/debts-paid.js', 'js/debt-cleanup.js', 'js/screens/history.js', 'js/screens/history-filters.js',
  'js/screens/login.js', 'js/screens/onboarding.js', 'js/screens/onboarding-steps.js', 'js/screens/overview-sections.js', 'js/screens/overview-today.js', 'js/screens/overview-todo.js',
  'js/screens/overview.js', 'js/screens/report.js', 'js/screens/settings-plan.js', 'js/screens/settings-sections.js',
  'js/screens/settings-sources.js', 'js/screens/settings-low-money.js', 'js/screens/settings-version.js', 'js/screens/settings.js', 'js/sheets/add-sheet.js', 'js/sheets/accounts-forms.js', 'js/sheets/accounts-sheet.js', 'js/sheets/salary-form.js', 'js/sheets/cash-flow-sheet.js', 'js/sheets/admin-users-sheet.js',
  'js/sheets/calendar-section.js', 'js/sheets/credit-card-form.js', 'js/sheets/credit-cards-sheet.js', 'js/sheets/debt-forms.js', 'js/sheets/logout-sheet.js', 'js/sheets/owe-form.js', 'js/sheets/repay-sheet.js',
  'js/sheets/quick-cards-sheet.js', 'js/sheets/reminders-sheet.js', 'js/sheets/spend-detail.js',
  'js/sheets/spend-quick.js', 'js/store.js', 'js/sync-queue.js', 'js/sync.js', 'js/ui/amount-field.js', 'js/ui/card-pick.js',
  'js/ui/dom.js', 'js/ui/help-tip.js', 'js/ui/icons.js', 'js/ui/parts.js', 'js/ui/sheet.js', 'js/ui/swipe.js', 'js/ui/toast.js',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/favicon-32.png',
];

self.addEventListener('install', (ev) => {
  // cache: 'reload' bỏ qua cache HTTP của trình duyệt (GitHub Pages để 10 phút) → lấy đúng bản mới.
  ev.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== FONT_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/** Chỉ địa chỉ của chính app (thư mục gốc, index.html) mới trả về khung app đã cache;
 * trang khác cùng tên miền (ví dụ design/) đi thẳng ra mạng, nếu không sẽ nhận nhầm khung app. */
function isAppPage(url) {
  const root = new URL(self.registration.scope).pathname;
  return url.pathname === root || url.pathname === `${root}index.html`;
}

async function fromShell(req, url) {
  const cache = await caches.open(VERSION);
  const key = req.mode === 'navigate' && isAppPage(url) ? 'index.html' : req;
  const cached = await cache.match(key, { ignoreSearch: true });
  return cached || fetch(req);
}

async function fromFontCache(req) {
  const cache = await caches.open(FONT_CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') await cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && !url.pathname.endsWith('/exec')) ev.respondWith(fromShell(req, url));
  else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) ev.respondWith(fromFontCache(req));
  // Apps Script (script.google.com) luôn đi thẳng ra mạng, không cache.
});

// Chạm thông báo nhắc hạn thẻ: đưa app lên và mở đúng thẻ (link nằm trong data.hash, dạng #the-tin-dung/<id>).
self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  const hash = String(ev.notification.data?.hash || '');
  const scope = self.registration.scope;
  ev.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => w.url.startsWith(scope));
    if (win) {
      await win.focus();
      win.postMessage({ type: 'open', hash });
      return;
    }
    await self.clients.openWindow(scope + hash);
  })());
});
