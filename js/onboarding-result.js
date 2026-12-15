// Kết quả của bước thiết lập ban đầu → các thao tác gửi lên Sheet. Chỉ gửi phần người dùng thật sự đổi so với lúc mở
// (ảnh chụp `d.base`), không so với dữ liệu hiện tại: nếu trong lúc màn này mở, máy khác đã sửa Sheet và lần tải lại
// đưa dữ liệu mới về, phần người dùng không chạm vào sẽ không ghi đè lên đó.
import { state, budgetOf } from './store.js';
import { getSession } from './auth.js';
import { budgetSplit } from './onboarding-presets.js';
import { sourcesPatch } from './screens/settings-sources.js';

const OTHER = 'Khác';

/** Sheet chưa đặt ngân sách nào (người mới): nhóm và ngân sách lấy hẳn theo kiểu sống. */
export const isFreshBook = () => state.budgets.every((b) => !b.ngan_sach_thang);

export const spendable = (d) => Math.max(0, d.thu_nhap - d.tiet_kiem);

const fixedOn = (d) => d.fixed.filter((f) => f.on && f.so_tien > 0);

/** Nhóm cuối cùng: nhóm đã chọn + nhóm của khoản cố định đã chọn, "Khác" luôn đứng cuối. */
export function finalNames(d) {
  const names = d.cats.filter((n) => n !== OTHER);
  fixedOn(d).forEach((f) => { if (f.nhom && f.nhom !== OTHER && !names.includes(f.nhom)) names.push(f.nhom); });
  return [...names, OTHER];
}

/**
 * Ngân sách từng nhóm. Chia lại: theo kiểu sống, giữ trước đủ tiền cho khoản cố định của nhóm.
 * Không chia lại: giữ ngân sách đang có, chỉ nâng lên nếu chưa đủ trả khoản cố định.
 */
export function finalBudgets(d) {
  const names = finalNames(d);
  const floors = {};
  fixedOn(d).forEach((f) => { floors[f.nhom] = (floors[f.nhom] || 0) + f.so_tien; });
  if (d.resplit) return budgetSplit(names, spendable(d), d.lifestyle, floors);
  return names.map((nhom) => ({ nhom, ngan_sach_thang: Math.max(budgetOf(nhom), floors[nhom] || 0) }));
}

const fixedText = (d) => fixedOn(d)
  .map((f) => [f.ten, f.so_tien, f.nhom || OTHER, f.nguon || d.src.sources[0] || ''].map((v) => String(v).replace(/[|\n]/g, ' ').trim()).join(' | '))
  .join('\n');

/** Ảnh chụp lúc mở, cùng cách chuẩn hoá với lúc gửi (dòng cố định thiếu nhóm/nguồn không bị coi là đã sửa). */
export function snapshot(d) {
  return {
    thu_nhap: d.thu_nhap, tiet_kiem: d.tiet_kiem, fixed: fixedText(d), sources: d.src.sources.join('|'),
    budgets: Object.fromEntries(state.budgets.map((b) => [b.nhom, b.ngan_sach_thang])),
  };
}

/** Các thao tác cần gửi (cài đặt, ngân sách, hồ sơ); mảng rỗng nếu không có gì đổi. */
export function onboardingOps(d) {
  const base = d.base;
  const srcTouched = d.src.sources.join('|') !== base.sources || d.src.balTouched.size > 0;
  const settings = srcTouched ? { ...sourcesPatch(d.src) } : {};
  if (d.thu_nhap !== base.thu_nhap) settings.thu_nhap = d.thu_nhap;
  if (d.tiet_kiem !== base.tiet_kiem) settings.tiet_kiem = d.tiet_kiem;
  const fixed = fixedText(d);
  if (fixed !== base.fixed) settings.khoan_co_dinh = fixed;

  const budgets = finalBudgets(d).filter((b) => base.budgets[b.nhom] !== b.ngan_sach_thang);

  const session = getSession() || {};
  const profile = {};
  const ten = String(d.ten || '').trim().slice(0, 60);
  if (ten && ten !== session.ten) profile.ten = ten;
  if (session.onboarded === false) profile.onboarded = true;

  return [
    ...(Object.keys(settings).length ? [{ op: 'settings', data: settings }] : []),
    ...(budgets.length ? [{ op: 'budgets', data: budgets }] : []),
    ...(Object.keys(profile).length ? [{ op: 'profile', data: profile }] : []),
  ];
}
