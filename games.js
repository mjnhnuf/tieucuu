/*
 * Danh sách game trên web. Thêm game mới: thêm một mục vào GAMES.
 * ready: false  -> hiện nhãn "Sắp ra mắt".
 * accent: màu chủ đạo của game (đổi màu cả giao diện khi chọn game đó).
 */
(function () {
  const tile = (bg, shade, inner) =>
    `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="2" y="5" width="44" height="41" rx="12" fill="${shade}"/><rect x="2" y="2" width="44" height="40" rx="12" fill="${bg}"/><rect x="8" y="5" width="32" height="7" rx="3.5" fill="#fff" opacity=".22"/>${inner}</svg>`;
  const txt = (t, size = 20, y = 30) => `<text x="24" y="${y}" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="900" font-size="${size}" fill="#fff">${t}</text>`;

  window.GAMES = [
    {
      id: 'noi-tu-vi', lang: 'vi', ready: true, accent: 'pink',
      name: 'Nối từ Tiếng Việt', short: 'Nối từ Việt', tag: '2–4 người',
      icon: tile('#ff5c9a', '#c2185b', txt('Ă', 22, 31) + '<circle cx="36" cy="34" r="4" fill="#fff"/><circle cx="12" cy="34" r="4" fill="#fff" opacity=".6"/>'),
    },
    {
      id: 'noi-tu-en', lang: 'en', ready: true, accent: 'violet',
      name: 'Nối từ Tiếng Anh', short: 'Nối từ Anh', tag: '2–4 người',
      icon: tile('#9b6bff', '#6237c8', txt('Ab', 19, 30) + '<path d="M14 36h20" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>'),
    },
    {
      id: 'caro', ready: false, name: 'Caro', short: 'Caro', tag: 'Sắp ra mắt',
      icon: tile('#ff8a65', '#d84315', '<path d="M18 12v26M30 12v26M10 20h28M10 31h28" stroke="#fff" stroke-width="2.5" opacity=".75"/><circle cx="24" cy="25.5" r="3.6" stroke="#fff" stroke-width="2.4" fill="none"/>'),
    },
    {
      id: 'sudoku', ready: false, name: 'Sudoku', short: 'Sudoku', tag: 'Sắp ra mắt',
      icon: tile('#4fc3f7', '#0277bd', '<rect x="11" y="10" width="26" height="26" rx="4" fill="#fff" opacity=".9"/>' + '<text x="24" y="29" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="900" font-size="15" fill="#0277bd">7</text>'),
    },
    {
      id: 'ghep-chu', ready: false, name: 'Xếp chữ', short: 'Xếp chữ', tag: 'Sắp ra mắt',
      icon: tile('#ffca28', '#e09c00', '<rect x="9" y="15" width="13" height="15" rx="3" fill="#fff"/><rect x="26" y="15" width="13" height="15" rx="3" fill="#fff" transform="rotate(8 32 22)"/>' + '<text x="15.5" y="27" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="11" fill="#e09c00">C</text><text x="32.5" y="27.5" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="11" fill="#e09c00" transform="rotate(8 32 22)">H</text>'),
    },
    {
      id: 'do-vui', ready: false, name: 'Đố vui', short: 'Đố vui', tag: 'Sắp ra mắt',
      icon: tile('#66bb6a', '#2e7d32', txt('?', 26, 33)),
    },
  ];
})();
