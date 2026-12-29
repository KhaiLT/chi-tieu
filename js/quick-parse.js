// Tách câu gõ nhanh "cafe 35 thẻ" → { so_tien, nhom, nguon, ghi_chu }.
import { stripAccents, capitalize } from './format.js';
import { CATEGORY_RULES, SOURCE_RULES } from './defaults.js';

const UNIT_JOIN = /(\d)\s+(k|nghìn|ngàn|tr|triệu|củ|đ|vnđ|vnd)(?=\s|$)/gi;
const FILLERS = new Set(['bằng', 'bang', 'qua', 'trả', 'tra']);

/** Đọc 1 token số tiền. Trả { value, explicit } hoặc null. */
export function parseAmountToken(token) {
  const t = token.toLowerCase();
  const num = (s) => parseFloat(s.replace(',', '.'));
  let m;
  if ((m = t.match(/^(\d+)tr(\d{1,3})$/))) {
    return { value: Number(m[1]) * 1e6 + Number(m[2]) * 10 ** (6 - m[2].length), explicit: true };
  }
  if ((m = t.match(/^(\d+(?:[.,]\d+)?)(tr|triệu|củ)$/))) return { value: num(m[1]) * 1e6, explicit: true };
  if ((m = t.match(/^(\d+(?:[.,]\d+)?)(k|nghìn|ngàn)$/))) return { value: num(m[1]) * 1e3, explicit: true };
  if ((m = t.match(/^(\d{1,3}(?:[.,]\d{3})+)(đ|vnđ|vnd)?$/))) {
    return { value: Number(m[1].replace(/[.,]/g, '')), explicit: true };
  }
  if ((m = t.match(/^(\d+)(đ|vnđ|vnd)$/))) return { value: Number(m[1]), explicit: true };
  if ((m = t.match(/^(\d+(?:[.,]\d+)?)$/))) {
    const v = num(m[1]);
    return { value: v < 1000 ? v * 1000 : v, explicit: false };
  }
  return null;
}

const hasAccent = (w) => stripAccents(w) !== w;
const wordMatch = (word, kw, strict) => word === kw || (!strict && !hasAccent(word) && word === stripAccents(kw));

/** Tìm cụm từ khoá trong mảng từ; trả [vị trí, độ dài] hoặc null. */
function findPhrase(words, phrase, strict = false) {
  const kws = phrase.split(' ');
  for (let i = 0; i + kws.length <= words.length; i++) {
    if (kws.every((kw, j) => words[i + j] && wordMatch(words[i + j], kw, strict))) return [i, kws.length];
  }
  return null;
}

/** Áp danh sách quy tắc theo thứ tự; trả { name, pos } của quy tắc đầu tiên khớp. */
function matchRules(words, rules, strict = false) {
  for (const [name, keywords] of rules) {
    for (const kw of keywords) {
      const pos = findPhrase(words, kw, strict);
      if (pos) return { name, pos };
    }
  }
  return null;
}

/** Như matchRules nhưng lấy cụm khớp dài nhất ("thẻ vib online" thắng "vib"): dùng cho từ khoá riêng của từng thẻ. */
function longestMatch(words, rules) {
  let best = null;
  for (const [name, keywords] of rules) {
    for (const kw of keywords) {
      const pos = findPhrase(words, kw);
      if (pos && (!best || pos[1] > best.pos[1])) best = { name, pos };
    }
  }
  return best;
}

/**
 * @param {string} text  câu người dùng gõ
 * @param {{categories:string[], sources:string[], cardRules?:Array, creditFallback?:string, strictAccents?:boolean}} ctx  danh sách hiện có;
 *   cardRules: từ khoá riêng của từng thẻ tín dụng; creditFallback: thẻ dùng khi chỉ gõ "thẻ" chung chung
 */
export function parseQuick(text, ctx = {}) {
  const raw = String(text || '').normalize('NFC').trim().replace(UNIT_JOIN, '$1$2');
  const tokens = raw.split(/\s+/).filter(Boolean);
  const used = new Array(tokens.length).fill(false);

  // 1) Số tiền: ưu tiên token có đơn vị, nếu không lấy số cuối cùng.
  const cands = tokens.map((tk, i) => ({ i, a: parseAmountToken(tk) })).filter((c) => c.a);
  const pick = cands.filter((c) => c.a.explicit).pop() || cands.pop();
  const amount = pick ? pick.a.value : 0;
  if (pick) used[pick.i] = true;

  const words = tokens.map((t, i) => (used[i] ? null : t.toLowerCase()));

  // 2) Nguồn tiền (bỏ khỏi ghi chú, kèm từ nối "bằng"/"qua" đứng ngay trước).
  let nguon = null;
  const srcRules = ctx.sources ? SOURCE_RULES.filter(([n]) => n === 'Thẻ tín dụng' || ctx.sources.includes(n)) : SOURCE_RULES;
  const src = longestMatch(words, ctx.cardRules || []) || matchRules(words, srcRules);
  const generic = src && src.name === 'Thẻ tín dụng' && ctx.sources && !ctx.sources.includes(src.name);
  const srcName = generic ? ctx.creditFallback : src?.name;
  if (src && srcName && (!ctx.sources || ctx.sources.includes(srcName))) {
    nguon = srcName;
    const [p, len] = src.pos;
    for (let k = p; k < p + len; k++) { used[k] = true; words[k] = null; }
    if (p > 0 && words[p - 1] && FILLERS.has(words[p - 1])) { used[p - 1] = true; words[p - 1] = null; }
  }

  // 3) Nhóm chi (từ khoá vẫn giữ lại trong ghi chú). Chỉ dò nhóm người dùng đang có: "cơm" là "Ăn trưa" với người này,
  //    "Ăn uống" với người khác.
  const catRules = ctx.categories ? CATEGORY_RULES.filter(([n]) => ctx.categories.includes(n)) : CATEGORY_RULES;
  const cat = matchRules(words, catRules, ctx.strictAccents); // strictAccents: "an" không khớp "ăn"
  const nhom = cat ? cat.name : null;

  const ghi_chu = capitalize(tokens.filter((_, i) => !used[i]).join(' '));
  return { so_tien: Math.round(amount), nhom, nguon, ghi_chu };
}
