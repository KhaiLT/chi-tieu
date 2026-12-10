// Màn Cài đặt: danh sách tóm tắt; chạm một dòng mở sheet sửa riêng phần đó (bản nháp + nút Lưu, lưu xong có hoàn tác).
import {
  state, categories, sources, fixedItems, saveSettings, setConfig, getConfig, testConnection, refresh, flush,
  fmtVND, creditCards, cardUndoDefaults,
} from '../core.js';
import { $, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { syncPill } from '../ui/parts.js';
import { openSheet, closeSheet, sheetBody } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { cardsCount } from '../sheets/quick-cards-sheet.js';
import {
  dots, undots, summaryHTML, planBody, budgetsBody, fixedBody, syncBody,
} from './settings-sections.js';
import { sourcesDraft, sourcesBody, sourcesPatch, sourceTaken } from './settings-sources.js';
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
  budgets: { title: 'Ngân sách nhóm', body: budgetsBody },
  sources: { title: 'Tài khoản & số dư', body: sourcesBody },
  fixed: { title: 'Khoản cố định', body: (d) => fixedBody(d, categories()) },
  sync: { title: 'Google Sheet', body: syncBody, foot: 'sync' },
};

let draft = null; // bản nháp của sheet sửa đang mở (null = không mở)
let kind = '';

function freshDraft() {
  return {
    thu_nhap: state.settings.thu_nhap, tiet_kiem: state.settings.tiet_kiem,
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
  })}`;
}

/** Cập nhật các dòng tổng trong sheet đang mở. */
function totals() {
  const allowed = draft.thu_nhap - draft.tiet_kiem;
  const a = $('#s-allowed');
  if (a) a.textContent = fmtVND(allowed);
  const fx = $('#s-fx-total');
  if (fx) fx.textContent = fmtVND(draft.fixed.reduce((s, f) => s + f.so_tien, 0));
  const el = $('#s-bud-total');
  if (!el) return;
  const diff = allowed - draft.budgets.reduce((s, b) => s + b.ngan_sach_thang, 0);
  el.classList.toggle('is-over', diff < 0);
  el.innerHTML = `<span>${diff >= 0 ? 'Chưa chia' : 'Vượt được tiêu'}</span><b class="money">${fmtVND(Math.abs(diff))}</b>`;
}

function footHTML(k) {
  if (EDITORS[k].foot === 'sync') {
    return `<div class="sheet-foot"><button class="btn" type="button" data-act="sync-test">Kiểm tra</button>
      <button class="btn btn--primary btn--lg" type="button" data-act="sync-save">Lưu kết nối</button></div>`;
  }
  return '<div class="sheet-foot"><button class="btn btn--primary btn--lg" type="button" data-act="set-save">Lưu</button></div>';
}

/** Vẽ (lại) sheet sửa từ bản nháp hiện tại; giữ vị trí cuộn khi thêm/bỏ dòng. */
function drawEditor(focusId) {
  const ed = EDITORS[kind];
  const html = `<div class="sheet-head"><h2 id="sheet-title">${ed.title}</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    ${ed.body(draft)}${footHTML(kind)}`;
  if (draft.drawn) {
    // Vẽ lại tại chỗ (thêm/bỏ dòng): không mở lại sheet để khỏi mất bản nháp và vị trí cuộn
    const y = sheetBody().scrollTop;
    sheetBody().innerHTML = html;
    sheetBody().scrollTop = y;
  } else {
    const mine = draft;
    openSheet(html, { size: kind === 'plan' || kind === 'sync' ? 'auto' : 'tall', label: ed.title, onClose: () => { if (draft === mine) draft = null; } });
    draft.drawn = true;
  }
  totals();
  if (focusId) $(`#${focusId}`)?.focus({ preventScroll: true });
}

/** Sau khi xoá một dòng và vẽ lại: đưa focus tới nút xoá cùng vị trí (hoặc ô/nút thêm) để VoiceOver không lạc. */
function focusAfterDelete(act, i, inputId, fallbackSel) {
  const btns = [...sheetBody().querySelectorAll(`[data-act=${act}]`)];
  const target = btns[Math.min(i, btns.length - 1)] || (inputId && $(`#${inputId}`)) || (fallbackSel && $(fallbackSel));
  target?.focus({ preventScroll: true });
}

export function openSettingsEditor(k) {
  if (!EDITORS[k]) return;
  kind = k;
  draft = freshDraft();
  drawEditor();
}

function onInput(e) {
  if (!draft) return;
  const t = e.target;
  if (t.inputMode === 'numeric') {
    const v = undots(t.value);
    t.value = dots(v);
    if (t.dataset.field) draft[t.dataset.field] = v;
    if (t.dataset.bud) draft.budgets[Number(t.dataset.bud)].ngan_sach_thang = v;
    if (t.dataset.fx) draft.fixed[Number(t.dataset.fx)].so_tien = v;
    if (t.dataset.bal) { draft.bal[t.dataset.bal] = v; draft.balTouched.add(t.dataset.bal); }
  } else if (t.dataset.fx) {
    if (t.dataset.k === 'ten' && t.value.includes('|')) t.value = t.value.replace(/\|/g, ' '); // "|" ngăn cách các cột khi lưu
    draft.fixed[Number(t.dataset.fx)][t.dataset.k] = t.value;
  } else return;
  totals();
}

const fixedLines = (list) => list.filter((f) => f.ten.trim() && f.so_tien > 0)
  .map((f) => [f.ten.trim(), f.so_tien, f.nhom, f.nguon].join(' | ')).join('\n');

/**
 * Mỗi sheet chỉ gửi phần của nó, và chỉ khi thật sự khác dữ liệu hiện tại (so sau khi chuẩn hoá):
 * không ghi đè phần khác vừa đồng bộ từ máy khác, không gửi lại "A,B" thành "A, B".
 */
function patchFor(k) {
  const now = freshDraft();
  if (k === 'plan') return [{ thu_nhap: draft.thu_nhap, tiet_kiem: draft.tiet_kiem }, []];
  if (k === 'budgets') return [{}, draft.budgets];
  if (k === 'sources') return [sourcesPatch(draft), []];
  const lines = fixedLines(draft.fixed);
  return [lines === fixedLines(now.fixed) ? {} : { khoan_co_dinh: lines }, []];
}

function save() {
  if (!draft) return;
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
  const body = sheetBody();
  body.addEventListener('input', onInput);
  body.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') onInput(e); });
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
      focusAfterDelete('set-fx-del', i, null, '[data-act=set-fx-add]');
    },
    'set-fx-add': () => {
      draft.fixed.push({ ten: '', so_tien: 0, nhom: categories()[0], nguon: draft.allSources[0] });
      drawEditor(`s-fx-name-${draft.fixed.length - 1}`);
    },
    'sync-test': async () => {
      if (window.__demo) { toast('Bản mẫu không kết nối Google Sheet'); return; }
      const prev = getConfig();
      setConfig({ url: $('#s-url').value, token: $('#s-token').value });
      const msg = $('#s-sync-msg');
      msg.textContent = 'Đang kiểm tra…'; msg.style.color = '';
      const r = await testConnection();
      if (!r.ok) setConfig(prev); // chỉ "Lưu kết nối" mới thay cấu hình đang chạy
      if (!msg.isConnected) return;
      msg.textContent = r.ok ? 'Kết nối tốt' : `Chưa kết nối được: ${r.message}`;
      msg.style.color = r.ok ? 'var(--ok)' : 'var(--danger)';
    },
    'sync-save': async () => {
      if (window.__demo) { toast('Bản mẫu không kết nối Google Sheet'); return; }
      setConfig({ url: $('#s-url').value, token: $('#s-token').value });
      closeSheet();
      toast('Đã lưu kết nối, đang tải dữ liệu…', { ms: 2500 });
      flush(); await refresh();
    },
    'sync-reload': async () => { const ok = await refresh(); toast(ok ? 'Đã tải dữ liệu mới nhất' : 'Chưa tải được, kiểm tra kết nối'); },
  });
}
