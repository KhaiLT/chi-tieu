// Gọi Web App Apps Script: mọi yêu cầu là POST text/plain (không cần CORS preflight), trả JSON { ok, … }.
import { API_URL } from './app-config.js';
import { readJSON } from './store.js';

export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Lỗi do phiên đăng nhập: phải đăng nhập lại, gửi lại cũng vô ích. */
export const AUTH_ERRORS = new Set(['unauthorized', 'session_expired', 'account_locked']);

export const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** app-config.js trước; máy đã dùng bản một người dùng thì còn nhớ URL cũ (ct.config) nên vẫn nâng cấp được. */
export const apiUrl = () => API_URL || readJSON('ct.config', {}).url || '';

export async function post(body, { timeout = 25000 } = {}) {
  if (typeof window !== 'undefined' && window.__demo) throw new ApiError('demo', 'Bản mẫu không gọi máy chủ');
  const url = apiUrl();
  if (!url) throw new ApiError('no_url', 'Chưa cấu hình địa chỉ máy chủ (js/app-config.js)');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      method: 'POST', redirect: 'follow', signal: ctrl.signal, cache: 'no-store',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    let json;
    try { json = JSON.parse(await res.text()); } catch {
      throw new ApiError('bad_response', 'Máy chủ trả về dữ liệu không đọc được');
    }
    if (!json.ok) throw new ApiError(json.error || 'error', json.message || 'Máy chủ báo lỗi');
    return json;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError('network', online() ? 'Không kết nối được máy chủ' : 'Ngoại tuyến');
  } finally { clearTimeout(timer); }
}
