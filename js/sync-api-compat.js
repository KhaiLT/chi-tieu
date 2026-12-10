// Tương thích Web App cũ: bản Code.gs trước khi có thẻ tín dụng không trả `v`,
// bỏ qua khoá cài đặt mới và từ chối bảng TatToan.

/** Phiên bản Code.gs hiểu thẻ tín dụng, số dư và tất toán. */
export const API_VERSION = 2; // bản tối thiểu cho thẻ, số dư, tất toán (Google Lịch cần 3, xem card-calendar.js)
export const NEW_SETTING_KEYS = ['the_tin_dung', 'so_du'];

/** Thao tác chỉ bản Web App mới lưu được. */
export const needsNewApi = (op) => op.sheet === 'pay'
  || (op.op === 'settings' && NEW_SETTING_KEYS.some((k) => k in (op.data || {})));

/** Tách khoá cài đặt mới ra khỏi thao tác settings để phần còn lại gửi được lên bản cũ. */
export function splitForOldApi(op, newUid) {
  if (op.op !== 'settings' || !needsNewApi(op)) return [op];
  const keep = {}; const hold = {};
  for (const [k, v] of Object.entries(op.data || {})) (NEW_SETTING_KEYS.includes(k) ? hold : keep)[k] = v;
  if (!Object.keys(keep).length) return [op];
  return [{ ...op, uid: newUid(), data: keep }, { ...op, data: hold }];
}
