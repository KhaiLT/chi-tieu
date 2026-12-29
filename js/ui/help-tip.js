// Nút "?" cạnh nhãn: giải thích chỉ hiện khi người dùng cần, thay cho đoạn chú thích luôn nằm sẵn trên màn hình.
import { esc, onAct } from './dom.js';
import { icon } from './icons.js';

export const helpBtn = (id, name) => `<button type="button" class="help" data-act="help" aria-expanded="false" aria-controls="${id}"
    aria-label="Giải thích: ${esc(name)}">${icon('help')}</button>`;

/** Đặt ngay dưới dòng có nút; ô nhập trỏ aria-describedby tới id này thì VoiceOver vẫn đọc được khi đang ẩn. */
export const helpText = (id, html) => `<p class="help-text" id="${id}" hidden>${html}</p>`;

export function initHelp() {
  onAct({
    help: (el) => {
      const text = document.getElementById(el.getAttribute('aria-controls'));
      if (!text) return;
      text.hidden = !text.hidden;
      el.setAttribute('aria-expanded', String(!text.hidden));
    },
  });
}
