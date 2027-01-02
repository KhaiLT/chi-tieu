// Màn Cài đặt: danh sách tóm tắt; chạm một dòng mở sheet sửa riêng phần đó (bản nháp + nút Lưu, lưu xong có hoàn tác).
import {
  state, categories, sources, fixedItems, saveSettings, refresh, pendingCount, getSession,
  fmtVND, creditCards, cardUndoDefaults,
} from '../core.js';
import { $, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { syncPill } from '../ui/parts.js';
import { openSheet, closeSheet, sheetBody } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { cardsCount } from '../sheets/quick-cards-sheet.js';
import { initLogout } from '../sheets/logout-sheet.js';
import {
  dots, undots, summaryHTML, budgetsBody, fixedBody, fixedLines, autoGroup, updateFixedRow,
} from './settings-sections.js';
import { sourcesDraft, sourcesBody, sourcesPatch, sourceTaken } from './settings-sources.js';
import { planDraft, planBody, planPatch } from './settings-plan.js';
import { checkForUpdate } from './settings-version.js';
import { markLowMoney, clearLowMoney } from './settings-low-money.js';
import { reminderLabel } from '../card-reminders.js';
import { calendarState } from '../card-calendar.js';

/** "Đang bật" / "Google Lịch" / "Bật · Google Lịch" / "Tắt" */
function remindLabel() {
  const n = reminderLabel();
  if (!calendarState().on) return n;
  return n === 'Đang bật' ? 'Bật · Google Lịch' : 'Google Lịch';
}

const EDITORS = {
  plan: { title: 'Kế hoạch tháng', body: planBody },
  budgets: { title: 'Ngân sách theo danh mục', body: budgetsBody },
  sources: { title: 'Tài khoản & số dư', body: sourcesBody },
  fixed: { title: 'Khoản cố định', body: (d) => fixedBody(d, categories()) },
};

let draft = null; // bản nháp của sheet sửa đang mở (null = không mở)
let opened = null;
let kind = '';

function freshDraft() {
  return {
    thu_nhap: state.settings.thu_nhap, tiet_kiem: state.settings.tiet_kiem,
    ...planDraft(),
    budgets: state.budgets.map((b) => ({ ...b })),
    ...sourcesDraft(),
    allSources: sources(), // khoản cố định có thể trả bằng thẻ
    fixed: fixedItems().map((f) => ({ ...f })),
  };
}

export function renderSettings(root) {
  const d = freshDraft();
  const allowed = d.thu_nhap - d.tiet_kiem;
  root.innerHTML = `<header class="vhead"><h1>Cài đặt</h1>${syncPill()}</header>${summaryHTML({
    allowed, cards: cardsCount(), budgets: d.budgets.length, sources: d.sources.length,
    credit: creditCards().length, remind: remindLabel(),
    unassigned: allowed - d.budgets.reduce((a, b) => a + b.ngan_sach_thang, 0),
    fixedTotal: d.fixed.reduce((a, f) => a + f.so_tien, 0),
    user: getSession() || {},
  })}`;
}

/** Cập nhật các dòng tổng trong sheet đang mở. */
function totals() {
  const allowed = draft.thu_nhap - draft.tiet_kiem;
  const a = $('#s-allowed');
  if (a) a.textContent = fmtVND((draft.luong_ky ?? draft.thu_nhap) - draft.tiet_kiem);
  const fx = $('#s-fx-total');
  if (fx) fx.textContent = fmtVND(draft.fixed.reduce((s, f) => s + f.so_tien, 0));
  const el = $('#s-bud-total');
  if (!el) return;
  const diff = allowed - draft.budgets.reduce((s, b) => s + b.ngan_sach_thang, 0);
  el.classList.toggle('is-over', diff < 0);
  el.innerHTML = `<span>${diff >= 0 ? 'Chưa chia' : 'Vượt được tiêu'}</span><b class="money">${fmtVND(Math.abs(diff))}</b>`;
}

function footHTML() {
  return '<div class="sheet-foot"><button class="btn btn--primary btn--lg" type="button" data-act="set-save">Lưu</button></div>';
}

/** Vẽ (lại) sheet sửa từ bản nháp hiện tại; giữ vị trí cuộn khi thêm/bỏ dòng. */
function drawEditor(focusId) {
  const ed = EDITORS[kind];
  const html = `<div class="sheet-head"><h2 id="sheet-title">${ed.title}</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    ${ed.body(draft)}${footHTML()}`;
  if (draft.drawn) {
    // Vẽ lại tại chỗ (thêm/bỏ dòng): không mở lại sheet để khỏi mất bản nháp và vị trí cuộn
    const y = sheetBody().scrollTop;
    sheetBody().innerHTML = html;
    sheetBody().scrollTop = y;
  } else {
    const mine = draft;
    openSheet(html, { size: kind === 'plan' ? 'auto' : 'tall', label: ed.title, onClose: () => { if (draft === mine) draft = null; } });
    draft.drawn = true;
  }
  totals();
  if (focusId) $(`#${focusId}`)?.focus({ preventScroll: true });
}

/** Sau khi xoá một dòng và vẽ lại: đưa focus tới nút xoá cùng vị trí (hoặc ô thêm) để VoiceOver không lạc. */
function focusAfterDelete(act, i, inputId) {
  const btns = [...sheetBody().querySelectorAll(`[data-act=${act}]`)];
  const target = btns[Math.min(i, btns.length - 1)] || $(`#${inputId}`);
  target?.focus({ preventScroll: true });
}

export function openSettingsEditor(k) {
  if (!EDITORS[k]) return;
  kind = k;
  draft = freshDraft();
  opened = freshDraft();
  drawEditor();
}

function onInput(e) {
  if (!draft) return;
  const t = e.target;
  if (t.inputMode === 'numeric' && t.dataset.field === 'luong_ky' && !t.value.trim()) {
    draft.luong_ky = null; // để trống: tháng / kỳ này dùng thu nhập mặc định
  } else if (t.inputMode === 'numeric') {
    const v = undots(t.value);
    t.value = dots(v) || (t.dataset.field === 'luong_ky' ? '0' : ''); // lương kỳ = 0 khác với để trống
    if (t.dataset.field) draft[t.dataset.field] = v;
    if (t.dataset.bud) draft.budgets[Number(t.dataset.bud)].ngan_sach_thang = v;
    if (t.dataset.fx) draft.fixed[Number(t.dataset.fx)][t.dataset.k] = v; // so_tien hoặc han (ngày trả)
    if (t.dataset.bal) { draft.bal[t.dataset.bal] = v; draft.balTouched.add(t.dataset.bal); }
  } else if (t.dataset.fx) {
    if (t.dataset.k === 'ten' && t.value.includes('|')) t.value = t.value.replace(/\|/g, ' '); // "|" ngăn cách các cột khi lưu
    const f = draft.fixed[Number(t.dataset.fx)];
    f[t.dataset.k] = t.type === 'checkbox' ? t.checked : t.value;
    if (t.dataset.k === 'nhom') f.autoNhom = false; // đã tự chọn nhóm: thôi đoán theo tên
    if (t.dataset.k === 'ten' && f.autoNhom) autoGroup(f, t.dataset.fx);
  } else return;
  if (draft.lowConfirmed) askAgainLater();
  if (t.dataset.fx) updateFixedRow(draft, Number(t.dataset.fx));
  totals();
}

/**
 * Mỗi sheet chỉ gửi phần của nó, và chỉ những ô khác với lúc mở (so sau khi chuẩn hoá):
 * không ghi đè phần vừa đồng bộ từ máy khác, không gửi lại "A,B" thành "A, B".
 */
function patchFor(k) {
  if (k === 'plan') return [planPatch(draft, opened), []];
  if (k === 'budgets') return [{}, draft.budgets.filter((b, i) => b.ngan_sach_thang !== opened.budgets[i].ngan_sach_thang)];
  if (k === 'sources') return [sourcesPatch(draft), []];
  const lines = fixedLines(draft.fixed);
  return [lines === fixedLines(opened.fixed) ? {} : { khoan_co_dinh: lines }, []];
}

function askAgainLater() {
  draft.lowConfirmed = false;
  clearLowMoney(sheetBody());
  $('[data-act=set-save]').textContent = 'Lưu';
}

function save() {
  if (!draft) return;
  if (!draft.lowConfirmed && markLowMoney(sheetBody(), draft.balTouched)) {
    draft.lowConfirmed = true;
    $('[data-act=set-save]').textContent = 'Vẫn lưu';
    return;
  }
  const [settings, budgets] = patchFor(kind);
  const undo = saveSettings(settings, budgets, cardUndoDefaults());
  closeSheet();
  toast(undo ? `Đã lưu ${EDITORS[kind].title.toLowerCase()}` : 'Không có gì thay đổi', { undo });
}

function addSource() {
  const input = $('#s-new-src');
  const name = input.value.replace(/[|,]/g, ' ').trim().replace(/\s+/g, ' '); // "|" và "," là ký tự phân cách khi lưu
  if (!name) { input.focus(); return; }
  if (sourceTaken(draft, name)) {
    input.select(); toast(`"${esc(name)}" đã có rồi`, { ms: 2000 }); return;
  }
  draft.sources.push(name);
  drawEditor('s-new-src');
}

export function initSettings() {
  initLogout();
  const body = sheetBody();
  body.addEventListener('input', onInput);
  // Nhớ khoản nào đang mở để vẽ lại không gập mất (toggle không nổi bọt nên bắt ở pha capture)
  body.addEventListener('toggle', (e) => {
    const f = draft?.fixed[e.target.dataset?.fxRow];
    if (f) f.open = e.target.open;
  }, true);
  body.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT' || e.target.type === 'checkbox') onInput(e); });
  body.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 's-new-src') { e.preventDefault(); addSource(); }
  });

  onAct({
    'set-open': (el) => openSettingsEditor(el.dataset.kind),
    'set-save': save,
    'set-src-add': addSource,
    'set-src-del': (el) => {
      const i = Number(el.dataset.i);
      draft.sources.splice(i, 1);
      drawEditor();
      focusAfterDelete('set-src-del', i, 's-new-src');
    },
    'set-fx-del': (el) => {
      const i = Number(el.dataset.i);
      draft.fixed.splice(i, 1);
      drawEditor();
      const rows = sheetBody().querySelectorAll('.set-row--fixed > summary');
      (rows[Math.min(i, rows.length - 1)] || $('[data-act=set-fx-add]')).focus({ preventScroll: true });
    },
    'set-fx-add': () => {
      draft.fixed.forEach((f) => { f.open = false; });
      draft.fixed.push({ open: true, ten: '', so_tien: 0, nhom: categories()[0], nguon: draft.allSources[0], autoNhom: true });
      const id = `s-fx-name-${draft.fixed.length - 1}`;
      drawEditor(id);
      $(`#${id}`).closest('details').scrollIntoView({ block: 'start' });
    },
    'app-update': checkForUpdate,
    'sync-reload': async () => { const ok = await refresh(); toast(ok ? 'Đã tải dữ liệu mới nhất' : 'Chưa tải được, kiểm tra kết nối'); },
  });
}
