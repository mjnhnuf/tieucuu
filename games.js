/*
 * Danh sách game trên web. Thêm game mới: thêm một mục vào GAMES.
 * ready: false  -> hiện nhãn "Sắp ra mắt".
 * kind: 'chain' (nối từ) | 'quiz' (đố vui) | 'xq' (cờ tướng) | 'ludo' (cờ cá ngựa) | 'tp' (cờ tỷ phú) | 'gw' (Đoán Ai).  theme: bộ màu trong style.css (body[data-game=...]).
 */
(function () {
  const tile = (bg, shade, inner) =>
    `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="2" y="5" width="44" height="41" rx="12" fill="${shade}"/><rect x="2" y="2" width="44" height="40" rx="12" fill="${bg}"/><rect x="8" y="5" width="32" height="7" rx="3.5" fill="#fff" opacity=".22"/>${inner}</svg>`;
  const txt = (t, size = 20, y = 30) => `<text x="24" y="${y}" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="900" font-size="${size}" fill="#fff">${t}</text>`;

  window.GAMES = [
    {
      id: 'noi-tu-vi', kind: 'chain', theme: 'vi', lang: 'vi', ready: true,
      name: 'Nối từ Tiếng Việt', short: 'Nối từ Việt', tag: '2–7 người',
      icon: tile('#ff5c9a', '#c2185b', txt('Ă', 22, 31) + '<circle cx="36" cy="34" r="4" fill="#fff"/><circle cx="12" cy="34" r="4" fill="#fff" opacity=".6"/>'),
    },
    {
      id: 'noi-tu-en', kind: 'chain', theme: 'en', lang: 'en', ready: true,
      name: 'Nối từ Tiếng Anh', short: 'Nối từ Anh', tag: '2–7 người',
      icon: tile('#9b6bff', '#6237c8', txt('Ab', 19, 30) + '<path d="M14 36h20" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>'),
    },
    {
      id: 'do-vui', kind: 'quiz', theme: 'quiz', ready: true,
      name: 'Đố vui', short: 'Đố vui', tag: '1–7 người',
      icon: tile('#ff7a59', '#d9502f', txt('?', 27, 33) + '<circle cx="37" cy="13" r="3" fill="#fff" opacity=".7"/><circle cx="11" cy="35" r="2.4" fill="#fff" opacity=".6"/>'),
    },
    {
      id: 'co-tuong', kind: 'xq', theme: 'xq', ready: true,
      name: 'Cờ tướng · Cờ úp', short: 'Cờ tướng', tag: '1–2 người',
      icon: `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="2" y="5" width="44" height="41" rx="12" fill="#b42328"/><rect x="2" y="2" width="44" height="40" rx="12" fill="#e5484d"/><rect x="8" y="5" width="32" height="7" rx="3.5" fill="#fff" opacity=".22"/><circle cx="24" cy="23" r="13" fill="#fbe7c3" stroke="#c9a46a" stroke-width="2"/><circle cx="24" cy="23" r="10" fill="none" stroke="#c62828" stroke-width="1.5"/><text x="24" y="29" text-anchor="middle" font-family="KaiTi,STKaiti,serif" font-weight="900" font-size="16" fill="#c62828">帥</text></svg>`,
    },
    {
      id: 'ca-ngua', kind: 'ludo', theme: 'ludo', ready: true,
      name: 'Cờ cá ngựa', short: 'Cá ngựa', tag: '1–4 người',
      icon: tile('#7c5cff', '#5536d6', '<rect x="9" y="9" width="12" height="12" rx="3" fill="#ff4d6d"/><rect x="27" y="9" width="12" height="12" rx="3" fill="#2ec27e"/><rect x="9" y="25" width="12" height="12" rx="3" fill="#3d8bff"/><rect x="27" y="25" width="12" height="12" rx="3" fill="#ffc233"/><rect x="19" y="19" width="10" height="10" rx="2.5" fill="#fff"/><circle cx="24" cy="24" r="1.8" fill="#5536d6"/>'),
    },
    {
      id: 'ty-phu', kind: 'tp', theme: 'tp', ready: true,
      name: 'Cờ tỷ phú', short: 'Cờ tỷ phú', tag: '1–4 người',
      icon: tile('#c9302c', '#8e1c18', '<rect x="10" y="9" width="28" height="28" rx="4" fill="#fbf1dc"/><rect x="15" y="14" width="18" height="18" rx="2" fill="#c9302c"/><text x="24" y="28.5" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="900" font-size="13" fill="#ffd34d">$</text><rect x="10" y="9" width="6" height="6" fill="#2e9e4f"/><rect x="32" y="31" width="6" height="6" fill="#1e6fd9"/>'),
    },
    {
      id: 'doan-ai', kind: 'gw', theme: 'gw', ready: true,
      name: 'Đoán Ai', short: 'Đoán Ai', tag: '1–2 người',
      icon: tile('#ff8fb8', '#e2508f', '<rect x="9" y="11" width="13" height="16" rx="3" fill="#fff"/><rect x="26" y="11" width="13" height="16" rx="3" fill="#fff" opacity=".55"/><circle cx="15.5" cy="18" r="4" fill="#ffd6b8"/><path d="M11.5 17 Q15.5 11 19.5 17" fill="#4b2a3a"/><circle cx="32.5" cy="18" r="4" fill="#ffd6b8" opacity=".7"/><text x="24" y="40" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="900" font-size="12" fill="#fff">?</text>'),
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

  ];
})();
