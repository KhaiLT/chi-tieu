// Thao tác với thẻ tín dụng: thêm / sửa / xoá thẻ, tất toán kỳ, số dư tài khoản và tiền khả dụng.
// Thẻ lưu ở cài đặt "the_tin_dung" (đồng bộ mọi máy), lần tất toán lưu ở sheet TatToan.
// Tất toán không phải khoản chi: tiền đã trừ vào ngân sách tháng từ lúc quẹt thẻ, nên không ghi vào GiaoDich.
import { state, creditCards, accounts } from './store.js';
import { enqueue } from './sync.js';
import { saveSettings } from './actions.js';
import { uid, todayISO } from './format.js';
import { nowStamp } from './calc-habits.js';
import {
  cardStatus, defaultStart, serializeCreditCards, slugId, cardNames, materializeCards, isLegacySettings,
} from './calc-credit-cards.js';
import { parseBalances, currentBalance, availableCash } from './calc-account-balances.js';
import { owedByMe } from './calc-debt.js';

export const cardStatuses = (today = todayISO()) => creditCards().map((c) => cardStatus(c, state, today));

const materialized = () => materializeCards(creditCards(), todayISO());
const isLegacy = () => isLegacySettings(state.settings);

/** Hoàn tác lần lưu thẻ đầu tiên trên dữ liệu cũ: Sheet không xoá được khoá, nên ghi lại đúng các thẻ tạm lúc trước. */
export const cardUndoDefaults = () => ({ the_tin_dung: serializeCreditCards(materialized()) });

/** Ghi danh sách thẻ; danh_sach_nguon chỉ còn tài khoản (bỏ tên kiểu cũ "Thẻ tín dụng" đã thành thẻ). */
function write(list) {
  const patch = { the_tin_dung: serializeCreditCards(list) };
  const names = new Set(list.flatMap(cardNames));
  const all = String(state.settings.danh_sach_nguon || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (all.some((n) => names.has(n))) patch.danh_sach_nguon = all.filter((n) => !names.has(n)).join(', ');
  return saveSettings({ ...state.settings, ...patch }, [], cardUndoDefaults());
}

/** Lưu khi dữ liệu còn ở dạng cũ: chuyển các thẻ tạm thành danh sách thẻ thật (dùng chung khi lưu nguồn tiền). */
export const legacyCardsPatch = () => (isLegacy() && creditCards().length
  ? { the_tin_dung: serializeCreditCards(materialized()) } : {});

/** Tên đã dùng cho tài khoản, thẻ khác hoặc tên cũ của thẻ khác: giao dịch tìm thẻ theo tên nguồn nên không được trùng. */
export function nameTaken(name, exceptId = '') {
  const n = name.trim().toLowerCase();
  return accounts().some((a) => a.toLowerCase() === n)
    || creditCards().some((c) => c.id !== exceptId && cardNames(c).some((x) => x.toLowerCase() === n));
}

/**
 * Thêm hoặc sửa thẻ. Đổi tên thì giữ tên cũ để các khoản đã ghi bằng tên cũ vẫn thuộc thẻ này.
 * @returns {{undo: Function|null, card: object}}
 */
export function upsertCard(input) {
  const list = materialized();
  const i = list.findIndex((c) => c.id === input.id);
  let card;
  if (i >= 0) {
    const old = list[i];
    const ten_cu = old.ten !== input.ten ? [...old.ten_cu.filter((n) => n !== input.ten), old.ten] : old.ten_cu;
    card = { ...old, ...input, ten_cu, legacy: false };
    // Thẻ tạm từ dữ liệu cũ lần đầu được đặt đúng ngày chốt/tất toán: tính lại ngày bắt đầu theo lịch thật
    const wasLegacy = creditCards().find((c) => c.id === old.id)?.legacy;
    card.bat_dau = wasLegacy ? defaultStart(card, todayISO()) : old.bat_dau;
    list[i] = card;
  } else {
    const id = list.some((c) => c.id === slugId(input.ten)) ? uid('c') : slugId(input.ten);
    card = { ten_cu: [], ...input, id, legacy: false };
    card.bat_dau = defaultStart(card, todayISO());
    list.push(card);
  }
  return { undo: write(list), card };
}

export function deleteCard(id) {
  const list = materialized().filter((c) => c.id !== id);
  return write(list);
}

/**
 * Đánh dấu đã tất toán toàn bộ dư nợ đã chốt của thẻ, trả từ tài khoản `nguon`.
 * @returns {{amount:number, undo:Function}|null}
 */
export function payCard(cardId, nguon) {
  const card = creditCards().find((c) => c.id === cardId);
  if (!card) return null;
  const s = cardStatus(card, state, todayISO());
  if (s.pending <= 0) return null;
  const extra = isLegacy() ? legacyCardsPatch() : null; // chốt thẻ tạm trước, kẻo ngày bắt đầu còn trôi
  const undoCards = extra?.the_tin_dung ? saveSettings({ ...state.settings, ...extra }, [], cardUndoDefaults()) : null;
  const row = {
    id: uid('p'), the: card.id, ten_the: card.ten, ky: s.lastClose, so_tien: s.pending,
    nguon, ngay: todayISO(), tao_luc: nowStamp(),
  };
  enqueue([{ op: 'upsert', sheet: 'pay', row }]);
  return {
    amount: s.pending,
    undo: () => { enqueue([{ op: 'delete', sheet: 'pay', id: row.id }]); undoCards?.(); },
  };
}

/** Số dư từng tài khoản (chỉ tài khoản đã nhập số dư), kèm số dư hiện tại sau các khoản ghi sau đó. */
export function balances() {
  const names = new Set(accounts());
  return parseBalances(state.settings.so_du)
    .filter((b) => names.has(b.nguon))
    .map((b) => ({ ...b, current: currentBalance(b, state) }));
}

/** null khi chưa nhập số dư tài khoản nào (không đủ dữ liệu để tính). */
export function cashPosition(statuses = cardStatuses()) {
  const list = balances();
  const owing = owedByMe(state.debts).filter((d) => !d.da_tra).reduce((s, d) => s + d.so_tien, 0);
  return list.length ? { ...availableCash(list, statuses, state.settings.tiet_kiem, owing), balances: list } : null;
}

/** Tài khoản hay dùng để trả thẻ: lần tất toán gần nhất, nếu không thì tài khoản đầu tiên. */
export function lastPaySource() {
  const names = accounts();
  const last = [...state.payments].sort((a, b) => String(b.tao_luc).localeCompare(String(a.tao_luc)))
    .find((p) => names.includes(p.nguon));
  return last?.nguon || names[0] || '';
}
