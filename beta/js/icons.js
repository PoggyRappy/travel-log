// icons.js：共用的線條圖示（24x24 SVG）。用法：svg("pin") 會回傳一段 <svg> HTML。
// 顏色跟著文字顏色（currentColor），所以外層設定 color 就能改圖示顏色。

const ICON = {
  fly: '<path d="M3 12.5l17-7-5.5 15-2.8-6.2z"/><path d="M11.7 14.3L20 5.5"/>',
  car: '<path d="M4 16v-4l2-5h12l2 5v4z"/><circle cx="7.5" cy="16.5" r="1.6"/><circle cx="16.5" cy="16.5" r="1.6"/>',
  bike: '<circle cx="6" cy="17" r="2.6"/><circle cx="18" cy="17" r="2.6"/><path d="M6 17h7l3-8h3"/><path d="M13 17l-2-6H8"/>',
  boat: '<path d="M3 15h18l-2.5 4.5h-13z"/><path d="M6 15V10h12v5"/><path d="M12 10V5"/>',
  sea: '<path d="M3 9h12a3 3 0 010 6h-1.5l-1.5-1.5L10.5 15H6a3 3 0 01-3-3z"/><path d="M20 15V5"/><path d="M3 20c2 0 2-1 4.5-1s2.5 1 4.5 1 2-1 4.5-1 2.5 1 4.5 1"/>',
  see: '<path d="M3 19l6-10 4 6 2-3 6 7z"/><circle cx="17" cy="6" r="1.8"/>',
  eat: '<path d="M7 3v18M5 3v5a2 2 0 004 0V3"/><path d="M16.5 3c-2 2-2 7 0 8.5V21"/>',
  stay: '<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 00-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.6"/>',
  money: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><path d="M16 14.5h2"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>',
  warn: '<path d="M12 4l9.5 16h-19z"/><path d="M12 10v4.5M12 17.3v.2"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  bag: '<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V5a3 3 0 016 0v2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  pencil: '<path d="M4 20l4.2-1 10.3-10.3a2 2 0 000-2.8l-.4-.4a2 2 0 00-2.8 0L5 15.8z"/><path d="M14 6.5l3.5 3.5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 011-1h9"/>',
  dot: '<circle cx="12" cy="12" r="3"/>'
};

export const svg = (name) =>
  `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[name] || ICON.dot}</svg>`;
