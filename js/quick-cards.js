// Thẻ ghi nhanh do người dùng tự quản (thêm / sửa / xoá). Chưa tuỳ chỉnh lần nào thì lưới dùng nút tự học.
// Lưu ở localStorage của máy và gửi lên Sheet bằng khoá cài đặt "the_nhanh" (mỗi dòng "Tên | số tiền | nhóm | nguồn"),
// nên mọi máy dùng chung một bộ thẻ; Sheet đã có khoá thì ưu tiên Sheet (bản trên máy chỉ để dùng khi chưa kết nối).
import { state, readJSON, writeJSON, saveSettings, quickButtons, todayISO } from './core.js';

const LOCAL_KEY = 'ct.ui.quick-cards';
export const MAX_CARDS = 8; // 2 hàng × 4: vừa vùng ngón cái, không đẩy ô gõ lên quá cao

const clean = (s) => String(s || '').replace(/[|\n]/g, ' ').replace(/\s+/g, ' ').trim();
const keyOf = (c) => `${c.nhom}|${c.so_tien}|${clean(c.ghi_chu).toLowerCase()}`;

export function parseCards(text) {
  return String(text || '').split('\n').map((line) => {
    const [ghi_chu, tien, nhom, nguon] = line.split('|').map((s) => (s || '').trim());
    return { ghi_chu, so_tien: Math.round(Number(String(tien).replace(/[^\d]/g, ''))) || 0, nhom, nguon: nguon || '' };
  }).filter((c) => c.ghi_chu && c.so_tien > 0 && c.nhom);
}

export const serializeCards = (list) => list
  .map((c) => [clean(c.ghi_chu), Math.round(c.so_tien), clean(c.nhom), clean(c.nguon)].join(' | ')).join('\n');

/** Danh sách thẻ đã tuỳ chỉnh, hoặc null nếu người dùng chưa từng sửa. */
export function customCards() {
  const fromSheet = state.settings.the_nhanh;
  const local = readJSON(LOCAL_KEY, null);
  const text = typeof fromSheet === 'string' ? fromSheet : local;
  return typeof text === 'string' ? parseCards(text).slice(0, MAX_CARDS) : null;
}

/** Nút tự học có thể không có ghi chú: thẻ luôn mang tên (mặc định = tên nhóm), giống chữ đang hiện trên lưới. */
const asCard = ({ ghi_chu, so_tien, nhom, nguon }) => ({ ghi_chu: ghi_chu || nhom, so_tien, nhom, nguon: nguon || '' });

/** Thẻ hiện trên lưới: thẻ tự quản, nhóm đã bị xoá thì bỏ qua. */
export function gridCards(categories) {
  const own = customCards();
  if (!own) return quickButtons(state, categories, todayISO(), MAX_CARDS);
  return own.filter((c) => categories.includes(c.nhom)).slice(0, MAX_CARDS);
}

/** Khởi tạo danh sách sửa được: lần đầu chụp lại đúng những gì lưới đang hiện. */
export const editableCards = (categories) => (customCards() ?? gridCards(categories)).map(asCard);

/** Tổ hợp hay ghi (≥ 2 lần / 60 ngày) chưa có thẻ: gợi ý thêm bằng một chạm. */
export function cardSuggestions(list, categories, limit = 4) {
  const have = new Set(list.map(keyOf));
  return quickButtons(state, categories, todayISO(), 24)
    .filter((b) => b.learned).map(asCard)
    .filter((c) => !have.has(keyOf(c)))
    .slice(0, limit);
}

export const hasDuplicate = (list, card, skip = -1) => list.some((c, i) => i !== skip && keyOf(c) === keyOf(card));

/** Ghi danh sách mới (hoàn tác nằm ở màn quản lý: đưa thẻ vừa xoá về đúng chỗ rồi ghi lại). */
export function saveCards(list) {
  const text = serializeCards(list.slice(0, MAX_CARDS));
  writeJSON(LOCAL_KEY, text);
  saveSettings({ ...state.settings, the_nhanh: text }, []); // chỉ gửi khoá đã đổi
}
