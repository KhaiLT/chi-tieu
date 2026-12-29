// Bộ icon nét mảnh thống nhất (lưới 24, nét 1.6, đầu tròn). Không dùng emoji.
const P = {
  gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/><path d="M4 17h2M18 17h2M12 7V9M6.3 10.3l1.4 1.4M17.7 10.3l-1.4 1.4"/>',
  people: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3.1 2.8-5 5.5-5s4.9 1.9 5.5 5"/><path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.6.7 2.6 2.4 3 4.7"/>',
  ledger: '<path d="M6 3.5h12v17H6z"/><path d="M9 8h6M9 12h6M9 16h3.5"/>',
  sliders: '<path d="M5 7h8M17 7h2M5 17h2M11 17h8"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  'chev-l': '<path d="M14.5 6l-6 6 6 6"/>',
  'chev-r': '<path d="M9.5 6l6 6-6 6"/>',
  'chev-d': '<path d="M6 9.5l6 6 6-6"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
  trash: '<path d="M4.5 7h15M10 3.8h4M6.5 7l.9 12.2a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9L17.5 7"/><path d="M10 11v5M14 11v5"/>',
  chat: '<path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4 3.5v-3.5h-.5a2 2 0 0 1-2-2z"/><path d="M8.5 9.5h7M8.5 12.5h4.5"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M6.5 15h4"/>',
  wallet: '<path d="M4 7.5a2 2 0 0 1 2-2h11.5v3"/><path d="M4 7.5v10a2 2 0 0 0 2 2h14v-11H6a2 2 0 0 1-2-1z"/><circle cx="16" cy="14" r="1"/>',
  tally: '<path d="M6 5v14M10 5v14M14 5v14M18 5v14"/><path d="M4 15.5L20 8.5"/>',
  split: '<path d="M12 3.5v6M12 9.5l-6 6v5M12 9.5l6 6v5"/>',
  hand: '<path d="M4 14.5h3l3.5 2.5h4.5a1.5 1.5 0 0 0 0-3H12"/><path d="M7 14.5l3.8-3.3a2 2 0 0 1 1.4-.5H17l3-2.5"/><circle cx="15.5" cy="5" r="1.8"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  tag: '<path d="M4 12.2V4.5h7.7l8.3 8.3-7.7 7.7z"/><circle cx="8.3" cy="8.7" r="1.3"/>',
  cloudoff: '<path d="M8.5 18H7a4 4 0 0 1-.6-8M10 6.5A5 5 0 0 1 17 9.6 3.6 3.6 0 0 1 19.4 16"/><path d="M4 4l16 16"/>',
  sync: '<path d="M19.5 8A8 8 0 0 0 5 9M4.5 16A8 8 0 0 0 19 15"/><path d="M19.5 4v4h-4M4.5 20v-4h4"/>',
  alert: '<path d="M12 4l8.5 15h-17z"/><path d="M12 10v4M12 16.8v.2"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.8a2.3 2.3 0 1 1 3.3 2.1c-.8.4-1.1.9-1.1 1.7M12 16.4v.2"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
  report: '<path d="M4.5 20V4.5M4.5 20h15"/><path d="M8.5 16v-4M12.5 16V8M16.5 16v-6"/>',
  pin: '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  repeat: '<path d="M5 11V9a2 2 0 0 1 2-2h11M15 4l3 3-3 3M19 13v2a2 2 0 0 1-2 2H6M9 20l-3-3 3-3"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
  bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5h-14z"/><path d="M10 20.5h4"/>',
  pencil: '<path d="M14.5 5.5l4 4L9 19H5v-4z"/><path d="M12.5 7.5l4 4"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>',
  logout: '<path d="M14 4.5H6.5v15H14"/><path d="M10.5 12H20M17 8.5l3.5 3.5-3.5 3.5"/>',
  external: '<path d="M13.5 4.5H19.5V10.5M19.5 4.5L11 13"/><path d="M17.5 14v5.5h-13v-13H10"/>',
};

/** Trả về chuỗi SVG; icon trang trí luôn aria-hidden (nhãn nằm ở nút chứa nó). */
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] || ''}</svg>`;
}

export const ICON_NAMES = Object.keys(P);
