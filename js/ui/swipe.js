// Vuốt ngang một dòng: lớp hành động hiện dần, vượt ngưỡng thì thực hiện (kèm toast hoàn tác ở nơi gọi).
// Mỗi hành động vuốt luôn có nút tương đương để VoiceOver dùng được.
const THRESHOLD = 96;

/**
 * @param {HTMLElement} root vùng chứa các .swipe
 * @param {{left?:(el:HTMLElement)=>void, right?:(el:HTMLElement)=>void}} handlers
 *   left: vuốt sang trái (vd. Xoá) · right: vuốt sang phải (vd. Đã trả)
 */
export function bindSwipe(root, { left, right }) {
  let row = null; let face = null; let x0 = 0; let y0 = 0; let dx = 0; let locked = null; let pid = 0;

  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    face = e.target.closest('.swipe-face');
    row = face?.closest('.swipe');
    if (!row) return;
    x0 = e.clientX; y0 = e.clientY; dx = 0; locked = null; pid = e.pointerId;
  });

  root.addEventListener('pointermove', (e) => {
    if (!row || e.pointerId !== pid) return;
    const mx = e.clientX - x0; const my = e.clientY - y0;
    if (locked === null && Math.hypot(mx, my) > 8) {
      locked = Math.abs(mx) > Math.abs(my) * 1.2 ? 'x' : 'y';
      if (locked === 'x') { face.setPointerCapture(pid); row.classList.add('is-swiping'); }
    }
    if (locked !== 'x') return;
    dx = mx;
    if ((dx < 0 && !left) || (dx > 0 && !right)) dx /= 6; // không có hành động hướng đó: kéo nặng tay
    row.style.setProperty('--dx', `${dx}px`);
    row.classList.toggle('is-armed', Math.abs(dx) > THRESHOLD);
  });

  const end = (e) => {
    if (!row || e.pointerId !== pid) return;
    const r = row; const d = dx; const wasX = locked === 'x';
    row.classList.remove('is-swiping', 'is-armed');
    row = null; face = null;
    if (!wasX) return;
    // Chặn cú "click" trình duyệt sinh ra ngay sau khi vuốt; tự gỡ nếu không có click nào tới.
    const block = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    root.addEventListener('click', block, { capture: true, once: true });
    setTimeout(() => root.removeEventListener('click', block, true), 350);
    const act = d < -THRESHOLD ? left : d > THRESHOLD ? right : null;
    if (!act) { r.style.removeProperty('--dx'); return; }
    r.style.setProperty('--dx', `${d < 0 ? -r.offsetWidth : r.offsetWidth}px`);
    r.classList.add('is-gone');
    setTimeout(() => act(r), 200);
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', () => {
    if (!row) return;
    row.style.removeProperty('--dx'); row.classList.remove('is-swiping', 'is-armed'); row = null;
  });
}
