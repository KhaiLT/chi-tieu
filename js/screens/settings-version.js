import { APP_VERSION } from '../app-version.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';

export const versionHTML = () => `<button class="set-link" type="button" data-act="app-update">${icon('info')}<span class="set-link-k">Phiên bản</span><span class="set-link-v">${APP_VERSION}</span></button>`;

export async function checkForUpdate() {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) { toast(`Đang dùng bản ${APP_VERSION}`); return; }
  try {
    await registration.update();
  } catch {
    toast('Chưa kiểm tra được bản mới, xem lại kết nối');
    return;
  }
  toast(registration.installing || registration.waiting
    ? 'Có bản mới, đang tải. App tự mở lại khi xong.' : `Đang dùng bản mới nhất, ${APP_VERSION}`);
}
