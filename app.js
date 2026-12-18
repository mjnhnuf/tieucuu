/* ===== engine.js ===== */
/*
 * Engine nối từ — logic thuần, không phụ thuộc giao diện.
 * Dùng được cả trên trình duyệt (window.Engine) và Node (require).
 */
(function (root) {
  'use strict';

  const VI_LETTERS = 'a-zàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ';
  const VI_SYL_LETTERS = new RegExp('^[' + VI_LETTERS + ']+$');
  // Âm tiết tiếng Việt hợp lệ: (phụ âm đầu) + nguyên âm + (phụ âm cuối). Chặn kiểu nửa Việt nửa Anh như "tụt mood".
  const VI_SYL_SHAPE = /^(?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|b|c|d|đ|g|h|k|l|m|n|p|r|s|t|v|x)?[aăâeêioôơuưy]{1,3}(?:ch|ng|nh|c|m|n|p|t)?$/;
  const detone = s => s.normalize('NFD').replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '').normalize('NFC');
  const VI_SYL = { test: s => VI_SYL_LETTERS.test(s) && VI_SYL_SHAPE.test(detone(s)) };
  const EN_WORD = /^[a-z]+$/;
  const EN_MIN = 2;

  // "hòa" và "hoà", "thủy" và "thuỷ" được coi là một
  const VI_TONE = {
    'òa': 'oà', 'óa': 'oá', 'ỏa': 'oả', 'õa': 'oã', 'ọa': 'oạ',
    'òe': 'oè', 'óe': 'oé', 'ỏe': 'oẻ', 'õe': 'oẽ', 'ọe': 'oẹ',
    'ùy': 'uỳ', 'úy': 'uý', 'ủy': 'uỷ', 'ũy': 'uỹ', 'ụy': 'uỵ',
  };
  const VI_TONE_RE = new RegExp('(' + Object.keys(VI_TONE).join('|') + ')(?= |$)', 'g');

  function normalize(lang, raw) {
    let s = String(raw || '').normalize('NFC').toLowerCase().trim();
    if (lang === 'vi') return s.replace(/\s+/g, ' ').replace(VI_TONE_RE, m => VI_TONE[m]);
    return s.replace(/\s+/g, '');
  }

  function headOf(lang, w) { return lang === 'vi' ? w.split(' ')[0] : w[0]; }
  function tailOf(lang, w) {
    if (lang === 'vi') { const p = w.split(' '); return p[p.length - 1]; }
    return w[w.length - 1];
  }

  /* ---------------- Từ điển ----------------
   * vi: allWords = mảng từ;  en: allWords = { word: [ipa, nghĩa, loại từ n/v/a] }
   */
  class Dictionary {
    // extraWords: từ có thật nhưng chưa có nghĩa tiếng Việt (vẫn được chấp nhận)
    constructor(lang, allWords, botWords, extraWords) {
      this.lang = lang;
      this.info = new Map();
      if (Array.isArray(allWords)) for (const w of allWords) { const n = normalize(lang, w); if (n) this.info.set(n, null); }
      else for (const k in allWords) if (k !== '__forms') this.info.set(normalize(lang, k), allWords[k]);
      // dạng bất quy tắc: went -> go, children -> child
      this.forms = (!Array.isArray(allWords) && allWords.__forms) || {};
      if (extraWords) for (const w of extraWords) { const n = normalize(lang, w); if (n && !this.info.has(n)) this.info.set(n, null); }
      this.byHead = new Map();
      for (const w of this.info.keys()) {
        const h = headOf(lang, w);
        if (!this.byHead.has(h)) this.byHead.set(h, []);
        this.byHead.get(h).push(w);
      }
      const list = (botWords && botWords.length ? botWords : [...this.info.keys()])
        .map(w => normalize(lang, w)).filter(w => this.info.has(w));
      this.botList = list;
      this.botByHead = new Map();
      for (const w of list) {
        const h = headOf(lang, w);
        if (!this.botByHead.has(h)) this.botByHead.set(h, []);
        this.botByHead.get(h).push(w);
      }
    }

    // Tìm từ gốc: tiếng Anh chấp nhận số nhiều (cats, boxes, cities) và động từ chia (played, running)
    resolve(w) {
      const direct = this.info.has(w);
      if (direct && (this.lang !== 'en' || this.info.get(w))) return { word: w, base: w };
      if (this.lang !== 'en') return null;
      const r = this._inflect(w);
      // ưu tiên từ gốc có nghĩa (games -> game); không có thì vẫn nhận từ như đã viết
      if (r && this.info.get(r.base)) return r;
      return direct ? { word: w, base: w } : r;
    }
    _inflect(w) {
      const irr = this.forms[w];
      if (irr && this.info.has(irr)) return { word: w, base: irr, form: 'dạng khác' };
      const tries = [];
      const add = (b, need, label) => tries.push([b, need, label]);
      if (w.endsWith('ies')) add(w.slice(0, -3) + 'y', 'nv', 'số nhiều');
      if (w.endsWith('es')) add(w.slice(0, -2), 'nv', 'số nhiều');
      if (w.endsWith('s')) add(w.slice(0, -1), 'nv', 'số nhiều');
      if (w.endsWith('ied')) add(w.slice(0, -3) + 'y', 'v', 'quá khứ');
      if (w.endsWith('ed')) {
        add(w.slice(0, -2), 'v', 'quá khứ'); add(w.slice(0, -1), 'v', 'quá khứ');
        if (w.length > 5 && w[w.length - 3] === w[w.length - 4]) add(w.slice(0, -3), 'v', 'quá khứ');
      }
      if (w.endsWith('ing')) {
        add(w.slice(0, -3), 'v', 'đang'); add(w.slice(0, -3) + 'e', 'v', 'đang');
        if (w.length > 6 && w[w.length - 4] === w[w.length - 5]) add(w.slice(0, -4), 'v', 'đang');
      }
      const found = [];
      for (const [b, need, label] of tries) {
        const inf = this.info.get(b);
        if (b.length >= EN_MIN && this.info.has(b) && (!inf || !inf[2] || [...need].some(c => inf[2].includes(c)))) {
          // số nhiều chỉ áp dụng cho danh từ; động từ ngôi 3 thì dùng nhãn khác
          const lab = label === 'số nhiều' && inf && inf[2] && !inf[2].includes('n') ? 'ngôi 3' : label;
          found.push({ word: w, base: b, form: lab, rank: (inf && inf[1] ? 100 : 0) + b.length });
        }
      }
      if (!found.length) return null;
      found.sort((a, b) => b.rank - a.rank);   // ưu tiên từ gốc có nghĩa và dài nhất (games -> game, không phải gam)
      const { rank, ...best } = found[0];
      return best;
    }
    has(w) { return !!this.resolve(w); }
    // Thông tin hiển thị: { ipa, mean, base, form }
    meaning(w) {
      const r = this.resolve(w); if (!r) return null;
      const inf = this.info.get(r.base) || ['', '', ''];
      return { ipa: inf[0], mean: inf[1], base: r.base, form: r.form || null };
    }
    continuations(head) { return this.byHead.get(head) || []; }
    randomStart(rng = Math.random) {
      for (let i = 0; i < 300; i++) {
        const w = this.botList[Math.floor(rng() * this.botList.length)];
        if ((this.botByHead.get(tailOf(this.lang, w)) || []).length >= 4) return w;
      }
      return this.botList[0];
    }
  }

  /* ---------------- Ván chơi nhiều người ---------------- */
  function createGame({ lang = 'vi', turnSeconds = 20, players = [] }) {
    return {
      id: Math.random().toString(36).slice(2, 10),
      lang,
      turnMs: turnSeconds * 1000,
      players: players.map(p => ({ id: p.id, name: p.name, isBot: !!p.isBot, alive: true, score: 0 })),
      turn: 0,
      currentWord: null,
      chain: [],
      used: [],
      status: 'waiting',
      deadline: 0,
      winner: null,
      log: [],
    };
  }
  const clone = s => JSON.parse(JSON.stringify(s));
  const alivePlayers = s => s.players.filter(p => p.alive);
  const currentPlayer = s => s.players[s.turn] || null;
  function nextAliveIndex(s, from) {
    const n = s.players.length;
    for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (s.players[i].alive) return i; }
    return from;
  }

  function startGame(state, dict, now, rng = Math.random) {
    const s = clone(state);
    s.status = 'playing';
    s.players.forEach(p => { p.alive = true; p.score = 0; });
    const first = dict.randomStart(rng);
    s.currentWord = first;
    s.chain = [{ word: first, by: null }];
    s.used = [first];
    s.turn = Math.floor(rng() * s.players.length);
    s.deadline = now + s.turnMs;
    s.winner = null;
    s.log = [{ t: 'start', word: first }];
    return s;
  }

  // Kiểm tra một từ có nối hợp lệ sau `current` hay không (dùng chung cho mọi chế độ)
  function checkWord(lang, dict, current, used, raw) {
    const vi = lang === 'vi';
    const word = normalize(lang, raw);
    if (!word) return { ok: false, reason: vi ? 'Bạn chưa nhập từ' : 'Bạn chưa nhập từ' };
    if (vi) {
      const parts = word.split(' ');
      if (parts.length !== 2) return { ok: false, word, reason: 'Phải là từ ghép gồm đúng 2 tiếng' };
      if (!parts.every(p => VI_SYL.test(p))) return { ok: false, word, reason: 'Chỉ nhận tiếng Việt, không nhận kiểu nửa Việt nửa Anh' };
    } else {
      if (!EN_WORD.test(word)) return { ok: false, word, reason: 'Chỉ gồm chữ a–z, một từ' };
      if (word.length < EN_MIN) return { ok: false, word, reason: 'Từ phải có ít nhất 2 chữ cái' };
    }
    const need = tailOf(lang, current);
    if (headOf(lang, word) !== need) return { ok: false, word, reason: `Phải bắt đầu bằng "${need}"` };
    if (vi) {
      const prev = current.split(' ');
      if (word === prev[1] + ' ' + prev[0]) return { ok: false, word, reason: 'Không được đảo ngược từ vừa dùng' };
    }
    if (used.includes(word)) return { ok: false, word, reason: 'Từ này đã được dùng rồi' };
    if (!vi) {
      const r = dict.resolve(word);
      if (r && r.base !== word && r.form !== 'dạng khác' && used.includes(r.base)) return { ok: false, word, reason: `"${r.base}" đã được dùng rồi` };
    }
    if (!dict.has(word)) return { ok: false, word, reason: vi ? 'Từ không có nghĩa hoặc không có trong từ điển' : 'Từ không có nghĩa hoặc không có trong từ điển' };
    return { ok: true, word };
  }

  function validateMove(s, dict, playerId, raw) {
    if (s.status !== 'playing') return { ok: false, reason: 'Ván chơi chưa bắt đầu' };
    const cur = currentPlayer(s);
    if (!cur || cur.id !== playerId) return { ok: false, reason: 'Chưa tới lượt bạn' };
    return checkWord(s.lang, dict, s.currentWord, s.used, raw);
  }

  function applyMove(state, playerId, word, now) {
    const s = clone(state);
    s.players[s.turn].score += 1;
    s.currentWord = word;
    s.chain.push({ word, by: playerId });
    s.used.push(word);
    s.turn = nextAliveIndex(s, s.turn);
    s.deadline = now + s.turnMs;
    s.log = [{ t: 'word', by: playerId, word }];
    return s;
  }

  function eliminate(state, playerId, now, why = 'timeout') {
    const s = clone(state);
    const idx = s.players.findIndex(p => p.id === playerId);
    if (idx < 0 || !s.players[idx].alive || s.status !== 'playing') return s;
    s.players[idx].alive = false;
    s.log = [{ t: 'out', by: playerId, why }];
    const alive = alivePlayers(s);
    if (alive.length <= 1) {
      s.status = 'ended'; s.winner = alive[0] ? alive[0].id : null; s.deadline = 0;
      return s;
    }
    if (idx === s.turn) { s.turn = nextAliveIndex(s, s.turn); s.deadline = now + s.turnMs; }
    return s;
  }

  function tick(state, now) {
    if (state.status !== 'playing' || now < state.deadline) return null;
    return eliminate(state, currentPlayer(state).id, now, 'timeout');
  }

  /* ---------------- Máy chơi & gợi ý ---------------- */
  function candidatesFor(lang, dict, current, used, pool) {
    const need = tailOf(lang, current);
    const prev = lang === 'vi' ? current.split(' ') : null;
    return (pool === 'all' ? dict.continuations(need) : (dict.botByHead.get(need) || []))
      .filter(w => !used.includes(w) && !(prev && w === prev[1] + ' ' + prev[0]));
  }
  // Chọn một từ hay để nối (tránh từ cụt để ván kéo dài)
  function pickWord(lang, dict, current, used, rng = Math.random) {
    let c = candidatesFor(lang, dict, current, used, 'bot');
    if (!c.length) c = candidatesFor(lang, dict, current, used, 'all');
    if (!c.length) return null;
    const live = c.filter(w => dict.continuations(tailOf(lang, w)).length > 1);
    const arr = live.length ? live : c;
    return arr[Math.floor(rng() * arr.length)];
  }
  function botMove(s, dict, rng = Math.random) { return pickWord(s.lang, dict, s.currentWord, s.used, rng); }

  const Engine = {
    normalize, headOf, tailOf, Dictionary, checkWord, pickWord,
    createGame, startGame, validateMove, applyMove, eliminate, tick, botMove,
    alivePlayers, currentPlayer,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  else root.Engine = Engine;
})(typeof window !== 'undefined' ? window : globalThis);

;
/* ===== games.js ===== */
/*
 * Danh sách game trên web. Thêm game mới: thêm một mục vào GAMES.
 * ready: false  -> hiện nhãn "Sắp ra mắt".
 * kind: 'chain' (nối từ) | 'quiz' (đố vui) | 'xq' (cờ tướng) | 'ludo' (cờ cá ngựa) | 'tp' (cờ tỷ phú) | 'gw' (Đoán Ai) | 'caro' | 'sudoku' | 'g2048' | 'onet' (Tây Du Ký Connect, nối hình). soloOnly: chỉ chơi 1 người.  theme: bộ màu trong style.css (body[data-game=...]).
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
      name: 'Cờ tướng · Cờ úp · Cờ thế', short: 'Cờ tướng', tag: '1–2 người',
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
      id: 'caro', kind: 'caro', theme: 'caro', ready: true,
      name: 'Cờ Caro', short: 'Caro', tag: '1–2 người',
      icon: ''
    },
    {
      id: 'sudoku', kind: 'sudoku', theme: 'sudoku', ready: true, soloOnly: true,
      name: 'Sudoku', short: 'Sudoku', tag: '1 người', icon: '',
    },
    {
      id: 'g2048', kind: 'g2048', theme: 'g2048', ready: true,
      name: '2048', short: '2048', tag: '1–4 người', icon: '',
    },
    {
      id: 'noi-thu', kind: 'onet', theme: 'onet', ready: true, soloOnly: true,
      name: 'Tây Du Ký Connect', short: 'Tây Du Ký', tag: '1 người', icon: '',
    },
    {
      id: 'ghep-chu', ready: false, name: 'Xếp chữ', short: 'Xếp chữ', tag: 'Sắp ra mắt',
      icon: tile('#ffca28', '#e09c00', '<rect x="9" y="15" width="13" height="15" rx="3" fill="#fff"/><rect x="26" y="15" width="13" height="15" rx="3" fill="#fff" transform="rotate(8 32 22)"/>' + '<text x="15.5" y="27" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="11" fill="#e09c00">C</text><text x="32.5" y="27.5" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="11" fill="#e09c00" transform="rotate(8 32 22)">H</text>'),
    },

  ];

  // Icon game dạng ảnh: 12 ô trong img/gicons.webp, theo thứ tự dưới đây (icon vẽ bằng SVG ở trên chỉ còn để dự phòng)
  const ICON_ORDER = ['noi-tu-vi', 'noi-tu-en', 'do-vui', 'co-tuong', 'ca-ngua', 'ty-phu', 'doan-ai', 'caro', 'sudoku', 'ghep-chu', 'g2048', 'noi-thu'];
  window.GAMES.forEach(g => {
    const i = ICON_ORDER.indexOf(g.id);
    if (i >= 0) g.icon = `<i class="gimg" role="img" aria-label="${g.name}" style="background-position:${(i * 100 / (ICON_ORDER.length - 1)).toFixed(3)}% 0"></i>`;
  });
})();

;
/* ===== quiz.js ===== */
/*
 * Đố vui — ngân hàng câu hỏi và bộ tạo câu hỏi.
 * - Câu hỏi soạn sẵn: quiz.json  ([chủ đề, câu hỏi, đáp án đúng, sai1, sai2, sai3, giải thích?])
 * - Câu hỏi tự sinh: Từ vựng Anh (từ từ điển Anh–Việt) và Toán nhanh
 */
(function () {
  'use strict';

  const CATS = [
    { id: 'mix', name: 'Tổng hợp', icon: '🎲' },
    { id: 'vn', name: 'Việt Nam', icon: '🏯' },
    { id: 'sci', name: 'Khoa học', icon: '🔬' },
    { id: 'world', name: 'Thế giới', icon: '🌍' },
    { id: 'nature', name: 'Thiên nhiên', icon: '🐾' },
    { id: 'idiom', name: 'Ca dao, thành ngữ', icon: '📜' },
    { id: 'riddle', name: 'Đố mẹo', icon: '🧩' },
    { id: 'fun', name: 'Thể thao, giải trí', icon: '⚽' },
    { id: 'vocab', name: 'Từ vựng Anh', icon: '🔤' },
    { id: 'math', name: 'Toán tư duy', icon: '🧮' },
  ];
  const catName = id => (CATS.find(c => c.id === id) || CATS[0]).name;

  const shuffle = (arr, rng = Math.random) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];

  // Tạo câu hỏi từ [đúng, sai, sai, sai]: trộn vị trí đáp án
  function build(c, q, right, wrongs, e, rng) {
    const opts = shuffle([right, ...wrongs], rng);
    return { c, q, o: opts, a: opts.indexOf(right), e: e || '' };
  }

  /* ---------- Toán tư duy (bài toán có lời, không hỏi kiểu 8 × 5) ---------- */
  function mathQ(rng = Math.random) {
    const R = (a, b) => a + Math.floor(rng() * (b - a + 1));
    const P = arr => arr[Math.floor(rng() * arr.length)];
    const nums = (ans, cands) => {   // đáp án sai: các giá trị gần đúng / lỗi tính thường gặp
      const w = [];
      for (const c of shuffle(cands, rng)) if (c !== ans && c > 0 && !w.includes(c)) { w.push(c); if (w.length === 3) break; }
      let d = 1; while (w.length < 3) { const c = ans + d * (w.length % 2 ? -1 : 1) * Math.max(1, Math.round(ans * .1)); if (c > 0 && c !== ans && !w.includes(c)) w.push(c); d++; }
      return w;
    };
    const t = R(0, 7);
    if (t === 0) {               // vận tốc trung bình
      const v = P([36, 40, 45, 48, 50, 54, 60, 72]), [h, m] = P([[1, 30], [2, 30], [1, 15], [2, 15], [3, 20], [1, 45]]);
      const time = h + m / 60, d = Math.round(v * time);
      if (Math.abs(d - v * time) > 1e-9) return mathQ(rng);
      return build('math', `Một ô tô đi quãng đường ${d} km hết ${h} giờ ${m} phút. Vận tốc trung bình của ô tô là bao nhiêu?`,
        `${v} km/h`, nums(v, [Math.round(d / (h + m / 100)), Math.round(d / h), v + 5, v - 6]).map(x => `${x} km/h`), `${d} km : ${time} giờ = ${v} km/h`, rng);
    }
    if (t === 1) {               // tăng rồi giảm cùng một tỉ lệ phần trăm
      const p = P([10, 20, 30, 40, 50]), ans = p * p / 100;
      return build('math', `Giá một món hàng tăng ${p}%, sau đó lại giảm ${p}%. So với giá ban đầu, giá cuối cùng thay đổi thế nào?`,
        `Giảm ${ans}%`, [`Không đổi`, `Tăng ${ans}%`, `Giảm ${p}%`, `Giảm ${p / 2}%`].filter(x => x !== `Giảm ${ans}%`).slice(0, 3), `(1 + ${p / 100}) × (1 − ${p / 100}) = ${1 - ans / 100}`.replace(/\./g, ','), rng);
    }
    if (t === 2) {               // bài toán tuổi
      const c = R(5, 12), x = R(3, 15), m = 2 * c + x;
      return build('math', `Năm nay mẹ ${m} tuổi, con ${c} tuổi. Sau bao nhiêu năm nữa thì tuổi mẹ gấp đôi tuổi con?`,
        `${x} năm`, nums(x, [x + 2, x - 2, m - c, Math.round(m / 2) - c, x + 5]).map(n => `${n} năm`), `${m} + ${x} = 2 × (${c} + ${x})`, rng);
    }
    if (t === 3) {               // dãy số
      const k = R(0, 4); let seq, nxt, why;
      if (k === 0) { const a = R(2, 9), d = R(3, 12); seq = [0, 1, 2, 3, 4].map(i => a + d * i); nxt = a + 5 * d; why = `Mỗi số hơn số trước ${d}.`; }
      else if (k === 1) { const a = R(2, 5), q = R(2, 3); seq = [0, 1, 2, 3, 4].map(i => a * q ** i); nxt = a * q ** 5; why = `Mỗi số gấp ${q} lần số trước.`; }
      else if (k === 2) { const s0 = R(1, 4); seq = [0, 1, 2, 3, 4].map(i => (s0 + i) ** 2); nxt = (s0 + 5) ** 2; why = 'Các số chính phương liên tiếp.'; }
      else if (k === 3) { const a = R(1, 6); seq = [a]; for (let i = 1; i < 5; i++) seq.push(seq[i - 1] + i + 1); nxt = seq[4] + 6; why = 'Khoảng cách tăng dần 2, 3, 4, 5, 6.'; }
      else { const a = R(1, 3), b2 = R(2, 4); seq = [a, b2]; for (let i = 2; i < 6; i++) seq.push(seq[i - 1] + seq[i - 2]); nxt = seq[5]; seq = seq.slice(0, 5); why = 'Mỗi số bằng tổng hai số liền trước.'; }
      return build('math', `Số tiếp theo của dãy ${seq.join(', ')}, … là số nào?`, String(nxt),
        nums(nxt, [nxt + 1, nxt - 1, nxt + 2, seq[4] * 2, nxt + (seq[4] - seq[3])]).map(String), why, rng);
    }
    if (t === 4) {               // làm chung công việc
      const [a, b, ans] = P([[3, 6, '2 giờ'], [4, 12, '3 giờ'], [6, 12, '4 giờ'], [2, 6, '1 giờ 30 phút'], [10, 15, '6 giờ'], [6, 3, '2 giờ'], [12, 4, '3 giờ'], [20, 30, '12 giờ']]);
      return build('math', `Một mình An làm xong công việc trong ${a} giờ, một mình Bình làm xong trong ${b} giờ. Nếu hai người cùng làm thì xong trong bao lâu?`,
        ans, shuffle([...new Set([`${String((a + b) / 2).replace('.', ',')} giờ`, `${a + b} giờ`, `${Math.min(a, b)} giờ`, `${Math.abs(a - b) || 1} giờ`, `${Math.max(a, b)} giờ`, `1 giờ`])].filter(x => x !== ans), rng).slice(0, 3), 'Mỗi giờ cả hai làm được 1/a + 1/b công việc.', rng);
    }
    if (t === 5) {               // điểm trung bình
      const n = R(3, 5), avg = R(6, 8), target = avg + 1, need = target * (n + 1) - avg * n;
      if (need > 10) return mathQ(rng);
      return build('math', `Điểm trung bình ${n} bài kiểm tra của Lan là ${avg}. Bài thứ ${n + 1} Lan cần bao nhiêu điểm để điểm trung bình cả ${n + 1} bài là ${target}?`,
        String(need), [...new Set([need - 1, need - 2, need + 1, target, target + 1, avg, need - 3])].filter(x => x !== need && x >= 0 && x <= 10).slice(0, 3).map(String), `${target} × ${n + 1} − ${avg} × ${n} = ${need}`, rng);
    }
    if (t === 6) {               // hình học
      const [x, y, z] = P([[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15], [12, 16, 20]]);
      if (rng() < .5) return build('math', `Tam giác vuông có hai cạnh góc vuông dài ${x} cm và ${y} cm. Cạnh huyền dài bao nhiêu?`,
        `${z} cm`, nums(z, [x + y, z + 1, z - 1, z + 2]).map(n => `${n} cm`), `√(${x}² + ${y}²) = ${z}`, rng);
      const p = R(5, 15) * 4, side = p / 4;
      return build('math', `Một hình vuông có chu vi ${p} cm. Diện tích hình vuông đó là bao nhiêu?`, `${side * side} cm²`,
        nums(side * side, [p * 2, p, side * 4 * 2, (side + 1) ** 2]).map(n => `${n} cm²`), `Cạnh = ${p} : 4 = ${side} cm`, rng);
    }
    // lãi kép
    const [pv, r, ans, w] = P([[100, 10, 121, [120, 110, 122]], [200, 5, 220.5, [220, 210, 221]], [50, 20, 72, [70, 60, 74]], [100, 20, 144, [140, 120, 124]]]);
    return build('math', `Gửi tiết kiệm ${pv} triệu đồng, lãi suất ${r}%/năm, tiền lãi năm đầu được gộp vào vốn (lãi kép). Sau 2 năm, tổng số tiền là bao nhiêu?`,
      `${String(ans).replace('.', ',')} triệu`, w.map(n => `${n} triệu`), `${pv} × (1 + ${r / 100})² = ${String(ans).replace('.', ',')}`, rng);
  }

  /* ---------- Từ vựng Anh (từ điển Anh–Việt của game nối từ) ---------- */
  function vocabPool(dict) {
    if (dict._quizPool) return dict._quizPool;
    const pool = [];
    for (const w of dict.botList) {
      const inf = dict.info.get(w);
      if (!inf || w.length < 5 || !inf[2] || !inf[1] || inf[1].length > 42) continue;
      pool.push({ w, ipa: inf[0], mean: inf[1], first: inf[1].split(',')[0].trim(), pos: inf[2][0] });
    }
    dict._quizPool = pool;
    return pool;
  }
  function vocabQ(dict, rng = Math.random) {
    const pool = vocabPool(dict);
    const x = pick(pool, rng);
    const same = pool.filter(y => y.pos === x.pos && y.w !== x.w && y.first !== x.first);
    const others = [];
    while (others.length < 3) {
      const y = pick(same.length > 20 ? same : pool, rng);
      if (y.w !== x.w && y.first !== x.first && !others.some(o => o.first === y.first || o.w === y.w)) others.push(y);
    }
    if (rng() < 0.5) {
      return build('vocab', `Từ "${x.w}" ${x.ipa ? '(/' + x.ipa.replace(/^\/+|\/+$/g, '') + '/) ' : ''}nghĩa là gì?`,
        x.mean, others.map(o => o.mean), `${x.w}: ${x.mean}`, rng);
    }
    return build('vocab', `Từ tiếng Anh nào có nghĩa là "${x.first}"?`, x.w, others.map(o => o.w), `${x.w}: ${x.mean}`, rng);
  }

  /* ---------- Ngân hàng ---------- */
  const Quiz = {
    CATS, catName, bank: null,
    async load(loadDict) {
      if (!this.bank) this.bank = await fetch(QUIZ_URL).then(r => { if (!r.ok) throw new Error('quiz'); return r.json(); });
      if (!this.en) { try { this.en = await loadDict('en'); } catch { /* không có từ vựng thì bỏ qua */ } }
      return this;
    },
    // tạo n câu hỏi cho chủ đề cat; recent: danh sách câu vừa gặp để tránh lặp
    make(cat, n = 10, recent = [], rng = Math.random) {
      const recentSet = new Set(recent);
      const fresh = list => { const f = list.filter(r => !recentSet.has(r[1])); return f.length >= n ? f : list; };
      const fromBank = list => shuffle(fresh(list), rng);
      const toQ = r => build(r[0], r[1], r[2], [r[3], r[4], r[5]], r[6], rng);
      const gen = c => c === 'math' ? mathQ(rng) : (this.en ? vocabQ(this.en, rng) : mathQ(rng));
      let out = [];
      if (cat === 'math' || cat === 'vocab') { for (let i = 0; i < n; i++) out.push(gen(cat)); }
      else if (cat === 'mix') {
        const nGen = Math.min(6, Math.round(n * 0.24));
        out = fromBank(this.bank).slice(0, n - nGen).map(toQ);
        for (let i = 0; i < nGen; i++) out.push(gen(i % 2 ? 'math' : 'vocab'));
        out = shuffle(out, rng);
      } else out = fromBank(this.bank.filter(r => r[0] === cat)).slice(0, n).map(toQ);
      return out;
    },
    // điểm: đúng được 100 + thưởng tốc độ (tối đa 100)
    points(correct, leftMs, totalMs) { return correct ? 100 + Math.round(100 * Math.max(0, leftMs) / totalMs) : 0; },
  };
  const QUIZ_URL = (window.QUIZ_DATA_URL || 'quiz.json');
  window.Quiz = Quiz;
})();

;
/* ===== pitch3d.js ===== */
/* Tieu Cuu · Sân bóng 3D cho Đố vui (đá phạt đền)
 * Tự dựng bằng Three.js: sân, khung thành có lưới, khán đài, cầu thủ và thủ môn có khớp tay chân.
 * Toàn bộ chuyển động được tính theo thời gian (không dùng ảnh), có pha trộn giữa các tư thế để mượt.
 *
 * API:
 *   Pitch3D.mount(el)             -> Promise<boolean>  (false nếu máy không hỗ trợ WebGL)
 *   Pitch3D.reset(name)           cầu thủ về vị trí chờ sút, tên in trên lưng áo
 *   Pitch3D.shoot(result, dir, name, cb)   result: 'goal'|'save'|'miss'; dir: 'left'|'right'
 *        cb.onContact()  lúc chân chạm bóng,  cb.onArrive()  lúc bóng tới khung thành
 */
(function () {
  'use strict';
  const SRC = (document.currentScript && document.currentScript.src) || '';
  const THREE_URL = SRC ? SRC.replace(/[^/]*$/, '') + 'three.min.js' : 'three.min.js';

  let T = null;                 // THREE
  let loading = null;
  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (loading) return loading;
    loading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = THREE_URL; s.async = true;
      s.onload = () => window.THREE ? res(window.THREE) : rej(new Error('no THREE'));
      s.onerror = () => { loading = null; rej(new Error('load fail')); };
      document.head.appendChild(s);
    });
    return loading;
  }

  /* ---------- tiện ích toán ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };          // smoothstep
  const easeOut = t => { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); };
  const easeIn = t => { t = clamp(t, 0, 1); return t * t; };
  const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);                       // tiến độ trong đoạn [a,b]

  /* ---------- kích thước (mét) ---------- */
  const GOAL_Z = -11, GOAL_W = 7.32, GOAL_H = 2.44, NET_D = 1.9;
  const BALL_R = 0.11;
  const THIGH = 0.44, SHIN = 0.42, FOOT_H = 0.07;
  const hipH = (h, k) => THIGH * Math.cos(h) + SHIN * Math.cos(h + k) + FOOT_H;  // độ cao hông khi chân chạm đất

  /* ---------- thời điểm trong cú sút (giây) ---------- */
  const T_RUN = 0.9, T_WIND = 1.08, T_HIT = 1.24, T_FLY = 0.46;
  const T_ARRIVE = T_HIT + T_FLY;

  /* ---------- vẽ texture bằng canvas ---------- */
  function canvasTex(w, h, draw, opts = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); draw(g, w, h);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    if (opts.repeat) { tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(opts.repeat[0], opts.repeat[1]); }
    tex.anisotropy = opts.aniso || 4;
    tex._canvas = c; tex._draw = draw;
    return tex;
  }

  function fontFamily() {
    try { return getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch { return 'sans-serif'; }
  }

  function jerseyDraw(o) {
    // u = 0.5 là phía có in tên/số (lưng cầu thủ, ngực thủ môn)
    return (g, w, h) => {
      const F = fontFamily();
      g.fillStyle = o.color; g.fillRect(0, 0, w, h);
      // sọc vai và viền
      g.fillStyle = o.trim; g.fillRect(0, 0, w, h * 0.07); g.fillRect(0, h * 0.93, w, h * 0.07);
      if (o.stripes) { g.globalAlpha = .12; g.fillStyle = '#fff'; for (let x = 0; x < w; x += w / 16) g.fillRect(x, 0, w / 32, h); g.globalAlpha = 1; }
      const cx = w / 2;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round';
      if (o.name) {
        const name = o.name.toUpperCase();
        let size = h * 0.2;
        g.font = `900 ${size}px ${F}`;
        const maxW = w * 0.34;
        const tw = g.measureText(name).width;
        g.save(); g.translate(cx, h * 0.25);
        if (tw > maxW) g.scale(maxW / tw, 1);
        g.lineWidth = size * 0.16; g.strokeStyle = o.outline; g.strokeText(name, 0, 0);
        g.fillStyle = o.ink; g.fillText(name, 0, 0);
        g.restore();
      }
      const ns = h * (o.name ? 0.5 : 0.56);
      g.font = `900 ${ns}px ${F}`;
      g.lineWidth = ns * 0.09; g.strokeStyle = o.outline;
      g.strokeText(String(o.number), cx, h * (o.name ? 0.62 : 0.52));
      g.fillStyle = o.ink; g.fillText(String(o.number), cx, h * (o.name ? 0.62 : 0.52));
      // số nhỏ phía đối diện
      g.font = `900 ${h * 0.16}px ${F}`;
      g.fillText(String(o.number), w * 0.04, h * 0.3); g.fillText(String(o.number), w * 0.96, h * 0.3);
    };
  }

  /* ---------- nhân vật có khớp ---------- */
  function makeRig(o) {
    const std = (color, extra = {}) => new T.MeshStandardMaterial({ color, roughness: .62, metalness: 0, ...extra });
    const M = {
      skin: std(o.skin), hair: std(o.hair, { roughness: .9 }), shorts: std(o.shorts), socks: std(o.socks),
      boot: std(o.boot, { roughness: .4 }), glove: std(o.glove || o.skin, { roughness: .55 }), sleeve: std(o.shirt),
    };
    const jerseyOpts = { color: o.shirt, trim: o.trim, ink: o.ink, outline: o.outline, number: o.number, name: o.name || '', stripes: o.stripes };
    const jTex = canvasTex(512, 256, jerseyDraw(jerseyOpts));
    M.shirt = std(0xffffff, { map: jTex });

    const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = false; return m; };
    const G = () => new T.Group();
    const cap = (r, len) => new T.CapsuleGeometry(r, len, 6, 12);

    const root = G();                         // gốc đặt ở hông (xương chậu)
    const pelvis = G(); root.add(pelvis);
    // quần
    const shorts = mesh(new T.CylinderGeometry(0.175, 0.2, 0.24, 20), M.shorts, 0, -0.05, 0); shorts.scale.z = .78; pelvis.add(shorts);
    // thân
    const spine = G(); spine.position.y = 0.05; pelvis.add(spine);
    const torsoGeo = new T.CylinderGeometry(0.215, 0.175, 0.52, 28, 1, false);
    const torso = mesh(torsoGeo, M.shirt, 0, 0.25, 0); torso.scale.z = .7;
    if (o.textFront) torso.rotation.y = Math.PI;
    spine.add(torso);
    const shoulderCap = mesh(new T.SphereGeometry(0.215, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.sleeve, 0, 0.5, 0); shoulderCap.scale.set(1, .35, .7); spine.add(shoulderCap);
    // cổ + đầu
    const neck = G(); neck.position.y = 0.55; spine.add(neck);
    neck.add(mesh(new T.CylinderGeometry(0.05, 0.055, 0.1, 12), M.skin, 0, 0.03, 0));
    const head = G(); head.position.y = 0.17; neck.add(head);
    const skull = mesh(new T.SphereGeometry(0.12, 24, 18), M.skin); skull.scale.set(1, 1.08, 1.02); head.add(skull);
    const hair = mesh(new T.SphereGeometry(0.127, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), M.hair, 0, 0.012, -0.008); hair.scale.set(1, 1.08, 1.04); hair.rotation.x = -0.25; head.add(hair);
    head.add(mesh(new T.SphereGeometry(0.025, 10, 8), M.skin, 0.118, -0.005, 0));   // tai
    head.add(mesh(new T.SphereGeometry(0.025, 10, 8), M.skin, -0.118, -0.005, 0));
    const eyeM = std(0x1d1d24, { roughness: .3 });
    head.add(mesh(new T.SphereGeometry(0.016, 8, 6), eyeM, 0.042, 0.02, 0.112));
    head.add(mesh(new T.SphereGeometry(0.016, 8, 6), eyeM, -0.042, 0.02, 0.112));
    head.add(mesh(new T.SphereGeometry(0.02, 8, 6), M.skin, 0, -0.012, 0.125));        // mũi

    function arm(side) {
      const sh = G(); sh.position.set(side * 0.245, 0.45, 0); spine.add(sh);
      sh.add(mesh(new T.SphereGeometry(0.075, 14, 10), M.sleeve, 0, -0.02, 0));
      sh.add(mesh(new T.CylinderGeometry(0.07, 0.062, 0.15, 14), M.sleeve, 0, -0.08, 0));
      sh.add(mesh(cap(0.052, 0.16), M.skin, 0, -0.17, 0));
      const el = G(); el.position.y = -0.29; sh.add(el);
      el.add(mesh(cap(0.046, 0.17), M.skin, 0, -0.11, 0));
      const hand = mesh(o.keeper ? new T.SphereGeometry(0.078, 14, 10) : new T.SphereGeometry(0.05, 12, 8), o.keeper ? M.glove : M.skin, 0, -0.27, 0);
      if (o.keeper) hand.scale.set(1, 1.15, 0.7);
      el.add(hand);
      return { sh, el, hand };
    }
    function leg(side) {
      const hp = G(); hp.position.set(side * 0.1, -0.06, 0); pelvis.add(hp);
      hp.add(mesh(cap(0.078, 0.26), M.skin, 0, -0.21, 0));
      hp.add(mesh(new T.CylinderGeometry(0.095, 0.09, 0.16, 14), M.shorts, 0, -0.06, 0));
      const kn = G(); kn.position.y = -THIGH; hp.add(kn);
      kn.add(mesh(cap(0.062, 0.28), M.socks, 0, -0.2, 0));
      const ft = G(); ft.position.y = -SHIN; kn.add(ft);
      const boot = mesh(new T.BoxGeometry(0.1, 0.075, 0.25), M.boot, 0, -0.03, 0.055); ft.add(boot);
      return { hp, kn, ft };
    }
    const L = arm(1), R = arm(-1), LL = leg(1), RL = leg(-1);

    const rig = {
      root, pelvis, spine, neck, head, L, R, LL, RL, jTex, jerseyOpts,
      pose: null, from: null, blendT: 1, blendDur: .2,
      setName(name) {
        if (this.jerseyOpts.name === name) return;
        this.jerseyOpts.name = name || '';
        const c = this.jTex._canvas, g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        jerseyDraw(this.jerseyOpts)(g, c.width, c.height);
        this.jTex.needsUpdate = true;
      },
      // bắt đầu pha trộn từ tư thế hiện tại sang tư thế mới
      blend(dur = .22) { this.from = this.pose ? { ...this.pose } : null; this.blendT = 0; this.blendDur = dur; },
      apply(p, dt) {
        let q = p;
        if (this.from && this.blendT < 1) {
          this.blendT = Math.min(1, this.blendT + dt / this.blendDur);
          const k = sm(this.blendT); q = {};
          for (const key in p) q[key] = lerp(this.from[key] != null ? this.from[key] : p[key], p[key], k);
        }
        this.pose = q;
        const v = k => q[k] || 0;
        root.position.set(v('px'), v('py'), v('pz'));
        root.rotation.set(v('rx'), v('ry'), v('rz'), 'YXZ');
        spine.rotation.set(v('sx'), v('sy'), v('sz'));
        neck.rotation.set(v('nx'), v('ny'), 0);
        L.sh.rotation.set(v('lsx'), v('lsy'), v('lsz')); L.el.rotation.x = v('lex');
        R.sh.rotation.set(v('rsx'), v('rsy'), v('rsz')); R.el.rotation.x = v('rex');
        LL.hp.rotation.set(v('lhx'), 0, v('lhz')); LL.kn.rotation.x = v('lkx'); LL.ft.rotation.x = v('lfx');
        RL.hp.rotation.set(v('rhx'), 0, v('rhz')); RL.kn.rotation.x = v('rkx'); RL.ft.rotation.x = v('rfx');
      },
    };
    return rig;
  }

  /* ---------- các tư thế ---------- */
  // Quy ước (nhân vật nhìn về +z cục bộ): đùi/vai x âm = đưa ra trước; gối x dương = gập ra sau;
  // khuỷu x âm = gập ra trước; thân sx dương = cúi tới trước; tay trái (L) giang ngang = lsz dương.
  const BASE = () => ({ px: 0, py: 0.95, pz: 0, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0, sz: 0, nx: 0, ny: 0,
    lsx: 0, lsy: 0, lsz: 0.12, lex: -0.15, rsx: 0, rsy: 0, rsz: -0.12, rex: -0.15,
    lhx: 0, lhz: 0, lkx: 0, lfx: 0, rhx: 0, rhz: 0, rkx: 0, rfx: 0 });

  const CAM = { x: 1.0, y: 3.1, ly: 0.85, lz: -5 };
  const START = { x: -1.25, z: 2.05 };          // chỗ cầu thủ đứng chờ (sau, chếch trái quả bóng)
  const PLANT = { x: -0.16, z: 0.4 };           // chỗ đặt chân trụ lúc sút

  function strikerIdle(t) {
    const p = BASE(), b = Math.sin(t * 2.4);
    p.px = START.x; p.pz = START.z; p.ry = Math.PI - 0.35;
    p.lhx = -0.08 + b * 0.04; p.lkx = 0.2; p.rhx = 0.12; p.rkx = 0.22 - b * 0.04; p.lfx = -0.1; p.rfx = -0.12;
    p.sx = 0.08 + b * 0.02; p.nx = -0.05;
    p.lsz = 0.2 + b * 0.03; p.rsz = -0.2 - b * 0.03; p.lex = -0.35; p.rex = -0.35;
    p.py = hipH(0.12, 0.22) + b * 0.008;
    return p;
  }

  function strikerShot(t, res, aimX) {
    const p = BASE();
    const faceRun = Math.atan2(PLANT.x - START.x, PLANT.z - START.z) + Math.PI * 0 ;    // hướng chạy (nhìn về -z)
    // chạy đà: tăng tốc rồi giữ nhịp
    if (t < T_RUN) {
      const u = t / T_RUN, d = u * u * (1.6 - 0.6 * u);       // quãng đường
      p.px = lerp(START.x, PLANT.x, d); p.pz = lerp(START.z, PLANT.z, d);
      p.ry = faceRun;
      const ph = t * Math.PI * 2 * 1.75, s = Math.sin(ph), c = Math.cos(ph), amp = 0.35 + 0.55 * sm(u * 3);
      p.lhx = -s * 0.85 * amp; p.rhx = s * 0.85 * amp;
      p.lkx = (0.25 + Math.max(0, -c) * 1.35) * amp + 0.1; p.rkx = (0.25 + Math.max(0, c) * 1.35) * amp + 0.1;
      p.lfx = 0.2 * s; p.rfx = -0.2 * s;
      p.lsx = s * 0.85 * amp; p.rsx = -s * 0.85 * amp; p.lex = -1.35; p.rex = -1.35; p.lsz = 0.15; p.rsz = -0.15;
      p.sx = 0.22; p.sy = -s * 0.12;
      p.py = 0.9 + Math.abs(c) * 0.07 * amp;
      return p;
    }
    // sút
    const faceShot = Math.PI - Math.atan2(aimX, 11) * 0.6;
    const k = t - T_RUN;
    p.ry = lerp(faceRun, faceShot, sm(k / 0.2));
    const wind = seg(t, T_RUN, T_WIND), swing = seg(t, T_WIND, T_HIT), follow = seg(t, T_HIT, T_HIT + 0.24), land = seg(t, T_HIT + 0.3, T_HIT + 0.75);
    // vị trí: bước chân trụ tới sát bóng rồi đà người theo hướng sút
    p.px = PLANT.x + follow * 0.1 + land * 0.05; p.pz = PLANT.z - easeOut(follow) * 0.2 - land * 0.25;
    // chân trụ (trái)
    p.lhx = lerp(-0.35, -0.12, wind) + follow * 0.15; p.lkx = lerp(0.5, 0.35, wind) + follow * 0.1; p.lfx = -0.1;
    // chân sút (phải): kéo ra sau, vung mạnh, dứt điểm
    let rh, rk;
    if (t < T_WIND) { rh = lerp(0.3, 1.05, easeOut(wind)); rk = lerp(0.6, 1.75, easeOut(wind)); }
    else if (t < T_HIT) { rh = lerp(1.05, -0.55, easeIn(swing)); rk = lerp(1.75, 0.25, easeIn(swing)); }
    else { rh = lerp(-0.55, -1.45, easeOut(follow)); rk = lerp(0.25, 0.08, follow); }
    rh = lerp(rh, 0.05, sm(land)); rk = lerp(rk, 0.15, sm(land));
    p.rhx = rh; p.rkx = rk; p.rfx = lerp(0.35, 0.6, swing) * (1 - land);
    p.rhz = -0.12 * (1 - land);
    // thân và tay giữ thăng bằng
    p.sx = lerp(0.18, -0.28, follow) + land * 0.3; p.sy = 0.25 * swing * (1 - land); p.sz = 0.12 * wind * (1 - land);
    p.lsz = lerp(0.3, 1.25, wind) * (1 - land) + 0.15; p.lsx = -0.3 * wind * (1 - land); p.lex = -0.5;
    p.rsz = -lerp(0.2, 0.55, wind) * (1 - land) - 0.15; p.rsx = lerp(-0.2, 0.7, follow) * (1 - land); p.rex = -0.6;
    p.py = lerp(hipH(-0.3, 0.45), 0.98, follow) * (1 - land) + hipH(0, 0.15) * land - 0.03 * Math.sin(Math.PI * wind);
    // sau khi sút
    const after = t - (T_ARRIVE + 0.2);
    if (after > 0) {
      if (res === 'goal') {
        // chạy ăn mừng về phía khán đài, giang tay, nhảy
        const r = seg(after, 0, 1.0), ph = after * Math.PI * 2 * 1.8, s = Math.sin(ph), c = Math.cos(ph);
        const dirX = aimX >= 0 ? 1 : -1;
        p.px += dirX * easeOut(r) * 1.6; p.pz -= easeOut(r) * 1.4;
        p.ry = lerp(p.ry, Math.PI - dirX * 0.5, sm(r));
        const runA = (1 - sm(seg(after, 0.9, 1.3)));
        p.lhx = -s * 0.8 * runA; p.rhx = s * 0.8 * runA; p.lkx = 0.3 + Math.max(0, -c) * 1.2 * runA; p.rkx = 0.3 + Math.max(0, c) * 1.2 * runA;
        const jump = Math.max(0, Math.sin(seg(after, 1.1, 3.2) * Math.PI * 4)) * sm(seg(after, 1.0, 1.3));
        p.py = 0.92 + Math.abs(c) * 0.06 * runA + jump * 0.35;
        p.lkx += jump * 0.6; p.rkx += jump * 0.6;
        p.lsz = lerp(1.3, 2.75, sm(seg(after, 0.8, 1.2))); p.rsz = -p.lsz; p.lsx = 0; p.rsx = 0; p.lex = -0.2; p.rex = -0.2;
        p.sx = lerp(0.2, -0.15, sm(seg(after, 0.8, 1.2))); p.sy = 0; p.sz = 0; p.nx = -0.35 * sm(seg(after, 0.9, 1.3));
        p.rhz = 0; p.rfx = 0;
      } else {
        // khuỵu xuống, chống tay lên gối, cúi đầu tiếc nuối
        const r = sm(seg(after, 0, 0.55)), breath = Math.sin(after * 3) * 0.03;
        p.lhx = lerp(p.lhx, -0.55, r); p.rhx = lerp(p.rhx, -0.5, r); p.lkx = lerp(p.lkx, 0.95, r); p.rkx = lerp(p.rkx, 0.9, r);
        p.lfx = lerp(p.lfx, -0.4, r); p.rfx = lerp(p.rfx, -0.4, r); p.rhz = 0;
        p.sx = lerp(p.sx, 0.75 + breath, r); p.sy = 0; p.sz = 0; p.nx = lerp(0, 0.45, r);
        p.lsx = lerp(p.lsx, -0.75, r); p.rsx = lerp(p.rsx, -0.75, r); p.lsz = lerp(p.lsz, 0.12, r); p.rsz = lerp(p.rsz, -0.12, r);
        p.lex = lerp(p.lex, -0.15, r); p.rex = lerp(p.rex, -0.15, r);
        p.py = lerp(p.py, hipH(-0.55, 0.95), r);
      }
    }
    return p;
  }

  function keeperIdle(t, ready) {
    const p = BASE();
    const sway = Math.sin(t * 1.35) * 0.38, step = Math.abs(Math.cos(t * 1.35));
    p.px = sway * (1 - ready * 0.85); p.pz = GOAL_Z + 0.35; p.ry = 0;
    const hb = lerp(-0.25, -0.5, ready), kb = lerp(0.45, 0.95, ready);
    p.lhx = hb + step * 0.05; p.rhx = hb; p.lkx = kb; p.rkx = kb + step * 0.06; p.lhz = 0.18; p.rhz = -0.18;
    p.lfx = -(hb + kb) * 0.6; p.rfx = -(hb + kb) * 0.6;
    p.sx = lerp(0.25, 0.42, ready); p.nx = -lerp(0.2, 0.35, ready);
    p.lsx = lerp(-0.3, -0.6, ready); p.rsx = p.lsx; p.lsz = lerp(0.55, 0.75, ready); p.rsz = -p.lsz; p.lex = -0.7; p.rex = -0.7;
    p.py = hipH(hb, kb) - 0.02 + Math.sin(t * 5) * 0.006 * ready - step * 0.01;
    return p;
  }

  // d = +1 bay sang +x (bên phải màn hình), -1 sang trái
  function keeperDive(t, d, res, off = 0) {
    const p = keeperIdle(t + off, 1);
    const start = T_HIT - 0.04, dur = 0.5;
    const u = seg(t, start, start + dur);
    if (t < start) return p;
    const e = easeOut(u);
    const reach = res === 'save' ? 2.35 : 2.6;
    p.px = lerp(p.px, d * reach, e);
    // nhún lấy đà rồi bay theo đường vòng cung, sau đó rơi xuống đất
    const air = Math.sin(Math.PI * Math.min(1, u * 1.05));
    const fall = seg(t, start + dur, start + dur + 0.22);
    const lieY = 0.26;
    p.py = lerp(lerp(0.85, 1.05, e) + air * 0.42, lieY, easeIn(fall));
    p.rz = -d * lerp(0, 1.38, e) - d * 0.12 * fall;       // nghiêng thân theo hướng bay
    p.ry = d * 0.15 * e;
    p.sx = lerp(0.42, 0.05, e); p.nx = lerp(-0.35, 0, e); p.sz = 0;
    // hai tay vươn qua đầu về phía bay
    p.lsz = lerp(0.75, 2.85, e); p.rsz = lerp(-0.75, -2.85, e); p.lsx = lerp(-0.6, -0.15, e); p.rsx = p.lsx; p.lex = lerp(-0.7, -0.05, e); p.rex = p.lex;
    // chân: chân bật thẳng, chân kia co
    const lead = d > 0 ? 'l' : 'r', trail = d > 0 ? 'r' : 'l';
    p[lead + 'hx'] = lerp(-0.5, -0.1, e); p[lead + 'kx'] = lerp(0.95, 0.15, e); p[lead + 'hz'] = d * 0.25 * e;
    p[trail + 'hx'] = lerp(-0.5, -0.75, e); p[trail + 'kx'] = lerp(0.95, 1.2, e);
    // sau khi nằm: thủ môn bắt được thì ôm bóng đứng dậy, để thủng lưới thì đấm đất
    const after = t - (start + dur + 0.22);
    if (after > 0) {
      if (res === 'save') {
        const up = sm(seg(after, 0.55, 1.35));
        p.py = lerp(lieY, hipH(0, 0.12), up); p.rz = lerp(p.rz, 0, up); p.ry = lerp(p.ry, 0, up); p.px = lerp(p.px, d * 2.3, up);
        p.lsz = lerp(p.lsz, 0.35, up); p.rsz = lerp(p.rsz, -0.35, up); p.lsx = lerp(p.lsx, -1.15, up); p.rsx = p.lsx; p.lex = lerp(p.lex, -1.35, up); p.rex = p.lex;
        p.lhx = lerp(p.lhx, 0, up); p.rhx = lerp(p.rhx, 0, up); p.lkx = lerp(p.lkx, 0.12, up); p.rkx = lerp(p.rkx, 0.12, up); p.lhz = lerp(p.lhz, 0, up); p.rhz = lerp(p.rhz, 0, up);
        p.sx = lerp(p.sx, 0.15, up);
        // giơ bóng lên ăn mừng
        const cheer = sm(seg(after, 1.4, 1.8));
        p.lsx = lerp(p.lsx, -2.9, cheer); p.rsx = lerp(p.rsx, -2.9, cheer); p.lex = lerp(p.lex, -0.2, cheer); p.rex = p.lex;
        p.lsz = lerp(p.lsz, 0.2, cheer); p.rsz = -p.lsz;
      } else {
        const sit = sm(seg(after, 0.5, 1.1));
        p.rz = lerp(p.rz, -d * 0.9, sit); p.py = lerp(lieY, 0.38, sit);
        const bang = Math.max(0, Math.sin(seg(after, 1.0, 1.8) * Math.PI * 3));
        p.lsz = lerp(p.lsz, 1.2, sit); p.rsz = lerp(p.rsz, -1.2, sit); p.lsx = lerp(p.lsx, -0.6 - bang * 0.5, sit); p.rsx = p.lsx;
        p.lex = lerp(p.lex, -1.0, sit); p.rex = p.lex; p.nx = 0.3 * sit;
      }
    }
    return p;
  }

  /* ---------- cảnh ---------- */
  const S = {
    ok: false, el: null, renderer: null, scene: null, cam: null, clock: null,
    striker: null, keeper: null, ball: null, net: null, netBase: null, confetti: null,
    mode: 'idle', t: 0, res: null, dir: 1, aimX: 0, target: null, cb: null, fired: {}, catchPt: null,
    camZ: 11.5, visible: true, raf: 0,
  };

  function buildPitch(scene) {
    // mặt cỏ có sọc cắt và vạch vôi
    const PX = 40, X0 = -26, X1 = 26, Z0 = -24, Z1 = 16;
    const W = (X1 - X0) * PX / 2, H = (Z1 - Z0) * PX / 2;      // 20 px/m để nhẹ
    const ppm = PX / 2;
    const grass = canvasTex(W, H, (g) => {
      for (let z = Z0, i = 0; z < Z1; z += 2.5, i++) {
        g.fillStyle = i % 2 ? '#3f9e4f' : '#47ab58';
        g.fillRect(0, (z - Z0) * ppm, W, 2.5 * ppm + 1);
      }
      // nhiễu cỏ
      const img = g.getImageData(0, 0, W, H), d = img.data;
      for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n * .6; }
      g.putImageData(img, 0, 0);
      g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 0.12 * ppm; g.lineCap = 'round';
      const X = x => (x - X0) * ppm, Z = z => (z - Z0) * ppm;
      const rect = (x0, z0, x1, z1) => { g.strokeRect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0)); };
      g.beginPath(); g.moveTo(X(X0), Z(GOAL_Z)); g.lineTo(X(X1), Z(GOAL_Z)); g.stroke();       // đường biên ngang
      rect(-20.16, GOAL_Z, 20.16, GOAL_Z + 16.5);                                              // vòng cấm
      rect(-9.16, GOAL_Z, 9.16, GOAL_Z + 5.5);                                                 // khu 5m50
      g.beginPath(); g.arc(X(0), Z(0), 9.15 * ppm, Math.acos(5.5 / 9.15), Math.PI - Math.acos(5.5 / 9.15)); g.stroke();   // vòng cung
      g.fillStyle = '#fff'; g.beginPath(); g.arc(X(0), Z(0), 0.16 * ppm, 0, Math.PI * 2); g.fill();                    // chấm phạt đền
    }, { aniso: 8 });
    const ground = new T.Mesh(new T.PlaneGeometry(X1 - X0, Z1 - Z0), new T.MeshStandardMaterial({ map: grass, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); ground.receiveShadow = true;
    scene.add(ground);

    // khung thành
    const white = new T.MeshStandardMaterial({ color: 0xffffff, roughness: .35 });
    const post = (x) => { const m = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, GOAL_H + 0.06, 16), white); m.position.set(x, GOAL_H / 2, GOAL_Z); m.castShadow = true; scene.add(m); };
    post(-GOAL_W / 2); post(GOAL_W / 2);
    const bar = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, GOAL_W + 0.12, 16), white); bar.rotation.z = Math.PI / 2; bar.position.set(0, GOAL_H, GOAL_Z); bar.castShadow = true; scene.add(bar);
    const thin = new T.MeshStandardMaterial({ color: 0xdddddd, roughness: .5 });
    for (const x of [-GOAL_W / 2, GOAL_W / 2]) {
      const b = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, NET_D, 8), thin); b.rotation.x = Math.PI / 2; b.position.set(x, GOAL_H * 0.92, GOAL_Z - NET_D / 2); scene.add(b);
      const v = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, GOAL_H * 0.92, 8), thin); v.position.set(x, GOAL_H * 0.46, GOAL_Z - NET_D); scene.add(v);
    }
    // lưới
    const netTex = canvasTex(32, 32, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 3;
      g.strokeRect(0, 0, w, h);
    }, { repeat: [1, 1], aniso: 8 });
    const netMat = new T.MeshStandardMaterial({ map: netTex, transparent: true, alphaTest: 0.25, side: T.DoubleSide, roughness: 1, depthWrite: false, opacity: .9 });
    const CELL = 0.14;
    const mkNet = (w, h, segX, segY) => {
      const geo = new T.PlaneGeometry(w, h, segX, segY);
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / CELL, uv.getY(i) * h / CELL);
      return new T.Mesh(geo, netMat);
    };
    const back = mkNet(GOAL_W, GOAL_H * 0.92, 30, 12); back.position.set(0, GOAL_H * 0.46, GOAL_Z - NET_D); scene.add(back);
    const roof = mkNet(GOAL_W, NET_D, 8, 4); roof.rotation.x = -Math.PI / 2 + 0.05; roof.position.set(0, GOAL_H * 0.96, GOAL_Z - NET_D / 2); scene.add(roof);
    for (const x of [-GOAL_W / 2, GOAL_W / 2]) { const sd = mkNet(NET_D, GOAL_H * 0.95, 4, 6); sd.rotation.y = Math.PI / 2; sd.position.set(x, GOAL_H * 0.475, GOAL_Z - NET_D / 2); scene.add(sd); }
    S.net = back; S.netBase = Float32Array.from(back.geometry.attributes.position.array);

    // bảng quảng cáo + khán đài + bầu trời
    const F = fontFamily();
    const boards = canvasTex(2048, 64, (g, w, h) => {
      const words = ['TIEU CUU', 'ĐỐ VUI ⚽', 'NÍ ƠI SÚT ĐI', 'TIEU CUU', 'FEN VÀO!', 'CHƠI CÙNG BẠN BÈ'];
      const bw = w / 6;
      words.forEach((t, i) => {
        g.fillStyle = i % 2 ? '#ff4f9a' : '#ff7eb6'; g.fillRect(i * bw, 0, bw, h);
        g.fillStyle = '#fff'; g.font = `900 ${h * 0.55}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(t, i * bw + bw / 2, h / 2 + 2);
      });
    }, { aniso: 8 });
    const bm = new T.Mesh(new T.PlaneGeometry(48, 0.9), new T.MeshBasicMaterial({ map: boards }));
    bm.position.set(0, 0.45, GOAL_Z - 3.6); scene.add(bm);

    const stands = canvasTex(1024, 256, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#4a3a6e'); grd.addColorStop(1, '#2c2545');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      const cols = ['#ff4f9a', '#ffd166', '#ffffff', '#7bdff2', '#b8f2a1', '#f9a8d4', '#c4b5fd', '#ff8fab'];
      for (let row = 0; row < 22; row++) {
        const y = 8 + row * 11;
        g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, y + 7, w, 2);
        for (let x = (row % 2) * 4; x < w; x += 8) {
          if (Math.random() < .12) continue;
          g.fillStyle = cols[(Math.random() * cols.length) | 0];
          g.globalAlpha = .55 + Math.random() * .4;
          g.beginPath(); g.arc(x, y + Math.random() * 2, 2.6, 0, Math.PI * 2); g.fill();
        }
      }
      g.globalAlpha = 1;
    }, { aniso: 4 });
    const st = new T.Mesh(new T.PlaneGeometry(60, 9), new T.MeshBasicMaterial({ map: stands }));
    st.position.set(0, 4.0, GOAL_Z - 8); st.rotation.x = 0.35; scene.add(st);
  }

  function makeBall() {
    const tex = canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = '#fafafa'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1f1f2a';
      const pent = (cx, cy, r) => { g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); g.fill(); };
      for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) pent((i + (row % 2) * 0.5) * w / 6, (row + 0.5) * h / 3, row === 1 ? 15 : 11);
      g.fillStyle = '#ff4f9a'; g.fillRect(0, h / 2 - 3, w, 2);
    });
    const ball = new T.Mesh(new T.SphereGeometry(BALL_R, 28, 20), new T.MeshStandardMaterial({ map: tex, roughness: .4 }));
    ball.castShadow = true;
    return ball;
  }

  function makeConfetti(scene) {
    const N = 160, geo = new T.BufferGeometry();
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), vel = new Float32Array(N * 3);
    const pal = [0xff4f9a, 0xffd166, 0x7bdff2, 0xffffff, 0xb8f2a1, 0xc4b5fd].map(c => new T.Color(c));
    for (let i = 0; i < N; i++) { const c = pal[i % pal.length]; col.set([c.r, c.g, c.b], i * 3); }
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3));
    const pts = new T.Points(geo, new T.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, opacity: 1, depthWrite: false }));
    pts.visible = false; pts.userData.vel = vel; pts.userData.life = 0; pts.frustumCulled = false;
    scene.add(pts);
    return pts;
  }
  function burst(at) {
    const p = S.confetti, pos = p.geometry.attributes.position.array, vel = p.userData.vel;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = at.x + (Math.random() - .5) * 2; pos[i + 1] = 2.6 + Math.random() * 0.6; pos[i + 2] = GOAL_Z + 0.5 + Math.random() * 1.5;
      vel[i] = (Math.random() - .5) * 5; vel[i + 1] = 2 + Math.random() * 4; vel[i + 2] = (Math.random()) * 3;
    }
    p.geometry.attributes.position.needsUpdate = true; p.userData.life = 2.6; p.visible = true; p.material.opacity = 1;
  }

  function init(el) {
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch { return false; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = 'pitch3d';
    el.prepend(renderer.domElement);

    const scene = new T.Scene();
    scene.background = new T.Color(0x9fd3ff);
    scene.fog = new T.Fog(0x9fd3ff, 30, 60);
    const sky = new T.Mesh(new T.PlaneGeometry(200, 60), new T.MeshBasicMaterial({ map: canvasTex(4, 256, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#ffc4de'); grd.addColorStop(.5, '#ffe3ef'); grd.addColorStop(1, '#bfe6ff');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    }), fog: false }));
    sky.position.set(0, 18, GOAL_Z - 30); scene.add(sky);

    scene.add(new T.HemisphereLight(0xffffff, 0x4c8c3c, 1.15));
    const sun = new T.DirectionalLight(0xfff1dd, 2.1);
    sun.position.set(6, 12, 8); sun.target.position.set(0, 0, -4);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 12, bottom: -10, near: 1, far: 40 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);

    buildPitch(scene);

    S.striker = makeRig({ skin: 0xe8b48a, hair: 0x2b1d14, shirt: '#ff4f9a', trim: '#ffffff', ink: '#ffffff', outline: '#b3185d', shorts: 0xffffff, socks: 0xff4f9a, boot: 0x222233, number: 10, name: '' , stripes: true});
    S.keeper = makeRig({ skin: 0xd9a27a, hair: 0x1a1410, shirt: '#2ec27e', trim: '#145c3a', ink: '#ffffff', outline: '#145c3a', shorts: 0x1f2937, socks: 0x2ec27e, boot: 0xffffff, glove: 0xffb703, number: 1, keeper: true, textFront: true });
    scene.add(S.striker.root, S.keeper.root);
    S.ball = makeBall(); S.ball.position.set(0, BALL_R, 0); scene.add(S.ball);
    S.confetti = makeConfetti(scene);

    const cam = new T.PerspectiveCamera(30, 2, 0.1, 200);
    cam.position.set(CAM.x, CAM.y, S.camZ); S.look = new T.Vector3(0, CAM.ly, CAM.lz);
    Object.assign(S, { el, renderer, scene, cam, clock: new T.Clock(), ok: true });

    const ro = new ResizeObserver(() => resize()); ro.observe(el);
    resize();
    S.striker.apply(strikerIdle(0), 1); S.keeper.apply(keeperIdle(0, 0), 1);
    document.addEventListener('visibilitychange', () => { S.clock.getDelta(); });
    loop();
    return true;
  }

  function resize() {
    const w = S.el.clientWidth, h = S.el.clientHeight;
    if (!w || !h) return;
    S.renderer.setSize(w, h, false);
    S.cam.aspect = w / h;
    // chọn góc nhìn sao cho thấy trọn khung thành dù màn hình hẹp hay rộng
    const dist = S.camZ - GOAL_Z;
    const byWidth = 2 * Math.atan(11.5 / 2 / dist / S.cam.aspect) * 180 / Math.PI;
    S.cam.fov = Math.max(17, byWidth);
    S.cam.updateProjectionMatrix();
  }

  const tmpV = () => new T.Vector3();
  function handsMid() {
    S.keeper.root.updateMatrixWorld(true);
    const a = S.keeper.L.hand.getWorldPosition(tmpV()), b = S.keeper.R.hand.getWorldPosition(tmpV());
    return a.add(b).multiplyScalar(0.5);
  }

  function bulgeNet(at, k) {
    const pos = S.net.geometry.attributes.position, base = S.netBase;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1];
      const dx = x - at.x, dy = (y + GOAL_H * 0.46) - at.y;
      const f = Math.exp(-(dx * dx + dy * dy) / 1.1);
      pos.setZ(i, base[i * 3 + 2] - f * k);
    }
    pos.needsUpdate = true;
  }

  function update(dt) {
    S.t += dt;
    const t = S.t;
    const st = S.striker, kp = S.keeper, ball = S.ball;
    if (S.mode === 'idle') {
      st.apply(strikerIdle(t), dt);
      kp.apply(keeperIdle(t, 0), dt);
      ball.position.set(0, BALL_R, 0);
      ball.rotation.y += dt * 0.2;
      const k = Math.min(1, dt * 2);
      S.cam.position.set(lerp(S.cam.position.x, CAM.x, k), lerp(S.cam.position.y, CAM.y, k), lerp(S.cam.position.z, S.camZ, k));
      S.look.lerp(new T.Vector3(0, CAM.ly, CAM.lz), k);
    } else {
      st.apply(strikerShot(t, S.res, S.aimX), dt);
      const ready = sm(seg(t, 0.2, 0.8));
      kp.apply(t < T_HIT - 0.04 ? keeperIdle(t + S.kOff, ready) : keeperDive(t, S.kDir, S.res === 'save' ? 'save' : 'goal', S.kOff), dt);
      // bóng
      const from = new T.Vector3(0, BALL_R, 0);
      if (t < T_HIT) ball.position.copy(from);
      else if (S.res === 'save') {
        if (!S.catchPt) {
          // tính trước điểm thủ môn chạm bóng: đặt thủ môn tạm ở thời điểm bắt bóng
          const saved = kp.pose; kp.from = null;
          kp.apply(keeperDive(T_ARRIVE, S.kDir, 'save', S.kOff), 0); S.catchPt = handsMid();
          kp.apply(saved, 0); kp.pose = saved;
        }
        const u = seg(t, T_HIT, T_ARRIVE);
        if (u < 1) {
          ball.position.lerpVectors(from, S.catchPt, easeOut(u * 0.9 + u * 0.1));
          ball.position.y += Math.sin(Math.PI * u) * 0.35;
          ball.rotation.x -= dt * 22;
        } else {
          ball.position.copy(handsMid());
          ball.rotation.x -= dt * 2;
        }
      } else if (S.res === 'goal') {
        const u = seg(t, T_HIT, T_ARRIVE);
        const tgt = S.target;
        if (u < 1) {
          ball.position.lerpVectors(from, tgt, u);
          ball.position.y += Math.sin(Math.PI * u) * 0.45;
          ball.position.x += Math.sin(Math.PI * u) * S.curve;      // bóng xoáy cong
          ball.rotation.x -= dt * 26; ball.rotation.z += dt * 10 * S.dir;
        } else {
          // vào lưới, rơi xuống, nảy nhẹ
          const k = t - T_ARRIVE;
          const inU = seg(k, 0, 0.16);
          const deep = new T.Vector3(tgt.x * 0.96, tgt.y * 0.85, GOAL_Z - NET_D + 0.15);
          if (k < 0.16) ball.position.lerpVectors(tgt, deep, easeOut(inU));
          else {
            const f = k - 0.16, g = 9.8;
            let y = deep.y - 0.5 * g * f * f;
            if (y < BALL_R) { const tb = Math.sqrt(2 * (deep.y - BALL_R) / g), vb = g * tb * 0.35, f2 = f - tb; y = BALL_R + Math.max(0, vb * f2 - 0.5 * g * f2 * f2); }
            ball.position.set(deep.x, Math.max(BALL_R, y), deep.z + Math.min(0.5, f * 0.3));
          }
          const amp = Math.exp(-k * 3.2) * Math.max(0, Math.sin(Math.min(k * 9, Math.PI / 2 + k * 9))) * 0.55;
          bulgeNet(tgt, k < 0.16 ? inU * 0.6 : 0.6 * Math.exp(-(k - 0.16) * 3) * Math.cos((k - 0.16) * 10));
          void amp;
          ball.rotation.x -= dt * 4;
        }
      } else {
        // trượt xà: bay vọt lên khán đài
        const u = seg(t, T_HIT, T_ARRIVE + 0.5);
        ball.position.lerpVectors(from, S.target, easeOut(u));
        ball.position.y += Math.sin(Math.PI * u) * 0.8;
        ball.rotation.x -= dt * 30;
      }
      // sự kiện
      if (!S.fired.hit && t >= T_HIT) { S.fired.hit = true; S.cb.onContact && S.cb.onContact(); }
      if (!S.fired.arrive && t >= T_ARRIVE) {
        S.fired.arrive = true;
        if (S.res === 'goal') burst(S.target);
        S.cb.onArrive && S.cb.onArrive();
      }
      // máy quay tiến lên theo bóng
      const push = sm(seg(t, T_RUN - 0.3, T_ARRIVE));
      const back = sm(seg(t, T_ARRIVE + 1.2, T_ARRIVE + 3));
      const cz = lerp(S.camZ, S.camZ - 2.4, push * (1 - back * 0.5));
      S.cam.position.set(lerp(CAM.x, CAM.x * 0.4 + S.aimX * 0.15, push), lerp(CAM.y, CAM.y - 0.45, push), cz);
      const lookTo = new T.Vector3(lerp(0, ball.position.x * 0.25, push), lerp(CAM.ly, 1.0, push), lerp(CAM.lz, GOAL_Z + 2, push));
      S.look.lerp(lookTo, Math.min(1, dt * 4));
    }
    S.cam.lookAt(S.look);

    // pháo giấy
    const cf = S.confetti;
    if (cf.visible) {
      cf.userData.life -= dt;
      const pos = cf.geometry.attributes.position.array, vel = cf.userData.vel;
      for (let i = 0; i < pos.length; i += 3) {
        vel[i + 1] -= 6 * dt; vel[i] *= 0.99; vel[i + 2] *= 0.99;
        pos[i] += vel[i] * dt; pos[i + 1] = Math.max(0.02, pos[i + 1] + vel[i + 1] * dt); pos[i + 2] += vel[i + 2] * dt;
      }
      cf.geometry.attributes.position.needsUpdate = true;
      cf.material.opacity = clamp(cf.userData.life, 0, 1);
      if (cf.userData.life <= 0) cf.visible = false;
    }
  }

  function loop() {
    const step = () => {
      S.raf = requestAnimationFrame(step);
      const dt = Math.min(0.05, S.clock.getDelta());
      if (!S.el || !S.el.isConnected || S.el.offsetParent === null || document.hidden) return;   // không hiện thì không vẽ
      if (S.renderer.domElement.width === 0) resize();
      if (S.manual) return;
      update(dt);
      S.renderer.render(S.scene, S.cam);
    };
    step();
  }

  /* ---------- API ---------- */
  const Pitch3D = {
    get ok() { return S.ok; },
    async mount(el) {
      if (S.ok) { if (S.el !== el) { el.prepend(S.renderer.domElement); S.el = el; resize(); } return true; }
      try { T = await loadThree(); } catch { return false; }
      const c = document.createElement('canvas');
      if (!(c.getContext('webgl2') || c.getContext('webgl'))) return false;
      try { await (document.fonts && document.fonts.ready); } catch {}
      return init(el);
    },
    reset(name) {
      if (!S.ok) return;
      if (S.mode !== 'idle') { S.striker.blend(.45); S.keeper.blend(.45); }
      S.mode = 'idle'; S.res = null; S.catchPt = null;
      S.striker.setName(name || '');
      if (S.net) bulgeNet({ x: 0, y: 0 }, 0);
    },
    // trả về số ms tới lúc bóng tới khung thành
    shoot(result, dir, name, cb = {}) {
      if (!S.ok) return 0;
      const d = dir === 'right' ? 1 : -1;
      S.striker.setName(name || '');
      S.res = result; S.dir = d; S.cb = cb; S.fired = {}; S.catchPt = null;
      S.striker.blend(.18); S.keeper.blend(.15);
      S.kOff = S.t; S.t = 0; S.mode = 'shot';
      if (result === 'goal') {
        const h = 0.45 + Math.random() * 1.55;
        S.target = new T.Vector3(d * (2.55 + Math.random() * 0.75), h, GOAL_Z);
        S.kDir = -d;                         // thủ môn bay ngược hướng
        S.curve = -d * (0.2 + Math.random() * 0.3);
        S.aimX = S.target.x;
      } else if (result === 'save') {
        S.kDir = d; S.aimX = d * 2.5; S.target = null;
      } else {
        S.target = new T.Vector3(d * (1 + Math.random() * 2), 6.5, GOAL_Z - 7);
        S.kDir = Math.random() < .5 ? d : -d; S.aimX = d * 1.5;
      }
      return Math.round(T_ARRIVE * 1000);
    },
  };
  // dùng cho kiểm thử: chạy tay theo thời gian cố định
  Pitch3D._manual = on => { S.manual = !!on; };
  Pitch3D._advance = sec => { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) update(1 / 60); S.renderer.render(S.scene, S.cam); };
  window.Pitch3D = Pitch3D;
})();

;
/* ===== ludo.js ===== */
/* Tieu Cuu · Cờ cá ngựa (luật Việt Nam, rút gọn cho web)
 *
 * Luật:
 *  - Mỗi người 4 ngựa, 1 xúc xắc. Đổ 1 hoặc 6 mới được xuất ngựa ra ô xuất phát.
 *  - Đổ 1 hoặc 6, đá được ngựa đối thủ hoặc lên tới đích thì được đổ thêm một lượt.
 *  - Không được nhảy qua ngựa khác trên đường đi (bị cản). Không được đứng chồng lên ngựa nhà.
 *  - Đi đúng vào ô có ngựa đối thủ là "đá", ngựa đó về chuồng. Xuất ngựa ra mà ô xuất phát có ngựa đối thủ cũng đá luôn.
 *  - Đi hết 1 vòng phải dừng ĐÚNG ở chân cầu thang (ô ngay trước đường về đích), dư số thì không đi được.
 *  - Lên cầu thang: đứng ở bậc k (chân = 0) đổ ra d > k thì lên thẳng bậc d (bậc 6 là đích), không vượt qua ngựa nhà.
 *    Ví dụ ở chân đổ 3 lên bậc 3; ở bậc 3 phải đổ 4, 5 hoặc 6 mới lên tiếp.
 *  - Ai đưa đủ số ngựa về đích (4, hoặc 2 nếu chơi nhanh) trước là thắng.
 *  - Chơi 2 xúc xắc: mỗi viên dùng riêng cho một nước đi (cùng một ngựa hoặc hai ngựa khác nhau).
 *    Có viên ra 1 hoặc 6 thì được xuất ngựa. Đổ ra đôi (hai viên bằng nhau) thì được đổ thêm.
 *
 * Toàn bộ là dữ liệu thường (JSON) để gửi qua mạng. Hàm thuần, không tự random (xúc xắc truyền vào).
 */
(function (root) {
  'use strict';
  const COLORS = [
    { id: 'r', name: 'Đỏ', hex: '#ff4d6d', dark: '#c9184a', soft: '#ffd6de' },
    { id: 'b', name: 'Xanh dương', hex: '#3d8bff', dark: '#1f5fd1', soft: '#d6e6ff' },
    { id: 'y', name: 'Vàng', hex: '#ffc233', dark: '#d99000', soft: '#fff0c2' },
    { id: 'g', name: 'Xanh lá', hex: '#2ec27e', dark: '#1a8a57', soft: '#cdf3df' },
  ];
  // 52 ô đường đi theo chiều kim đồng hồ trên bàn 15x15 (hàng, cột)
  const TRACK = [
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
    [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
    [0, 7], [0, 8],
    [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
    [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
    [7, 14], [8, 14],
    [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
    [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
    [14, 7], [14, 6],
    [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
    [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
    [7, 0], [6, 0],
  ];
  // Đi NGƯỢC chiều kim đồng hồ (kiểu Việt Nam). Màu 0 chuồng trên trái, 1 trên phải, 2 dưới phải, 3 dưới trái.
  // Ô xuất phát nằm ở đầu ngoài của nhánh cạnh chuồng; ô ngay phía sau nó là cửa vào đường về đích (cùng nhánh).
  const START = [10, 23, 36, 49];         // ô xuất phát của từng màu (chỉ số trong TRACK)
  const ORDER = [0, 3, 2, 1];             // thứ tự lượt theo chiều đi: trên trái → dưới trái → dưới phải → trên phải
  const HOME = [                           // 5 ô đường về đích của từng màu
    [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
    [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
    [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  ];
  const GOAL_CELL = [[6, 7], [7, 8], [8, 7], [7, 6]];
  const BASE = [                           // 4 chỗ đứng trong chuồng
    [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]],
    [[1.5, 10.5], [1.5, 12.5], [3.5, 10.5], [3.5, 12.5]],
    [[10.5, 10.5], [10.5, 12.5], [12.5, 10.5], [12.5, 12.5]],
    [[10.5, 1.5], [10.5, 3.5], [12.5, 1.5], [12.5, 3.5]],
  ];
  // tiến độ: -1 chuồng, 0..51 đường (đi trọn 1 vòng), 52..56 về đích, 57 đích
  const LAST_TRACK = 51, FIRST_HOME = 52, FINISH = 57;

  const abs = (color, rel) => ((START[color] - rel) % 52 + 52) % 52;

  // toạ độ (hàng, cột) của một con ngựa, để vẽ
  function cellOf(color, h, prog) {
    if (prog < 0) return BASE[color][h];
    if (prog <= LAST_TRACK) return TRACK[abs(color, prog)];
    if (prog < FINISH) return HOME[color][prog - FIRST_HOME];
    return GOAL_CELL[color];
  }

  function newGame({ seats, goal = 4, dice = 1, now = 0 }) {
    // seats: [{ id, name, avatar, color, isBot }]  (color 0..3, không trùng)
    const horses = {};
    for (const s of seats) horses[s.color] = [-1, -1, -1, -1];
    seats = seats.slice().sort((a, b) => ORDER.indexOf(a.color) - ORDER.indexOf(b.color));
    return {
      seats: seats.map(s => ({ ...s, left: false })), horses, goal: goal === 2 ? 2 : 4, nd: dice === 2 ? 2 : 1,
      turn: 0, phase: 'roll', dice: null, left: [], moves: [], bonus: false, last: null, winner: null, rolls: 0, seq: 0, startedAt: now,
    };
  }

  // ai đang ở ô đường đi tuyệt đối `a`
  function occupantAt(g, a) {
    for (const c in g.horses) {
      const hs = g.horses[c];
      for (let i = 0; i < 4; i++) { const p = hs[i]; if (p >= 0 && p <= LAST_TRACK && abs(+c, p) === a) return { color: +c, h: i, p }; }
    }
    return null;
  }

  function legalMoves(g, color, die) {
    const hs = g.horses[color], out = [];
    if (!hs) return out;
    for (let h = 0; h < 4; h++) {
      const p = hs[h];
      if (p >= FINISH) continue;
      if (p < 0) {
        if (die !== 1 && die !== 6) continue;
        const occ = occupantAt(g, START[color]);
        if (occ && occ.color === color) continue;
        out.push({ h, from: -1, to: 0, kick: occ || null });
        continue;
      }
      let to;
      if (p < LAST_TRACK) { to = p + die; if (to > LAST_TRACK) continue; }   // phải dừng đúng chân cầu thang
      else {
        const step = p - LAST_TRACK;                // 0 = chân cầu thang, 1..5 bậc, 6 = đích
        if (die <= step) continue;
        to = LAST_TRACK + die;
      }
      // không được nhảy qua ngựa khác trên đường
      let blocked = false;
      for (let k = p + 1; k < to; k++) {
        if (k <= LAST_TRACK) { if (occupantAt(g, abs(color, k))) { blocked = true; break; } }
        else if (hs.some((q, i) => i !== h && q === k)) { blocked = true; break; }
      }
      if (blocked) continue;
      let kick = null;
      if (to <= LAST_TRACK) {
        const occ = occupantAt(g, abs(color, to));
        if (occ) { if (occ.color === color) continue; kick = occ; }
      } else if (to < FINISH && hs.some((q, i) => i !== h && q === to)) continue;
      out.push({ h, from: p, to, kick });
    }
    return out;
  }

  const doneCount = (g, color) => g.horses[color].filter(p => p >= FINISH).length;
  const activeSeat = (g, i) => !g.seats[i].left && !g.seats[i].done;

  function nextTurn(g) {
    const n = g.seats.length;
    for (let k = 1; k <= n; k++) {
      const i = (g.turn + k) % n;
      if (activeSeat(g, i)) { g.turn = i; break; }
    }
    g.phase = 'roll'; g.dice = null; g.left = []; g.moves = []; g.rolls = 0; g.bonus = false;
  }
  // các nước đi được với những viên xúc xắc còn lại (mỗi nước ghi rõ dùng viên nào)
  function movesFor(g, color) {
    const out = [], seen = new Set();
    for (const d of g.left) {
      if (seen.has(d)) continue; seen.add(d);
      for (const m of legalMoves(g, color, d)) out.push({ ...m, die: d });
    }
    return out;
  }
  // hết lượt: được đổ thêm (ra 6 / ra đôi / vừa đá / vừa về đích) hoặc chuyển người
  function endTurn(g) {
    const d = g.dice || [];
    const again = g.bonus || (g.nd === 1 ? d[0] === 6 || d[0] === 1 : d.length === 2 && d[0] === d[1]);
    if (again) { g.phase = 'roll'; g.dice = null; g.left = []; g.moves = []; g.bonus = false; }
    else nextTurn(g);
  }

  // còn bao nhiêu người đang chơi
  const alive = g => g.seats.filter((s, i) => activeSeat(g, i));

  // đổ xúc xắc cho người đang tới lượt. die: số (1 viên) hoặc mảng [a, b] (2 viên).
  // Không có nước đi thì tự qua lượt (hoặc đổ lại nếu ra 6 / ra đôi).
  function roll(g, die) {
    if (g.winner != null || g.phase !== 'roll') return g;
    const color = g.seats[g.turn].color;
    let dice = Array.isArray(die) ? die.slice(0, 2) : [die];
    if (g.nd === 2 && dice.length < 2) dice.push(1 + Math.floor(Math.random() * 6));
    if (g.nd === 1) dice = dice.slice(0, 1);
    g.dice = dice; g.left = dice.slice(); g.rolls++; g.seq++; g.bonus = false;
    g.moves = movesFor(g, color);
    g.last = { t: 'roll', seat: g.turn, color, die: dice[0], dice: dice.slice(), none: !g.moves.length };
    if (!g.moves.length) { endTurn(g); g.last.passed = true; return g; }
    g.phase = 'move';
    return g;
  }

  // đi ngựa số h (die: dùng viên nào; bỏ trống thì lấy nước đầu tiên của ngựa đó). Trả về false nếu không hợp lệ.
  function move(g, h, die) {
    if (g.winner != null || g.phase !== 'move') return false;
    const m = g.moves.find(x => x.h === h && (die == null || x.die === die)); if (!m) return false;
    const seat = g.seats[g.turn], color = seat.color;
    g.horses[color][h] = m.to;
    if (m.kick) g.horses[m.kick.color][m.kick.h] = -1;
    g.seq++;
    g.last = { t: 'move', seat: g.turn, color, h, from: m.from, to: m.to, kick: m.kick, die: m.die, home: m.to >= FINISH };
    g.left.splice(g.left.indexOf(m.die), 1);
    if (m.kick || m.to >= FINISH) g.bonus = true;
    if (doneCount(g, color) >= g.goal) {
      seat.done = true; g.winner = g.turn; g.phase = 'end'; g.dice = null; g.left = []; g.moves = [];
      return true;
    }
    g.moves = g.left.length ? movesFor(g, color) : [];
    if (g.moves.length) g.phase = 'move';
    else endTurn(g);
    return true;
  }

  // người chơi rời phòng: bỏ qua lượt của họ, ngựa vẫn nằm trên bàn
  function leave(g, seatIdx) {
    const s = g.seats[seatIdx]; if (!s || s.left) return g;
    s.left = true;
    for (let h = 0; h < 4; h++) g.horses[s.color][h] = -1;     // ngựa rút về chuồng, khỏi cản đường
    const rest = alive(g);
    if (rest.length === 1 && g.winner == null) { g.winner = g.seats.indexOf(rest[0]); g.phase = 'end'; }
    else if (g.turn === seatIdx && g.winner == null) nextTurn(g);
    g.seq++;
    return g;
  }

  // tổng tiến độ, dùng để xếp hạng khi kết thúc
  const progress = (g, color) => g.horses[color].reduce((a, p) => a + (p < 0 ? 0 : p >= FINISH ? 70 : p + 1), 0);

  /* ---------- máy chơi ---------- */
  // điểm nguy hiểm: có ngựa đối thủ đứng phía sau trong tầm 1..6 ô (và đường không bị cản)
  function danger(g, color, rel) {
    if (rel < 0 || rel > LAST_TRACK) return 0;
    const a = abs(color, rel);
    let d = 0;
    for (const c in g.horses) {
      if (+c === color) continue;
      g.horses[c].forEach(p => {
        if (p < 0 || p > LAST_TRACK) return;
        const ap = abs(+c, p);
        const dist = (ap - a + 52) % 52;     // đi ngược chiều: ngựa đối thủ đứng "sau" mình có chỉ số lớn hơn
        if (dist >= 1 && dist <= 6 && p + dist <= LAST_TRACK) d += 1;
      });
      // ngựa trong chuồng có thể xuất ra đá ô xuất phát
      if (a === START[+c] && g.horses[c].some(p => p < 0)) d += 1;
    }
    return d;
  }

  function botMove(g, rnd = Math.random) {
    const color = g.seats[g.turn].color;
    let best = null, bestScore = -1e9;
    for (const m of g.moves) {
      let s = 0;
      if (m.to >= FINISH) s += 120;
      if (m.kick) s += 70 + g.horses[m.kick.color][m.kick.h] * 1.2;
      if (m.from < 0) s += 45;
      if (m.to >= FIRST_HOME && m.from <= LAST_TRACK) s += 35;
      s += (m.to - Math.max(0, m.from)) * 0.6 + m.to * 0.15;
      // tránh vào chỗ nguy hiểm, ưu tiên thoát khỏi nguy hiểm
      const before = danger(g, color, m.from), after = danger(g, color, m.to);
      s += (before - after) * 22;
      if (m.to <= LAST_TRACK && after) s -= 10 + m.to * 0.3;
      s += rnd() * 6;
      if (s > bestScore) { bestScore = s; best = m; }
    }
    return best ? { h: best.h, die: best.die } : null;
  }
  const botPick = (g, rnd) => { const m = botMove(g, rnd); return m ? m.h : null; };

  const api = { COLORS, TRACK, START, HOME, BASE, GOAL_CELL, LAST_TRACK, FIRST_HOME, FINISH,
    ORDER, cellOf, newGame, legalMoves, roll, move, leave, botPick, botMove, progress, doneCount, alive, abs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LUDO = api;
})(typeof window !== 'undefined' ? window : globalThis);

;
/* ===== typhu.js ===== */
/* Tieu Cuu · Cờ tỷ phú (bàn 32 ô, địa danh Việt Nam)
 *
 * Luật chính:
 *  - 2 xúc xắc. Ra đôi được đổ tiếp, ra đôi 3 lần liên tiếp thì vào tù.
 *  - Đi qua ô BẮT ĐẦU nhận 200K. Dừng ở đất chưa ai mua thì được mua. Dừng ở đất người khác thì trả tiền thuê.
 *  - Dừng ở đất của mình (hoặc vừa mua) thì được xây nhà ngay trên ô đó, tối đa 3 nhà. Có đủ bộ cùng màu thì lên khách sạn.
 *    Có đủ bộ mà chưa xây thì tiền thuê gấp đôi.
 *  - Hết 30 vòng mà chưa ai thắng thì người giàu nhất (tiền + tài sản) thắng.
 *  - Thiếu tiền thì tự bán nhà, cầm cố đất. Vẫn không đủ là phá sản.
 *  - THẮNG khi: độc quyền 1 dãy (mua hết đất trên một cạnh bàn), hoặc sở hữu đủ 4 khu du lịch,
 *    hoặc tất cả đối thủ phá sản.
 * Trạng thái là JSON thuần để gửi qua mạng. Xúc xắc và xáo bài do bên gọi truyền vào (chủ phòng).
 */
(function (root) {
  'use strict';
  const GROUPS = {
    brown: { name: 'Nâu', hex: '#8d5a3b' }, sky: { name: 'Xanh nhạt', hex: '#5ec8f2' }, pink: { name: 'Hồng', hex: '#e84393' },
    orange: { name: 'Cam', hex: '#f08a24' }, red: { name: 'Đỏ', hex: '#e53935' }, yellow: { name: 'Vàng', hex: '#f4c20d' },
    green: { name: 'Xanh lá', hex: '#2e9e4f' }, blue: { name: 'Xanh dương', hex: '#1e5bc6' }, util: { name: 'Công trình', hex: '#7a7a8c' },
  };
  const P = (name, group, price, icon, extra = {}) => ({ t: 'prop', name, group, price, icon, ...extra });
  const BOARD = [
    { t: 'start', name: 'BẮT ĐẦU', icon: '🏁' },
    P('Bến Ninh Kiều', 'brown', 100, '🛶'),
    { t: 'chest', name: 'Khí vận', icon: '💰' },
    P('Chợ nổi Cái Răng', 'brown', 120, '🍉'),
    { t: 'tax', name: 'Thuế thu nhập', icon: '🧾', amount: 150 },
    P('Hồ Gươm', 'sky', 160, '🐢'),
    { t: 'chance', name: 'Cơ hội', icon: '❓' },
    P('Vịnh Hạ Long', 'sky', 180, '⛰️', { tour: true }),
    { t: 'jail', name: 'NHÀ TÙ', icon: '🚔' },
    P('Phong Nha - Kẻ Bàng', 'pink', 220, '🦇'),
    { t: 'util', name: 'Thủy điện Hòa Bình', group: 'util', price: 180, icon: '⚡' },
    P('Cố đô Huế', 'pink', 220, '🏯'),
    P('Cầu Rồng Đà Nẵng', 'pink', 240, '🐉'),
    P('Phố cổ Hội An', 'orange', 280, '🏮'),
    { t: 'chest', name: 'Khí vận', icon: '💰' },
    P('Biển Nha Trang', 'orange', 280, '🏖️', { tour: true }),
    { t: 'parking', name: 'BÃI ĐỖ XE', icon: '🚗' },
    P('Hồ Xuân Hương - Đà Lạt', 'red', 340, '🌸'),
    { t: 'chance', name: 'Cơ hội', icon: '❓' },
    P('Bãi Sau - Vũng Tàu', 'red', 340, '🌊'),
    P('Côn Đảo', 'red', 360, '🏝️', { tour: true }),
    { t: 'util', name: 'Sân bay Tân Sơn Nhất', group: 'util', price: 220, icon: '✈️' },
    P('Đảo Phú Quốc', 'yellow', 400, '🐚', { tour: true }),
    P('Dinh Độc Lập', 'yellow', 420, '🏛️'),
    { t: 'gotojail', name: 'VÀO TÙ', icon: '👮' },
    P('Hàm Tân', 'green', 460, '🌴'),
    P('La Gi', 'green', 460, '⛱️'),
    { t: 'chest', name: 'Khí vận', icon: '💰' },
    P('Chợ Bến Thành', 'green', 480, '🕰️'),
    { t: 'chance', name: 'Cơ hội', icon: '❓' },
    P('Phố đi bộ Nguyễn Huệ', 'blue', 520, '🚶'),
    P('Landmark 81', 'blue', 560, '🏙️'),
  ];
  const N = BOARD.length, JAIL = 8, START_MONEY = 1500, SALARY = 200, JAIL_FINE = 50, MAX_ROUNDS = 30;
  const BUYABLE = BOARD.map((b, i) => (b.t === 'prop' || b.t === 'util') ? i : -1).filter(i => i >= 0);
  const SIDES = [0, 1, 2, 3].map(k => BUYABLE.filter(i => i > k * 8 && i < k * 8 + 8));
  const TOURS = BOARD.map((b, i) => b.tour ? i : -1).filter(i => i >= 0);
  const groupTiles = g => BOARD.map((b, i) => b.group === g ? i : -1).filter(i => i >= 0);
  const RENT_MUL = [0.2, 1.0, 2.4, 4.2, 6.0];     // 0 nhà, 1, 2, 3 nhà, khách sạn
  const r5 = v => Math.max(5, Math.round(v / 5) * 5);
  const buildCost = i => r5(BOARD[i].price / 2);
  const mortgageValue = i => r5(BOARD[i].price / 2);
  const unmortgageCost = i => r5(BOARD[i].price * 0.55);

  // ---------- thẻ Cơ hội & Khí vận (ảnh: img/tp/c01..c16, k01..k16) ----------
  const CHANCE = [
    { title: 'Bắt đầu vương giả', text: 'Tiến thẳng về ô BẮT ĐẦU, nhận ngay 200K.', fx: { go: 0 } },
    { title: 'Du lịch La Gi & Hàm Tân', text: 'Đi nghỉ mát ở biển La Gi. Qua BẮT ĐẦU nhận 200K, thưởng thêm 100K.', fx: { go: 26, money: 100 } },
    { title: 'Kỳ nghỉ Đà Lạt', text: 'Dừng chân ngắm Hồ Xuân Hương. Nhận 100K tài trợ du lịch.', fx: { go: 17, money: 100 } },
    { title: 'Khám phá Phong Nha', text: 'Tham quan Phong Nha - Kẻ Bàng, trả 50K tiền vé.', fx: { go: 9, money: -50 } },
    { title: 'Siêu cúp Landmark 81', text: 'Được mời dự sự kiện, tiến thẳng đến Landmark 81.', fx: { go: 31 } },
    { title: 'Chuyến bay khẩn cấp', text: 'Tiến thẳng đến Sân bay Tân Sơn Nhất. Qua BẮT ĐẦU nhận 200K.', fx: { go: 21 } },
    { title: 'Lấn sân đầu tư', text: 'Xây 1 nhà trên đất của bạn với giá ưu đãi 50K.', fx: { cheapHouse: 50 } },
    { title: 'Thưởng ghi bàn', text: 'Bạn vừa lập hat-trick! Mỗi người chơi chúc mừng bạn 50K.', fx: { fromEach: 50 } },
    { title: 'Quân sư chuyển nhượng', text: 'Nhận thẻ RA TÙ MIỄN PHÍ, giữ lại để dùng sau.', fx: { jailCard: 1 } },
    { title: 'Trễ chuyến tàu', text: 'Quên hành lý, lùi lại 3 ô.', fx: { step: -3 } },
    { title: 'Tăng tốc kinh doanh', text: 'Tiến lên 5 ô. Qua BẮT ĐẦU vẫn được nhận lương.', fx: { step: 5 } },
    { title: 'Vào tù vì phạm lỗi', text: 'Phạm lỗi nguy hiểm! Vào tù ngay, không qua BẮT ĐẦU.', fx: { jail: 1 } },
    { title: 'Sửa chữa khách sạn', text: 'Bảo trì nhà cửa: trả 25K mỗi nhà, 100K mỗi khách sạn.', fx: { repair: [25, 100] } },
    { title: 'Nâng cấp đội hình', text: 'Đầu tư trang thiết bị tập luyện, trả ngân hàng 150K.', fx: { money: -150 } },
    { title: 'Cơ hội vàng', text: 'Được đổ xúc xắc thêm một lần nữa!', fx: { again: 1 } },
    { title: 'Đường đến biển Nha Trang', text: 'Tiến thẳng đến Biển Nha Trang. Qua BẮT ĐẦU nhận 200K.', fx: { go: 15 } },
  ];
  const CHEST = [
    { title: 'Lộc trời ban', text: 'Trúng xổ số Cờ Tỷ Phú, nhận ngay 200K.', fx: { money: 200 } },
    { title: 'Quỹ từ thiện Chợ Bến Thành', text: 'Mỗi người chơi ủng hộ bạn 50K.', fx: { fromEach: 50 } },
    { title: 'Hoàn thuế xa xỉ', text: 'Được hoàn thuế từ Landmark 81, nhận 100K.', fx: { money: 100 } },
    { title: 'Chi phí y tế', text: 'Kiểm tra sức khỏe, điều trị chấn thương, trả 50K.', fx: { money: -50 } },
    { title: 'Tiền thưởng bản quyền', text: 'Hợp đồng quảng cáo và bản quyền hình ảnh, nhận 150K.', fx: { money: 150 } },
    { title: 'Tiệc khánh thành', text: 'Khánh thành khu nghỉ dưỡng La Gi, trả mỗi người chơi 50K.', fx: { toEach: 50 } },
    { title: 'Trợ cấp đầu tư', text: 'Ngân hàng hỗ trợ phát triển vùng Hàm Tân, nhận 100K.', fx: { money: 100 } },
    { title: 'Mua bảo hiểm', text: 'Đến hạn đóng bảo hiểm tài sản, trả 100K.', fx: { money: -100 } },
    { title: 'Chi phí đào tạo', text: 'Tài trợ học viện bóng đá trẻ, trả 100K.', fx: { money: -100 } },
    { title: 'Miễn tù đặc xá', text: 'Nhận thẻ RA TÙ MIỄN PHÍ, giữ lại để dùng sau.', fx: { jailCard: 1 } },
    { title: 'Thuế thu nhập đặc biệt', text: 'Nộp thuế thu nhập bất thường, trả 150K.', fx: { money: -150 } },
    { title: 'Bạn bè trợ giúp', text: 'Mọi người mừng sinh nhật bạn, mỗi người tặng 30K.', fx: { fromEach: 30 } },
    { title: 'Thu hoạch từ đất đai', text: 'Lợi nhuận cho thuê đất nông trại, nhận 80K.', fx: { money: 80 } },
    { title: 'Vé trận chung kết', text: 'Bán lại vé trận đấu đỉnh cao, nhận 50K.', fx: { money: 50 } },
    { title: 'Cứu trợ thiên tai', text: 'Ủng hộ đồng bào miền Trung, trả 100K.', fx: { money: -100 } },
    { title: 'Năm mới phát tài', text: 'Lì xì năm mới từ câu lạc bộ, nhận 100K.', fx: { money: 100 } },
  ];

  function shuffle(n, rnd) { const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function newGame({ seats, rnd = Math.random, money = START_MONEY, maxRounds = MAX_ROUNDS }) {
    return { maxRounds,
      seats: seats.map(s => ({ ...s, money, pos: 0, jail: 0, jailCards: 0, out: false, doubles: 0 })),
      own: {}, lvl: {}, mort: {},           // own[tile] = chỉ số người chơi, lvl = số nhà (4 = khách sạn), mort = đã cầm cố
      turn: 0, phase: 'roll', dice: null, offer: null, again: false,
      deckC: shuffle(16, rnd), deckK: shuffle(16, rnd), log: [], last: null, winner: null, winWhy: '', seq: 0, round: 1,
    };
  }

  const alive = g => g.seats.filter(s => !s.out);
  const ownedBy = (g, si) => BUYABLE.filter(i => g.own[i] === si);
  const hasGroup = (g, si, grp) => groupTiles(grp).every(i => g.own[i] === si);
  function rentOf(g, i, diceSum = 7) {
    const b = BOARD[i], o = g.own[i]; if (o == null || g.mort[i]) return 0;
    if (b.t === 'util') { const n = BUYABLE.filter(k => BOARD[k].t === 'util' && g.own[k] === o).length; return diceSum * (n >= 2 ? 25 : 10); }
    const lv = g.lvl[i] || 0;
    let r = r5(b.price * RENT_MUL[lv]);
    if (!lv && hasGroup(g, o, b.group)) r *= 2;
    return r;
  }
  function netWorth(g, si) {
    const s = g.seats[si]; if (s.out) return 0;
    return s.money + ownedBy(g, si).reduce((a, i) => a + (g.mort[i] ? 0 : mortgageValue(i)) + (g.lvl[i] || 0) * buildCost(i) / 2, 0);
  }
  function canBuild(g, si, i) {
    const b = BOARD[i];
    // chỉ xây được trên ô mình đang đứng (xây nhiều căn một lúc cũng được). Nhà 1–3: đất của mình là được. Khách sạn: phải có đủ bộ cùng màu.
    const lv = g.lvl[i] || 0;
    if (b.t !== 'prop' || g.own[i] !== si || g.mort[i] || lv >= 4 || g.seats[si].money < buildCost(i)) return false;
    if (g.seats[si].pos !== i) return false;
    return lv < 3 || (hasGroup(g, si, b.group) && groupTiles(b.group).every(k => !g.mort[k]));
  }

  function log(g, msg, kind = '') { g.log.unshift({ msg, kind }); if (g.log.length > 30) g.log.length = 30; }

  // ---------- tiền: trả, thiếu thì bán nhà/cầm cố, vẫn thiếu thì phá sản ----------
  function raise(g, si, need) {
    const s = g.seats[si];
    // bán nhà (đất rẻ trước)
    const mine = ownedBy(g, si).sort((a, b) => BOARD[a].price - BOARD[b].price);
    while (s.money < need) {
      const i = mine.filter(k => (g.lvl[k] || 0) > 0).sort((a, b) => (g.lvl[b] || 0) - (g.lvl[a] || 0))[0];
      if (i == null) break;
      g.lvl[i]--; s.money += r5(buildCost(i) / 2); log(g, `${s.name} bán bớt nhà ở ${BOARD[i].name}`, 'sell');
    }
    for (const i of mine) {
      if (s.money >= need) break;
      if (!g.mort[i] && !(g.lvl[i] > 0)) { g.mort[i] = true; s.money += mortgageValue(i); log(g, `${s.name} cầm cố ${BOARD[i].name}`, 'sell'); }
    }
    return s.money >= need;
  }
  function pay(g, si, amount, to = null) {
    const s = g.seats[si]; amount = Math.round(amount);
    if (amount <= 0) return true;
    if (s.money < amount && !raise(g, si, amount)) { bankrupt(g, si, to); return false; }
    s.money -= amount;
    if (to != null && !g.seats[to].out) g.seats[to].money += amount;
    return true;
  }
  function bankrupt(g, si, to) {
    const s = g.seats[si];
    s.out = true;
    const cash = Math.max(0, s.money); s.money = 0;
    for (const i of ownedBy(g, si)) {
      if (to != null && !g.seats[to].out) { g.own[i] = to; delete g.lvl[i]; }
      else { delete g.own[i]; delete g.lvl[i]; delete g.mort[i]; }
    }
    if (to != null && !g.seats[to].out) g.seats[to].money += cash;
    log(g, `${s.name} phá sản! 💸`, 'out');
    g.last = { ...(g.last || {}), bankrupt: si };
    checkWin(g);
  }

  function checkWin(g) {
    if (g.winner != null) return true;
    const live = g.seats.map((s, i) => s.out ? -1 : i).filter(i => i >= 0);
    if (live.length === 1) { g.winner = live[0]; g.winWhy = 'Các đối thủ đều phá sản'; }
    for (const si of live) {
      if (g.winner != null) break;
      const side = SIDES.findIndex(list => list.every(i => g.own[i] === si));
      if (side >= 0) { g.winner = si; g.winWhy = `Độc quyền cả dãy ${['dưới', 'trái', 'trên', 'phải'][side]} của bàn cờ`; break; }
      if (TOURS.every(i => g.own[i] === si)) { g.winner = si; g.winWhy = 'Sở hữu đủ 4 khu du lịch'; break; }
    }
    if (g.winner != null) { g.phase = 'end'; g.offer = null; log(g, `🏆 ${g.seats[g.winner].name} thắng: ${g.winWhy}`, 'win'); return true; }
    return false;
  }

  // ---------- di chuyển & xử lý ô ----------
  function moveTo(g, si, target, { passGo = true, path = null } = {}) {
    const s = g.seats[si], from = s.pos;
    if (passGo && target < from && target !== from) { s.money += SALARY; log(g, `${s.name} qua BẮT ĐẦU, nhận ${SALARY}K`, 'go'); }
    s.pos = target;
    g.last = { ...(g.last || {}), move: { si, from, to: target, path: path || null } };
  }
  function stepMove(g, si, steps) {
    const s = g.seats[si], from = s.pos, path = [];
    const dir = steps > 0 ? 1 : -1;
    for (let k = 1; k <= Math.abs(steps); k++) path.push(((from + dir * k) % N + N) % N);
    const to = path[path.length - 1];
    if (steps > 0 && to < from) { s.money += SALARY; log(g, `${s.name} qua BẮT ĐẦU, nhận ${SALARY}K`, 'go'); }
    s.pos = to;
    g.last = { ...(g.last || {}), move: { si, from, to, path } };
  }
  function toJail(g, si) {
    const s = g.seats[si]; s.pos = JAIL; s.jail = 1; s.doubles = 0; g.again = false;
    g.last = { ...(g.last || {}), jailed: si, move: { si, from: g.last && g.last.move ? g.last.move.to : JAIL, to: JAIL, path: null, jump: true } };
    log(g, `${s.name} vào tù 🚔`, 'jail');
  }

  function land(g, si, diceSum, depth = 0) {
    const s = g.seats[si], i = s.pos, b = BOARD[i];
    if (b.t === 'prop' || b.t === 'util') {
      const o = g.own[i];
      if (o == null) { g.offer = { tile: i, price: b.price }; g.phase = 'buy'; return; }
      if (o !== si && !g.mort[i]) {
        const r = rentOf(g, i, diceSum);
        log(g, `${s.name} trả ${r}K tiền thuê ${b.name} cho ${g.seats[o].name}`, 'rent');
        g.last = { ...(g.last || {}), rent: { si, to: o, amount: r, tile: i } };
        pay(g, si, r, o);
      }
    } else if (b.t === 'tax') {
      log(g, `${s.name} nộp thuế ${b.amount}K`, 'tax'); g.last = { ...(g.last || {}), tax: { si, amount: b.amount } };
      pay(g, si, b.amount);
    } else if (b.t === 'gotojail') { toJail(g, si); }
    else if ((b.t === 'chance' || b.t === 'chest') && depth < 3) {
      const deckKey = b.t === 'chance' ? 'deckC' : 'deckK';
      const idx = g[deckKey].shift(); g[deckKey].push(idx);
      const card = (b.t === 'chance' ? CHANCE : CHEST)[idx];
      g.last = { ...(g.last || {}), card: { kind: b.t, idx, si } };
      log(g, `${s.name} rút thẻ ${b.name}: ${card.title}`, 'card');
      applyCard(g, si, card.fx, diceSum, depth);
    }
    if (g.phase !== 'buy' && g.phase !== 'end') afterLand(g, si);
  }
  function applyCard(g, si, fx, diceSum, depth) {
    const s = g.seats[si], others = g.seats.map((x, k) => k).filter(k => k !== si && !g.seats[k].out);
    if (fx.money > 0) s.money += fx.money;
    if (fx.money < 0) { if (!pay(g, si, -fx.money)) return; }
    if (fx.fromEach) for (const k of others) pay(g, k, fx.fromEach, si);
    if (fx.toEach) for (const k of others) { if (!pay(g, si, fx.toEach, k)) return; }
    if (fx.jailCard) s.jailCards++;
    if (fx.again) g.again = true;
    if (fx.repair) {
      const mine = ownedBy(g, si); let cost = 0;
      for (const i of mine) { const lv = g.lvl[i] || 0; cost += lv === 4 ? fx.repair[1] : lv * fx.repair[0]; }
      if (cost && !pay(g, si, cost)) return;
    }
    if (fx.cheapHouse) {
      const cand = ownedBy(g, si).filter(i => BOARD[i].t === 'prop' && !g.mort[i] && (g.lvl[i] || 0) < 4).sort((a, b) => BOARD[b].price - BOARD[a].price);
      if (cand.length && s.money >= fx.cheapHouse) { s.money -= fx.cheapHouse; g.lvl[cand[0]] = (g.lvl[cand[0]] || 0) + 1; log(g, `${s.name} xây nhà giá rẻ ở ${BOARD[cand[0]].name}`, 'build'); g.last.built = cand[0]; }
    }
    if (fx.jail) { toJail(g, si); return; }
    if (fx.go != null) { moveTo(g, si, fx.go); land(g, si, diceSum, depth + 1); g.last.skipAfter = true; return; }
    if (fx.step) { stepMove(g, si, fx.step); land(g, si, diceSum, depth + 1); g.last.skipAfter = true; }
  }
  function afterLand(g, si) {
    if (g.last && g.last.skipAfter) { delete g.last.skipAfter; return; }
    if (checkWin(g)) return;
    if (g.seats[si].out) { nextTurn(g); return; }
    g.phase = 'act';
  }

  function nextTurn(g) {
    if (checkWin(g)) return;
    g.again = false; g.offer = null; g.dice = null; g.bt = {};
    const n = g.seats.length;
    for (let k = 1; k <= n; k++) {
      const i = (g.turn + k) % n;
      if (!g.seats[i].out) { if (i <= g.turn) g.round++; g.turn = i; break; }
    }
    // hết số vòng: ai có tổng tài sản lớn nhất thắng
    if (g.maxRounds && g.round > g.maxRounds) {
      const live = g.seats.map((x, k) => k).filter(k => !g.seats[k].out).sort((a, b) => netWorth(g, b) - netWorth(g, a));
      g.winner = live[0]; g.winWhy = `Hết ${g.maxRounds} vòng, giàu nhất bàn cờ`; g.phase = 'end';
      log(g, `🏆 ${g.seats[g.winner].name} thắng: ${g.winWhy}`, 'win'); return;
    }
    g.seats[g.turn].doubles = 0;
    g.phase = 'roll';
  }

  // ---------- các hành động của người chơi ----------
  // act: { t: 'roll', dice:[a,b] } | buy | skip | build(tile) | sell(tile) | mortgage(tile) | unmortgage(tile) | payjail | usecard | end
  function act(g, si, a) {
    const r = actInner(g, si, a);
    // người đang tới lượt vừa phá sản thì chuyển lượt
    if (r && g.winner == null && g.seats[g.turn].out) nextTurn(g);
    return r;
  }
  function actInner(g, si, a) {
    if (g.winner != null || si !== g.turn || g.seats[si].out) return false;
    const s = g.seats[si];
    g.seq++;
    g.last = { t: a.t, si };
    if (a.t === 'roll') {
      if (g.phase !== 'roll') return false;
      const [d1, d2] = a.dice, sum = d1 + d2, dbl = d1 === d2;
      g.dice = [d1, d2]; g.last.dice = [d1, d2];
      if (s.jail) {
        if (dbl) { s.jail = 0; log(g, `${s.name} đổ đôi, ra tù!`, 'jail'); g.again = false; stepMove(g, si, sum); land(g, si, sum); return true; }
        s.jail++;
        if (s.jail > 3) { log(g, `${s.name} ở tù 3 lượt, nộp phạt ${JAIL_FINE}K để ra`, 'jail'); s.jail = 0; if (!pay(g, si, JAIL_FINE)) return true; stepMove(g, si, sum); land(g, si, sum); return true; }
        log(g, `${s.name} chưa ra tù được (${d1}+${d2})`, 'jail'); g.phase = 'act'; return true;
      }
      if (dbl) { s.doubles++; if (s.doubles >= 3) { log(g, `${s.name} đổ đôi 3 lần liền, vào tù!`, 'jail'); toJail(g, si); g.phase = 'act'; return true; } g.again = true; }
      else g.again = false;
      stepMove(g, si, sum); land(g, si, sum);
      return true;
    }
    if (a.t === 'buy' || a.t === 'skip') {
      if (g.phase !== 'buy' || !g.offer) return false;
      const i = g.offer.tile;
      if (a.t === 'buy') {
        if (s.money < g.offer.price) return false;
        s.money -= g.offer.price; g.own[i] = si; g.last.bought = i; log(g, `${s.name} mua ${BOARD[i].name} giá ${g.offer.price}K`, 'buy');
      } else log(g, `${s.name} bỏ qua ${BOARD[i].name}`, '');
      g.offer = null; g.phase = 'act';
      checkWin(g);
      return true;
    }
    if (a.t === 'build') {
      if (g.phase === 'end' || !canBuild(g, si, a.tile)) return false;
      s.money -= buildCost(a.tile); g.lvl[a.tile] = (g.lvl[a.tile] || 0) + 1; g.last.built = a.tile; (g.bt = g.bt || {})[a.tile] = 1;
      log(g, `${s.name} ${g.lvl[a.tile] === 4 ? 'xây khách sạn' : 'xây nhà'} ở ${BOARD[a.tile].name}`, 'build'); return true;
    }
    if (a.t === 'sell') {
      const i = a.tile; if (g.own[i] !== si || !(g.lvl[i] > 0)) return false;
      g.lvl[i]--; s.money += r5(buildCost(i) / 2); log(g, `${s.name} bán nhà ở ${BOARD[i].name}`, 'sell'); return true;
    }
    if (a.t === 'mortgage') {
      const i = a.tile; if (g.own[i] !== si || g.mort[i] || groupTiles(BOARD[i].group).some(k => g.lvl[k] > 0)) return false;
      g.mort[i] = true; s.money += mortgageValue(i); log(g, `${s.name} cầm cố ${BOARD[i].name} lấy ${mortgageValue(i)}K`, 'sell'); return true;
    }
    if (a.t === 'unmortgage') {
      const i = a.tile; if (g.own[i] !== si || !g.mort[i] || s.money < unmortgageCost(i)) return false;
      s.money -= unmortgageCost(i); delete g.mort[i]; log(g, `${s.name} chuộc lại ${BOARD[i].name}`, 'buy'); return true;
    }
    if (a.t === 'payjail' || a.t === 'usecard') {
      if (!s.jail || g.phase !== 'roll') return false;
      if (a.t === 'usecard') { if (!s.jailCards) return false; s.jailCards--; log(g, `${s.name} dùng thẻ ra tù miễn phí`, 'jail'); }
      else { if (s.money < JAIL_FINE) return false; s.money -= JAIL_FINE; log(g, `${s.name} nộp ${JAIL_FINE}K ra tù`, 'jail'); }
      s.jail = 0; return true;
    }
    if (a.t === 'end') {
      if (g.phase === 'buy') { g.offer = null; }
      else if (g.phase !== 'act') return false;
      if (g.again && !s.jail) { g.phase = 'roll'; g.again = false; g.dice = null; log(g, `${s.name} được đổ tiếp 🎲`, ''); return true; }
      nextTurn(g); return true;
    }
    return false;
  }

  /* ---------- máy chơi ---------- */
  function botAction(g, rnd = Math.random) {
    const si = g.turn, s = g.seats[si];
    if (g.phase === 'roll') {
      if (s.jail && s.jailCards) return { t: 'usecard' };
      if (s.jail && s.money > 400 && s.jail >= 2) return { t: 'payjail' };
      return { t: 'roll', dice: [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)] };
    }
    if (g.phase === 'buy') {
      const i = g.offer.tile, b = BOARD[i], price = g.offer.price;
      const grp = b.group ? groupTiles(b.group) : [];
      const completes = grp.filter(k => k !== i).every(k => g.own[k] === si);
      const side = SIDES.find(list => list.includes(i)), sideLeft = side.filter(k => g.own[k] !== si && k !== i).length;
      const tourLeft = b.tour ? TOURS.filter(k => g.own[k] !== si && k !== i).length : 9;
      const blocks = g.seats.some((x, k) => k !== si && !x.out && (side.filter(t => t !== i).every(t => g.own[t] === k) || (b.tour && TOURS.filter(t => t !== i).every(t => g.own[t] === k))));
      const reserve = completes || sideLeft === 0 || tourLeft === 0 || blocks ? 0 : 60;
      return s.money - price >= reserve ? { t: 'buy' } : { t: 'skip' };
    }
    if (g.phase === 'act') {
      // chuộc đất khi dư dả
      const m = ownedBy(g, si).find(i => g.mort[i] && s.money - unmortgageCost(i) > 500);
      if (m != null) return { t: 'unmortgage', tile: m };
      const cand = ownedBy(g, si).filter(i => canBuild(g, si, i) && s.money - buildCost(i) > 150)
        .sort((a, b) => (g.lvl[a] || 0) - (g.lvl[b] || 0) || BOARD[b].price - BOARD[a].price);
      if (cand.length) return { t: 'build', tile: cand[0] };
      return { t: 'end' };
    }
    return null;
  }

  const api = { BOARD, GROUPS, N, JAIL, SALARY, JAIL_FINE, START_MONEY, BUYABLE, SIDES, TOURS, CHANCE, CHEST,
    groupTiles, rentOf, buildCost, mortgageValue, unmortgageCost, canBuild, hasGroup, ownedBy, netWorth, alive,
    MAX_ROUNDS, newGame, act, botAction, bankrupt, nextTurn, checkWin, RENT_MUL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TP = api;
})(typeof window !== 'undefined' ? window : globalThis);

;
/* ===== guesswho.js ===== */
/*
 * Đoán Ai — bộ máy game kiểu "Guess Who".
 * 1500 nhân vật chibi tự tạo, sinh cố định từ hạt giống (mọi máy ra cùng một bộ, không cần file dữ liệu).
 * window.GW: CHARS, byId, QUESTIONS, GROUPS, svg(), pickBoard(), answer(), remaining(), botChoose().
 */
(function () {
  /* ---------- số ngẫu nhiên có hạt giống ---------- */
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const wpick = (r, table) => { let s = 0; for (const k in table) s += table[k]; let x = r() * s; for (const k in table) { x -= table[k]; if (x < 0) return k; } return Object.keys(table)[0]; };
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

  /* ---------- bảng màu ---------- */
  const SKIN = ['#ffe3d1', '#f6c7a1', '#d89a6c', '#9a6443'];
  const SKIN_D = ['#f3b9a0', '#e3a07a', '#b9784c', '#7a4a2f'];
  const HAIR = { black: '#2d2433', brown: '#7b4a2b', blonde: '#f4c84f', red: '#e2602f', pink: '#ff7eb8', blue: '#4b9dff', purple: '#9a68f2', silver: '#dcdde6' };
  const HAIR_D = { black: '#17121b', brown: '#57321b', blonde: '#cf9d22', red: '#b4401b', pink: '#e2509a', blue: '#2d74d8', purple: '#7342cf', silver: '#aeb0bf' };
  const EYE = { brown: '#6b4129', blue: '#2f86e6', green: '#2fae62' };
  const SHIRT = { red: '#ef4646', yellow: '#fbbf24', green: '#33c26b', blue: '#3b82f6', purple: '#8b5cf6', pink: '#f472b6' };
  const SHIRT_D = { red: '#c32b2b', yellow: '#d99a06', green: '#1f9a4f', blue: '#2563d6', purple: '#6a3fd6', pink: '#d9478f' };
  const CARD_BG = ['#ffe9f2', '#e9f3ff', '#eafbef', '#fff5dc', '#f1eaff', '#e6fbfb', '#fff0e6', '#f4f4f8'];

  const HC_NAME = { black: 'đen', brown: 'nâu', blonde: 'vàng', red: 'đỏ cam', pink: 'hồng', blue: 'xanh dương', purple: 'tím', silver: 'bạc' };
  const SHIRT_NAME = { red: 'đỏ', yellow: 'vàng', green: 'xanh lá', blue: 'xanh dương', purple: 'tím', pink: 'hồng' };

  /* kiểu tóc: g = giới tính, len = short | long | tied | bald */
  const STYLES = {
    short:    { g: 'm', len: 'short' },
    spiky:    { g: 'm', len: 'short' },
    curly:    { g: 'm', len: 'short', curly: true },
    mop:      { g: 'm', len: 'short', bangs: true },
    longm:    { g: 'm', len: 'long' },
    bald:     { g: 'm', len: 'bald' },
    topknot:  { g: 'm', len: 'tied' },
    bob:      { g: 'f', len: 'short', bangsOpt: true },
    pixie:    { g: 'f', len: 'short' },
    curlybob: { g: 'f', len: 'short', curly: true },
    long:     { g: 'f', len: 'long', bangsOpt: true },
    curlylong:{ g: 'f', len: 'long', curly: true },
    pony:     { g: 'f', len: 'tied', bangsOpt: true },
    twin:     { g: 'f', len: 'tied', bangsOpt: true },
    bun:      { g: 'f', len: 'tied', bangsOpt: true },
  };
  const HAT_OK = new Set(['short', 'curly', 'longm', 'long', 'curlylong', 'pony', 'twin', 'bob', 'curlybob', 'pixie']);

  /* ---------- tên + tính cách ---------- */
  const N_M = ['An', 'Bảo', 'Bình', 'Cường', 'Danh', 'Đạt', 'Duy', 'Dũng', 'Hải', 'Hào', 'Hiếu', 'Hòa', 'Hoàng', 'Hùng', 'Huy', 'Khang', 'Khải', 'Khánh', 'Khoa', 'Kiên', 'Lâm', 'Lộc', 'Long', 'Luân', 'Mạnh', 'Minh', 'Nam', 'Nghĩa', 'Nhân', 'Phát', 'Phong', 'Phúc', 'Quang', 'Quân', 'Sang', 'Sơn', 'Tài', 'Tâm', 'Thắng', 'Thành', 'Thịnh', 'Tín', 'Toàn', 'Trí', 'Trung', 'Tuấn', 'Tùng', 'Vinh', 'Vũ', 'Việt'];
  const N_F = ['Anh', 'Châu', 'Chi', 'Diệp', 'Dung', 'Duyên', 'Giang', 'Hà', 'Hạnh', 'Hân', 'Hằng', 'Hiền', 'Hoa', 'Hương', 'Huyền', 'Khuê', 'Lan', 'Liên', 'Linh', 'Loan', 'Ly', 'Mai', 'My', 'Nga', 'Ngân', 'Ngọc', 'Nhi', 'Nhung', 'Oanh', 'Phương', 'Quyên', 'Quỳnh', 'Tâm', 'Thảo', 'Thư', 'Thùy', 'Trang', 'Trâm', 'Trinh', 'Trúc', 'Tuyết', 'Uyên', 'Vân', 'Vy', 'Xuân', 'Yến', 'Hồng', 'Diễm', 'Kiều', 'Thy'];
  const N_X = ['Mít', 'Na', 'Bơ', 'Cốm', 'Kem', 'Su', 'Bin', 'Bon', 'Tôm', 'Tép', 'Sóc', 'Gạo', 'Nếp', 'Bắp', 'Khoai', 'Đậu', 'Mận', 'Đào', 'Lê', 'Táo', 'Cam', 'Quýt', 'Bưởi', 'Chanh', 'Ổi', 'Xoài', 'Dừa', 'Me', 'Dâu', 'Nho', 'Mơ', 'Bông', 'Kẹo', 'Bánh', 'Mochi', 'Pudding', 'Đậu Hũ', 'Bánh Bao', 'Sữa', 'Trà Sữa', 'Muối', 'Tiêu', 'Gừng', 'Sả', 'Mì', 'Phở', 'Bún', 'Xôi', 'Chè', 'Rau Má', 'Bí', 'Bầu', 'Su Su', 'Cà Rốt', 'Nấm', 'Mây', 'Gió', 'Nắng', 'Sao', 'Bi', 'Bo', 'Ken', 'Ben', 'Tin', 'Tun', 'Xu', 'Cún', 'Mèo', 'Thỏ', 'Chíp', 'Heo', 'Gấu', 'Mun', 'Miu', 'Lu', 'Pi', 'Ty', 'Bột', 'Cà Phê', 'Ca Cao'];
  const PRE = { m: ['Bé', 'Anh', 'Cậu', 'Chú', 'Cu'], f: ['Bé', 'Chị', 'Cô', 'Nàng', 'Dì'], mo: ['Ông', 'Bác', 'Chú'], fo: ['Bà', 'Bác', 'Dì'] };
  const FUNS = ['mê trà sữa', 'sợ gián', 'ngủ nướng tới trưa', 'hát karaoke dở tệ', 'ăn cay siêu đỉnh', 'nói nhiều nhất xóm', 'nghiện game', 'mê mèo', 'cuồng cún', 'thích trồng cây', 'giỏi nấu ăn', 'hay quên chìa khóa', 'chạy bộ mỗi sáng', 'mê phim kinh dị', 'sợ ma', 'thích chụp ảnh', 'mê bánh tráng trộn', 'nghiện cà phê sữa đá', 'đi đâu cũng trễ', 'luôn đúng giờ', 'ghiền đọc truyện', 'mê đá bóng', 'giỏi toán', 'hay cười lớn', 'dễ khóc khi xem phim', 'mê du lịch bụi', 'thích ngủ trưa', 'hay nhảy TikTok', 'mê ăn vặt', 'cầm điện thoại cả ngày', 'giữ tiền giỏi', 'tiêu tiền siêu nhanh', 'mê sưu tầm sticker', 'hát trong nhà tắm', 'sợ độ cao', 'thích mưa', 'ghét rau', 'ăn sáng bằng phở', 'mê bún bò', 'nghiện trà đào', 'thích vẽ', 'chơi đàn ghi-ta', 'mê cờ tướng', 'thích câu cá', 'hay nói đùa', 'nghiêm túc quá mức', 'mê đồ màu hồng', 'thích đi chợ đêm', 'dậy sớm nhất nhà', 'ngủ là ngáy', 'thích tập gym', 'lười tập thể dục', 'mê kẹo dẻo', 'hay lạc đường', 'nhớ dai', 'thích làm bánh', 'mê xem bói', 'thích hóng chuyện', 'mê hoa', 'nuôi cá vàng', 'thích săn sale', 'mê áo khoác', 'sợ chó', 'mê sầu riêng', 'ghét sầu riêng', 'thích nhảy múa', 'hát hay như ca sĩ', 'mê múa lân', 'thích thả diều', 'giỏi tiếng Anh', 'mê truyện tranh', 'thích xếp hình', 'hay làm thơ', 'mê mì cay', 'mê bánh mì', 'thích đi xe đạp', 'luôn mang ô', 'thích ngắm sao', 'mê ốc', 'hay ăn khuya'];

  /* ---------- sinh nhân vật ---------- */
  function makeTraits(r) {
    const g = r() < .5 ? 'm' : 'f';
    const head = wpick(r, g === 'm' ? { none: 46, cap: 12, beanie: 9, cat: 7, crown: 7, phones: 12 } : { none: 38, cap: 8, beanie: 8, bow: 15, cat: 10, crown: 8, phones: 9 });
    let styles = Object.keys(STYLES).filter(k => STYLES[k].g === g);
    if (head === 'cap' || head === 'beanie') styles = styles.filter(k => HAT_OK.has(k));
    const hs = pick(r, styles), st = STYLES[hs];
    const hc = st.len === 'bald' ? 'none' : wpick(r, { black: 26, brown: 20, blonde: 13, red: 9, pink: 9, blue: 8, purple: 8, silver: 9 });
    const bangs = !!st.bangs || (!!st.bangsOpt && head !== 'cap' && head !== 'beanie' && r() < .5);
    return {
      g, skin: wpick(r, { 0: 34, 1: 30, 2: 20, 3: 16 }) | 0, hs, hc, bangs,
      eye: wpick(r, { brown: 52, blue: 25, green: 23 }),
      gl: wpick(r, { none: 60, round: 26, sun: 14 }),
      head,
      fh: g === 'm' ? wpick(r, { none: 58, mus: 20, beard: 22 }) : 'none',
      frk: r() < .25,
      mouth: wpick(r, { smile: 40, grin: 28, tongue: 16, o: 16 }),
      ear: r() < (g === 'f' ? .45 : .12),
      shirt: wpick(r, { red: 1, yellow: 1, green: 1, blue: 1, purple: 1, pink: 1 }),
    };
  }
  const FEATS = ['g', 'skin', 'hs', 'hc', 'bangs', 'eye', 'gl', 'head', 'fh', 'frk', 'mouth', 'ear', 'shirt'];
  const codeMap = {};
  const encode = t => FEATS.map(f => { const k = f + ':' + t[f]; return codeMap[k] ?? (codeMap[k] = Object.keys(codeMap).length); });

  const TOTAL = 1500;
  function generate() {
    const r = rng(20261215), list = [], names = new Set(), F = FEATS.length, codes = new Int16Array(TOTAL * F);
    let guard = 0;
    while (list.length < TOTAL && guard++ < 200000) {
      const t = makeTraits(r), e = encode(t);
      // khác rõ ràng: mỗi cặp nhân vật khác nhau ít nhất 3 đặc điểm nhìn thấy được
      let close = false;
      for (let i = 0, n = list.length; i < n && !close; i++) {
        let d = 0; const o = i * F;
        for (let k = 0; k < F && d < 3; k++) if (codes[o + k] !== e[k]) d++;
        if (d < 3) close = true;
      }
      if (close) continue;
      const old = t.hc === 'silver' || t.hs === 'bald';
      const pre = t.fh === 'beard' && !old ? ['Anh', 'Chú', 'Bác'] : PRE[t.g + (old ? 'o' : '')];
      const pool = t.g === 'm' ? N_M.concat(N_X) : N_F.concat(N_X);
      let name = '';
      for (let k = 0; k < 40 && (!name || names.has(name)); k++) name = pick(r, pre) + ' ' + pick(r, pool);
      if (names.has(name)) continue;
      names.add(name);
      codes.set(e, list.length * F);
      const id = 'c' + String(list.length + 1).padStart(4, '0');
      list.push({ id, n: list.length, name, fun: pick(r, FUNS), bg: CARD_BG[Math.floor(r() * CARD_BG.length)], t });
    }
    return list;
  }
  const CHARS = generate();
  const byId = {}; CHARS.forEach(c => { byId[c.id] = c; });

  /* ---------- câu hỏi ---------- */
  const lenOf = t => STYLES[t.hs].len;
  const GROUPS = [
    { id: 'p', name: '🙂 Người' }, { id: 'h', name: '💇 Tóc' }, { id: 'f', name: '👀 Mặt' }, { id: 'a', name: '🎀 Phụ kiện' }, { id: 's', name: '👕 Áo' },
  ];
  const QUESTIONS = [
    { id: 'female', grp: 'p', text: 'Là nữ?', f: t => t.g === 'f' },
    { id: 'male', grp: 'p', text: 'Là nam?', f: t => t.g === 'm' },
    { id: 'darkskin', grp: 'p', text: 'Da ngăm?', f: t => t.skin >= 2 },
    { id: 'lightskin', grp: 'p', text: 'Da trắng hồng?', f: t => t.skin === 0 },
    ...Object.keys(HC_NAME).map(k => ({ id: 'hc_' + k, grp: 'h', text: `Tóc ${HC_NAME[k]}?`, f: t => t.hc === k, dot: HAIR[k] })),
    { id: 'bald', grp: 'h', text: 'Hói đầu?', f: t => lenOf(t) === 'bald' },
    { id: 'short', grp: 'h', text: 'Tóc ngắn?', f: t => lenOf(t) === 'short' },
    { id: 'long', grp: 'h', text: 'Tóc dài thả xõa?', f: t => lenOf(t) === 'long' },
    { id: 'tied', grp: 'h', text: 'Buộc / búi tóc?', f: t => lenOf(t) === 'tied' },
    { id: 'curly', grp: 'h', text: 'Tóc xoăn?', f: t => !!STYLES[t.hs].curly },
    { id: 'spiky', grp: 'h', text: 'Tóc dựng đứng?', f: t => t.hs === 'spiky' },
    { id: 'bangs', grp: 'h', text: 'Có tóc mái bằng?', f: t => t.bangs },
    { id: 'glasses', grp: 'f', text: 'Đeo kính?', f: t => t.gl !== 'none' },
    { id: 'sun', grp: 'f', text: 'Đeo kính râm?', f: t => t.gl === 'sun' },
    { id: 'eye_blue', grp: 'f', text: 'Mắt xanh dương?', f: t => t.eye === 'blue', dot: EYE.blue },
    { id: 'eye_green', grp: 'f', text: 'Mắt xanh lá?', f: t => t.eye === 'green', dot: EYE.green },
    { id: 'eye_brown', grp: 'f', text: 'Mắt nâu?', f: t => t.eye === 'brown', dot: EYE.brown },
    { id: 'facehair', grp: 'f', text: 'Có râu?', f: t => t.fh !== 'none' },
    { id: 'beard', grp: 'f', text: 'Có râu quai nón?', f: t => t.fh === 'beard' },
    { id: 'freckles', grp: 'f', text: 'Có tàn nhang?', f: t => t.frk },
    { id: 'grin', grp: 'f', text: 'Đang cười há miệng?', f: t => t.mouth === 'grin' },
    { id: 'tongue', grp: 'f', text: 'Đang lè lưỡi?', f: t => t.mouth === 'tongue' },
    { id: 'omouth', grp: 'f', text: 'Miệng chữ O?', f: t => t.mouth === 'o' },
    { id: 'hat', grp: 'a', text: 'Đội mũ (lưỡi trai / len)?', f: t => t.head === 'cap' || t.head === 'beanie' },
    { id: 'cap', grp: 'a', text: 'Đội mũ lưỡi trai?', f: t => t.head === 'cap' },
    { id: 'bow', grp: 'a', text: 'Đeo nơ?', f: t => t.head === 'bow' },
    { id: 'cat', grp: 'a', text: 'Có tai mèo?', f: t => t.head === 'cat' },
    { id: 'crown', grp: 'a', text: 'Đội vương miện?', f: t => t.head === 'crown' },
    { id: 'phones', grp: 'a', text: 'Đeo tai nghe?', f: t => t.head === 'phones' },
    { id: 'earring', grp: 'a', text: 'Đeo bông tai?', f: t => t.ear },
    { id: 'nohead', grp: 'a', text: 'Trên đầu không có gì?', f: t => t.head === 'none' },
    ...Object.keys(SHIRT_NAME).map(k => ({ id: 'sh_' + k, grp: 's', text: `Áo ${SHIRT_NAME[k]}?`, f: t => t.shirt === k, dot: SHIRT[k] })),
  ];
  const Q = {}; QUESTIONS.forEach(q => { Q[q.id] = q; });
  const answer = (qid, cid) => !!(Q[qid] && byId[cid] && Q[qid].f(byId[cid].t));
  // những nhân vật trên bàn còn khớp với mọi câu hỏi + trả lời đã có
  const remaining = (board, hist) => board.filter(id => hist.every(h => answer(h.q, id) === h.a));

  /* ---------- chọn bàn chơi ---------- */
  const KEY_Q = ['female', 'glasses', 'hat', 'long', 'short', 'tied', 'darkskin', 'facehair', 'curly', 'earring', 'bangs', 'grin'];
  function boardScore(ids) {
    const n = ids.length; let s = 0;
    for (const q of KEY_Q) { const c = ids.filter(id => answer(q, id)).length; if (c === 0 || c === n) s -= 6; else s += Math.min(c, n - c) / n; }
    return s;
  }
  // seen: id đã gặp gần đây (ưu tiên nhân vật mới), r: hàm ngẫu nhiên
  function pickBoard(n = 24, seen = [], r = Math.random) {
    const seenSet = new Set(seen);
    let pool = CHARS.filter(c => !seenSet.has(c.id)).map(c => c.id);
    if (pool.length < n * 3) pool = CHARS.map(c => c.id);
    let best = null, bs = -1e9;
    for (let k = 0; k < 30; k++) {
      const p = pool.slice(), ids = [];
      for (let i = 0; i < n; i++) { const j = i + Math.floor(r() * (p.length - i)); [p[i], p[j]] = [p[j], p[i]]; ids.push(p[i]); }
      const sc = boardScore(ids);
      if (sc > bs) { bs = sc; best = ids; }
    }
    return best;
  }

  /* ---------- máy chơi ----------
   * level 'easy' | 'hard'. hist: câu máy đã hỏi [{q, a}]. Trả về {t:'ask', q} hoặc {t:'guess', id}.
   * oppLeft: số thẻ đối thủ còn lại (để máy biết lúc nào nên liều đoán).
   */
  function botChoose(board, hist, level = 'hard', oppLeft = 99, r = Math.random) {
    const cand = remaining(board, hist);
    if (cand.length <= 1) return { t: 'guess', id: cand[0] || board[0] };
    const asked = new Set(hist.map(h => h.q));
    const scored = QUESTIONS.filter(q => !asked.has(q.id)).map(q => {
      const y = cand.filter(id => answer(q.id, id)).length;
      return { q: q.id, s: Math.min(y, cand.length - y) };
    }).filter(x => x.s > 0);
    if (!scored.length) return { t: 'guess', id: pick(r, cand) };
    if (level === 'easy') {
      if (cand.length <= 3 && r() < .35) return { t: 'guess', id: pick(r, cand) };
      if (r() < .6) return { t: 'ask', q: pick(r, scored).q };
    } else if (cand.length === 2 && oppLeft <= 2) return { t: 'guess', id: pick(r, cand) };
    const top = Math.max(...scored.map(x => x.s));
    return { t: 'ask', q: pick(r, scored.filter(x => x.s === top)).q };
  }

  /* ---------- vẽ chibi (SVG) ---------- */
  function hairBack(t, H, D) {
    const s = t.hs;
    if (s === 'long') return `<path d="M15 96 C7 62 9 26 30 17 C42 12 58 12 70 17 C91 26 93 62 85 96 Q68 100 50 99 Q32 100 15 96Z" fill="${H}"/><path d="M24 92 Q20 70 22 50 M76 92 Q80 70 78 50" stroke="${D}" stroke-width="1.6" fill="none" opacity=".5"/>`;
    if (s === 'curlylong') {
      let c = '';
      [[16, 40], [12, 54], [13, 68], [16, 82], [22, 93], [84, 40], [88, 54], [87, 68], [84, 82], [78, 93], [30, 20], [50, 14], [70, 20]].forEach(([x, y]) => { c += `<circle cx="${x}" cy="${y}" r="11" fill="${H}"/>`; });
      return c + `<path d="M18 92 C12 60 14 30 32 20 L68 20 C86 30 88 60 82 92Z" fill="${H}"/>`;
    }
    if (s === 'longm') return `<path d="M16 80 C9 52 12 25 31 17 C43 12 57 12 69 17 C88 25 91 52 84 80 Q78 84 72 80 L28 80 Q22 84 16 80Z" fill="${H}"/>`;
    if (s === 'bob' || s === 'curlybob') return `<path d="M14 70 C10 32 28 14 50 14 C72 14 90 32 86 70 Q86 77 78 77 L22 77 Q14 77 14 70Z" fill="${H}"/>`;
    if (s === 'pony') return `<path d="M74 26 C92 30 98 52 92 74 C89 86 80 92 74 86 C82 74 84 56 74 40Z" fill="${H}"/><path d="M80 44 C86 56 86 70 80 80" stroke="${D}" stroke-width="1.5" fill="none" opacity=".5"/>`;
    if (s === 'twin') return `<path d="M22 34 C6 40 2 62 8 82 C10 90 18 92 20 84 C16 70 18 54 26 44Z" fill="${H}"/><path d="M78 34 C94 40 98 62 92 82 C90 90 82 92 80 84 C84 70 82 54 74 44Z" fill="${H}"/>`;
    return '';
  }
  function hairFront(t, H, D) {
    const s = t.hs, b = t.bangs;
    const fringeSide = `<path d="M19 50 C17 28 32 16 50 16 C68 16 83 28 81 50 Q79 40 72 34 Q58 42 34 38 Q24 40 19 50Z" fill="${H}"/>`;
    const fringeBangs = `<path d="M19 54 C16 28 32 15 50 15 C68 15 84 28 81 54 Q80 46 77 43 Q72 46 68 42 Q63 46 58 42 Q53 46 48 42 Q43 46 38 42 Q33 46 28 42 Q24 46 21 44 Q19 48 19 54Z" fill="${H}"/>`;
    const sideLocks = (y) => `<path d="M19 46 Q14 ${y - 20} 17 ${y} L24 ${y - 2} Q22 ${y - 22} 24 46Z" fill="${H}"/><path d="M81 46 Q86 ${y - 20} 83 ${y} L76 ${y - 2} Q78 ${y - 22} 76 46Z" fill="${H}"/>`;
    switch (s) {
      case 'short': return `<path d="M19 56 C16 28 32 15 50 15 C68 15 84 28 81 56 L78 56 Q78 44 74 40 Q66 34 56 39 Q48 32 40 38 Q30 34 24 42 Q22 48 22 56Z" fill="${H}"/>`;
      case 'spiky': return `<path d="M19 54 C17 36 22 26 28 22 L24 8 L36 17 L40 3 L48 14 L56 2 L61 15 L72 6 L71 20 L83 16 C84 30 83 44 81 54 L78 54 Q77 44 72 40 Q60 36 50 40 Q38 36 28 40 Q23 44 22 54Z" fill="${H}"/>`;
      case 'curly': {
        let c = ''; [[22, 40], [26, 28], [36, 20], [50, 17], [64, 20], [74, 28], [78, 40], [31, 36], [42, 31], [58, 31], [69, 36]].forEach(([x, y]) => { c += `<circle cx="${x}" cy="${y}" r="8.5" fill="${H}"/>`; });
        return c + `<path d="M18.5 54 Q17 44 20 40 L24 50Z M81.5 54 Q83 44 80 40 L76 50Z" fill="${H}"/>`;
      }
      case 'mop': return `<path d="M17 60 C13 26 32 13 50 13 C68 13 87 26 83 60 L79 60 Q79 50 76 47 L24 47 Q21 50 21 60Z" fill="${H}"/><path d="M24 47 Q30 51 36 47 Q42 51 48 47 Q54 51 60 47 Q66 51 72 47 Q74 49 76 47" fill="${H}"/>`;
      case 'longm': return fringeSide + sideLocks(78);
      case 'topknot': return `<circle cx="50" cy="12" r="8" fill="${H}"/><rect x="45" y="17" width="10" height="4" rx="2" fill="${D}"/><path d="M19 54 C16 30 32 18 50 18 C68 18 84 30 81 54 L78 54 Q78 42 72 37 Q60 32 50 34 Q38 32 28 37 Q22 42 22 54Z" fill="${H}"/>`;
      case 'bald': return `<ellipse cx="40" cy="30" rx="8" ry="4" fill="#fff" opacity=".35" transform="rotate(-20 40 30)"/><path d="M19 52 Q19 46 21 44 L23 56Z M81 52 Q81 46 79 44 L77 56Z" fill="#b7b0a8" opacity=".7"/>`;
      case 'bob': return (b ? fringeBangs : fringeSide) + sideLocks(74);
      case 'curlybob': {
        let c = ''; [[16, 50], [15, 64], [20, 74], [84, 50], [85, 64], [80, 74], [24, 30], [36, 20], [50, 17], [64, 20], [76, 30], [30, 38], [44, 32], [58, 33], [70, 38]].forEach(([x, y]) => { c += `<circle cx="${x}" cy="${y}" r="8" fill="${H}"/>`; });
        return c;
      }
      case 'pixie': return `<path d="M19 56 C15 28 32 14 52 14 C70 14 85 28 81 52 Q78 40 70 36 Q56 46 30 44 Q24 46 22 56Z" fill="${H}"/>`;
      case 'long': return (b ? fringeBangs : fringeSide) + sideLocks(90);
      case 'curlylong': {
        let c = ''; [[24, 32], [36, 22], [50, 19], [64, 22], [76, 32], [30, 40], [44, 34], [58, 34], [70, 40], [18, 50], [82, 50]].forEach(([x, y]) => { c += `<circle cx="${x}" cy="${y}" r="8" fill="${H}"/>`; });
        return c + sideLocks(88);
      }
      case 'pony': return (b ? fringeBangs : fringeSide) + `<circle cx="76" cy="30" r="3.4" fill="#ff4d8d"/>`;
      case 'twin': return (b ? fringeBangs : fringeSide) + `<circle cx="22" cy="38" r="3.4" fill="#ff4d8d"/><circle cx="78" cy="38" r="3.4" fill="#ff4d8d"/>`;
      case 'bun': return `<circle cx="50" cy="12" r="10.5" fill="${H}"/><path d="M42 10 Q50 4 58 10" stroke="${D}" stroke-width="1.4" fill="none" opacity=".6"/>` + (b ? fringeBangs : fringeSide);
    }
    return '';
  }
  function headwear(t, H) {
    switch (t.head) {
      case 'cap': return `<path d="M18 44 C17 22 32 12 50 12 C68 12 83 22 82 44Z" fill="#ff5c9a"/><path d="M18 44 Q50 36 82 44 Q86 46 84 49 Q50 41 16 49 Q14 46 18 44Z" fill="#d63384"/><circle cx="50" cy="13" r="2.4" fill="#d63384"/><path d="M38 26 h24" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>`;
      case 'beanie': return `<path d="M18 46 C17 22 32 12 50 12 C68 12 83 22 82 46Z" fill="#5aa9e6"/><rect x="16" y="40" width="68" height="10" rx="5" fill="#3a86c8"/><circle cx="50" cy="9" r="6" fill="#fff"/><path d="M30 20 v18 M40 15 v22 M50 13 v24 M60 15 v22 M70 20 v18" stroke="#3a86c8" stroke-width="1.6" opacity=".45"/>`;
      case 'bow': return `<g transform="translate(68 22) rotate(18)"><path d="M0 0 L-13 -8 Q-16 0 -13 8Z M0 0 L13 -8 Q16 0 13 8Z" fill="#ff3d7f"/><circle r="3.6" fill="#ff8fb8"/></g>`;
      case 'cat': { const c = H === 'none' ? '#8a6d5a' : H; return `<path d="M22 30 L20 8 L38 20Z M78 30 L80 8 L62 20Z" fill="${c}"/><path d="M24 25 L23 13 L33 20Z M76 25 L77 13 L67 20Z" fill="#ffb3cf"/>`; }
      case 'crown': return `<path d="M34 20 L32 6 L41 13 L50 3 L59 13 L68 6 L66 20Z" fill="#ffc83d" stroke="#e39b00" stroke-width="1.2"/><circle cx="50" cy="13" r="2" fill="#ff4d6d"/><circle cx="40" cy="16" r="1.4" fill="#4b9dff"/><circle cx="60" cy="16" r="1.4" fill="#33c26b"/>`;
      case 'phones': return `<path d="M17 52 C14 18 86 18 83 52" stroke="#3b3550" stroke-width="4.5" fill="none" stroke-linecap="round"/><rect x="11" y="46" width="11" height="17" rx="5" fill="#ff5c9a"/><rect x="78" y="46" width="11" height="17" rx="5" fill="#ff5c9a"/>`;
    }
    return '';
  }
  const cache = {};
  function svg(c) {
    if (typeof c === 'string') c = byId[c];
    if (!c) return '';
    if (cache[c.id]) return cache[c.id];
    const t = c.t, S = SKIN[t.skin], SD = SKIN_D[t.skin];
    const H = t.hc === 'none' ? 'none' : HAIR[t.hc], HD = t.hc === 'none' ? '#555' : HAIR_D[t.hc];
    const brow = t.hc === 'none' || t.hc === 'silver' ? '#8d8a93' : HD;
    const beardC = t.hc === 'none' ? '#5a4a42' : H;
    const E = EYE[t.eye], SH = SHIRT[t.shirt], SHD = SHIRT_D[t.shirt];
    let o = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">`;
    if (t.hc !== 'none') o += hairBack(t, H, HD);
    // thân + áo
    o += `<path d="M14 101 C15 89 29 82 50 82 C71 82 85 89 86 101Z" fill="${SH}"/><path d="M41 82.5 Q50 92 59 82.5Z" fill="${S}"/><path d="M38 83 Q50 95 62 83" stroke="${SHD}" stroke-width="2" fill="none"/>`;
    // tai
    o += `<ellipse cx="19.5" cy="55" rx="4.6" ry="6.2" fill="${S}"/><ellipse cx="80.5" cy="55" rx="4.6" ry="6.2" fill="${S}"/><ellipse cx="19.5" cy="55" rx="2" ry="3.2" fill="${SD}" opacity=".6"/><ellipse cx="80.5" cy="55" rx="2" ry="3.2" fill="${SD}" opacity=".6"/>`;
    // mặt
    o += `<ellipse cx="50" cy="51" rx="31" ry="29.5" fill="${S}"/>`;
    o += `<ellipse cx="31" cy="64" rx="5.6" ry="3.3" fill="#ff7fa3" opacity=".45"/><ellipse cx="69" cy="64" rx="5.6" ry="3.3" fill="#ff7fa3" opacity=".45"/>`;
    if (t.frk) o += [[28, 61], [31.5, 59.5], [33, 62.5], [72, 61], [68.5, 59.5], [67, 62.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".95" fill="${SD}"/>`).join('');
    // lông mày
    o += `<path d="M32 45 Q38 42 43 45" stroke="${brow}" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M57 45 Q62 42 68 45" stroke="${brow}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    // mắt
    for (const x of [38, 62]) {
      o += `<ellipse cx="${x}" cy="56" rx="5.4" ry="6.6" fill="${E}"/><ellipse cx="${x}" cy="57" rx="3.1" ry="3.9" fill="#1d1020"/><circle cx="${x - 1.8}" cy="53.4" r="1.9" fill="#fff"/><circle cx="${x + 1.9}" cy="59.2" r=".9" fill="#fff"/>`;
      if (t.g === 'f') o += x < 50 ? `<path d="M33 51.5 L30.5 49.5 M34.5 50 L33 47.6" stroke="#1d1020" stroke-width="1.3" stroke-linecap="round"/>` : `<path d="M67 51.5 L69.5 49.5 M65.5 50 L67 47.6" stroke="#1d1020" stroke-width="1.3" stroke-linecap="round"/>`;
    }
    o += `<ellipse cx="50" cy="63.5" rx="1.4" ry="1" fill="${SD}"/>`;
    // râu
    if (t.fh === 'beard') o += `<path d="M20 58 Q22 80 50 81 Q78 80 80 58 Q78 70 68 73 Q58 66 50 67 Q42 66 32 73 Q22 70 20 58Z" fill="${beardC}"/>`;
    if (t.fh !== 'none') o += `<path d="M50 66.2 Q44 63.4 40 66.8 Q43 68.6 50 67.4 Q57 68.6 60 66.8 Q56 63.4 50 66.2Z" fill="${beardC === H ? HD : beardC}"/>`;
    // miệng
    const lip = '#7a2840';
    if (t.mouth === 'smile') o += `<path d="M45 70 Q50 74 55 70" stroke="${lip}" stroke-width="1.9" fill="none" stroke-linecap="round"/>`;
    else if (t.mouth === 'grin') o += `<path d="M43.5 69 Q50 79 56.5 69Z" fill="${lip}"/><path d="M46.5 74.4 Q50 72.4 53.5 74.4 Q50 76.6 46.5 74.4Z" fill="#ff7a96"/><path d="M44.5 69.3 L55.5 69.3 L55 70.6 L45 70.6Z" fill="#fff"/>`;
    else if (t.mouth === 'tongue') o += `<path d="M45 70 Q50 73.5 55 70" stroke="${lip}" stroke-width="1.9" fill="none" stroke-linecap="round"/><path d="M48 71.5 Q47.6 77 50.6 77 Q53.4 77 52.8 71.3Z" fill="#ff6b8a" stroke="${lip}" stroke-width=".8"/>`;
    else o += `<ellipse cx="50" cy="71" rx="2.6" ry="3.2" fill="${lip}"/>`;
    // bông tai
    if (t.ear) o += `<circle cx="19" cy="62.5" r="2.3" fill="#ffc83d" stroke="#e39b00" stroke-width=".8"/><circle cx="81" cy="62.5" r="2.3" fill="#ffc83d" stroke="#e39b00" stroke-width=".8"/>`;
    // tóc trước
    if (t.hc !== 'none' || t.hs === 'bald') o += hairFront(t, H, HD);
    // kính
    if (t.gl === 'round') o += `<circle cx="38" cy="56" r="8.6" fill="#fff" fill-opacity=".14" stroke="#3a2a45" stroke-width="1.9"/><circle cx="62" cy="56" r="8.6" fill="#fff" fill-opacity=".14" stroke="#3a2a45" stroke-width="1.9"/><path d="M46.6 55 Q50 52.6 53.4 55" stroke="#3a2a45" stroke-width="1.8" fill="none"/>`;
    if (t.gl === 'sun') o += `<rect x="28" y="49" width="19.5" height="14" rx="6" fill="#1f1830" fill-opacity=".42" stroke="#1f1830" stroke-width="1.8"/><rect x="52.5" y="49" width="19.5" height="14" rx="6" fill="#1f1830" fill-opacity=".42" stroke="#1f1830" stroke-width="1.8"/><path d="M47.5 53 L52.5 53" stroke="#1f1830" stroke-width="2"/><path d="M31 52 l5 -1.4 M55.5 52 l5 -1.4" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>`;
    // đội mũ: chừa lọn tóc hai bên để vẫn thấy màu tóc
    if ((t.head === 'cap' || t.head === 'beanie') && t.hc !== 'none') o += `<path d="M17 46 Q13 58 19 66 Q22 58 25 50Z M83 46 Q87 58 81 66 Q78 58 75 50Z" fill="${H}"/>`;
    o += headwear(t, H);
    o += '</svg>';
    return (cache[c.id] = o);
  }

  // mô tả ngắn để hiện khi bấm giữ / xem chi tiết
  function describe(c) {
    if (typeof c === 'string') c = byId[c];
    const t = c.t, len = lenOf(t), bits = [];
    bits.push(t.g === 'f' ? 'Nữ' : 'Nam');
    bits.push(len === 'bald' ? 'hói' : `tóc ${HC_NAME[t.hc]} ${len === 'long' ? 'dài' : len === 'tied' ? 'buộc' : 'ngắn'}${STYLES[t.hs].curly ? ' xoăn' : ''}`);
    if (t.gl !== 'none') bits.push(t.gl === 'sun' ? 'kính râm' : 'đeo kính');
    if (t.fh !== 'none') bits.push(t.fh === 'beard' ? 'râu quai nón' : 'ria mép');
    bits.push(`áo ${SHIRT_NAME[t.shirt]}`);
    return bits.join(', ');
  }

  window.GW = { CHARS, byId, QUESTIONS, Q, GROUPS, svg, describe, answer, remaining, pickBoard, botChoose, TOTAL, rng };
})();

;
/* ===== caro.js ===== */
/*
 * Caro (gomoku) — luật Việt Nam: 5 quân liền hàng ngang / dọc / chéo là thắng,
 * nhưng nếu bị chặn CẢ HAI ĐẦU thì không tính. Bàn 15x15. X đi trước.
 * window.CARO: newGame, play, botMove(level), winLine.
 */
(function () {
  const N = 15, SZ = N * N;
  const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const at = (b, r, c) => (r < 0 || c < 0 || r >= N || c >= N) ? 3 : b[r * N + c];   // 3 = mép bàn (coi như bị chặn)

  function newGame() { return { b: new Array(SZ).fill(0), turn: 1, moves: [], winner: 0, line: null, draw: false }; }

  // dãy liền chứa ô i theo hướng d, và 2 đầu có bị chặn không
  function runAt(b, i, d, who) {
    const r = (i / N) | 0, c = i % N, [dr, dc] = d;
    let a = 0; while (at(b, r - (a + 1) * dr, c - (a + 1) * dc) === who) a++;
    let z = 0; while (at(b, r + (z + 1) * dr, c + (z + 1) * dc) === who) z++;
    const e1 = at(b, r - (a + 1) * dr, c - (a + 1) * dc), e2 = at(b, r + (z + 1) * dr, c + (z + 1) * dc);
    return { len: a + z + 1, start: [r - a * dr, c - a * dc], blocked: (e1 !== 0) + (e2 !== 0) };
  }
  function winLine(b, i, who) {
    for (const d of DIRS) {
      const k = runAt(b, i, d, who);
      if (k.len >= 5 && k.blocked < 2) { const out = []; for (let s = 0; s < k.len; s++) out.push((k.start[0] + s * d[0]) * N + k.start[1] + s * d[1]); return out; }
    }
    return null;
  }
  function play(g, i) {
    if (g.winner || g.draw || g.b[i]) return false;
    g.b[i] = g.turn; g.moves.push(i);
    const line = winLine(g.b, i, g.turn);
    if (line) { g.winner = g.turn; g.line = line; }
    else if (g.moves.length >= SZ) g.draw = true;
    else g.turn = 3 - g.turn;
    return true;
  }

  /* ---------- máy chơi: chấm điểm theo thế cờ trên 4 hướng ---------- */
  // điểm của 1 dãy theo độ dài và số đầu bị chặn (luật chặn 2 đầu: dãy 5 bị chặn 2 đầu vô dụng)
  function shape(len, blocked) {
    if (len >= 5) return blocked < 2 ? 1e7 : 0;
    if (blocked >= 2) return 0;
    if (len === 4) return blocked ? 1e5 : 1e6;      // 4 (một đầu bị chặn) / 4 mở
    if (len === 3) return blocked ? 2e3 : 6e4;      // 3 / 3 mở
    if (len === 2) return blocked ? 120 : 1200;
    return blocked ? 8 : 40;
  }
  // điểm nếu "who" đặt vào ô trống i
  function cellScore(b, i, who) {
    b[i] = who; let s = 0, strong = 0;
    for (const d of DIRS) {
      const k = runAt(b, i, d, who), v = shape(k.len, k.blocked);
      s += v; if (v >= 6e4) strong++;
      // dãy có 1 khoảng trống ở giữa (X X _ X X, X _ X X…) cũng nguy hiểm
      s += gapBonus(b, i, d, who);
    }
    b[i] = 0;
    if (strong >= 2) s += 5e5;      // 2 đòn cùng lúc (3-3, 4-3): gần như thắng
    return s;
  }
  function gapBonus(b, i, d, who) {
    const r = (i / N) | 0, c = i % N; let best = 0;
    for (let off = -4; off <= 0; off++) {          // cửa sổ 5 ô chứa i
      let mine = 0, empty = 0, bad = false;
      for (let t = 0; t < 5; t++) { const v = at(b, r + (off + t) * d[0], c + (off + t) * d[1]); if (v === who) mine++; else if (v === 0) empty++; else { bad = true; break; } }
      if (bad) continue;
      if (mine === 4 && empty === 1) best = Math.max(best, 9e4);
      else if (mine === 3 && empty === 2) best = Math.max(best, 900);
    }
    return best;
  }
  function candidates(b) {
    const out = [], seen = new Uint8Array(SZ); let any = false;
    for (let i = 0; i < SZ; i++) {
      if (!b[i]) continue; any = true;
      const r = (i / N) | 0, c = i % N;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
        const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
        const j = rr * N + cc; if (!b[j] && !seen[j]) { seen[j] = 1; out.push(j); }
      }
    }
    if (!any) out.push((N >> 1) * N + (N >> 1));
    return out;
  }
  function ranked(b, who, attackW = 1, defendW = 1) {
    return candidates(b).map(i => ({ i, s: cellScore(b, i, who) * attackW + cellScore(b, i, 3 - who) * defendW * .9 })).sort((x, y) => y.s - x.s);
  }
  // ô mà "who" đặt vào là thắng ngay
  function winSpots(b, who, cand) { const out = []; for (const i of cand || candidates(b)) { b[i] = who; if (winLine(b, i, who)) out.push(i); b[i] = 0; } return out; }
  // Tấn công liên tục bằng nước "4" (đối thủ buộc phải chặn), tìm đường thắng. Trả về nước đầu tiên hoặc -1
  function vcf(b, who, depth, deadline) {
    if (depth <= 0 || Date.now() > deadline) return -1;
    if (winSpots(b, 3 - who).length) return -1;           // đối thủ đang có nước thắng ngay thì không ép được
    for (const i of candidates(b)) {
      b[i] = who;
      if (winLine(b, i, who)) { b[i] = 0; return i; }
      const w = winSpots(b, who);
      if (w.length >= 2) { b[i] = 0; return i; }           // 4 mở / hai đường 4: chặn không kịp
      if (w.length === 1) {
        const j = w[0]; b[j] = 3 - who;                     // đối thủ buộc chặn
        const ok = !winLine(b, j, 3 - who) && vcf(b, who, depth - 1, deadline) >= 0;
        b[j] = 0;
        if (ok) { b[i] = 0; return i; }
      }
      b[i] = 0;
    }
    return -1;
  }
  function botMove(g, level = 'normal') {
    const b = g.b.slice(), who = g.turn, opp = 3 - who;
    if (!g.moves.length) return (N >> 1) * N + (N >> 1);
    const cand = candidates(b);
    const win = winSpots(b, who, cand); if (win.length) return win[0];                 // thắng ngay
    if (level === 'easy') {
      const block = winSpots(b, opp, cand); if (block.length && Math.random() < .7) return block[0];
      const list = ranked(b, who, 1, .5).slice(0, 6);
      return list[Math.floor(Math.random() * list.length)].i;
    }
    const block = winSpots(b, opp, cand); if (block.length) return block[0];          // chặn đối thủ thắng ngay
    if (level === 'normal') {
      const list = ranked(b, who, 1, .85);
      const top = list.filter(x => x.s >= list[0].s * .85).slice(0, 3);
      return top[Math.floor(Math.random() * top.length)].i;
    }
    // Khó
    const deadline = Date.now() + 900;
    const mine = vcf(b, who, 10, deadline); if (mine >= 0) return mine;                  // có đường thắng bằng 4 liên tiếp
    const list = ranked(b, who, 1, 1.1).slice(0, 12);
    // nhìn trước 1 nước: mỗi nước định đi, xem đối thủ đáp trả mạnh nhất cỡ nào (thế đôi, 4 mở, chuỗi 4 liên tiếp…)
    let best = list[0].i, bestV = -Infinity;
    for (const m of list) {
      b[m.i] = who;
      let oppBest = 0;
      for (const j of candidates(b)) { const v = cellScore(b, j, opp); if (v > oppBest) oppBest = v; }
      const oppVcf = Date.now() < deadline && vcf(b, opp, 6, deadline) >= 0;
      const myNext = winSpots(b, who).length;            // nước này tạo được 4 (đối thủ buộc phải chặn)
      b[m.i] = 0;
      let v = m.s - oppBest * 1.25 + (myNext ? 3e5 : 0);
      if (oppVcf) v -= 1e8;
      if (v > bestV) { bestV = v; best = m.i; }
    }
    return best;
  }

  window.CARO = { N, newGame, play, winLine, botMove, candidates };
})();

;
/* ===== sudoku.js ===== */
/* Sudoku: giải, kiểm tra nghiệm duy nhất, chấm độ khó theo kỹ thuật suy luận.
   Bàn là mảng 81 số (0 = ô trống). Dùng chung cho trình duyệt và công cụ tạo đề (Node). */
(function (root) {
  'use strict';
  const ROW = [], COL = [], BOX = [], UNITS = [], PEERS = [];
  for (let i = 0; i < 81; i++) { ROW[i] = (i / 9) | 0; COL[i] = i % 9; BOX[i] = ((ROW[i] / 3) | 0) * 3 + ((COL[i] / 3) | 0); }
  for (let k = 0; k < 9; k++) {
    UNITS.push([...Array(9)].map((_, j) => k * 9 + j));                       // hàng
    UNITS.push([...Array(9)].map((_, j) => j * 9 + k));                       // cột
    const r0 = ((k / 3) | 0) * 3, c0 = (k % 3) * 3;
    UNITS.push([...Array(9)].map((_, j) => (r0 + ((j / 3) | 0)) * 9 + c0 + (j % 3))); // khối
  }
  for (let i = 0; i < 81; i++) {
    const s = new Set();
    for (let j = 0; j < 81; j++) if (j !== i && (ROW[j] === ROW[i] || COL[j] === COL[i] || BOX[j] === BOX[i])) s.add(j);
    PEERS[i] = [...s];
  }
  const ALL = 0x3fe; // bit 1..9
  const bits = m => { let c = 0; while (m) { m &= m - 1; c++; } return c; };
  const digits = m => { const r = []; for (let d = 1; d <= 9; d++) if (m & (1 << d)) r.push(d); return r; };

  // ---- Giải bằng quay lui (đếm nghiệm tối đa limit) ----
  function solveCount(board, limit = 2, out) {
    const b = board.slice(), cand = new Array(81);
    const rowM = new Array(9).fill(0), colM = new Array(9).fill(0), boxM = new Array(9).fill(0);
    for (let i = 0; i < 81; i++) if (b[i]) {
      const m = 1 << b[i];
      if ((rowM[ROW[i]] | colM[COL[i]] | boxM[BOX[i]]) & m) return 0;
      rowM[ROW[i]] |= m; colM[COL[i]] |= m; boxM[BOX[i]] |= m;
    }
    let count = 0;
    const rec = () => {
      let best = -1, bm = 0, bc = 10;
      for (let i = 0; i < 81; i++) if (!b[i]) {
        const m = ALL & ~(rowM[ROW[i]] | colM[COL[i]] | boxM[BOX[i]]), c = bits(m);
        if (c < bc) { bc = c; best = i; bm = m; if (c <= 1) break; }
      }
      if (best < 0) { count++; if (out && count === 1) for (let i = 0; i < 81; i++) out[i] = b[i]; return count >= limit; }
      if (!bc) return false;
      for (let d = 1; d <= 9; d++) if (bm & (1 << d)) {
        const m = 1 << d; b[best] = d; rowM[ROW[best]] |= m; colM[COL[best]] |= m; boxM[BOX[best]] |= m;
        if (rec()) return true;
        b[best] = 0; rowM[ROW[best]] &= ~m; colM[COL[best]] &= ~m; boxM[BOX[best]] &= ~m;
      }
      return false;
    };
    rec();
    return count;
  }
  function solve(board) { const out = new Array(81).fill(0); return solveCount(board, 1, out) ? out : null; }

  // ---- Tạo bàn đầy ngẫu nhiên ----
  function fullGrid(rnd = Math.random) {
    const b = new Array(81).fill(0);
    const rec = i => {
      if (i === 81) return true;
      const used = new Set(PEERS[i].map(j => b[j]));
      const ds = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => !used.has(d));
      for (let k = ds.length - 1; k > 0; k--) { const j = (rnd() * (k + 1)) | 0; [ds[k], ds[j]] = [ds[j], ds[k]]; }
      for (const d of ds) { b[i] = d; if (rec(i + 1)) return true; }
      b[i] = 0; return false;
    };
    rec(0); return b;
  }

  // ---- Chấm độ khó bằng suy luận logic ----
  // Trả về { solved, level: 1..4, steps } với level = kỹ thuật khó nhất cần dùng (4 = phải đoán)
  function rate(board) {
    const b = board.slice(), c = new Array(81).fill(0);
    for (let i = 0; i < 81; i++) if (!b[i]) { let m = ALL; for (const p of PEERS[i]) if (b[p]) m &= ~(1 << b[p]); c[i] = m; }
    let level = 1, steps = 0;
    const place = (i, d) => { b[i] = d; c[i] = 0; const m = ~(1 << d); for (const p of PEERS[i]) c[p] &= m; steps++; };
    const elim = (i, m) => { if (c[i] & m) { c[i] &= ~m; return true; } return false; };
    const singles = () => {
      for (let i = 0; i < 81; i++) if (!b[i] && bits(c[i]) === 1) { place(i, digits(c[i])[0]); return true; }
      for (const u of UNITS) for (let d = 1; d <= 9; d++) {
        const m = 1 << d; let pos = -1, n = 0, has = false;
        for (const i of u) { if (b[i] === d) { has = true; break; } if (!b[i] && c[i] & m) { n++; pos = i; } }
        if (!has && n === 1) { place(pos, d); return true; }
      }
      return false;
    };
    const lvl2 = () => {
      // Pointing / box-line
      for (let bx = 0; bx < 9; bx++) {
        const u = UNITS[bx * 3 + 2];
        for (let d = 1; d <= 9; d++) {
          const m = 1 << d, cells = u.filter(i => !b[i] && c[i] & m); if (cells.length < 2) continue;
          const rs = new Set(cells.map(i => ROW[i])), cs = new Set(cells.map(i => COL[i]));
          let ch = false;
          if (rs.size === 1) { const r = ROW[cells[0]]; for (let k = 0; k < 9; k++) { const i = r * 9 + k; if (BOX[i] !== bx && !b[i]) ch = elim(i, m) || ch; } }
          if (cs.size === 1) { const cc = COL[cells[0]]; for (let k = 0; k < 9; k++) { const i = k * 9 + cc; if (BOX[i] !== bx && !b[i]) ch = elim(i, m) || ch; } }
          if (ch) return true;
        }
      }
      for (let k = 0; k < 18; k++) {
        const u = UNITS[k < 9 ? k * 3 : (k - 9) * 3 + 1];
        for (let d = 1; d <= 9; d++) {
          const m = 1 << d, cells = u.filter(i => !b[i] && c[i] & m); if (cells.length < 2) continue;
          const bs = new Set(cells.map(i => BOX[i])); if (bs.size !== 1) continue;
          let ch = false; for (const i of UNITS[[...bs][0] * 3 + 2]) if (!b[i] && !u.includes(i)) ch = elim(i, m) || ch;
          if (ch) return true;
        }
      }
      return subsets(2);
    };
    const subsets = n => {
      for (const u of UNITS) {
        const empt = u.filter(i => !b[i]); if (empt.length <= n) continue;
        // naked
        const pool = empt.filter(i => bits(c[i]) <= n);
        const combo = (arr, k, start, pick, fn) => { if (pick.length === k) return fn(pick); for (let x = start; x < arr.length; x++) { pick.push(arr[x]); if (combo(arr, k, x + 1, pick, fn)) return true; pick.pop(); } return false; };
        if (combo(pool, n, 0, [], pick => {
          let m = 0; for (const i of pick) m |= c[i]; if (bits(m) !== n) return false;
          let ch = false; for (const i of empt) if (!pick.includes(i)) ch = elim(i, m) || ch; return ch;
        })) return true;
        // hidden
        const ds = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => empt.some(i => c[i] & (1 << d)) && !u.some(i => b[i] === d));
        if (combo(ds, n, 0, [], pick => {
          let dm = 0; for (const d of pick) dm |= 1 << d;
          const cells = empt.filter(i => c[i] & dm); if (cells.length !== n) return false;
          if (!pick.every(d => cells.some(i => c[i] & (1 << d)))) return false;
          let ch = false; for (const i of cells) ch = elim(i, ~dm & ALL) || ch; return ch;
        })) return true;
      }
      return false;
    };
    const fish = size => {
      for (let d = 1; d <= 9; d++) {
        const m = 1 << d;
        for (const byRow of [true, false]) {
          const lines = [];
          for (let k = 0; k < 9; k++) {
            const pos = []; for (let j = 0; j < 9; j++) { const i = byRow ? k * 9 + j : j * 9 + k; if (!b[i] && c[i] & m) pos.push(j); }
            if (pos.length >= 2 && pos.length <= size) lines.push([k, pos]);
          }
          const pickL = [], rec = start => {
            if (pickL.length === size) {
              const cover = new Set(); for (const [, pos] of pickL) pos.forEach(p => cover.add(p));
              if (cover.size !== size) return false;
              const ks = new Set(pickL.map(x => x[0])); let ch = false;
              for (const j of cover) for (let k = 0; k < 9; k++) if (!ks.has(k)) { const i = byRow ? k * 9 + j : j * 9 + k; if (!b[i]) ch = elim(i, m) || ch; }
              return ch;
            }
            for (let x = start; x < lines.length; x++) { pickL.push(lines[x]); if (rec(x + 1)) return true; pickL.pop(); }
            return false;
          };
          if (rec(0)) return true;
        }
      }
      return false;
    };
    const xyWing = () => {
      const bi = []; for (let i = 0; i < 81; i++) if (!b[i] && bits(c[i]) === 2) bi.push(i);
      const sees = (a, z) => ROW[a] === ROW[z] || COL[a] === COL[z] || BOX[a] === BOX[z];
      for (const p of bi) {
        const [x, y] = digits(c[p]);
        for (const w1 of bi) if (w1 !== p && sees(p, w1) && c[w1] & (1 << x) && !(c[w1] & (1 << y)))
          for (const w2 of bi) if (w2 !== p && w2 !== w1 && sees(p, w2) && c[w2] & (1 << y) && !(c[w2] & (1 << x))) {
            const z1 = c[w1] & ~(1 << x), z2 = c[w2] & ~(1 << y);
            if (z1 !== z2) continue;
            let ch = false; for (let i = 0; i < 81; i++) if (!b[i] && i !== w1 && i !== w2 && i !== p && sees(i, w1) && sees(i, w2)) ch = elim(i, z1) || ch;
            if (ch) return true;
          }
      }
      return false;
    };
    for (;;) {
      if (b.every(v => v)) return { solved: true, level, steps };
      for (let i = 0; i < 81; i++) if (!b[i] && !c[i]) return { solved: false, level: 4, steps };
      if (singles()) continue;
      if (lvl2()) { level = Math.max(level, 2); continue; }
      if (subsets(3) || fish(2) || xyWing() || fish(3)) { level = Math.max(level, 3); continue; }
      return { solved: false, level: 4, steps };
    }
  }

  // ---- Đục lỗ để ra đề có nghiệm duy nhất ----
  function makePuzzle(target, rnd = Math.random) {
    const sol = fullGrid(rnd), p = sol.slice();
    const order = [...Array(81).keys()];
    for (let k = 80; k > 0; k--) { const j = (rnd() * (k + 1)) | 0; [order[k], order[j]] = [order[j], order[k]]; }
    const minClues = [0, 30, 26, 23, 21][target];
    let clues = 81;
    for (const i of order) {
      if (clues <= minClues) break;
      const sym = 80 - i, v = p[i], w = p[sym];
      if (!v) continue;
      p[i] = 0; if (sym !== i) p[sym] = 0;
      if (solveCount(p, 2) !== 1) { p[i] = v; p[sym] = w; continue; }
      const lv = target < 4 ? rate(p).level : 0;
      if (target < 4 && lv > target) { p[i] = v; p[sym] = w; continue; }
      clues -= sym === i ? 1 : 2;
    }
    return { puzzle: p, solution: sol, clues: p.filter(Boolean).length, level: rate(p).level };
  }

  const pack = b => b.join('').replace(/0/g, '.');
  const unpack = s => [...s].map(ch => ch === '.' ? 0 : +ch);

  root.SUDOKU = { ROW, COL, BOX, PEERS, solve, solveCount, rate, fullGrid, makePuzzle, pack, unpack };
  if (typeof module !== 'undefined') module.exports = root.SUDOKU;
})(typeof window !== 'undefined' ? window : globalThis);

;
/* ===== g2048.js ===== */
/* 2048: bàn n×n, mỗi ô là { id, v }. Hỗ trợ lấy lại 1 bước và seed để đua online cùng chuỗi ô mới. */
(function (root) {
  'use strict';
  const rng = seed => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  let uid = 1;
  function newGame(n, seed) {
    const g = { n, cells: new Array(n * n).fill(null), score: 0, max: 0, moves: 0, rnd: rng(seed || (Math.random() * 2 ** 31) | 0), over: false, won: false };
    spawn(g); spawn(g);
    return g;
  }
  function spawn(g) {
    const empty = []; g.cells.forEach((t, i) => { if (!t) empty.push(i); });
    if (!empty.length) return -1;
    const i = empty[(g.rnd() * empty.length) | 0];
    const v = g.rnd() < 0.9 ? 2 : 4;
    g.cells[i] = { id: uid++, v, fresh: true };
    g.max = Math.max(g.max, v);
    return i;
  }
  // dir: 'left' | 'right' | 'up' | 'down'. Trả về { moved, gained, merged: [ô mới gộp] }
  function move(g, dir) {
    const n = g.n, line = k => [...Array(n)].map((_, j) => {
      if (dir === 'left') return k * n + j;
      if (dir === 'right') return k * n + (n - 1 - j);
      if (dir === 'up') return j * n + k;
      return (n - 1 - j) * n + k;
    });
    let moved = false, gained = 0; const merged = [];
    g.cells.forEach(t => { if (t) { t.fresh = false; t.merged = false; t.from = null; } });
    for (let k = 0; k < n; k++) {
      const idx = line(k), tiles = idx.map(i => g.cells[i]).filter(Boolean), out = [];
      for (let a = 0; a < tiles.length; a++) {
        const t = tiles[a], nx = tiles[a + 1];
        if (nx && nx.v === t.v) {
          const m = { id: uid++, v: t.v * 2, merged: true, from: [t.id, nx.id] };
          out.push(m); gained += m.v; merged.push(m); g.max = Math.max(g.max, m.v); a++;
        } else out.push(t);
      }
      idx.forEach((i, j) => { const nv = out[j] || null; if (g.cells[i] !== nv) moved = true; g.cells[i] = nv; });
    }
    if (moved) { g.score += gained; g.moves++; spawn(g); g.over = !canMove(g); }
    return { moved, gained, merged };
  }
  function canMove(g) {
    const n = g.n, c = g.cells;
    for (let i = 0; i < n * n; i++) {
      if (!c[i]) return true;
      const r = (i / n) | 0, col = i % n;
      if (col < n - 1 && c[i + 1] && c[i + 1].v === c[i].v) return true;
      if (r < n - 1 && c[i + n] && c[i + n].v === c[i].v) return true;
    }
    return false;
  }
  const snapshot = g => ({ cells: g.cells.map(t => t && { id: t.id, v: t.v }), score: g.score, max: g.max, moves: g.moves, over: g.over });
  const restore = (g, s) => Object.assign(g, { cells: s.cells.map(t => t && { ...t }), score: s.score, max: s.max, moves: s.moves, over: s.over });
  root.G2048 = { newGame, move, canMove, spawn, snapshot, restore, rng };
  if (typeof module !== 'undefined') module.exports = root.G2048;
})(typeof window !== 'undefined' ? window : globalThis);

;
/* ===== onet.js ===== */
/* Nối Thú (kiểu onet): nối 2 ô giống nhau bằng đường gấp khúc tối đa 3 đoạn (2 lần rẽ),
   đi qua ô trống hoặc vòng ngoài mép bàn. Sau mỗi lần ăn, các ô dồn theo kiểu của màn. */
(function (root) {
  'use strict';
  // Kiểu dồn của từng màn (lặp lại nếu chơi quá 10 màn)
  const LEVELS = [
    { g: [], name: 'Đứng yên' },
    { g: ['down'], name: 'Rơi xuống' },
    { g: ['up'], name: 'Bay lên' },
    { g: ['left'], name: 'Dồn sang trái' },
    { g: ['right'], name: 'Dồn sang phải' },
    { g: ['vout'], name: 'Tách trên – dưới' },
    { g: ['vin'], name: 'Dồn vào giữa (dọc)' },
    { g: ['hout'], name: 'Tách trái – phải' },
    { g: ['hin'], name: 'Dồn vào giữa (ngang)' },
    { g: ['down', 'left'], name: 'Rơi về góc trái' },
  ];
  // Lưới có viền trống 1 ô: (R+2)×(C+2). Ô trong bàn là (r,c) với 1..R, 1..C
  function make(R, C, types, rnd = Math.random) {
    const n = R * C, pairs = n / 2, vals = [];
    for (let k = 0; k < pairs; k++) { const t = 1 + (k % types); vals.push(t, t); }
    const g = { R, C, W: C + 2, H: R + 2, a: new Array((R + 2) * (C + 2)).fill(0), left: n };
    const inner = []; for (let r = 1; r <= R; r++) for (let c = 1; c <= C; c++) inner.push(r * g.W + c);
    shuffleArr(vals, rnd); inner.forEach((p, i) => g.a[p] = vals[i]);
    if (!anyMove(g)) shuffle(g, rnd);
    return g;
  }
  function shuffleArr(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const rc = (g, p) => [(p / g.W) | 0, p % g.W];

  // Tìm đường ≤ 2 lần rẽ bằng BFS theo số lần rẽ. Trả về danh sách điểm (góc) hoặc null
  function path(g, p1, p2) {
    if (p1 === p2 || !g.a[p1] || g.a[p1] !== g.a[p2]) return null;
    const W = g.W, H = g.H, D = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const best = new Map(); // key p*4+d -> turns
    const prev = new Map();
    let q = [];
    const [r1, c1] = rc(g, p1), [r2, c2] = rc(g, p2);
    for (let d = 0; d < 4; d++) {
      let r = r1 + D[d][0], c = c1 + D[d][1];
      while (r >= 0 && r < H && c >= 0 && c < W) {
        const p = r * W + c;
        if (p === p2) return [p1, p2];
        if (g.a[p]) break;
        const k = p * 4 + d; best.set(k, 0); prev.set(k, null); q.push([p, d, 0]);
        r += D[d][0]; c += D[d][1];
      }
    }
    for (let turns = 1; turns <= 2; turns++) {
      const nq = [];
      for (const [p0, d0] of q) {
        const [r0, c0] = rc(g, p0);
        for (let d = 0; d < 4; d++) {
          if (d === d0 || (d ^ 1) === d0) continue;
          let r = r0 + D[d][0], c = c0 + D[d][1];
          while (r >= 0 && r < H && c >= 0 && c < W) {
            const p = r * W + c;
            if (p === p2) {
              // dựng lại đường: p2 <- p0 (góc) <- ...
              const pts = [p2, p0]; let k = p0 * 4 + d0;
              while (prev.get(k) != null) { const [pp, dd] = prev.get(k); pts.push(pp); k = pp * 4 + dd; }
              pts.push(p1); return pts.reverse();
            }
            if (g.a[p]) break;
            const k = p * 4 + d;
            if (!best.has(k)) { best.set(k, turns); prev.set(k, [p0, d0]); nq.push([p, d, turns]); }
            r += D[d][0]; c += D[d][1];
          }
        }
      }
      q = nq;
    }
    return null;
  }
  function anyMove(g) {
    const by = new Map();
    g.a.forEach((v, p) => { if (v) { if (!by.has(v)) by.set(v, []); by.get(v).push(p); } });
    for (const ps of by.values()) for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) if (path(g, ps[i], ps[j])) return [ps[i], ps[j]];
    return null;
  }
  function shuffle(g, rnd = Math.random) {
    const ps = [], vs = []; g.a.forEach((v, p) => { if (v) { ps.push(p); vs.push(v); } });
    for (let tries = 0; tries < 60; tries++) {
      shuffleArr(vs, rnd); ps.forEach((p, i) => g.a[p] = vs[i]);
      if (anyMove(g) || ps.length === 0) return true;
    }
    return false;
  }
  // Dồn các ô trong một dãy vị trí về phía đầu dãy (giữ thứ tự)
  function compact(g, line) {
    const vals = line.map(p => g.a[p]).filter(v => v);
    line.forEach((p, i) => g.a[p] = vals[i] || 0);
  }
  function gravity(g, mode) {
    const { R, C, W } = g, col = c => [...Array(R)].map((_, i) => (i + 1) * W + c), row = r => [...Array(C)].map((_, i) => r * W + i + 1);
    const hr = Math.ceil(R / 2), hc = Math.ceil(C / 2);
    if (mode === 'down' || mode === 'up') for (let c = 1; c <= C; c++) { const l = col(c); compact(g, mode === 'up' ? l : l.reverse()); }
    if (mode === 'left' || mode === 'right') for (let r = 1; r <= R; r++) { const l = row(r); compact(g, mode === 'left' ? l : l.reverse()); }
    if (mode === 'vout' || mode === 'vin') for (let c = 1; c <= C; c++) {
      const l = col(c), top = l.slice(0, hr), bot = l.slice(hr);
      if (mode === 'vout') { compact(g, top); compact(g, bot.reverse()); } else { compact(g, top.reverse()); compact(g, bot); }
    }
    if (mode === 'hout' || mode === 'hin') for (let r = 1; r <= R; r++) {
      const l = row(r), lf = l.slice(0, hc), rt = l.slice(hc);
      if (mode === 'hout') { compact(g, lf); compact(g, rt.reverse()); } else { compact(g, lf.reverse()); compact(g, rt); }
    }
  }
  function remove(g, p1, p2, level) {
    g.a[p1] = 0; g.a[p2] = 0; g.left -= 2;
    for (const m of (LEVELS[level % LEVELS.length].g)) gravity(g, m);
  }
  root.ONET = { LEVELS, make, path, anyMove, shuffle, remove, gravity, rc };
  if (typeof module !== 'undefined') module.exports = root.ONET;
})(typeof window !== 'undefined' ? window : globalThis);

;
/* ===== shop.js ===== */
/* Tieu Cuu · Cừu 🐑 và Cửa hàng
 * - Mỗi câu trả lời đúng (Đố vui) hoặc mỗi từ nối đúng (Nối từ) được 2 cừu. Cờ tướng, Cờ cá ngựa chỉ chơi cho vui.
 * - Dùng cừu mua: đồ ném chọc bạn bè, sticker, khung ảnh đại diện.
 * - Có tài khoản (kể cả khách) trên Supabase: cừu và đồ lưu trên máy chủ (hàm earn_sheep / buy_item / equip_frame).
 *   Chưa cấu hình Supabase: lưu trên trình duyệt.
 */
(function () {
  'use strict';
  let A = null;      // các hàm của app (truyền vào qua Shop.init)

  /* ---------- danh mục ---------- */
  const CATALOG = [
    // đồ ném (t_)
    { id: 't_heart', kind: 'throw', e: '💖', name: 'Thả tim', price: 0, desc: 'Bắn tim bay tới tấp' },
    { id: 't_banana', kind: 'throw', e: '🍌', name: 'Vỏ chuối', price: 100, desc: 'Trượt chân té cái oạch' },
    { id: 't_tomato', kind: 'throw', e: '🍅', name: 'Cà chua', price: 100, desc: 'Bẹp! Đỏ lòm cả mặt' },
    { id: 't_rose', kind: 'throw', e: '🌹', name: 'Hoa hồng', price: 120, desc: 'Cánh hoa rơi lãng mạn' },
    { id: 't_egg', kind: 'throw', e: '🥚', name: 'Trứng gà', price: 120, desc: 'Lòng đỏ chảy tèm lem' },
    { id: 't_kiss', kind: 'throw', e: '💋', name: 'Nụ hôn gió', price: 150, desc: 'Dấu son khắp mặt' },
    { id: 't_slipper', kind: 'throw', e: '🩴', name: 'Dép tổ ong', price: 150, desc: 'Bốp! Nổ đom đóm mắt' },
    { id: 't_water', kind: 'throw', e: '💦', name: 'Bóng nước', price: 150, desc: 'Ướt như chuột lột' },
    { id: 't_ghost', kind: 'throw', e: '👻', name: 'Hù ma', price: 180, desc: 'Giật mình run lẩy bẩy' },
    { id: 't_hammer', kind: 'throw', e: '🔨', name: 'Búa hơi', price: 200, desc: 'Cốc đầu bẹp dí' },
    { id: 't_cake', kind: 'throw', e: '🎂', name: 'Bánh kem', price: 200, desc: 'Úp nguyên cái bánh vào mặt' },
    { id: 't_firework', kind: 'throw', e: '🎆', name: 'Pháo hoa', price: 250, desc: 'Nổ tung chúc mừng' },
    // sticker (s_)
    { id: 's_hi', kind: 'sticker', e: '👋', name: 'Chào cả nhà', price: 0 },
    { id: 's_haha', kind: 'sticker', e: '😂', name: 'Haha', price: 0 },
    { id: 's_ga', kind: 'sticker', e: '🐔', name: 'Ní gà quá', price: 100 },
    { id: 's_ez', kind: 'sticker', e: '😎', name: 'Dễ ợt', price: 100 },
    { id: 's_fire', kind: 'sticker', e: '🔥', name: 'Cháy quá fen', price: 100 },
    { id: 's_cry', kind: 'sticker', e: '😭', name: 'Cứu tui', price: 100 },
    { id: 's_clown', kind: 'sticker', e: '🤡', name: 'Hề thật sự', price: 120 },
    { id: 's_pray', kind: 'sticker', e: '🙏', name: 'Tha cho em', price: 120 },
    { id: 's_shock', kind: 'sticker', e: '🤯', name: 'Sốc chưa', price: 120 },
    { id: 's_wait', kind: 'sticker', e: '😤', name: 'Đợi đấy', price: 120 },
    { id: 's_via', kind: 'sticker', e: '🍀', name: 'Xin vía', price: 150 },
    { id: 's_quiet', kind: 'sticker', e: '🤫', name: 'Im lặng là vàng', price: 150 },
    { id: 's_salute', kind: 'sticker', e: '🫡', name: 'Bái phục', price: 150 },
    { id: 's_sheep', kind: 'sticker', e: '🐑', name: 'Giàu cừu rồi', price: 200 },
    // khung đại diện (f_)
    { id: 'f_candy', kind: 'frame', e: '🍬', name: 'Kẹo hồng', price: 150 },
    { id: 'f_mint', kind: 'frame', e: '🌿', name: 'Bạc hà', price: 150 },
    { id: 'f_sakura', kind: 'frame', e: '🌸', name: 'Hoa anh đào', price: 200 },
    { id: 'f_ice', kind: 'frame', e: '❄️', name: 'Băng giá', price: 250 },
    { id: 'f_neon', kind: 'frame', e: '💜', name: 'Neon tím', price: 300 },
    { id: 'f_fire', kind: 'frame', e: '🔥', name: 'Rực lửa', price: 300 },
    { id: 'f_rainbow', kind: 'frame', e: '🌈', name: 'Cầu vồng xoay', price: 350 },
    { id: 'f_wool', kind: 'frame', e: '🐑', name: 'Lông cừu', price: 400 },
    { id: 'f_angel', kind: 'frame', e: '😇', name: 'Thiên thần', price: 450 },
    { id: 'f_crown', kind: 'frame', e: '👑', name: 'Vương miện vàng', price: 500 },
  ];
  const BY_ID = Object.fromEntries(CATALOG.map(i => [i.id, i]));
  const EARN_PER_CORRECT = 2;

  /* ---------- ví cừu ---------- */
  const Wallet = {
    sheep: 0, items: new Set(), frame: '', pending: 0, flushT: 0, loaded: false,
    key() { return 'hp_wallet_' + ((A.Auth.user && A.Auth.user.id) || 'x'); },
    owns(id) { const it = BY_ID[id]; return !!it && (it.price === 0 || this.items.has(id)); },
    async load() {
      this.loaded = false; this.pending = 0;
      const u = A.Auth.user; if (!u) return;
      if (A.ONLINE) {
        try {
          const { data } = await A.Auth.sb.from('profiles').select('sheep,items,frame').eq('id', u.id).maybeSingle();
          if (data) { this.sheep = data.sheep || 0; this.items = new Set(data.items || []); this.frame = data.frame || ''; }
        } catch (e) { console.warn('Không tải được ví cừu', e); }
      } else {
        const w = A.store.get(this.key(), { sheep: 0, items: [], frame: '' });
        this.sheep = w.sheep; this.items = new Set(w.items); this.frame = w.frame || '';
      }
      u.frame = this.frame;
      this.loaded = true; this.ui();
    },
    saveLocal() { if (!A.ONLINE) A.store.set(this.key(), { sheep: this.sheep, items: [...this.items], frame: this.frame }); },
    // cộng cừu (hiện ngay, gửi lên máy chủ theo đợt)
    earn(n = EARN_PER_CORRECT, anchor) {
      if (!A.Auth.user || n <= 0) return;
      this.sheep += n; this.ui(true);
      FX.plus(n, anchor);
      if (!A.ONLINE) return this.saveLocal();
      this.pending += n;
      clearTimeout(this.flushT); this.flushT = setTimeout(() => this.flush(), 2500);
    },
    async flush() {
      clearTimeout(this.flushT);
      if (!A.ONLINE || !this.pending) return;
      const n = this.pending; this.pending = 0;
      try {
        const { data, error } = await A.Auth.sb.rpc('earn_sheep', { p_n: n });
        if (error) throw error;
        if (typeof data === 'number') { this.sheep = data + this.pending; this.ui(); }
      } catch (e) { console.warn('Chưa lưu được cừu (đã chạy schema.sql mới chưa?)', e); }
    },
    async buy(id) {
      const it = BY_ID[id]; if (!it || this.owns(id)) return false;
      if (this.sheep < it.price) { A.toast(`Cần ${it.price} 🐑, bạn còn thiếu ${it.price - this.sheep} 🐑. Trả lời đúng để kiếm thêm nha!`, 3200); return false; }
      if (A.ONLINE) {
        await this.flush();
        const { data, error } = await A.Auth.sb.rpc('buy_item', { p_item: id });
        if (error) { A.toast(/đủ|enough/i.test(error.message) ? 'Không đủ cừu' : 'Chưa mua được: ' + error.message, 3500); return false; }
        this.sheep = typeof data === 'number' ? data : this.sheep - it.price;
      } else this.sheep -= it.price;
      this.items.add(id); this.saveLocal(); this.ui();
      return true;
    },
    async equip(id) {
      if (id && (!BY_ID[id] || BY_ID[id].kind !== 'frame' || !this.owns(id))) return;
      if (A.ONLINE) {
        const { error } = await A.Auth.sb.rpc('equip_frame', { p_item: id || '' });
        if (error) { A.toast('Chưa đổi được khung: ' + error.message, 3500); return; }
      }
      this.frame = id || ''; this.saveLocal();
      if (A.Auth.user) A.Auth.user.frame = this.frame;
      A.onFrameChange && A.onFrameChange();
    },
    ui(bump) {
      const el = document.getElementById('sheepCount'); if (!el) return;
      el.textContent = this.sheep.toLocaleString('vi-VN');
      if (bump) { const b = el.closest('.sheep-btn'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    },
  };

  /* ---------- khung ảnh đại diện ---------- */
  const frameClass = f => (f && BY_ID[f] && BY_ID[f].kind === 'frame') ? 'fr ' + f.replace('_', '-') : '';

  /* ---------- hiệu ứng ---------- */
  const FX = {
    // lớp hiệu ứng: nằm trong hộp thoại đang mở (nếu có) để không bị che
    layer() {
      const dlg = [...document.querySelectorAll('dialog[open]')].pop();
      const host = dlg || document.body;
      let l = host.querySelector(':scope > .fx-layer');
      if (!l) { l = document.createElement('div'); l.className = 'fx-layer'; host.appendChild(l); }
      return l;
    },
    // tìm ảnh đại diện của người chơi đang hiện trên màn hình
    avatarEl(pid, scope) {
      const list = [...(scope || document).querySelectorAll(`[data-pid="${CSS.escape(pid)}"]`)];
      return list.find(e => e.offsetParent !== null && e.getBoundingClientRect().width > 0) || null;
    },
    center(el) {
      if (!el) return { x: innerWidth / 2, y: innerHeight - 60 };
      const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    plus(n, anchor) {
      const btn = document.querySelector('.sheep-btn');
      const p = this.center(anchor || btn);
      const d = document.createElement('div'); d.className = 'fx-plus'; d.textContent = `+${n} 🐑`;
      d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
      this.layer().appendChild(d); setTimeout(() => d.remove(), 1300);
    },
    // ném một món từ người `from` sang người `to`
    throwItem(itemId, fromPid, toPid, scope) {
      const it = BY_ID[itemId]; if (!it) return;
      const fromEl = this.avatarEl(fromPid, scope), toEl = this.avatarEl(toPid, scope);
      if (!toEl) return;
      const a = this.center(fromEl), b = this.center(toEl);
      const L = this.layer();
      const p = document.createElement('div'); p.className = 'fx-proj'; p.textContent = it.e;
      L.appendChild(p);
      const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy), lift = Math.min(160, 60 + dist * 0.35);
      const spin = itemId === 't_heart' || itemId === 't_kiss' || itemId === 't_rose' ? 30 : 720;
      const dur = Math.min(900, 480 + dist * 0.6);
      const frames = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12, x = a.x + dx * t, y = a.y + dy * t - Math.sin(Math.PI * t) * lift;
        frames.push({ transform: `translate(${x}px, ${y}px) translate(-50%,-50%) rotate(${spin * t}deg) scale(${1 + Math.sin(Math.PI * t) * 0.5})` });
      }
      const anim = p.animate(frames, { duration: dur, easing: 'cubic-bezier(.3,.1,.6,1)' });
      A.Sfx && A.Sfx.tone([660, 880], .05, 'sine', .03);
      anim.onfinish = () => { p.remove(); this.impact(itemId, toEl, b); };
    },
    impact(itemId, el, at) {
      const L = this.layer();
      const box = el.getBoundingClientRect(), size = Math.max(44, box.width);
      const wrap = document.createElement('div'); wrap.className = 'fx-hit hit-' + itemId.slice(2);
      wrap.style.left = at.x + 'px'; wrap.style.top = at.y + 'px'; wrap.style.setProperty('--s', size + 'px');
      const bits = n => Array.from({ length: n }, (_, i) => `<i style="--i:${i};--n:${n};--r:${(Math.random() * 2 - 1).toFixed(2)}"></i>`).join('');
      const S = {
        heart: () => `<b class="big">💖</b>${bits(10).replace(/<i /g, '<i data-e="💕" ')}`,
        banana: () => `<b class="big">🍌</b><span class="txt">Oạch!</span>`,
        tomato: () => `<b class="splat red"></b>${bits(8)}<span class="txt">Bẹp!</span>`,
        rose: () => `${bits(12).replace(/<i /g, '<i data-e="🌸" ')}<b class="big">🌹</b>`,
        egg: () => `<b class="splat yolk"></b><b class="big shell">🥚</b>${bits(6)}`,
        kiss: () => `${'<b class="lip">💋</b>'.repeat(4)}`,
        slipper: () => `<b class="big">🩴</b>${bits(6).replace(/<i /g, '<i data-e="⭐" ')}<span class="txt">Bốp!</span>`,
        water: () => `<b class="splat blue"></b>${bits(12).replace(/<i /g, '<i data-e="💧" ')}<span class="txt">Ướt!</span>`,
        ghost: () => `<b class="big ghost">👻</b><span class="txt">Hù!</span>`,
        hammer: () => `<b class="big hammer">🔨</b>${bits(6).replace(/<i /g, '<i data-e="💫" ')}<span class="txt">Cốc!</span>`,
        cake: () => `<b class="splat cream"></b><b class="big">🎂</b>${bits(8)}`,
        firework: () => `${bits(16).replace(/<i /g, '<i data-e="✨" ')}<b class="big">🎆</b><span class="txt">Bùm!</span>`,
      };
      wrap.innerHTML = (S[itemId.slice(2)] || S.heart)();
      L.appendChild(wrap);
      // người bị ném rung lắc
      const tgt = el.closest('li, .xq-bar, .ld-seat, .slot') || el;
      const cls = { banana: 'fx-slip', hammer: 'fx-squash', ghost: 'fx-shiver', water: 'fx-shiver' }[itemId.slice(2)] || 'fx-shake';
      tgt.classList.remove('fx-slip', 'fx-squash', 'fx-shiver', 'fx-shake'); void tgt.offsetWidth; tgt.classList.add(cls);
      setTimeout(() => tgt.classList.remove(cls), 900);
      const snd = { tomato: [180, 120], egg: [500, 300], slipper: [220, 140], hammer: [900, 300], water: [400, 600, 300], firework: [300, 600, 900, 1200], heart: [880, 1175], kiss: [700, 1000], ghost: [200, 150, 100], banana: [500, 250], cake: [260, 200], rose: [660, 990] }[itemId.slice(2)];
      if (snd && A.Sfx) A.Sfx.tone(snd, .09, itemId === 't_hammer' || itemId === 't_slipper' ? 'square' : 'triangle', .07);
      setTimeout(() => wrap.classList.add('out'), 1500);
      setTimeout(() => wrap.remove(), 2100);
    },
    stickerHtml(id) {
      const it = BY_ID[id]; if (!it) return '';
      return `<span class="stk"><span class="e">${it.e}</span><b>${A.esc(it.name)}</b></span>`;
    },
    // sticker bay lên từ ảnh đại diện của người gửi
    stickerPop(id, fromPid) {
      const it = BY_ID[id]; if (!it) return;
      const el = this.avatarEl(fromPid); const p = this.center(el);
      const d = document.createElement('div'); d.className = 'fx-sticker'; d.innerHTML = this.stickerHtml(id);
      d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
      this.layer().appendChild(d);
      A.Sfx && A.Sfx.tone([523, 784], .07, 'triangle', .05);
      setTimeout(() => d.remove(), 2600);
    },
  };

  /* ---------- bảng chọn nhanh (ném / sticker) ---------- */
  const Pop = {
    el: null,
    close() { if (this.el) { this.el.remove(); this.el = null; document.removeEventListener('pointerdown', this.onDoc, true); } },
    open(anchor, title, items, onPick, emptyText, extra) {
      this.close();
      const d = document.createElement('div'); d.className = 'fx-pop';
      d.innerHTML = `<div class="fx-pop-head"><b>${A.esc(title)}</b><button class="close" data-x>✕</button></div>
        ${extra ? `<button class="btn btn-ghost sm wide fx-pop-extra" data-extra>${A.esc(extra.label)}</button>` : ''}
        <div class="fx-pop-grid">${items.map(i => `<button data-id="${i.id}" title="${A.esc(i.name)}"><span>${i.e}</span><small>${A.esc(i.name)}</small></button>`).join('')}</div>
        <button class="btn btn-ghost sm wide" data-shop>🛒 Mua thêm ở cửa hàng</button>`;
      document.body.appendChild(d); this.el = d;
      const r = anchor.getBoundingClientRect(), w = Math.min(300, innerWidth - 16);
      d.style.width = w + 'px';
      let x = r.left + r.width / 2 - w / 2; x = Math.max(8, Math.min(innerWidth - w - 8, x));
      const h = d.offsetHeight; let y = r.bottom + 8; if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 8);
      d.style.left = x + 'px'; d.style.top = y + 'px';
      d.querySelector('[data-x]').onclick = () => this.close();
      d.querySelector('[data-shop]').onclick = () => { this.close(); Shop.open(items[0] ? items[0].kind : 'throw'); };
      d.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { this.close(); onPick(b.dataset.id); });
      if (extra) d.querySelector('[data-extra]').onclick = () => { this.close(); extra.onClick(); };
      if (!items.length) d.querySelector('.fx-pop-grid').innerHTML = `<p class="muted small center">${emptyText || 'Chưa có món nào'}</p>`;
      this.onDoc = e => { if (this.el && !this.el.contains(e.target)) this.close(); };
      setTimeout(() => document.addEventListener('pointerdown', this.onDoc, true), 0);
    },
  };

  /* ---------- cửa hàng ---------- */
  const Shop = {
    CATALOG, BY_ID, Wallet, FX, Pop, frameClass, EARN_PER_CORRECT,
    tab: 'throw', lastThrow: 0,
    init(api) {
      A = api;
      document.querySelectorAll('#shopTabs button').forEach(b => b.onclick = () => { this.tab = b.dataset.tab; this.render(); });
    },
    open(tab) {
      if (tab) this.tab = tab;
      A.openModal('#dlgShop'); this.render();
      if (A.Auth.user && !Wallet.loaded) Wallet.load().then(() => this.render());
    },
    render() {
      document.querySelectorAll('#shopTabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === this.tab));
      document.getElementById('shopSheep').textContent = Wallet.sheep.toLocaleString('vi-VN');
      const u = A.Auth.user;
      document.getElementById('shopMe').innerHTML = `<span class="av big ${frameClass(Wallet.frame)}">${(A.avIn || A.esc)(u ? A.avatarOf(u) : '🙂')}</span>`;
      const list = CATALOG.filter(i => i.kind === this.tab);
      const hint = { throw: 'Trong phòng chơi online, bấm vào ảnh đại diện của bạn bè để ném. Mua 1 lần, ném thoải mái.',
        sticker: 'Bấm nút 😀 cạnh ô chat trong phòng để gửi sticker. Sticker bay lên từ ảnh đại diện của bạn.',
        frame: 'Khung hiện quanh ảnh đại diện của bạn trong phòng chơi, bảng xếp hạng và hồ sơ.' }[this.tab];
      document.getElementById('shopHint').textContent = hint;
      document.getElementById('shopGrid').innerHTML = list.map(i => {
        const own = Wallet.owns(i.id), on = i.kind === 'frame' && Wallet.frame === i.id;
        const look = i.kind === 'frame' ? `<span class="av ${frameClass(i.id)}">${(A.avIn || A.esc)(u ? A.avatarOf(u) : '🐱')}</span>`
          : i.kind === 'sticker' ? FX.stickerHtml(i.id) : `<span class="shop-e">${i.e}</span>`;
        const btn = i.kind === 'frame' && own ? `<button class="btn ${on ? 'btn-ghost' : 'btn-green'} sm" data-equip="${i.id}">${on ? 'Đang dùng · Gỡ' : 'Dùng'}</button>`
          : own ? `<span class="owned">✓ Đã có</span>`
          : `<button class="btn btn-accent sm" data-buy="${i.id}" ${Wallet.sheep < i.price ? 'data-poor' : ''}>${i.price} 🐑</button>`;
        return `<div class="shop-item ${own ? 'own' : ''} ${on ? 'on' : ''}">
          <div class="look" ${i.kind !== 'frame' ? `data-try="${i.id}"` : ''}>${look}</div>
          <b>${A.esc(i.name)}</b>${i.desc ? `<small>${A.esc(i.desc)}</small>` : ''}
          ${i.kind === 'throw' ? `<button class="link" data-try="${i.id}">Xem thử</button>` : ''}
          ${btn}</div>`;
      }).join('');
      const grid = document.getElementById('shopGrid');
      grid.querySelectorAll('[data-buy]').forEach(b => b.onclick = async () => {
        const it = BY_ID[b.dataset.buy];
        if (Wallet.sheep < it.price) {   // báo ngay tại món đồ (thông báo nổi bị hộp cửa hàng che mất)
          const card = b.closest('.shop-item'); let note = card.querySelector('.poor-note');
          if (!note) { note = document.createElement('small'); note.className = 'poor-note'; card.appendChild(note); }
          note.textContent = `Không đủ cừu · thiếu ${it.price - Wallet.sheep} 🐑`;
          b.textContent = 'Không đủ 🐑'; b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
          A.Sfx && A.Sfx.bad && A.Sfx.bad();
          clearTimeout(b._t); b._t = setTimeout(() => { b.textContent = `${it.price} 🐑`; b.classList.remove('shake'); note.remove(); }, 2600);
          return;
        }
        if (!confirm(`Mua "${it.name}" với giá ${it.price} 🐑?`)) return;
        b.disabled = true;
        if (await Wallet.buy(it.id)) { A.Sfx && A.Sfx.tone([523, 659, 784, 1046], .1, 'triangle', .07); A.toast(`Đã mua ${it.e} ${it.name}!`); if (it.kind === 'frame') await Wallet.equip(it.id); }
        this.render();
      });
      grid.querySelectorAll('[data-equip]').forEach(b => b.onclick = async () => { const id = b.dataset.equip; await Wallet.equip(Wallet.frame === id ? '' : id); this.render(); });
      grid.querySelectorAll('[data-try]').forEach(b => b.onclick = () => this.preview(b.dataset.try));
    },
    preview(id) {
      const it = BY_ID[id]; if (!it) return;
      const st = document.getElementById('shopStage');
      if (it.kind === 'sticker') { FX.stickerPop(id, '__shopme'); return; }
      FX.throwItem(id, '__shopfrom', '__shopme', st.closest('dialog'));
    },
    // ném vào người chơi khác (gọi từ app khi bấm ảnh đại diện)
    throwMenu(anchor, toName, onPick, extra) {
      const owned = CATALOG.filter(i => i.kind === 'throw' && Wallet.owns(i.id));
      Pop.open(anchor, `Ném gì vào ${toName}?`, owned, id => {
        const now = Date.now();
        if (now - this.lastThrow < 1500) return A.toast('Từ từ thôi ní, ném chậm lại xíu 😆');
        this.lastThrow = now; onPick(id);
      }, null, extra);
    },
    stickerMenu(anchor, onPick) {
      const owned = CATALOG.filter(i => i.kind === 'sticker' && Wallet.owns(i.id));
      Pop.open(anchor, 'Gửi sticker', owned, id => {
        const now = Date.now();
        if (now - this.lastThrow < 1200) return A.toast('Gửi chậm lại xíu nha 😆');
        this.lastThrow = now; onPick(id);
      });
    },
  };
  window.Shop = Shop;
})();

;
/* ===== app.js ===== */
/* Tieu Cuu — giao diện, tài khoản, chơi đơn, ghép trận, phòng online, chat */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const E = window.Engine;
  const GAMES = window.GAMES;
  const ONLINE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  const MAXP = CFG.maxPlayersPerRoom || 4;
  // 18 thú chibi miễn phí (img/animals.webp, 18 ô). Giá trị lưu "a:1".."a:18"; emoji cũ tự đổi sang thú tương ứng
  const ANIMAL_EMO = ['🐭', '🐮', '🐯', '🐱', '🐲', '🐍', '🐴', '🐐', '🐵', '🐔', '🐶', '🐷', '🐰', '🐼', '🐧', '🐻', '🐸', '🦊'];
  const AVATARS = ANIMAL_EMO.map((_, i) => 'a:' + (i + 1));
  const LEGACY_AV = { '🐹': 1, '🐨': 16, '🦄': 7 };

  /* ================= Tiện ích ================= */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* bỏ qua */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* bỏ qua */ } },
  };
  let toastTimer;
  function toast(msg, ms = 2600) {
    const t = $('#toast');
    // đang mở hộp thoại (hồ sơ, cửa hàng…) thì đưa thông báo vào trong hộp để không bị lớp nền che, và hiện ở phía trên
    const dlg = [...document.querySelectorAll('dialog[open]')].pop();
    const host = dlg || document.body;
    if (t.parentNode !== host) host.appendChild(t);
    t.classList.toggle('in-modal', !!dlg);
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const avatarOf = p => (p && p.avatar) || '🐱';
  // ảnh đại diện chibi: giá trị dạng "c:1".."c:8", nằm chung tấm img/chibi.webp (8 ô). Chỉ tài khoản đã đăng nhập (Google/email) mới dùng được
  const CHIBI_N = 9;
  const isChibi = a => /^c:[1-9]$/.test(a || '');
  // ảnh VIP "v:1" (ô thứ 9 của chibi.webp): chỉ 1 tài khoản Google được dùng. Web chỉ lưu mã băm SHA-256 của email, máy chủ kiểm tra lại
  const VIP_HASH = '64db992b3e16c7fc36a79757d8bd121d9a726812cbed81ba5c73622170748449';
  const isVip = a => a === 'v:1';
  const animalNo = a => { const m = /^a:(\d{1,2})$/.exec(a || ''); if (m && +m[1] >= 1 && +m[1] <= 18) return +m[1]; const i = ANIMAL_EMO.indexOf(a); return i >= 0 ? i + 1 : (LEGACY_AV[a] || 0); };
  const normAv = a => { const k = animalNo(a); return k ? 'a:' + k : (a || 'a:4'); };
  const avIn = a => {
    // chibi.webp có 10 ô: c:1..c:8 (ô 0-7), VIP (ô 8), c:9 (ô 9)
    if (isChibi(a)) { const n = +a.slice(2), cell = n <= 8 ? n - 1 : 9; return `<i class="chibi" style="background-position:${cell * 100 / 9}% 0"></i>`; }
    if (isVip(a)) return `<i class="chibi" style="background-position:${800 / 9}% 0"></i>`;
    const k = animalNo(a || '🐱');
    return k ? `<i class="chibi ani" style="background-position:${(k - 1) * 100 / 17}% 0"></i>` : esc(a);
  };
  const avEmoji = a => isChibi(a) || isVip(a) ? '😎' : (animalNo(a) ? ANIMAL_EMO[animalNo(a) - 1] : (a || '🐱'));   // chỗ chỉ hiện được emoji (sân bóng 3D...)
  async function sha256hex(t) {
    try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch (e) { return ''; }
  }
  const IMG = '';     // thư mục hình (bản đưa lên GitHub để chung thư mục gốc)
  const XQ_IMG = { 1: 'K', 2: 'A', 3: 'E', 4: 'H', 5: 'R', 6: 'C', 7: 'P', 8: 'X' };
  // quân cờ tướng nằm chung 1 tấm xq.webp: 8 cột (K A E R H C P X) x 2 hàng (đỏ, đen)
  const xqBg = (t, side) => `background-image:url(${IMG}xq.webp);background-size:800% 200%;background-position:${'KAERHCPX'.indexOf(XQ_IMG[t]) * 100 / 7}% ${side > 0 ? 0 : 100}%`;
  // 7 sticker "Hội Tieu Cuu" chung tấm home.webp, mỗi ô vuông
  const stkStyle = i => `background-position:${(i - 1) * 100 / 6}% 0`;
  const frameCls = f => (window.Shop ? Shop.frameClass(f) : '');
  // ảnh đại diện có khung + data-pid (để bấm vào ném đồ)
  function avH(p, cls = '') {
    const me = p && Auth.user && p.id === Auth.user.id;
    return `<span class="av ${cls} ${frameCls(p && p.frame)} ${me ? 'me-av' : ''}"${p && p.id ? ` data-pid="${esc(p.id)}"` : ''}>${avIn(avatarOf(p))}</span>`;
  }
  const earn = (anchor) => { if (window.Shop) Shop.Wallet.earn(Shop.EARN_PER_CORRECT, anchor); };
  const fmtTime = ts => new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }
  function openModal(id) { const d = $(id); if (!d.open) d.showModal(); }
  function closeModal(id) { const d = $(id); if (d.open) d.close(); }

  /* ================= Cài đặt ================= */
  const Settings = {
    v: { theme: 'light', sound: true, volume: 70, speak: false, ...store.get('hp_settings', {}) },
    save() { store.set('hp_settings', this.v); this.apply(); },
    apply() {
      document.body.classList.toggle('dark', this.v.theme === 'dark');
      $$('#themeTabs button').forEach(b => b.classList.toggle('active', b.dataset.theme === this.v.theme));
      $('#setSound').checked = this.v.sound; $('#setVolume').value = this.v.volume; $('#setSpeak').checked = this.v.speak; $('#setFun').checked = this.v.fun !== false;
      $('#btnMute').innerHTML = this.v.sound
        ? '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    },
  };

  /* ================= Âm thanh (tự tạo, không cần file) ================= */
  const Sfx = {
    ctx: null,
    tone(freqs, dur = .12, type = 'sine', gap = .09) {
      if (!Settings.v.sound) return;
      try {
        this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
        const vol = Settings.v.volume / 100 * .25;
        freqs.forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          const t = this.ctx.currentTime + i * gap;
          o.type = type; o.frequency.value = f;
          g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
          o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + .02);
        });
      } catch { /* bỏ qua */ }
    },
    ok() { this.tone([660, 880], .14, 'triangle'); },
    bad() { this.tone([220, 180], .16, 'square', .08); },
    tick() { this.tone([1000], .05, 'sine'); },
    turn() { this.tone([520, 700], .1, 'triangle', .07); },
    win() { this.tone([523, 659, 784, 1046], .18, 'triangle', .11); },
    lose() { this.tone([392, 330, 262], .22, 'sawtooth', .14); },
  };
  function speak(text, lang) {
    try {
      if (!('speechSynthesis' in window)) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === 'en' ? 'en-US' : 'vi-VN'; u.rate = .9;
      speechSynthesis.speak(u);
    } catch { /* bỏ qua */ }
  }

  /* ================= Lời thoại vui (ní / fen) ================= */
  // Thêm/bớt câu thoải mái. {n} = "ní" hoặc "fen" (ngẫu nhiên), {N} = viết hoa chữ đầu.
  const FUN = {
    // nối từ: từ sai / không có nghĩa
    wrong: ['Hong phải {n} ơi 😝', 'Đừng lụi nữa {n} 🙈', '{N} ơi là {n} 🤦', 'Bịa từ hả {n}? 😏', 'Từ này lạ hoắc nha {n} 👀',
      'Ủa alo {n}? 📞', 'Sai sai sao á {n} 🤔', 'Trật lất rồi {n} ơi 🙈', 'Thua đi {n} ơi 😜', 'Tra từ điển lại đi {n} 📖',
      'Từ này ai dạy {n} vậy? 🤨', 'Chế từ mới hả {n}? 🧪', 'Hơi sai á nha {n} 😅', 'U là trời {n} ơi 😩', 'Chời ơi {n} 🤦',
      'Ủa em? 🙃', 'Sai một li đi một dặm đó {n} 🛣️', 'Tấu hài hả {n}? 🤡', 'Cứu {n} với 🆘', 'Bình tĩnh nghĩ lại đi {n} 🧘',
      'Lụi trúng thì hay, lụi trật thì quê nha {n} 😆', 'Từ điển nói "không quen" nha {n} 📕', 'Ơ kìa {n} 😳',
      'Gõ lộn hả {n}? ⌨️', 'Sai rồi mà còn tự tin dữ vậy {n} 😂', 'Hông có từ này đâu {n} ơi 🙅'],
    // nối từ: dùng lại từ cũ
    used: ['Từ này xài rồi {n} ơi 🙄', 'Nhai lại hả {n}? 😜', 'Cũ rồi {n} ơi, kiếm từ mới đi 🙄', 'Hàng second-hand rồi {n} 🛍️',
      'Copy paste hả {n}? 📋', 'Từ này có người xí rồi {n} 🙅', 'Đồ cũ không nhận nha {n} 🚫', 'Nghe quen quen nha {n} 🤨'],
    // nối từ: sai chữ / tiếng đầu
    start: ['Nối sai đầu rồi {n} ơi 😵', 'Nhìn kỹ chữ đầu nha {n} 👀', 'Lạc đề rồi {n} ơi 😵‍💫', 'Đầu đuôi không khớp nha {n} 🧩',
      'Nối lộn toa rồi {n} 🚂', 'Đọc kỹ đề đi {n} ơi 📌', 'Ủa nối vô đâu vậy {n}? 🧭'],
    // đúng (cả nối từ và đố vui)
    ok: ['Ngon lành {n} ơi 😎', 'Khét lẹt 🔥', 'Đỉnh nóc kịch trần {n} ơi 🚀', 'Quá dữ {n} 💪', 'Chuẩn không cần chỉnh ✨',
      'Gắt quá {n} ơi 🔥', '{N} khôn quá nha 🧠', 'Đúng rồi {n} ơi 👏', 'Xịn xò quá {n} 💎', 'Chuẩn bài luôn {n} 📚',
      'Mười điểm {n} ơi 💯', 'Ao trình rồi {n} 😤', 'Nét căng {n} 📸', 'Quá đã {n} ơi 🤩', 'Bậc thầy đây rồi 🎓',
      'Óc ách gì đâu, thông minh dữ {n} 🧠', 'Ngầu quá {n} 😎', 'Vậy mới là {n} chứ 👍', 'Tuyệt cú mèo {n} 🐱',
      'Không thể cản nổi {n} 🚄', 'Nhanh như chớp {n} ⚡', 'Gáy được rồi đó {n} 🐓', 'Ét o ét, {n} giỏi quá 🆘😂'],
    // đố vui: chọn sai
    goal: ['Vào! Sút như Messi luôn {n} ơi ⚽', 'Lưới rung rồi {n} 🔥', 'Thủ môn bay nhầm hướng, ngon {n} 😎', 'Siêu phẩm góc chết {n} ơi 🚀',
      'Bàn thắng đẹp nhất mùa nha {n} 🏆', 'Sút căng quá {n} 💥', 'Đúng là chân sút số 1 {n} ơi 🥇', 'Thủ môn đứng hình luôn {n} 🧊',
      'Ăn mừng đi {n} 🕺', 'Cú sút xé lưới {n} ơi ⚽🔥', 'Bóng vào chậm mà chắc {n} 😏', 'Gọi {n} là vua phá lưới 👑'],
    saved: ['Thủ môn bắt gọn, {n} gà quá 🐔🧤', 'Sút vô tay thủ môn luôn {n} ơi 🧤', 'Đừng lụi nữa {n}, thủ môn đọc vị rồi 🙈',
      'Sai rồi {n} ơi, bóng nằm gọn trong găng 🧤', 'Sút như chuyền về cho thủ môn vậy {n} 😭', 'Thủ môn cười vào mặt {n} kìa 😂',
      'Hong phải {n} ơi, cản phá dễ dàng 🧤', 'Thôi xong {n}, thủ môn lên đồ rồi 🛡️', '{N} ơi là {n}, sút gì kỳ vậy 🫠'],
    quizWrong: ['Sai rồi {n} ơi 😭', '{N} gà quá 🐔', 'Trật lất rồi {n} 🙈', 'Hụt rồi {n} ơi 😅', 'Thôi xong {n} ơi 🫠',
      '{N} ơi là {n} 🤦', 'Đừng lụi nữa {n} 🙈', 'Tạch rồi {n} ơi 💀', 'Toang rồi {n} ơi 💥', 'Hết cứu {n} ơi 🚑',
      'Lụi trật rồi {n} 🎯', 'Non và xanh lắm {n} ơi 🌱', 'Học lại bài nha {n} 📚', 'Sai nhẹ thôi mà {n} 😅',
      'Trầm cảm luôn {n} ơi 😶‍🌫️', 'Ủa sao chọn vậy {n}? 🤨', 'Câu này dễ mà {n} 😩', 'Gần đúng… nhưng sai {n} ơi 😬',
      'Chấp nhận sự thật đi {n} 🫥', 'Đen thôi đỏ quên đi {n} 🎲'],
    // hết giờ
    timeout: ['Ngủ gật hả {n}? 😴', 'Chậm quá {n} ơi 🐢', 'Hết giờ rồi {n} 🫠', 'Đứng hình luôn hả {n}? 🧊', 'Treo máy hả {n}? 💤',
      'Mải nghĩ gì vậy {n}? 💭', 'Lag hả {n}? 📶', 'Thời gian không chờ ai đâu {n} ⏰', 'Rùa bò còn nhanh hơn {n} 🐢',
      'Đi pha mì hả {n}? 🍜'],
    // thua / dừng
    lose: ['Thua đi {n} ơi 🏳️', 'Hết giờ rồi {n} 🫠', 'Bí rồi hả {n}? 😜', 'Thôi xong {n} ơi 🫠', 'Gà quá {n} ơi 🐔',
      'Toang thật rồi {n} 💥', 'Về luyện thêm nha {n} 🥋', 'Thua keo này ta bày keo khác {n} 💪', 'Thất bại là mẹ thành công {n} ơi 🌱',
      'Không sao, làm ván nữa đi {n} 🔁', 'Hôm nay chưa phải ngày của {n} 🌧️', 'Thua nhưng không nhục nha {n} 😤'],
    // thắng / kỷ lục
    win: ['Quá đỉnh {n} ơi 🏆', 'Thắng đẹp quá {n} 🏆', '{N} là nhất luôn 👑', 'Khét lẹt {n} ơi 🔥', 'Vô địch thiên hạ luôn {n} 🥇',
      'Đỉnh nóc kịch trần bay phấp phới {n} 🚀', 'Ai cản nổi {n} đây 😤', 'Flex đi {n} ơi 💪', 'Gáy to lên {n} 🐓',
      'Huyền thoại gọi tên {n} 🌟', 'Trùm cuối là đây {n} 👑'],
    // máy bí từ (chơi đơn nối từ)
    botStuck: ['Máy bí từ rồi {n} ơi 🤖💦', 'Máy chịu thua {n} luôn 🤖🏳️', '{N} làm máy đứng hình rồi 🤖🧊', 'Máy khóc thét luôn {n} 🤖😭',
      'Máy xin hàng rồi {n} 🤖🙏', 'Máy bị {n} hack não 🤖🌀'],
    // gợi ý
    hint: ['Gợi ý nè {n}', 'Nhắc nhẹ nè {n}', 'Bí hả {n}? Đây nè', 'Nói nhỏ nè {n} 🤫', 'Tặng {n} nè 🎁', 'Bật mí nè {n} 🔍'],
    noHint: ['Hết gợi ý rồi {n} ơi, tự lực cánh sinh nha 💪', 'Hết quyền trợ giúp rồi {n} 🙅', 'Gợi ý cạn rồi {n}, chiến đi 🔥'],
    // online
    out: ['{who} bị loại rồi {n} ơi 🫠', '{who} out rồi {n} 👋', 'Tạm biệt {who} nha {n} 👋', '{who} bay màu rồi {n} 💨',
      '{who} lên thuyền ra đảo rồi {n} 🏝️', 'Một chiến binh đã ngã: {who} 🪦'],
    waiting: ['Chọn rồi, chờ mấy {n} khác nha ⏳', 'Đã chốt! Chờ mọi người xíu {n} ⏳', 'Chốt đơn! Ngồi chờ nha {n} 🍿', 'Đã khóa đáp án nha {n} 🔒'],
    myTurn: ['Tới lượt {n} rồi đó 👉', 'Tới công chuyện rồi {n} ơi 🔥', 'Lên đi {n} 💪', 'Sân khấu là của {n} 🎤', 'Show đi {n} ơi ✨'],
    otherTurn: ['{who} đang nghĩ… 🤔', 'Chờ {who} nha {n} ⏳', '{who} đang vắt óc 🧠', 'Coi {who} xử lý sao nè 👀'],
    matchFound: ['Có kèo rồi {n} ơi ⚔️', 'Tìm được đối thủ rồi {n} 🔥', 'Vào trận thôi {n} 🎮', 'Đối thủ tới rồi {n}, chiến! ⚔️'],
    searching: ['Đang lùng đối thủ cho {n}', 'Đang kiếm kèo cho {n}', 'Đang gọi đồng bọn cho {n}', 'Chờ xíu nha {n}, đang tìm người'],
    gwFlip: ['Lật úp mấy thẻ sai đi {n} 🃏', 'Loại bớt người đi {n} ơi ✂️', 'Thám tử {n} vào việc 🕵️', 'Gần ra rồi đó {n} 🔍', 'Lật lẹ lẹ nha {n} 👀', 'Suy luận đỉnh đó {n} 🧠', 'Ai không khớp thì cho nghỉ nha {n} 👋'],
    tpBuy: ['Chốt đơn! Đã mua', 'Đất này của ní rồi:', 'Xuống tiền mua luôn', 'Đầu tư đỉnh, đã mua'],
    tpJail: ['Vào tù bóc lịch nha {n} 🚔', 'Đi tù rồi {n} ơi 😭', 'Bị còng tay rồi {n} 👮'],
    tpRich: ['Giàu nứt đố đổ vách luôn {n} 💰', 'Đại gia đây rồi {n} 😎'],
    ldSix: ['Đổ thêm phát nữa {n} 🎲', 'Đỏ quá {n} ơi 🔥', 'Tay thơm ghê {n}, được đổ tiếp 🍀', 'Xuất quân thôi {n} 🐴', 'Hên dữ {n}, đổ tiếp đi 🍀'],
    ldKick: ['Đá văng ngựa nó về chuồng luôn {n} 🐴💨', 'Một cước bay màu {n} ơi 🦵', 'Về chuồng đi bạn ơi, {n} đá đẹp quá 😎', 'Đá như Messi luôn {n} ⚽'],
    ldKickFx: ['Về chuồng đi cưng 🦶💨', 'Bay màu luôn {n} ơi 💨', 'Đá phát lên trời 🚀', 'Bye bye ngựa nhỏ 👋', 'Ối dồi ôi, về nhà làm lại 🏠',
      'Một cước tiễn vong 😵', 'Đứng sai chỗ rồi {n} ơi 🤭', 'Cú sút như Ronaldo ⚽', 'Bị hất cẳng rồi 🫣', 'Thôi về chuồng ăn cỏ đi 🌾',
      'Đã ai cho đứng đây chưa? 😤', 'Tạm biệt, hẹn gặp lại ở vạch xuất phát 🏁'],
    ldKicked: ['Bị đá về chuồng rồi {n} ơi 😭', 'Ngựa bay màu rồi {n} 🫠', 'Đau quá {n} ơi, làm lại từ đầu 🥲', 'Bị tiễn về chuồng, thù này phải trả {n} 😤'],
    ldHome: ['Về đích một con rồi {n} 🏁', 'Ngựa về chuồng đích, ngon {n} 🐴✨', 'Một con an toàn rồi {n} 😌'],
    ldDouble: ['Ra đôi rồi {n}, đổ thêm phát nữa 🎲🎲', 'Đôi đẹp quá {n} ơi 🔥', 'Tay vàng đổ đôi luôn {n} 🍀'],
    ldNoMove: ['đi không nổi rồi {n} 🥲', 'kẹt cứng luôn {n} 🧱', 'xui quá {n}, chờ lượt sau 😮‍💨'],
    begin: ['Vào trận nha {n} 🔥', 'Chiến thôi {n} ơi ⚔️', 'Bắt đầu nè {n}, tập trung 🎯', 'Lên đồ chuẩn bị {n} 🛡️'],
    perfect: ['Không sai câu nào luôn {n} ơi 💯', 'Thiên tài là đây {n} 🧠👑', '{N} học hết bách khoa toàn thư hả 📚💯'],
    xqCheck: ['Chiếu tướng nè {n}! ⚔️', 'Chiếu! Tướng chạy đi đâu {n} 😏', 'Chiếu cái nhẹ nha {n} 🎯', 'Tướng ơi ra đỡ đòn nè {n} 💥'],
    xqChecked: ['Bị chiếu rồi {n} ơi 😱', 'Cứu tướng lẹ {n}! 🆘', 'Tướng đang gặp nguy {n} ơi 🚨', 'Bị chiếu rồi, bình tĩnh nha {n} 🧘'],
    xqLost: ['Mất quân rồi {n} ơi 😭', 'Bị ăn rồi {n} 🥲', 'Toang một quân rồi {n} 💥', 'Ui, sơ hở rồi {n} 😬'],
    xqThink: ['Máy đang tính kế… 🤖', 'Máy đang vắt óc nha {n} 🧠', 'Chờ máy suy nghĩ xíu {n} ⏳', 'Máy đang soi bàn cờ 🔍'],
    xqStuck: ['Quân này bị kẹt rồi {n} 🧱', 'Con này chưa đi được đâu {n} 🙅', 'Kẹt cứng luôn {n} ơi 🔒'],
    good: ['Cũng được đó {n} 😎', 'Ổn áp nha {n} 👍', 'Khá lắm {n} ơi 👏', 'Ngon nghẻ đó {n} 😋'],
  };
  const Fun = {
    on() { return Settings.v.fun !== false; },
    say(key, vars = {}) {
      const n = Math.random() < .5 ? 'ní' : 'fen';
      const t = FUN[key][Math.floor(Math.random() * FUN[key].length)];
      return t.replace(/\{N\}/g, n[0].toUpperCase() + n.slice(1)).replace(/\{n\}/g, n).replace(/\{who\}/g, vars.who || '');
    },
    // báo lỗi nối từ: câu vui + lý do thật (để người chơi biết sai chỗ nào)
    err(reason) {
      if (!this.on()) return reason;
      const key = /đã được dùng|đã dùng/.test(reason) ? 'used' : /bắt đầu bằng/.test(reason) ? 'start' : 'wrong';
      return `${this.say(key)} · ${reason}`;
    },
    ok(word) { return this.on() ? `${this.say('ok')} · ✓ ${word}` : '✓ ' + word; },
    pick(key, plain) { return this.on() ? this.say(key) : plain; },
  };

  /* ================= Từ điển ================= */
  const dictCache = {};
  function loadDict(lang) {
    if (!dictCache[lang]) {
      dictCache[lang] = (async () => {
        const text = f => fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.text(); });
        const lines = t => t.split('\n').filter(Boolean);
        if (lang === 'en') {
          const [all, bot, extra] = await Promise.all([fetch('en.json').then(r => r.json()), text('en-bot.txt'), text('en-extra.txt').catch(() => '')]);
          return new E.Dictionary('en', all, lines(bot), lines(extra));
        }
        const [all, bot] = await Promise.all([text('vi.txt'), text('vi-bot.txt')]);
        return new E.Dictionary('vi', lines(all), lines(bot));
      })().catch(err => { delete dictCache[lang]; throw err; });
    }
    return dictCache[lang];
  }

  /* ================= Tài khoản & thống kê ================= */
  const EMPTY_STATS = { games: 0, wins: 0, words: 0, best_chain_vi: 0, best_chain_en: 0 };
  const Auth = {
    sb: null, user: null,
    async init() {
      if (!ONLINE) { this.user = store.get('hp_local_user', null); return; }
      await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2');
      this.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);
      const { data } = await this.sb.auth.getSession();
      await this.setFromSession(data.session);
      this.sb.auth.onAuthStateChange((ev, session) => {
        setTimeout(async () => {
          const had = !!this.user;
          await this.setFromSession(session); refreshUserUI();
          if (!had && this.user) afterLogin();
        }, 0);
      });
    },
    async setFromSession(session) {
      const u = session && session.user;
      if (!u) { this.user = null; return; }
      const md = u.user_metadata || {};
      let name = md.display_name || md.full_name || '', avatar = md.avatar || '';
      const { data: prof } = await this.sb.from('profiles').select('display_name,avatar').eq('id', u.id).maybeSingle();
      if (prof) { name = prof.display_name || name; avatar = prof.avatar || avatar; }
      const providers = (u.app_metadata && u.app_metadata.providers) || (u.identities || []).map(x => x.provider);
      const vip = !u.is_anonymous && providers.includes('google') && !!u.email && (await sha256hex(u.email.trim().toLowerCase())) === VIP_HASH;
      if (u.is_anonymous && isChibi(avatar)) avatar = 'a:4';   // khách không được dùng ảnh chibi
      if (isVip(avatar) && !vip) avatar = 'a:4';               // ảnh VIP chỉ của đúng 1 tài khoản
      this.user = { id: u.id, name: name || 'Người chơi', avatar: avatar || 'a:4', isGuest: !!u.is_anonymous, email: u.email || '', vip };
    },
    async guest(name, avatar) {
      name = (name || '').trim().slice(0, 20) || 'Khách ' + Math.floor(Math.random() * 900 + 100);
      if (!ONLINE) {
        this.user = { id: 'local-' + Math.random().toString(36).slice(2, 10), name, avatar, isGuest: true };
        store.set('hp_local_user', this.user); return;
      }
      const { data, error } = await this.sb.auth.signInAnonymously({ options: { data: { display_name: name, avatar } } });
      if (error) throw error;
      await this.setFromSession(data.session);
    },
    async signIn(email, password) {
      const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await this.setFromSession(data.session);
    },
    async signUp(email, password, name, avatar) {
      const { data, error } = await this.sb.auth.signUp({ email, password,
        options: { data: { display_name: name || email.split('@')[0], avatar }, emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      if (!data.session) return 'confirm';
      await this.setFromSession(data.session); return 'ok';
    },
    async google() {
      const { error } = await this.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
      if (error) throw error;
    },
    async linkEmail(email) {
      const { error } = await this.sb.auth.updateUser({ email }, { emailRedirectTo: location.origin + location.pathname });
      if (error) throw error;
    },
    async linkGoogle() {
      const { error } = await this.sb.auth.linkIdentity({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
      if (error) throw error;
    },
    async setPassword(password) { const { error } = await this.sb.auth.updateUser({ password }); if (error) throw error; },
    async updateProfile({ name, avatar }) {
      const patch = {};
      if (name != null) { name = name.trim().slice(0, 20); if (!name) return; patch.display_name = name; }
      if (avatar != null) patch.avatar = avatar;
      if (ONLINE) {
        const { error } = await this.sb.from('profiles').update(patch).eq('id', this.user.id);
        if (error) throw error;
      }
      if (patch.display_name) this.user.name = patch.display_name;
      if (patch.avatar) this.user.avatar = patch.avatar;
      if (!ONLINE) store.set('hp_local_user', this.user);
      Net.retrack();
    },
    async signOut() {
      if (ONLINE) await this.sb.auth.signOut();
      store.del('hp_local_user'); store.del('hp_local_stats');
      this.user = null;
    },
  };

  const Stats = {
    async get() {
      if (!ONLINE) return { ...EMPTY_STATS, ...store.get('hp_local_stats', {}) };
      const { data } = await Auth.sb.from('profiles').select('games,wins,words,best_chain_vi,best_chain_en,best_quiz').eq('id', Auth.user.id).maybeSingle();
      return { ...EMPTY_STATS, ...(data || {}) };
    },
    best(lang) {
      // Đố vui đổi từ "điểm" sang "bàn thắng" (tối đa 25): xoá kỷ lục kiểu cũ
      if (lang === 'quiz' && store.get('hp_best_quiz', 0) > 100) store.set('hp_best_quiz', 0);
      return store.get('hp_best_' + lang, 0);
    },
    async record({ won, words, lang, chain, online }) {
      if (!online) store.set('hp_best_' + lang, Math.max(this.best(lang), chain));
      try {
        if (!ONLINE) {
          const s = { ...EMPTY_STATS, ...store.get('hp_local_stats', {}) };
          if (online) { s.games++; if (won) s.wins++; }
          s.words += words; const k = lang === 'quiz' ? 'best_quiz' : 'best_chain_' + lang; s[k] = Math.max(s[k] || 0, chain);
          store.set('hp_local_stats', s); return;
        }
        await Auth.sb.rpc('record_game', { p_won: !!won, p_words: words, p_lang: lang, p_chain: chain, p_online: !!online });
      } catch (e) { console.warn('Không lưu được thống kê', e); }
    },
  };

  /* ================= Khung ứng dụng ================= */
  const App = {
    game: GAMES.find(g => g.id === store.get('hp_game', 'noi-tu-vi') && g.ready) || GAMES[0],
    mode: 'solo',
    busy: null,        // 'queue' | 'room' khi đang ở trong hoạt động online
    get lang() { return this.game.lang; },
    get kind() { return this.game.kind; },
  };

  function gameCard(g, current) {
    return `<button class="game-card ${current ? 'current' : ''} ${g.ready ? '' : 'soon'}" data-game="${g.id}">
      <span class="gicon">${g.icon}</span><b>${esc(g.short)}</b><small>${esc(g.tag)}</small></button>`;
  }
  // rải sticker quanh khung game: mỗi lần vào web xáo thứ tự để mỗi chỗ một hình khác nhau
  // sticker "Hội Tieu Cuu" ló lên ở góc dưới khi tới lượt máy / đối thủ (tối đa 1 lần mỗi 14 giây cho đỡ phiền)
  const Peek = {
    last: 0, t: null,
    show(text) {
      const now = Date.now(); if (now - this.last < 14000 || document.hidden) return;
      const el = $('#peek'); if (!el) return;
      this.last = now;
      $('#peekStk').style.cssText = stkStyle(1 + Math.floor(Math.random() * 7));
      $('#peekBub').textContent = text || 'Chờ xíu nha…';
      el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
      clearTimeout(this.t); this.t = setTimeout(() => el.classList.remove('on'), 2600);
    },
    hide() { clearTimeout(this.t); const el = $('#peek'); el && el.classList.remove('on'); },
  };
  // 2 sticker dán ở góc khung game trang chủ, mỗi lần vào web đổi hình ngẫu nhiên
  const decoStk = () => {
    if (decoStk.done) return; decoStk.done = true;
    const order = [1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - .5);
    $$('[data-stk]').forEach((el, k) => { el.style.cssText = stkStyle(order[k]); });
  };
  function renderGameLists() {
    decoStk();
    const html = GAMES.map(g => gameCard(g, g.id === App.game.id)).join('');
    $('#pickerGames').innerHTML = html; $('#moreGames').innerHTML = html;
    const ready = GAMES.filter(g => g.ready), soon = GAMES.filter(g => !g.ready);
    const item = g => `<button class="rail-item ${g.id === App.game.id ? 'current' : ''} ${g.ready ? '' : 'soon'}" data-game="${g.id}" title="${esc(g.name)}" ${g.id === App.game.id ? 'aria-current="true"' : ''}>
      <span class="gicon">${g.icon}</span><span class="ri-text"><b>${esc(g.short)}</b><small>${esc(g.ready ? g.tag : 'Sắp ra mắt')}</small></span></button>`;
    $('#gameRail').innerHTML = ready.map(item).join('') + (soon.length ? `<p class="rail-sub">Sắp ra mắt</p>` + soon.map(item).join('') : '');
    const cur = $('#gameRail .current'), rl = $('#gameRail'); if (cur && rl.scrollWidth > rl.clientWidth) rl.scrollLeft = cur.offsetLeft - rl.clientWidth / 2 + cur.offsetWidth / 2;
    $$('.game-card, .rail-item').forEach(b => b.onclick = () => {
      const g = GAMES.find(x => x.id === b.dataset.game);
      closeModal('#dlgGames');
      if (!g.ready) return toast(`${g.name} sắp ra mắt, bạn chờ nhé!`);
      if (App.busy === 'room' && Room.current) return Room.current.changeGame(g.id);   // đổi game ngay trong phòng
      setGame(g.id); window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function setGame(id, force = false) {
    const g = GAMES.find(x => x.id === id && x.ready); if (!g) return;
    if (App.busy && !force) return toast('Hãy rời phòng hoặc hủy tìm trận trước');
    App.game = g; store.set('hp_game', g.id); setTimeout(() => Net.retrack(), 0);
    document.body.dataset.game = g.theme;
    $('#curGameIcon').innerHTML = g.icon; $('#curGameName').textContent = g.name; $('#curGameTag').textContent = g.tag;
    renderGameLists();
    $('#modeTabs [data-mode="solo"]').textContent = g.kind === 'xq' || g.kind === 'ludo' || g.kind === 'tp' || g.kind === 'gw' || g.kind === 'caro' ? 'Chơi với máy' : 'Chơi đơn';
    $('#modeTabs').hidden = !!g.soloOnly;
    if (g.soloOnly && App.mode !== 'solo' && !App.busy) App.mode = 'solo';
    if (g.lang) loadDict(g.lang).catch(() => {});
    else if (g.kind === 'quiz') Quiz.load(loadDict).catch(() => {});
    if (!App.busy) setMode(App.mode);
  }

  function showView(name) {
    $$('#panel .view').forEach(v => { v.hidden = v.id !== 'view-' + name; });
  }

  function setMode(mode) {
    if (App.busy) return toast('Hãy rời phòng hoặc hủy tìm trận trước');
    App.mode = mode;
    $$('#modeTabs button').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    Solo.stop(); QuizSolo.stop(); XqSolo.stop(); XqPz.leave(); LdSolo.stop(); TpSolo.stop(); GwSolo.stop(); CaSolo.stop(); Sudoku.stop(); Onet.stop(); G2Solo.stop();
    if (mode === 'solo') {
      if (App.kind === 'xq') XqSolo.ready();
      else if (App.kind === 'tp') TpSolo.ready();
      else if (App.kind === 'gw') GwSolo.ready();
      else if (App.kind === 'caro') CaSolo.ready();
      else if (App.kind === 'sudoku') Sudoku.ready();
      else if (App.kind === 'g2048') G2Solo.ready();
      else if (App.kind === 'onet') Onet.ready();
      else if (App.kind === 'ludo') LdSolo.ready();
      else if (App.kind === 'quiz') { showView('quiz'); QuizSolo.ready(); }
      else { showView('play'); Solo.ready(); }
    }
    else if (mode === 'quick') {
      showView('quick');
      $('#quickOffline').hidden = ONLINE; $('#quickIdle').hidden = !ONLINE; $('#quickSearching').hidden = true;
      $('#quickOffline').innerHTML = offlineHtml();
    } else {
      showView('friends');
      $('#friendsOnline').hidden = !ONLINE; $('#friendsOffline').hidden = ONLINE;
      $('#friendsOffline').innerHTML = offlineHtml();
      Net.renderRooms();
    }
  }
  function offlineHtml() {
    return 'Chế độ này cần kết nối máy chủ.<br>Hãy điền thông tin Supabase vào <b>config.js</b> (xem README.md).';
  }
  function setBusy(b) {
    App.busy = b;
    if (!b) $('#btnGamePicker').classList.remove('no-switch');
    $$('#modeTabs button').forEach(x => { x.disabled = !!b && !x.classList.contains('active'); });
    $('#btnGamePicker').disabled = b === 'queue';   // trong phòng vẫn mở được để chủ phòng đổi game
  }

  function refreshUserUI() {
    const u = Auth.user;
    $('#myAvatar').innerHTML = u ? avIn(avatarOf(u)) : '🙂';
    $('#myAvatar').className = 'av ' + frameCls(u && u.frame);
    $('#offlinePill').hidden = ONLINE;
  }

  /* ================= Màn chơi dùng chung ================= */
  const Play = {
    deadline: 0, total: 30000, running: false, raf: 0, lastSec: -1, myTurn: false, onTimeout: null,
    lastWord: null,

    timer(remainingMs, totalMs, running, myTurn) {
      this.total = totalMs; this.running = running; this.myTurn = myTurn;
      this.deadline = Date.now() + remainingMs; this.lastSec = -1;
      if (!this.raf) this.loop();
      if (!running) this.drawRing(remainingMs);
    },
    drawRing(left) {
      const ratio = Math.max(0, Math.min(1, left / this.total));
      $('#ringFg').style.strokeDashoffset = String(213.6 * (1 - ratio));
      const sec = Math.ceil(left / 1000);
      $('#ringText').textContent = sec;
      const ring = $('#ring');
      ring.classList.toggle('warn', ratio < .5 && ratio >= .25);
      ring.classList.toggle('danger', ratio < .25 && this.running);
      return sec;
    },
    loop() {
      const step = () => {
        if (this.running) {
          const left = Math.max(0, this.deadline - Date.now());
          const sec = this.drawRing(left);
          if (this.myTurn && sec !== this.lastSec && sec <= 5 && sec > 0) Sfx.tick();
          this.lastSec = sec;
          if (left <= 0 && this.onTimeout) { const f = this.onTimeout; this.onTimeout = null; f(); }
        }
        this.raf = requestAnimationFrame(step);
      };
      step();
    },
    stopTimer() { this.running = false; $('#ring').classList.remove('danger'); },

    stats(chain, record) {
      $('#statChain').textContent = chain;
      $('#statRecordBox').hidden = record == null;
      if (record != null) $('#statRecord').textContent = record;
    },

    async word(word, lang, label, opts = {}) {
      $('#wcLabel').textContent = label;
      const el = $('#wcWord');
      if (!word) { el.textContent = opts.placeholder || '…'; $('#wcMeaning').innerHTML = opts.sub || ''; $('#btnSpeak').hidden = true; return; }
      const tail = E.tailOf(lang, word);
      el.innerHTML = esc(word.slice(0, word.length - tail.length)) + `<span class="tail">${esc(tail)}</span>`;
      if (word !== this.lastWord) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
      const changed = word !== this.lastWord; this.lastWord = word;
      $('#btnSpeak').hidden = lang !== 'en';
      $('#btnSpeak').onclick = () => speak(word, lang);
      let html = opts.sub ? esc(opts.sub) : '';
      if (lang === 'en') {
        try {
          const d = await loadDict('en'); const m = d.meaning(word);
          if (m && this.lastWord === word) {
            const ipa = m.ipa ? (m.ipa.startsWith('/') ? m.ipa : '/' + m.ipa.replace(/^\/+|\/+$/g, '') + '/') : '';
            html = `<span class="ipa">${esc(ipa)}</span>` + (m.mean ? esc(m.mean) : '<span class="muted">(chưa có nghĩa tiếng Việt)</span>')
              + (m.form ? `<span class="form">${esc(m.form)} của "${esc(m.base)}"</span>` : '');
          }
        } catch { /* bỏ qua */ }
        if (changed && Settings.v.speak && !opts.silent) speak(word, 'en');
      }
      $('#wcMeaning').innerHTML = html;
    },

    input(enabled, prefix, focus = true) {
      const f = $('#answerForm');
      f.classList.toggle('off', !enabled);
      $('#answerInput').disabled = !enabled; $('#answerBtn').disabled = !enabled;
      $('#answerPrefix').textContent = prefix || '…';
      if (enabled && focus) setTimeout(() => $('#answerInput').focus(), 40);
    },
    clearInput() { $('#answerInput').value = ''; },
    msg(text, kind = 'info', reportWord = null) {
      const m = $('#playMsg'); m.textContent = text || ''; m.className = 'play-msg ' + kind;
      this.reportWord = reportWord; $('#reportRow').hidden = true;   // đã tắt nút báo từ
      if (kind === 'err') { const f = $('#answerForm'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); }
    },
    history(items) {
      $('#historyList').innerHTML = items.slice().reverse().slice(0, 40).map(c =>
        `<li class="${c.mine ? 'mine' : ''}">${esc(c.word)}${c.by ? `<small>${esc(c.by)}</small>` : ''}</li>`).join('');
    },
    seats(players, turnIdx, myId, status) {
      const ul = $('#seats');
      if (!players) { ul.hidden = true; return; }
      ul.hidden = false;
      const cells = [];
      for (let i = 0; i < MAXP; i++) {
        const p = players[i];
        if (!p) { cells.push('<li class="empty"><span class="av sm">·</span><span class="nm">Trống</span></li>'); continue; }
        cells.push(`<li class="${!p.alive ? 'out' : ''} ${status === 'playing' && i === turnIdx ? 'turn' : ''} ${p.id === myId ? 'me' : ''}">
          ${avH(p, 'sm')}<span class="nm">${esc(p.name)}</span><span class="sc">${p.score} từ</span></li>`);
      }
      ul.innerHTML = cells.join('');
    },
    // Tiếng Việt: cho phép chỉ gõ tiếng thứ hai. Tiếng Anh: cho phép bỏ chữ cái đầu.
    compose(lang, current, raw) {
      const n = E.normalize(lang, raw); if (!n || !current) return n;
      const need = E.tailOf(lang, current);
      if (lang === 'vi') return n.includes(' ') ? n : need + ' ' + n;
      return n.startsWith(need) ? n : need + n;
    },
    hintText(lang, w) {
      if (lang === 'vi') { const p = w.split(' '); return `${p[0]} ${p[1][0]}${'_'.repeat(Math.max(0, [...p[1]].length - 1))}`; }
      return w.slice(0, 2) + '_'.repeat(w.length - 2) + ` (${w.length} chữ)`;
    },
  };

  /* ================= Chơi đơn (nối với máy, không giới hạn) ================= */
  const Solo = {
    s: null, dict: null, botT: 0, token: 0,
    ready() {
      this.stop();
      const lang = App.lang;
      this.s = { status: 'ready', lang };
      $('#seats').hidden = true; $('#matchChat').hidden = true; $('#leaveMatchRow').hidden = true;
      $('#btnFlag').hidden = true;
      Play.stats(0, Stats.best(lang));
      Play.timer(CFG.soloSeconds * 1000 || 30000, CFG.soloSeconds * 1000 || 30000, false, false);
      Play.lastWord = null;
      Play.word(null, lang, lang === 'vi' ? 'Nối từ tiếng Việt' : 'Nối từ tiếng Anh', {
        placeholder: lang === 'vi' ? 'Sẵn sàng?' : 'Ready?',
        sub: lang === 'vi' ? 'Nối từ ghép 2 tiếng liên tục với máy' : 'Nối từ tiếng Anh liên tục với máy, có nghĩa tiếng Việt',
      });
      Play.input(false, '…', false); Play.clearInput(); Play.msg(''); Play.history([]);
      $('#btnStartSolo').hidden = false; $('#btnHint').hidden = true;
    },
    stop() { this.token++; clearTimeout(this.botT); Play.stopTimer(); Play.onTimeout = null; if (this.s) this.s.status = 'stopped'; },
    async start() {
      const lang = App.lang, tk = ++this.token;
      $('#btnStartSolo').disabled = true;
      try { this.dict = await loadDict(lang); }
      catch { $('#btnStartSolo').disabled = false; return toast('Không tải được từ điển. Bạn đã chạy bằng web server chưa? (xem README)', 5000); }
      $('#btnStartSolo').disabled = false;
      if (tk !== this.token) return;
      const first = this.dict.randomStart();
      this.s = { status: 'playing', lang, current: first, used: [first], hist: [{ word: first, by: 'mở đầu' }], count: 0, hints: CFG.hintsPerGame ?? 3 };
      $('#btnStartSolo').hidden = true; $('#btnHint').hidden = false; $('#btnFlag').hidden = false;
      $('#hintLeft').textContent = this.s.hints;
      Play.msg(Fun.on() ? Fun.say('begin') : '', 'info'); Play.clearInput();
      this.myTurn();
    },
    myTurn() {
      const s = this.s, total = (CFG.soloSeconds || 30) * 1000;
      s.status = 'playing';
      Play.stats(s.count, Math.max(Stats.best(s.lang), s.count));
      const last = s.hist[s.hist.length - 1];
      Play.word(s.current, s.lang, 'Nối tiếp từ', { sub: last.by === 'máy' ? 'Máy vừa nối' : last.by === 'mở đầu' ? 'Từ mở đầu' : 'Từ mới' });
      Play.history(s.hist);
      Play.input(true, E.tailOf(s.lang, s.current));
      Play.timer(total, total, true, true);
      Play.onTimeout = () => this.over('timeout');
    },
    submit(raw) {
      const s = this.s; if (!s || s.status !== 'playing') return;
      const word = Play.compose(s.lang, s.current, raw);
      const r = E.checkWord(s.lang, this.dict, s.current, s.used, word);
      if (!r.ok) { Sfx.bad(); return Play.msg(Fun.err(r.reason), 'err', /từ điển/.test(r.reason) ? { word: r.word, lang: s.lang } : null); }
      Sfx.ok(); Play.msg(Fun.ok(r.word), 'ok'); Play.clearInput(); earn($('#answerForm'));
      s.count++; s.current = r.word; s.used.push(r.word); s.hist.push({ word: r.word, mine: true, by: 'bạn' });
      s.status = 'thinking'; Play.stopTimer(); Play.onTimeout = null; Peek.show('Máy đang nghĩ từ…');
      Play.stats(s.count, Math.max(Stats.best(s.lang), s.count));
      Play.word(s.current, s.lang, 'Bạn vừa nối'); Play.history(s.hist);
      Play.input(false, E.tailOf(s.lang, s.current), false);
      const tk = this.token;
      this.botT = setTimeout(() => {
        if (tk !== this.token) return;
        const w = E.pickWord(s.lang, this.dict, s.current, s.used);
        if (!w) {
          s.count++;
          const fresh = this.dict.randomStart();
          s.current = fresh; s.used.push(fresh); s.hist.push({ word: fresh, by: 'từ mới' });
          Play.msg(Fun.pick('botStuck', 'Máy bí từ!') + ' Bạn được +1 điểm 🎉', 'info'); Sfx.win();
        } else {
          s.current = w; s.used.push(w); s.hist.push({ word: w, by: 'máy' });
          Play.msg('');
        }
        this.myTurn();
      }, 450 + Math.random() * 700);
    },
    hint() {
      const s = this.s; if (!s || s.status !== 'playing') return;
      if (s.hints <= 0) return toast(Fun.pick('noHint', 'Bạn đã dùng hết gợi ý'));
      const w = E.pickWord(s.lang, this.dict, s.current, s.used);
      if (!w) return Play.msg('Không còn từ nào để nối, hãy bấm cờ để qua lượt', 'info');
      s.hints--; $('#hintLeft').textContent = s.hints;
      Play.msg(Fun.pick('hint', 'Gợi ý') + ': ' + Play.hintText(s.lang, w), 'info');
    },
    over(why) {
      const s = this.s; if (!s || (s.status !== 'playing' && s.status !== 'thinking')) return;
      s.status = 'over'; Play.stopTimer(); Play.onTimeout = null; clearTimeout(this.botT);
      Play.input(false, E.tailOf(s.lang, s.current), false);
      const prev = Stats.best(s.lang);
      Stats.record({ won: false, words: s.count, lang: s.lang, chain: s.count, online: false });
      const answer = E.pickWord(s.lang, this.dict, s.current, s.used);
      const newRec = s.count > prev;
      newRec ? Sfx.win() : Sfx.lose();
      showResult({
        art: newRec ? '🏆' : (why === 'timeout' ? '⏰' : '🏳️'),
        title: newRec ? Fun.pick('win', 'Kỷ lục mới!') : Fun.pick('lose', why === 'timeout' ? 'Hết giờ!' : 'Bạn chịu thua'),
        text: `Bạn nối được ${s.count} từ. Kỷ lục: ${Math.max(prev, s.count)}.` + (answer ? ` Có thể nối: "${answer}".` : ''),
        again: () => this.start(), againLabel: 'Chơi lại',
        onClose: () => this.ready(),
      });
    },
  };

  /* ================= Đố vui: giao diện dùng chung ================= */
  const QuizUI = {
    raf: 0, deadline: 0, total: 15000, running: false, onTimeout: null, lastSec: -1,
    show(part) { $('#qReady').hidden = part !== 'ready'; $('#qPlay').hidden = part !== 'play'; if (part === 'play') this.mountPitch(); },
    timer(remaining, total, running) {
      this.total = total; this.running = running; this.deadline = Date.now() + remaining; this.lastSec = -1;
      if (!this.raf) this.loop();
      if (!running) this.draw(remaining);
    },
    draw(left) {
      const ratio = Math.max(0, Math.min(1, left / this.total));
      $('#qRingFg').style.strokeDashoffset = String(213.6 * (1 - ratio));
      const sec = Math.ceil(left / 1000); $('#qRingText').textContent = sec;
      $('#qRing').classList.toggle('warn', ratio < .5 && ratio >= .25);
      $('#qRing').classList.toggle('danger', ratio < .25 && this.running);
      return sec;
    },
    loop() {
      const step = () => {
        if (this.running) {
          const left = Math.max(0, this.deadline - Date.now()), sec = this.draw(left);
          if (sec !== this.lastSec && sec <= 3 && sec > 0) Sfx.tick();
          this.lastSec = sec;
          if (left <= 0 && this.onTimeout) { const f = this.onTimeout; this.onTimeout = null; f(); }
        }
        this.raf = requestAnimationFrame(step);
      };
      step();
    },
    stop() { this.running = false; this.onTimeout = null; $('#qRing').classList.remove('danger'); },
    // q: {c, q, o}; opts: {num, total, score, picked, correct, locked, who, onPick}
    question(q, o) {
      $('#qNum').textContent = `${o.num}/${o.total}`; $('#qScore').textContent = o.score;
      $('#qCat').textContent = Quiz.catName(q.c);
      if ($('#qText').textContent !== q.q) { $('#qText').textContent = q.q; const c = $('.quiz-card'); c.classList.remove('pop'); void c.offsetWidth; }
      const box = $('#qAnswers');
      box.innerHTML = q.o.map((t, i) => {
        let cls = '';
        if (o.correct != null) cls = i === o.correct ? 'right' : (i === o.picked ? 'wrong' : 'dim');
        else if (i === o.picked) cls = 'picked';
        const who = o.who && o.who[i] ? `<span class="who">${o.who[i].map(esc).join('')}</span>` : '';
        return `<button data-i="${i}" class="${cls}" ${o.locked ? 'disabled' : ''}><span class="k">${'ABCD'[i]}</span><span>${esc(t)}</span>${who}</button>`;
      }).join('');
      $$('button', box).forEach(b => b.onclick = () => o.onPick && o.onPick(+b.dataset.i));
    },
    mark(i) { $$('#qAnswers button').forEach((b, j) => { b.disabled = true; b.classList.toggle('picked', j === i); }); },
    msg(text, kind = 'info') { const m = $('#qMsg'); m.textContent = text || ''; m.className = 'play-msg ' + kind; },
    // Sân bóng: 3D (Three.js) nếu máy hỗ trợ, không thì dùng bản 2D
    pitch3d: false,
    mountPitch() {
      if (this.pitch3d || !window.Pitch3D || this._mounting) return;
      this._mounting = true;
      Pitch3D.mount($('#pitch')).then(ok => {
        this._mounting = false;
        if (!ok) return;
        this.pitch3d = true; $('#pitch').classList.add('is3d');
        if (this._pendingName != null) Pitch3D.reset(this._pendingName);
      }).catch(() => { this._mounting = false; });
    },
    pitchBase() { return 'pitch' + (this.pitch3d ? ' is3d' : ''); },
    pitchReset(avatar, name) {
      const p = $('#pitch'); p.className = this.pitchBase();
      clearTimeout(this._bannerT);
      $('#strikerHead').textContent = avatar || '⚽';
      $('#pitchName').textContent = name || '';
      $('#pitchBanner').textContent = '';
      this._pendingName = name || '';
      if (this.pitch3d) Pitch3D.reset(name || '');
    },
    banner(result) {
      const say = { goal: ['VÀOOO! ⚽', 'GOAL! 🔥', 'Lưới rung! ⚽', 'Siêu phẩm! 🚀'], save: ['Thủ môn bắt gọn! 🧤', 'Cản phá! 🧤', 'Bắt dính! 🧤'], miss: ['Bóng bay lên khán đài 😅', 'Sút như đá phạt góc 😅', 'Không ai sút trúng 💤'] }[result];
      $('#pitchBanner').textContent = say[Math.floor(Math.random() * say.length)];
      if (result === 'goal') Sfx.tone([523, 659, 784, 1046], .16, 'triangle', .08);
      else if (result === 'save') Sfx.tone([300, 200], .14, 'square', .07);
      else Sfx.tone([440, 330], .14, 'sine', .08);
    },
    // result: 'goal' | 'save' | 'miss'; dir: 'left' | 'right' (hướng bóng)
    // done(): gọi khi bóng tới khung thành, lúc đó mới công bố đúng / sai
    shoot(result, dir, avatar, name, done) {
      const p = $('#pitch');
      clearTimeout(this._bannerT); clearTimeout(this._doneT);
      $('#pitchBanner').textContent = '';
      let fired = false;
      const arrive = () => { if (fired) return; fired = true; clearTimeout(this._doneT); this.banner(result); done && done(); };
      this._doneT = setTimeout(arrive, 2600);      // phòng khi hoạt cảnh không chạy (tab ẩn…)
      if (this.pitch3d) {
        Pitch3D.shoot(result, dir, name || '', {
          onContact: () => Sfx.tone([140, 90], .07, 'square', .04),
          onArrive: arrive,
        });
        return;
      }
      if (avatar) $('#strikerHead').textContent = avatar;
      if (name != null) $('#pitchName').textContent = name;
      p.className = this.pitchBase() + ' kick';
      void p.offsetWidth;
      this._bannerT = setTimeout(() => {
        p.className = `${this.pitchBase()} kick shot res-${result} dir-${dir || 'left'}`;
        this._bannerT = setTimeout(arrive, 520);
      }, 180);
    },
    cats(selected, onPick) {
      $('#qCats').innerHTML = Quiz.CATS.map(c => `<button data-c="${c.id}" class="${c.id === selected ? 'active' : ''}"><span>${c.icon}</span>${esc(c.name)}</button>`).join('');
      $$('#qCats button').forEach(b => b.onclick = () => onPick(b.dataset.c));
    },
  };

  /* ================= Đố vui: chơi đơn ================= */
  const QuizSolo = {
    s: null, cat: store.get('hp_qcat', 'mix'), token: 0, nextT: 0,
    get secs() { return CFG.quizSeconds || 10; },
    ready() {
      this.stop(); this.s = null;
      showView('quiz'); QuizUI.show('ready');
      $('#qSeats').hidden = true; $('#quizChat').hidden = true; $('#leaveQuizRow').hidden = true;
      const pickCat = c => { this.cat = c; store.set('hp_qcat', c); QuizUI.cats(c, pickCat); };
      QuizUI.cats(this.cat, pickCat);
      $('#qBest').textContent = Stats.best('quiz');
      $('#qInfo').textContent = `${CFG.quizQuestions || 25} câu · ${this.secs} giây mỗi câu · trả lời đúng là sút tung lưới`;
      $('#qBestUnit').textContent = 'bàn';
    },
    stop() { this.token++; clearTimeout(this.nextT); QuizUI.stop(); },
    async start() {
      const tk = ++this.token;
      $('#btnQuizStart').disabled = true;
      try { await Quiz.load(loadDict); } catch { $('#btnQuizStart').disabled = false; return toast('Không tải được câu hỏi. Bạn đã chạy bằng web server chưa?', 5000); }
      $('#btnQuizStart').disabled = false;
      if (tk !== this.token) return;
      const recent = store.get('hp_qrecent', []);
      const qs = Quiz.make(this.cat, CFG.quizQuestions || 25, recent);
      store.set('hp_qrecent', recent.concat(qs.map(q => q.q)).slice(-200));
      this.s = { qs, i: 0, score: 0, right: 0 };
      QuizUI.show('play'); $('#btnQuizQuit').hidden = false;
      this.ask();
      if (Fun.on()) QuizUI.msg(Fun.say('begin'), 'info');
    },
    ask() {
      const s = this.s, q = s.qs[s.i], total = this.secs * 1000;
      s.phase = 'q'; s.picked = null;
      $('#btnQuizNext').hidden = true; QuizUI.msg('');
      QuizUI.pitchReset(avEmoji(avatarOf(Auth.user)), Auth.user.name);
      QuizUI.question(q, { num: s.i + 1, total: s.qs.length, score: s.score, picked: null, correct: null, locked: false, onPick: i => this.answer(i) });
      QuizUI.timer(total, total, true);
      QuizUI.onTimeout = () => this.answer(null);
    },
    answer(i) {
      const s = this.s; if (!s || s.phase !== 'q') return;
      s.phase = 'r';
      const left = QuizUI.deadline - Date.now(); QuizUI.stop();
      const q = s.qs[s.i], ok = i === q.a, gain = ok ? 1 : 0;
      s.score += gain; if (ok) s.right++;
      // chưa lộ đúng/sai: khóa đáp án đã chọn, sút xong mới công bố
      QuizUI.question(q, { num: s.i + 1, total: s.qs.length, score: s.score - gain, picked: i, correct: null, locked: true });
      QuizUI.msg(i == null ? '⏰ Hết giờ! Vẫn phải sút...' : '⚽ Sút nè... vào hay không đây?', 'info');
      const tk = this.token;
      QuizUI.shoot(ok ? 'goal' : i == null ? 'miss' : 'save', Math.random() < .5 ? 'left' : 'right', null, null, () => {
        if (tk !== this.token || this.s !== s) return;
        if (ok) earn($(`#qAnswers button[data-i="${i}"]`));
        QuizUI.question(q, { num: s.i + 1, total: s.qs.length, score: s.score, picked: i, correct: q.a, locked: true });
        if (ok) { Sfx.ok(); QuizUI.msg(`${Fun.pick('goal', 'Chính xác! Vào lưới!')} +1 bàn` + (q.e ? ' · ' + q.e : ''), 'ok'); }
        else { Sfx.bad(); QuizUI.msg((i == null ? Fun.pick('timeout', 'Hết giờ!') : Fun.pick('saved', 'Sai rồi, thủ môn bắt bóng!')) + ' · Đáp án: ' + q.o[q.a] + (q.e ? ' · ' + q.e : ''), 'err'); }
        $('#btnQuizNext').hidden = false;
        $('#btnQuizNext').textContent = s.i + 1 < s.qs.length ? 'Câu tiếp →' : 'Xem kết quả';
        this.nextT = setTimeout(() => { if (tk === this.token) this.next(); }, q.e ? 4400 : 3000);
      });
    },
    next() {
      const s = this.s; if (!s || s.phase !== 'r') return;
      clearTimeout(this.nextT);
      s.i++;
      if (s.i < s.qs.length) this.ask(); else this.finish();
    },
    finish() {
      const s = this.s; s.phase = 'end'; this.stop();
      const prev = Stats.best('quiz'), rec = s.score > prev;
      Stats.record({ won: false, words: 0, lang: 'quiz', chain: s.score, online: false });
      rec ? Sfx.win() : (s.right >= s.qs.length / 2 ? Sfx.ok() : Sfx.lose());
      showResult({
        art: rec ? '🏆' : s.right >= s.qs.length * .7 ? '🌟' : s.right >= s.qs.length / 2 ? '😊' : '💪',
        title: s.right === s.qs.length ? Fun.pick('perfect', 'Hoàn hảo!') : rec ? Fun.pick('win', 'Kỷ lục mới!')
          : (s.right < s.qs.length / 2 ? Fun.pick('lose', `Đúng ${s.right}/${s.qs.length} câu`) : Fun.pick('good', `Đúng ${s.right}/${s.qs.length} câu`)),
        text: `Bạn ghi ${s.score} bàn sau ${s.qs.length} cú sút (đúng ${s.right}/${s.qs.length} câu). Kỷ lục: ${Math.max(prev, s.score)} bàn.`,
        again: () => this.start(), againLabel: 'Chơi lại', onClose: () => this.ready(),
      });
    },
    quit() {
      if (!this.s || this.s.phase === 'end') return this.ready();
      if (confirm('Dừng lượt chơi này?')) this.ready();
    },
  };

  /* ================= Cờ tướng: bàn cờ dùng chung ================= */
  const XqView = {
    flipped: false, sel: -1, targets: [], g: null, mySide: 1, canMove: false, onMove: null, hint: null, lastAnimKey: '',
    pos(sq) {
      let r = XQ.rowOf(sq), c = XQ.colOf(sq);
      if (this.flipped) { r = 9 - r; c = 8 - c; }
      return { left: ((c * 100 + 50) / 900 * 100) + '%', top: ((r * 100 + 50) / 1000 * 100) + '%' };
    },
    gridSvg() {
      const L = [];
      const line = (x1, y1, x2, y2) => L.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
      for (let r = 0; r < 10; r++) line(50, 50 + r * 100, 850, 50 + r * 100);
      for (let c = 0; c < 9; c++) {
        const x = 50 + c * 100;
        if (c === 0 || c === 8) line(x, 50, x, 950); else { line(x, 50, x, 450); line(x, 550, x, 950); }
      }
      line(350, 50, 550, 250); line(550, 50, 350, 250); line(350, 750, 550, 950); line(550, 750, 350, 950);
      // dấu vị trí pháo / tốt
      const mark = (c, r) => {
        const x = 50 + c * 100, y = 50 + r * 100, d = 10, l = 22;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          if ((c === 0 && sx < 0) || (c === 8 && sx > 0)) continue;
          L.push(`<polyline points="${x + sx * (d + l)},${y + sy * d} ${x + sx * d},${y + sy * d} ${x + sx * d},${y + sy * (d + l)}"/>`);
        }
      };
      for (const r of [2, 7]) for (const c of [1, 7]) mark(c, r);
      for (const r of [3, 6]) for (const c of [0, 2, 4, 6, 8]) mark(c, r);
      const river = this.flipped ? ['HÁN GIỚI', '漢界', 'SỞ HÀ', '楚河'] : ['SỞ HÀ', '楚河', 'HÁN GIỚI', '漢界'];
      // hoa văn góc bàn
      const corner = (x, y, sx, sy) => `<path class="cn" transform="translate(${x} ${y}) scale(${sx} ${sy})" d="M0 34V8a8 8 0 0 1 8-8h26M8 30c0-12 10-22 22-22M14 22a8 8 0 0 1 8-8"/>`;
      return `<svg class="grid" viewBox="0 0 900 1000" aria-hidden="true">
        <defs><linearGradient id="xqGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9c46a"/><stop offset=".5" stop-color="#b8862f"/><stop offset="1" stop-color="#e3b85a"/></linearGradient></defs>
        <rect x="22" y="22" width="856" height="956" rx="10" fill="none" stroke="url(#xqGold)" stroke-width="4"/>
        <rect x="40" y="40" width="820" height="920" fill="none" stroke="url(#xqGold)" stroke-width="6"/>
        <g fill="none" stroke="url(#xqGold)" stroke-width="3" stroke-linecap="round">${corner(30, 30, 1, 1)}${corner(870, 30, -1, 1)}${corner(30, 970, 1, -1)}${corner(870, 970, -1, -1)}</g>
        <g stroke="#b98a3e" stroke-width="3.2" fill="none" stroke-linecap="round">${L.join('')}</g>

        <g class="river-band"><rect x="52" y="462" width="796" height="76" rx="8" fill="#f3e6c8" stroke="url(#xqGold)" stroke-width="3"/>
          <path d="M66 500c14-14 28 14 42 0M792 500c14-14 28 14 42 0" stroke="#c9a04f" stroke-width="3" fill="none"/><circle cx="450" cy="500" r="6" fill="#c9a04f"/></g>
        <text class="river vn" x="200" y="513" text-anchor="middle">${river[0]}</text><text class="river cn" x="330" y="515" text-anchor="middle">${river[1]}</text>
        <text class="river vn" x="590" y="513" text-anchor="middle">${river[2]}</text><text class="river cn" x="725" y="515" text-anchor="middle">${river[3]}</text></svg>`;
    },
    // g: ván (có pos.b), opts: {mySide, canMove, onMove(from,to), last, check}
    render(g, opts = {}) {
      this.g = g; this.mySide = opts.mySide ?? this.mySide; this.canMove = !!opts.canMove; this.onMove = opts.onMove || this.onMove;
      const board = $('#xqBoard'), b = g.pos.b;
      const hist = g.history || [], last = hist[hist.length - 1];
      const chkSide = g.result ? 0 : (XQ.inCheck(g.pos, g.pos.side) ? g.pos.side : 0);
      let html = this.gridSvg();
      if (last) { const p = this.pos(last.from); html += `<span class="xq-from" style="left:${p.left};top:${p.top}"></span>`; }
      for (let sq = 0; sq < 90; sq++) {
        const v = b[sq]; if (!v) continue;
        const t = Math.abs(v), side = v > 0 ? 1 : -1, p = this.pos(sq);
        const label = t === XQ.HID ? '?' : XQ.HAN[t][side > 0 ? 0 : 1];
        const cls = ['xq-pc', side > 0 ? 'r' : 'b'];
        if (t === XQ.HID) cls.push('hid');
        if (this.canMove && side === this.mySide && g.pos.side === this.mySide) cls.push('mine');
        if (sq === this.sel) cls.push('sel');
        if (last && sq === last.to) cls.push('last');
        if (t === XQ.K && side === chkSide) cls.push('chk');
        if (this.hint && (sq === this.hint.from)) cls.push('xq-hint');
        const title = t === XQ.HID ? `Quân úp (đi như ${XQ.NAMES[XQ.STARTTYPE[sq]]})` : XQ.NAMES[t];
        html += `<button class="${cls.join(' ')}" data-sq="${sq}" style="left:${p.left};top:${p.top};${xqBg(t, side)}" title="${title}" aria-label="${title} ${side > 0 ? 'đỏ' : 'đen'}"><span class="lbl">${label}</span></button>`;
      }
      for (const t of this.targets) {
        const p = this.pos(t), cap = !!b[t];
        html += `<button class="xq-dot ${cap ? 'cap' : ''}${this.hint && t === this.hint.to ? ' xq-hint' : ''}" data-to="${t}" style="left:${p.left};top:${p.top}" aria-label="Đi tới đây"></button>`;
      }
      if (this.hint && !this.targets.length) { const p = this.pos(this.hint.to); html += `<span class="xq-dot xq-hint" style="left:${p.left};top:${p.top};pointer-events:none"></span>`; }
      board.innerHTML = html;
      // hiệu ứng trượt quân cho nước vừa đi
      const key = last ? `${hist.length}:${last.from}:${last.to}` : '';
      if (last && key !== this.lastAnimKey) {
        this.lastAnimKey = key;
        const el = board.querySelector(`.xq-pc[data-sq="${last.to}"]`);
        if (el) {
          const a = this.pos(last.from), z = this.pos(last.to);
          const dx = (parseFloat(a.left) - parseFloat(z.left)) / 100 * board.clientWidth, dy = (parseFloat(a.top) - parseFloat(z.top)) / 100 * board.clientHeight;
          el.style.transition = 'none'; el.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
          requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = 'transform .22s ease'; el.style.transform = ''; }));
        }
      }
      board.onclick = e => this.click(e);
    },
    click(e) {
      const dot = e.target.closest('.xq-dot'), pc = e.target.closest('.xq-pc');
      if (dot && dot.dataset.to != null) {
        const from = this.sel, to = +dot.dataset.to;
        this.sel = -1; this.targets = []; this.hint = null;
        if (this.onMove) this.onMove(from, to);
        return;
      }
      if (!this.canMove || !pc) { this.sel = -1; this.targets = []; this.render(this.g, { mySide: this.mySide, canMove: this.canMove }); return; }
      const sq = +pc.dataset.sq, v = this.g.pos.b[sq];
      if (v * this.mySide > 0 && this.g.pos.side === this.mySide) {
        if (this.sel === sq) { this.sel = -1; this.targets = []; }
        else {
          this.sel = sq;
          this.targets = XQ.legalMoves(this.g.pos).filter(m => m.from === sq).map(m => m.to);
          if (!this.targets.length) XqUI.msg(Fun.pick('xqStuck', 'Quân này chưa đi được'), 'info');
          Sfx.tick();
        }
      } else { this.sel = -1; this.targets = []; }
      this.render(this.g, { mySide: this.mySide, canMove: this.canMove });
    },
    clearSel() { this.sel = -1; this.targets = []; },
  };

  const XqUI = {
    msg(text, kind = 'info') { const m = $('#xqMsg'); m.textContent = text || ''; m.className = 'play-msg ' + kind; },
    // vẽ thanh người chơi: top = đối thủ, bottom = mình (theo hướng bàn cờ)
    bars(g, top, bottom) {
      const caps = side => (g.captured[side > 0 ? 'b' : 'r'] || []).map(t => {
        const s = side > 0 ? 'b' : 'r';   // quân của đối phương mà bên `side` đã ăn
        return `<i class="${s}" title="${XQ.NAMES[t]}" style="${xqBg(t, s === 'r' ? 1 : -1)}"></i>`;
      }).join('');
      const bar = (el, pl) => {
        const turn = !g.result && g.pos.side === pl.side;
        el.className = 'xq-bar' + (turn ? ' turn' : '');
        el.innerHTML = `${avH({ id: pl.id, avatar: pl.avatar || '🤖', frame: pl.frame }, 'sm')}
          <span class="who"><b>${esc(pl.name)}</b><small class="${pl.thinking ? 'thinking' : ''}">${pl.side > 0 ? 'Quân Đỏ' : 'Quân Đen'}${pl.note ? ' · ' + esc(pl.note) : ''}</small></span>
          ${pl.clock != null ? `<span class="clock ${pl.clock <= 10 ? 'low' : ''}" data-clock="${pl.side}">${pl.clock}s</span>` : ''}
          <span class="caps">${caps(pl.side)}</span>`;
      };
      bar($('#xqTop'), top); bar($('#xqBottom'), bottom);
    },
    moves(g) {
      const h = g.history || [];
      const ol = $('#xqMoves');
      const rows = [];
      for (let i = 0; i < h.length; i++) {
        const m = h[i];
        rows.push(`<li><span class="n">${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'}</span><span class="${m.side > 0 ? 'r' : 'b'}">${esc(m.note)}${m.check ? ' +' : ''}</span></li>`);
      }
      ol.innerHTML = rows.join('') || '<li class="muted">Chưa có nước nào</li>';
      ol.scrollTop = ol.scrollHeight;
    },
    sound(rec, mine) {
      if (!rec) return;
      if (rec.check) { Sfx.tone([880, 660, 880], .12, 'square', .09); }
      else if (rec.cap) Sfx.tone([330, 520], .1, 'triangle', .06);
      else Sfx.tone([260], .07, 'triangle');
    },
  };

  /* ================= Máy chơi (chạy nền) ================= */
  const XqAI = {
    worker: null, seq: 0, waits: new Map(),
    ask(g, level, hint = false) {
      const data = { id: ++this.seq, pub: XQ.publicState(g), level, captured: g.captured, keys: g.keys ? g.keys.slice(-16) : [], hint };
      return new Promise(resolve => {
        try {
          if (!this.worker && XQ.workerUrl && location.protocol !== 'file:') {
            this.worker = new Worker(XQ.workerUrl);
            this.worker.onmessage = e => { const f = this.waits.get(e.data.id); if (f) { this.waits.delete(e.data.id); f(e.data.move || null); } };
          }
        } catch { this.worker = null; }
        if (this.worker) { this.waits.set(data.id, resolve); this.worker.postMessage(data); }
        else setTimeout(() => { const pg = XQ.fromPublic(data.pub); resolve(XQ.think(pg.pos, hint ? 'hard' : level, { captured: data.captured, pathHashes: data.keys })); }, 30);
      });
    },
    cancel() { this.waits.clear(); },
  };

  /* ================= Cờ tướng: chơi với máy ================= */
  const XQ_LEVEL_NAME = { normal: 'Bình thường', hard: 'Khó', master: 'Cao thủ', grand: 'Đại kiện tướng' };
  /* ================= Cờ thế (dữ liệu words/cothe.json: [{n, p}], n = số nước của lời giải ngắn nhất) ================= */
  // Bộ giải chạy trong worker (xq-ai.js) để bàn cờ không bị đứng khi máy tính các thế dài
  const PzAI = {
    worker: null, seq: 0, waits: new Map(),
    ask(msg) {
      return new Promise(resolve => {
        const data = { id: ++this.seq, ...msg };
        try {
          if (!this.worker && XQ.workerUrl && location.protocol !== 'file:') {
            this.worker = new Worker(XQ.workerUrl);
            this.worker.onmessage = e => { const f = this.waits.get(e.data.id); if (f) { this.waits.delete(e.data.id); f(e.data.res || null); } };
          }
        } catch { this.worker = null; }
        if (this.worker) { this.waits.set(data.id, resolve); this.worker.postMessage(data); }
        else setTimeout(() => { if (data.reset) XQ.Mate.reset(); resolve(data.pz === 'hint' ? XQ.pzHint(data.b, data.cap) : XQ.pzStep(data.b, data.cap)); }, 20);
      });
    },
  };
  const PZ_TIERS = [['Nhập môn', '🌱'], ['Sơ cấp', '🌿'], ['Trung cấp', '🌳'], ['Cao cấp', '🔥'], ['Đại sư', '👑']];
  const pzTier = (i, total) => Math.min(PZ_TIERS.length - 1, Math.floor(i / Math.ceil(total / PZ_TIERS.length)));
  const XqPz = {
    data: null, active: false, s: null, token: 0, KEY: 'hp_pz2_done',
    async load() {
      if (this.data) return this.data;
      const r = await fetch('cothe.json'); this.data = await r.json(); return this.data;
    },
    unlockedUpTo() { const d = this.solved_set(); let i = 0; while (i < (this.data ? this.data.length : 0) && d.has(i)) i++; return i; },
    async list() {
      $('#pzGroups').innerHTML = '<p class="muted center">Đang tải cờ thế…</p>';
      try { await this.load(); } catch (e) { $('#pzGroups').innerHTML = '<p class="muted center">Chưa tải được cờ thế, thử lại sau nhé.</p>'; return; }
      const done = this.solved_set(), open = this.unlockedUpTo(), total = this.data.length, per = Math.ceil(total / PZ_TIERS.length);
      $('#pzDone').textContent = done.size; $('#pzTotal').textContent = `/${total} thế đã giải`;
      let html = '';
      PZ_TIERS.forEach(([name, ic], t) => {
        const idx = []; for (let i = t * per; i < Math.min(total, (t + 1) * per); i++) idx.push(i);
        if (!idx.length) return;
        const got = idx.filter(i => done.has(i)).length, cur = idx.includes(Math.min(open, total - 1));
        const ns = idx.map(i => this.data[i].n), lo = Math.min(...ns), hi = Math.max(...ns);
        html += `<details class="pz-group" ${cur ? 'open' : ''}><summary><h4>${ic} ${name} <span class="pz-range">thế ${idx[0] + 1}–${idx[idx.length - 1] + 1} · lời giải ${lo === hi ? lo : lo + '–' + hi} nước</span> <small>${got}/${idx.length}</small>${got === idx.length ? ' <em>✓ xong</em>' : idx[0] > open ? ' <em>🔒</em>' : ''}</h4></summary><div class="pz-grid">` +
          idx.map(i => `<button class="pz-cell ${done.has(i) ? 'done' : i <= open ? 'open' : 'locked'}" data-i="${i}" ${i > open && !done.has(i) ? 'aria-disabled="true"' : ''}>${i + 1}</button>`).join('') + '</div></details>';
      });
      $('#pzGroups').innerHTML = html;
      $$('#pzGroups .pz-cell').forEach(b => b.onclick = () => {
        if (b.classList.contains('locked')) return toast('Giải các thế trước để mở thế này nhé 🔒');
        this.start(+b.dataset.i);
      });
      $('#btnPzContinue').textContent = done.size >= total ? 'Đã giải hết 🎉' : `Giải tiếp thế ${open + 1}`;
    },
    decode(str) {
      const L = ' KAEHRCP', b = new Int8Array(90);
      for (let i = 0; i < str.length; i += 3) { const ch = str[i], t = L.indexOf(ch.toUpperCase()); b[+str.slice(i + 1, i + 3)] = ch === ch.toUpperCase() ? t : -t; }
      return b;
    },
    fresh(b) {
      const pos = XQ.makePos(Int8Array.from(b), 1, 'tuong');
      return { pos, variant: 'tuong', history: [], captured: { r: [], b: [] }, seen: new Map([[XQ.posKey(pos), 1]]), quiet: 0, result: null, keys: [XQ.posKey(pos)] };
    },
    cap() { return Math.min(30, this.s.left + 5); },
    async start(i) {
      await this.load();
      if (i >= this.data.length) return this.list();
      const d = this.data[i];
      XqSolo.stop(); this.token++; this.active = true;
      this.s = { i, n: d.n, left: d.n, b: this.decode(d.p), g: null, busy: false, hints: 0, fails: 0, moves: 0, fresh: true };
      this.s.g = this.fresh(this.s.b);
      XqView.flipped = false; XqView.clearSel(); XqView.hint = null; XqView.lastAnimKey = '';
      showView('xq'); $('#xqTabs').hidden = true; $('#xqPuzzles').hidden = true; $('#xqSetup').hidden = true; $('#xqPlay').hidden = false; $('#xqChat').hidden = true;
      $('#btnXqUndo').hidden = false; $('#btnXqUndo').textContent = '↺ Làm lại'; $('#btnXqHint').hidden = false;
      $('#btnXqDraw').hidden = true; $('#btnXqResign').hidden = true; $('#btnXqNew').hidden = false; $('#btnXqNew').textContent = '☰ Danh sách';
      $('#btnPzNext').hidden = true;
      XqUI.msg(`Thế ${i + 1}: Đỏ đi trước và thắng. Coi chừng, Đen cũng đang rình chiếu hết bạn!`, 'info');
      this.update();
    },
    bars() {
      const s = this.s, t = PZ_TIERS[pzTier(s.i, this.data.length)];
      const me = { name: `${Auth.user.name} (Đỏ)`, avatar: avatarOf(Auth.user), side: 1, note: s.moves ? `Đã đi ${s.moves} nước` : 'Đỏ đi trước, phải thắng' };
      const bot = { name: `Cờ thế ${s.i + 1}`, avatar: '🧩', side: -1, note: `${t[1]} ${t[0]}` };
      XqUI.bars(s.g, bot, me);
    },
    update() {
      const s = this.s, g = s.g, my = !g.result && g.pos.side === 1 && !s.busy;
      XqView.render(g, { mySide: 1, canMove: my, onMove: (f, t) => this.move(f, t) });
      this.bars(); XqUI.moves(g);
      $('#btnXqUndo').disabled = s.busy; $('#btnXqHint').disabled = !my;
    },
    async move(from, to) {
      const s = this.s, g = s.g; if (s.busy || g.pos.side !== 1) return;
      const rec = XQ.play(g, from, to);
      if (!rec) return XqUI.msg('Nước đi không hợp lệ', 'err');
      XqUI.sound(rec, true); s.moves++;
      s.busy = true; this.update();
      XqUI.msg('Máy đang tìm cách chống đỡ…', 'info');
      const tk = this.token, reset = s.fresh; s.fresh = false;
      const [res] = await Promise.all([PzAI.ask({ pz: 'step', b: Array.from(g.pos.b), cap: this.cap(), reset }), new Promise(r => setTimeout(r, 450))]);
      if (tk !== this.token || this.s !== s) return;
      s.busy = false;
      if (!res || res.result === 'unknown') { XqUI.msg('Thế cờ phức tạp quá, máy chưa tính kịp. Thử lại nước khác nhé.', 'err'); this.update(); return; }
      if (res.result === 'win' || g.result) return this.finishPz();
      if (res.move) { const rr = XQ.play(g, res.move >> 7, res.move & 127); XqUI.sound(rr, false); }
      if (res.result === 'ok') {
        s.left = res.left;
        XqUI.msg(rec.check ? 'Hay! Đen đã đỡ, tiếp tục ép đi.' : 'Nước êm mà vẫn giữ được thế thắng. Tiếp tục!', 'ok');
        this.update(); return;
      }
      // hỏng thế: cho xem nước đáp trả rồi bày lại
      s.fails++; Sfx.bad();
      XqUI.msg(res.why === 'counter' ? `Chậm một nhịp! Đen phản đòn chiếu hết trong ${res.k} nước. Bày lại nhé.`
        : res.why === 'escape' ? 'Đen thoát được rồi, nước đó chưa đủ ép. Bày lại thử cách khác nhé.'
          : 'Nước này để mất thế thắng. Bày lại thử cách khác nhé.', 'err');
      s.busy = true; this.update();
      setTimeout(() => { if (tk === this.token && this.s === s) this.retry(); }, 2200);
    },
    retry() {
      const s = this.s; if (!s) return;
      this.token++; s.g = this.fresh(s.b); s.left = s.n; s.busy = false; s.moves = 0;
      XqView.clearSel(); XqView.hint = null; XqView.lastAnimKey = '';
      XqUI.msg(`Bày lại thế ${s.i + 1}. Đỏ đi trước.`, 'info');
      this.update();
    },
    async hint() {
      const s = this.s; if (!s || s.busy || s.g.pos.side !== 1) return;
      s.busy = true; this.update(); XqUI.msg('Đang tìm nước hay…', 'info');
      const tk = this.token, reset = s.fresh; s.fresh = false;
      const r = await PzAI.ask({ pz: 'hint', b: Array.from(s.g.pos.b), cap: this.cap(), reset });
      if (tk !== this.token || this.s !== s) return;
      s.busy = false;
      if (!r || !r.move) { this.update(); return XqUI.msg('Thế cờ đã lệch, bấm Làm lại nhé', 'info'); }
      s.hints++;
      const mv = { from: r.move >> 7, to: r.move & 127 };
      XqView.hint = mv; XqView.sel = mv.from;
      XqView.targets = XQ.legalMoves(s.g.pos).filter(m => m.from === mv.from).map(m => m.to);
      XqUI.msg(`💡 Gợi ý: ${XQ.notation(s.g.pos, mv.from, mv.to)} (còn ${r.left} nước chiếu hết)`, 'info');
      XqView.render(s.g, { mySide: 1, canMove: true, onMove: (f, t) => this.move(f, t) });
      $('#btnXqUndo').disabled = false;
    },
    finishPz() {
      const s = this.s;
      const done = this.solved_set(); done.add(s.i); store.set(this.KEY, [...done]);
      Sfx.win(); this.update();
      $('#btnPzNext').hidden = s.i + 1 >= this.data.length; $('#btnXqUndo').disabled = false;
      const stars = s.hints ? '⭐' : s.fails ? '⭐⭐' : '⭐⭐⭐';
      XqUI.msg(`Chiếu bí! ${stars} Giải xong thế ${s.i + 1}.`, 'ok');
      showResult({ art: '🧩', title: Fun.pick('win', 'Phá thế thành công!'),
        text: `Giải xong thế ${s.i + 1} sau ${s.moves} nước (lời giải ngắn nhất ${s.n} nước) ${stars}${s.hints ? ' · dùng ' + s.hints + ' gợi ý' : s.fails ? '' : ' · không đi hỏng lần nào'}. Đã giải ${done.size}/${this.data.length} thế.`,
        again: s.i + 1 < this.data.length ? () => this.start(s.i + 1) : null, againLabel: 'Thế tiếp ▶', closeLabel: 'Xem lại bàn' });
    },
    solved_set() { return new Set(store.get(this.KEY, [])); },
    leave() { this.active = false; this.token++; $('#xqTabs').hidden = false; },
  };
  /* ================= Cờ Caro ================= */
  const CA_LV = { easy: 'Dễ', normal: 'Bình thường', hard: 'Khó' };
  const CaView = {
    o: null,
    // o: { g, mySym, canMove, onMove(i), p1, p2 (người cầm X / O), turnText }
    render(o) {
      this.o = o; const g = o.g, N = CARO.N, last = g.moves[g.moves.length - 1], line = new Set(g.line || []);
      let h = '';
      for (let i = 0; i < N * N; i++) {
        const v = g.b[i];
        h += `<button class="ca-cell ${v === 1 ? 'x' : v === 2 ? 'o' : ''} ${i === last ? 'last' : ''} ${line.has(i) ? 'win' : ''}" data-i="${i}" ${v || !o.canMove ? 'tabindex="-1"' : ''} aria-label="Ô ${((i / N) | 0) + 1}-${i % N + 1}">${v === 1 ? '<i>✕</i>' : v === 2 ? '<i>◯</i>' : ''}</button>`;
      }
      const bd = $('#caBoard'); bd.innerHTML = h; bd.classList.toggle('mine', !!o.canMove); bd.dataset.sym = o.mySym;
      bd.onclick = e => { const c = e.target.closest('.ca-cell'); if (!c || !this.o.canMove) return; const i = +c.dataset.i; if (this.o.g.b[i]) return; Sfx.tick(); this.o.onMove(i); };
      const side = (p, sym) => p ? `<div class="ca-who ${!g.winner && !g.draw && g.turn === sym ? 'turn' : ''}">${avH(p, 'sm')}<div><b>${esc(p.name)}</b><small>${sym === 1 ? '✕ đi trước' : '◯ đi sau'}${p.note ? ' · ' + esc(p.note) : ''}</small></div><span class="ca-sym ${sym === 1 ? 'x' : 'o'}">${sym === 1 ? '✕' : '◯'}</span></div>` : '';
      $('#caP1').innerHTML = side(o.p1, 1); $('#caP2').innerHTML = side(o.p2, 2);
      $('#caTurn').innerHTML = o.turnText || '';
    },
    msg(t, cls = 'info') { const el = $('#caMsg'); el.textContent = t; el.className = 'play-msg ' + cls; },
  };
  const CaSolo = {
    s: null, token: 0,
    opt: { level: store.get('hp_ca_l', 'normal'), first: store.get('hp_ca_f', 1) },
    ready() {
      this.stop();
      showView('caro'); $('#caSetup').hidden = false; $('#caPlay').hidden = true;
      $$('#caLevel button').forEach(b => { b.classList.toggle('active', b.dataset.l === this.opt.level); b.onclick = () => { this.opt.level = b.dataset.l; store.set('hp_ca_l', b.dataset.l); this.ready(); }; });
      $$('#caFirst button').forEach(b => { b.classList.toggle('active', +b.dataset.f === this.opt.first); b.onclick = () => { this.opt.first = +b.dataset.f; store.set('hp_ca_f', this.opt.first); this.ready(); }; });
      const st = store.get('hp_ca_stats', {}), lv = st[this.opt.level] || { w: 0, l: 0, d: 0 };
      $('#caRecord').textContent = `Thành tích với máy (${CA_LV[this.opt.level]}): thắng ${lv.w} · thua ${lv.l} · hòa ${lv.d}`;
    },
    stop() { this.token++; clearTimeout(this.t); Peek.hide(); },
    start() {
      this.stop();
      const mySym = this.opt.first === 0 ? (Math.random() < .5 ? 1 : 2) : this.opt.first;
      this.s = { g: CARO.newGame(), mySym, level: this.opt.level, recorded: false, thinking: false };
      $('#caSetup').hidden = true; $('#caPlay').hidden = false; $('#caChat').hidden = true;
      $('#btnCaUndo').hidden = false; $('#btnCaNew').textContent = 'Ván mới';
      CaView.msg(mySym === 1 ? 'Bạn cầm ✕ đi trước, đặt quân đi!' : 'Máy đi trước, bạn cầm ◯', 'info');
      this.update();
    },
    update() {
      const s = this.s, g = s.g, myTurn = !g.winner && !g.draw && g.turn === s.mySym && !s.thinking;
      const me = { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), frame: Auth.user.frame }, bot = { name: `Máy · ${CA_LV[s.level]}`, avatar: '🤖', note: s.thinking ? 'đang nghĩ' : '' };
      CaView.render({ g, mySym: s.mySym, canMove: myTurn, onMove: i => this.move(i), p1: s.mySym === 1 ? me : bot, p2: s.mySym === 2 ? me : bot,
        turnText: g.winner || g.draw ? '🏁 Hết ván' : myTurn ? '<b>Lượt của bạn</b>' : '<b>Máy đang nghĩ…</b>' });
      $('#btnCaUndo').disabled = s.thinking || g.moves.length < (s.mySym === 1 ? 1 : 2);
      $('#btnCaQuit').disabled = !!(g.winner || g.draw);
      if (g.winner || g.draw) return this.finish();
      if (!myTurn && !s.thinking) this.botTurn();
    },
    move(i) {
      const s = this.s; if (!s || s.thinking || s.g.turn !== s.mySym) return;
      if (!CARO.play(s.g, i)) return;
      CaView.msg(''); this.update();
    },
    botTurn() {
      const s = this.s, tk = this.token; s.thinking = true; this.update();
      Peek.show('Máy đang tính nước…');
      this.t = setTimeout(() => {
        if (tk !== this.token || this.s !== s) return;
        const i = CARO.botMove(s.g, s.level);
        s.thinking = false; CARO.play(s.g, i); Sfx.tick && Sfx.tick();
        this.update();
      }, 380 + Math.random() * 300);
    },
    undo() {
      const s = this.s; if (!s || s.thinking) return;
      const g = s.g, turnOf = () => g.moves.length % 2 === 0 ? 1 : 2;
      if (!g.moves.length) return;
      const pop = () => { const i = g.moves.pop(); g.b[i] = 0; };
      pop(); while (g.moves.length && turnOf() !== s.mySym) pop();      // lùi về lượt của mình
      g.turn = turnOf(); g.winner = 0; g.line = null; g.draw = false; g.reason = '';
      s.recorded = false; CaView.msg('Đã đi lại', 'info'); this.update();
    },
    quit() { const s = this.s; if (!s || s.g.winner || s.g.draw) return; if (!confirm('Bỏ cuộc ván này?')) return; s.g.winner = 3 - s.mySym; s.g.reason = 'Bạn bỏ cuộc'; this.update(); },
    finish() {
      const s = this.s; if (s.recorded) return; s.recorded = true;
      const g = s.g, won = g.winner === s.mySym, draw = g.draw;
      const st = store.get('hp_ca_stats', {}), lv = st[s.level] || { w: 0, l: 0, d: 0 };
      if (draw) lv.d++; else if (won) lv.w++; else lv.l++;
      st[s.level] = lv; store.set('hp_ca_stats', st);
      Stats.record({ won, words: 0, lang: 'caro', chain: 0, online: false });
      won ? Sfx.win() : draw ? Sfx.ok() : Sfx.lose();
      CaView.msg(won ? 'Bạn thắng! 5 quân liền nhau 🎉' : draw ? 'Hòa, kín bàn rồi' : (g.reason || 'Máy nối được 5 quân'), won ? 'ok' : 'err');
      setTimeout(() => showResult({ art: won ? '🏆' : draw ? '🤝' : '🙈', title: won ? Fun.pick('win', 'Bạn thắng!') : draw ? 'Hòa cờ' : Fun.pick('lose', 'Máy thắng rồi'),
        text: `${won ? 'Bạn đã hạ máy' : draw ? 'Hòa với máy' : 'Máy thắng'} ở mức ${CA_LV[s.level]} sau ${g.moves.length} nước.`,
        again: () => this.start(), againLabel: 'Ván mới', closeLabel: 'Xem lại bàn' }), 700);
    },
  };

  /* ================= Sudoku ================= */
  const SD_LV = ['', 'Dễ', 'Vừa', 'Khó', 'Siêu khó'];
  const fmtT = s => `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`;
  const Sudoku = {
    data: null, s: null, sel: -1, note: false, timer: null, level: +store.get('hp_sd_lv', 1),
    async load() {
      if (this.data) return this.data;
      const r = await fetch('sudoku.json'); if (!r.ok) throw new Error('load');
      return (this.data = await r.json());
    },
    rec() { return store.get('hp_sd_rec', {}); },
    async ready() {
      this.stop(); showView('sudoku'); $('#sdSetup').hidden = false; $('#sdPlay').hidden = true;
      const rec = this.rec();
      $$('#sdLevel button').forEach(b => {
        const l = +b.dataset.l, r = rec[l];
        b.classList.toggle('active', l === this.level);
        b.querySelector('[data-rec]').textContent = r && r.best ? `nhanh nhất ${fmtT(r.best)}` : 'chưa giải';
        b.onclick = () => { this.level = l; store.set('hp_sd_lv', l); this.ready(); };
      });
      const cur = store.get('hp_sd_cur', null);
      $('#btnSdResume').hidden = !cur;
      if (cur) $('#btnSdResume').textContent = `Chơi tiếp ván dở (${SD_LV[cur.lv]} · ${fmtT(cur.time)})`;
    },
    stop() { clearInterval(this.timer); this.timer = null; },
    async start(resume) {
      let s = resume ? store.get('hp_sd_cur', null) : null;
      if (!s) {
        try { await this.load(); } catch (e) { return toast('Chưa tải được đề Sudoku, thử lại nhé'); }
        const list = this.data[this.level], played = store.get('hp_sd_played', {});
        const seen = new Set(played[this.level] || []);
        let pool = list.map((_, i) => i).filter(i => !seen.has(i));
        if (!pool.length) { pool = list.map((_, i) => i); played[this.level] = []; }
        const idx = pool[(Math.random() * pool.length) | 0];
        played[this.level] = [...(played[this.level] || []), idx]; store.set('hp_sd_played', played);
        const given = SUDOKU.unpack(list[idx]);
        s = { lv: this.level, idx, given, cur: given.slice(), notes: new Array(81).fill(0), err: 0, hints: 3, hinted: [], time: 0 };
      }
      s.sol = SUDOKU.solve(s.given); s.undo = [];
      this.s = s; this.sel = s.cur.findIndex(v => !v); this.note = false;
      $('#sdSetup').hidden = true; $('#sdPlay').hidden = false; $('#sdLvName').textContent = SD_LV[s.lv];
      this.build(); this.render(); this.save();
      this.stop(); this.timer = setInterval(() => {
        if (!this.s || this.s.done || document.hidden || $('#view-sudoku').hidden || document.querySelector('dialog[open]')) return;
        this.s.time++; $('#sdTime').textContent = fmtT(this.s.time); if (this.s.time % 5 === 0) this.save();
      }, 1000);
    },
    save() { const s = this.s; if (!s || s.done) return; const { sol, undo, ...keep } = s; store.set('hp_sd_cur', keep); },
    build() {
      let h = ''; for (let i = 0; i < 81; i++) h += `<button class="sd-cell" data-i="${i}" role="gridcell"></button>`;
      $('#sdBoard').innerHTML = h;
      $('#sdBoard').onclick = e => { const c = e.target.closest('.sd-cell'); if (!c) return; this.sel = +c.dataset.i; this.render(); };
      $('#sdPad').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button class="sd-num" data-d="${d}"><b>${d}</b><small></small></button>`).join('');
      $('#sdPad').onclick = e => { const b = e.target.closest('.sd-num'); if (b) this.input(+b.dataset.d); };
    },
    render() {
      const s = this.s, sel = this.sel, sv = sel >= 0 ? s.cur[sel] : 0, { ROW, COL, BOX } = SUDOKU;
      const cells = $('#sdBoard').children, hinted = new Set(s.hinted);
      for (let i = 0; i < 81; i++) {
        const v = s.cur[i], el = cells[i];
        const peer = sel >= 0 && i !== sel && (ROW[i] === ROW[sel] || COL[i] === COL[sel] || BOX[i] === BOX[sel]);
        el.className = 'sd-cell' + (s.given[i] ? ' given' : '') + (i === sel ? ' sel' : '') + (peer ? ' peer' : '') +
          (v && sv && v === sv && i !== sel ? ' same' : '') + (v && v !== s.sol[i] ? ' bad' : '') + (hinted.has(i) ? ' hinted' : '') +
          (COL[i] % 3 === 2 && COL[i] < 8 ? ' br' : '') + (ROW[i] % 3 === 2 && ROW[i] < 8 ? ' bb' : '');
        if (v) el.innerHTML = `<b>${v}</b>`;
        else if (s.notes[i]) el.innerHTML = '<i class="sd-notes">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<span>${s.notes[i] & (1 << d) ? d : ''}</span>`).join('') + '</i>';
        else el.innerHTML = '';
        el.setAttribute('aria-label', `Hàng ${ROW[i] + 1} cột ${COL[i] + 1}${v ? ', số ' + v : ', trống'}`);
      }
      const cnt = new Array(10).fill(0); s.cur.forEach((v, i) => { if (v && v === s.sol[i]) cnt[v]++; });
      $$('#sdPad .sd-num').forEach(b => { const d = +b.dataset.d, left = 9 - cnt[d]; b.querySelector('small').textContent = left || ''; b.classList.toggle('full', !left); b.classList.toggle('same', d === sv); });
      $('#sdErr').textContent = s.err; $('#sdHintsLeft').textContent = s.hints; $('#sdHintBadge').textContent = s.hints;
      $('#sdTime').textContent = fmtT(s.time);
      $('#sdNoteState').textContent = this.note ? 'BẬT' : 'TẮT'; $('#btnSdNote').classList.toggle('on', this.note);
      $('#btnSdHint').disabled = !s.hints || s.done; $('#btnSdUndo').disabled = !s.undo.length || s.done;
    },
    push(i) { const s = this.s; s.undo.push({ i, v: s.cur[i], n: s.notes.slice() }); if (s.undo.length > 200) s.undo.shift(); },
    input(d) {
      const s = this.s, i = this.sel; if (!s || s.done || i < 0 || s.given[i] || (s.cur[i] && s.cur[i] === s.sol[i])) return;
      if (this.note) {
        if (s.cur[i]) return;
        this.push(i); s.notes[i] ^= 1 << d; Sfx.tick && Sfx.tick();
      } else {
        if (s.cur[i] === d) return;
        this.push(i); s.cur[i] = d; s.notes[i] = 0;
        if (d !== s.sol[i]) { s.err++; Sfx.bad(); }
        else { for (const p of SUDOKU.PEERS[i]) s.notes[p] &= ~(1 << d); Sfx.ok(); }
      }
      this.render(); this.save(); this.check();
    },
    erase() { const s = this.s, i = this.sel; if (!s || s.done || i < 0 || s.given[i] || (s.cur[i] && s.cur[i] === s.sol[i])) return; if (!s.cur[i] && !s.notes[i]) return; this.push(i); s.cur[i] = 0; s.notes[i] = 0; this.render(); this.save(); },
    undoMove() { const s = this.s; if (!s || s.done || !s.undo.length) return; const u = s.undo.pop(); s.cur[u.i] = u.v; s.notes = u.n; this.sel = u.i; this.render(); this.save(); },
    hint() {
      const s = this.s; if (!s || s.done) return;
      if (!s.hints) return toast('Hết lượt gợi ý cho màn này rồi');
      let i = this.sel;
      if (i < 0 || s.given[i] || s.cur[i] === s.sol[i]) {
        // chọn ô dễ suy ra nhất: ít ứng viên nhất
        let best = 10; i = -1;
        for (let k = 0; k < 81; k++) if (s.cur[k] !== s.sol[k]) {
          const used = new Set(SUDOKU.PEERS[k].map(p => s.cur[p] === s.sol[p] ? s.cur[p] : 0)); const c = 9 - [...used].filter(Boolean).length;
          if (c < best) { best = c; i = k; }
        }
      }
      if (i < 0) return;
      this.push(i); s.cur[i] = s.sol[i]; s.notes[i] = 0; s.hints--; s.hinted.push(i); this.sel = i;
      for (const p of SUDOKU.PEERS[i]) s.notes[p] &= ~(1 << s.sol[i]);
      Sfx.ok(); this.render(); this.save(); this.check();
    },
    move(dr, dc) { let i = this.sel < 0 ? 40 : this.sel; const r = (((i / 9) | 0) + dr + 9) % 9, c = (i % 9 + dc + 9) % 9; this.sel = r * 9 + c; this.render(); },
    check() {
      const s = this.s; if (s.cur.some((v, i) => v !== s.sol[i])) return;
      s.done = true; this.stop(); store.del ? store.del('hp_sd_cur') : store.set('hp_sd_cur', null);
      const rec = this.rec(), r = rec[s.lv] || { best: 0, solved: 0 }, newBest = !r.best || s.time < r.best;
      r.solved++; if (newBest) r.best = s.time; rec[s.lv] = r; store.set('hp_sd_rec', rec);
      Sfx.win(); this.render();
      setTimeout(() => showResult({ art: '🏆', title: newBest ? 'Kỷ lục mới!' : Fun.pick('win', 'Giải xong rồi!'),
        text: `Sudoku ${SD_LV[s.lv]} · ${fmtT(s.time)} · sai ${s.err} lần · dùng ${3 - s.hints}/3 gợi ý. Đã giải ${r.solved} màn mức này.`,
        again: () => this.start(), againLabel: 'Màn mới', closeLabel: 'Xem lại bàn' }), 500);
    },
  };

  /* ================= 2048 ================= */
  const G2_LV = { 5: 'Dễ 5×5', 4: 'Thường 4×4', 3: 'Khó 3×3' };
  const G2View = {
    els: new Map(), n: 0,
    reset(n) { this.n = n; this.els.clear(); const b = $('#g2Board'); b.style.setProperty('--n', n); b.innerHTML = '<div class="g2-grid">' + '<i></i>'.repeat(n * n) + '</div><div class="g2-tiles"></div>'; },
    render(g) {
      if (this.n !== g.n || !$('#g2Board .g2-tiles')) this.reset(g.n);
      const layer = $('#g2Board .g2-tiles'), alive = new Set(), n = g.n;
      const pos = (el, i) => { el.style.setProperty('--r', (i / n) | 0); el.style.setProperty('--c', i % n); };
      const make = t => { const el = document.createElement('div'); el.className = 'g2-tile'; el.innerHTML = `<span>${t.v}</span>`; el.dataset.v = t.v > 4096 ? 'big' : t.v; el.style.setProperty('--d', String(t.v).length); layer.appendChild(el); this.els.set(t.id, el); return el; };
      g.cells.forEach((t, i) => {
        if (!t) return;
        alive.add(t.id);
        let el = this.els.get(t.id);
        if (t.from) {
          for (const f of t.from) { const old = this.els.get(f); if (old) { pos(old, i); old.style.zIndex = 1; setTimeout(() => old.remove(), 120); this.els.delete(f); } }
        }
        if (!el) { el = make(t); el.classList.add(t.from ? 'pop' : 'new'); if (t.from) el.style.animationDelay = '90ms'; }
        pos(el, i);
      });
      for (const [id, el] of this.els) if (!alive.has(id)) { el.remove(); this.els.delete(id); }
    },
  };
  const G2Solo = {
    s: null, size: +store.get('hp_g2_n', 4),
    best() { return store.get('hp_g2_best', {}); },
    ready() {
      showView('g2048'); $('#g2Setup').hidden = false; $('#g2Play').hidden = true;
      $$('#g2Size button').forEach(b => { b.classList.toggle('active', +b.dataset.n === this.size); b.onclick = () => { this.size = +b.dataset.n; store.set('hp_g2_n', this.size); this.ready(); }; });
      const bs = this.best();
      $('#g2Record').textContent = `Kỷ lục: Dễ ${bs[5] || 0} · Thường ${bs[4] || 0} · Khó ${bs[3] || 0}`;
    },
    stop() { this.s = null; },
    start() {
      const g = G2048.newGame(this.size);
      this.s = { g, undo: [], undoLeft: 3, hit2048: false, over: false };
      $('#g2Setup').hidden = true; $('#g2Play').hidden = false; $('#g2Rivals').hidden = true; $('#g2Chat').hidden = true; $('#g2ClockBox').hidden = true;
      $('#btnG2Undo').hidden = false; $('#btnG2New').textContent = 'Ván mới'; $('#g2Best').previousElementSibling.textContent = 'Kỷ lục';
      G2View.reset(g.n); this.msg(`${G2_LV[g.n]} · vuốt hoặc dùng phím mũi tên`, 'info'); this.update();
    },
    msg(t, c = 'info') { const el = $('#g2Msg'); el.textContent = t; el.className = 'play-msg ' + c; },
    update() {
      const s = this.s, g = s.g, bs = this.best();
      G2View.render(g);
      $('#g2Score').textContent = g.score; $('#g2Best').textContent = Math.max(bs[g.n] || 0, g.score);
      $('#g2UndoLeft').textContent = `(${s.undoLeft})`; $('#btnG2Undo').disabled = !s.undoLeft || !s.undo.length || s.over;
    },
    move(dir) {
      const s = this.s; if (!s || s.over) return;
      const snap = G2048.snapshot(s.g), r = G2048.move(s.g, dir);
      if (!r.moved) return;
      s.undo = [snap]; if (r.gained) Sfx.tick && Sfx.tick();
      this.update();
      const bs = this.best(); if (s.g.score > (bs[s.g.n] || 0)) { bs[s.g.n] = s.g.score; store.set('hp_g2_best', bs); }
      if (!s.hit2048 && s.g.max >= 2048) {
        s.hit2048 = true; Sfx.win();
        showResult({ art: '🏆', title: 'Chạm mốc 2048!', text: `Quá đỉnh! ${s.g.score} điểm. Chơi tiếp để lên 4096 và phá kỷ lục nhé.`, again: () => {}, againLabel: 'Chơi tiếp', closeLabel: 'Ngắm bàn' });
      }
      if (s.g.over) this.finish();
    },
    undo() { const s = this.s; if (!s || s.over || !s.undoLeft || !s.undo.length) return; G2048.restore(s.g, s.undo.pop()); s.undoLeft--; G2View.reset(s.g.n); this.update(); },
    finish() {
      const s = this.s; s.over = true; this.update(); Sfx.lose();
      const bs = this.best();
      setTimeout(() => showResult({ art: s.g.max >= 2048 ? '🏆' : '😵', title: 'Hết đường đi rồi', text: `${G2_LV[s.g.n]}: ${s.g.score} điểm, ô lớn nhất ${s.g.max}. Kỷ lục: ${bs[s.g.n] || s.g.score}.`, again: () => this.start(), againLabel: 'Ván mới', closeLabel: 'Xem lại bàn' }), 600);
    },
  };
  // điều khiển 2048: phím + vuốt (dùng chung chơi đơn và đua online)
  const g2Move = dir => { const r = Room.current; if (r && r.view === 'g2048') r.g2Move(dir); else G2Solo.move(dir); };

  /* ================= Tây Du Ký Connect (nối hình) ================= */
  // 24 nhân vật trong img/tdk.webp (theo thứ tự ô), bàn 9×16 = 144 ô, mỗi nhân vật 6 ô
  const TDK_NAMES = ['Tôn Ngộ Không', 'Đường Tăng', 'Trư Bát Giới', 'Sa Tăng', 'Bạch Long Mã', 'Na Tra',
    'Phật Tổ', 'Quan Âm', 'Ngọc Hoàng', 'Thái Thượng Lão Quân', 'Nhị Lang Thần', 'Thổ Địa',
    'Ngưu Ma Vương', 'Thiết Phiến Công Chúa', 'Bạch Cốt Tinh', 'Hồng Hài Nhi', 'Kim Giác Đại Vương', 'Ngân Giác Đại Vương',
    'Hắc Hùng Tinh', 'Ngọc Thố', 'Long Vương', 'Phán Quan', 'Kim Sí Đại Bàng', 'Hồ Ly Tinh'];
  const OT_LEVELS = 10, OT_TYPES = TDK_NAMES.length, OT_R = 9, OT_C = 16, OT_TH = 323 / 296;   // tỉ lệ cao/rộng của ô
  const otTile = t => `<i class="ot-pic" style="background-position:${((t - 1) * 100 / (OT_TYPES - 1)).toFixed(3)}% 0"></i>`;
  const isTouch = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
  const Onet = {
    s: null, timer: null, start0: 1,
    rec() { return store.get('hp_ot', { best: 0, maxLv: 1 }); },
    ready() {
      this.stop(); showView('onet'); $('#otSetup').hidden = false; $('#otPlay').hidden = true;
      $$('#otSetup .ot-intro-art .ot-pic').forEach(x => x.style.backgroundPosition = '0% 0');
      const rec = this.rec(); this.start0 = Math.min(this.start0, rec.maxLv);
      $('#otLevels').innerHTML = ONET.LEVELS.map((l, i) => `<button class="ot-lv ${i + 1 === this.start0 ? 'active' : ''} ${i + 1 > rec.maxLv ? 'locked' : ''}" data-l="${i + 1}"><b>${i + 1}</b><small>${l.name}</small>${i + 1 > rec.maxLv ? '<em>🔒</em>' : ''}</button>`).join('');
      $$('#otLevels .ot-lv').forEach(b => b.onclick = () => { const l = +b.dataset.l; if (l > rec.maxLv) return toast('Qua các cấp trước để mở cấp này nhé 🔒'); this.start0 = l; this.ready(); });
      $('#otRecord').textContent = `Điểm cao nhất: ${rec.best} · đã tới cấp ${rec.maxLv}/${OT_LEVELS} · mỗi cấp ${fmtT(CFG.onetSeconds || 360)}`;
    },
    stop() { clearInterval(this.timer); this.timer = null; if (this.s) this.s.paused = true; this.immersive(false); },
    // điện thoại: chơi toàn màn hình, nằm ngang
    immersive(on) {
      document.body.classList.toggle('ot-immersive', !!on);
      const vp = document.querySelector('meta[name=viewport]');
      if (vp) vp.setAttribute('content', on ? 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover' : 'width=device-width, initial-scale=1, viewport-fit=cover');
      if (on) this.orient();
      else {
        document.body.classList.remove('ot-portrait');
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
        try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch { /* bỏ qua */ }
      }
    },
    goFull() {
      const el = document.documentElement;
      if (!el.requestFullscreen) return Promise.resolve(false);
      return el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape').then(() => true) : true).catch(() => false);
    },
    orient() {
      const portrait = document.body.classList.contains('ot-immersive') && window.innerHeight > window.innerWidth;
      document.body.classList.toggle('ot-portrait', portrait);
      if (this.s) this.s.rotWait = portrait;
      this.fit();
    },
    fit() {
      const s = this.s, st = $('#otStage'), bd = $('#otBoard');
      if (!s || !s.g || $('#otPlay').hidden) return;
      const imm = document.body.classList.contains('ot-immersive'), gap = imm ? 2 : 3;
      const W = st.clientWidth - (imm ? 8 : 14);
      const H = imm ? st.clientHeight - 8 : Math.max(300, window.innerHeight - 250);
      // cột: 2 mép 0.45 ô + C ô; hàng: 2 mép 0.35 ô + R ô cao OT_TH
      let ts = Math.min((W - gap * (OT_C + 1)) / (OT_C + 0.9), (H - gap * (OT_R + 1)) / (OT_R * OT_TH + 0.7));
      ts = Math.max(14, Math.min(66, Math.floor(ts)));
      const e = Math.round(ts * 0.45), er = Math.round(ts * 0.35), th = Math.round(ts * OT_TH);
      bd.style.gap = gap + 'px';
      bd.style.gridTemplateColumns = `${e}px repeat(${OT_C}, ${ts}px) ${e}px`;
      bd.style.gridTemplateRows = `${er}px repeat(${OT_R}, ${th}px) ${er}px`;
    },
    start() {
      this.s = { lv: this.start0, score: 0, lives: 10 };
      $('#otSetup').hidden = true; $('#otPlay').hidden = false;
      if (isTouch()) { this.immersive(true); this.goFull().then(() => setTimeout(() => this.orient(), 300)); }
      this.level();
    },
    level() {
      const s = this.s, R = OT_R, C = OT_C;
      s.g = ONET.make(R, C, OT_TYPES); s.sel = -1; s.hints = 3; s.shuf = 3; s.total = (CFG.onetSeconds || 360) * 1000; s.left = s.total; s.paused = false; s.busy = false; s.over = false;
      s.lvIdx = (s.lv - 1) % ONET.LEVELS.length;
      $('#otPause').hidden = true; $('#otBoard').classList.remove('blur'); $('#otGrav').textContent = ONET.LEVELS[s.lvIdx].name;
      this.renderBoard(); this.hud(); this.fit(); requestAnimationFrame(() => this.fit());
      clearInterval(this.timer); let last = Date.now();
      this.timer = setInterval(() => {
        const now = Date.now(), dt = now - last; last = now;
        if (!this.s || s.paused || s.over || s.rotWait || document.hidden || $('#view-onet').hidden || document.querySelector('dialog[open]')) return;
        s.left -= dt; this.hudTime();
        if (s.left <= 0) this.timeout();
      }, 200);
    },
    hud() {
      const s = this.s;
      $('#otLv').textContent = String(s.lv).padStart(2, '0'); $('#otScore').textContent = s.score.toLocaleString('vi-VN');
      $('#otLives').textContent = s.lives; $('#otShuf').textContent = s.shuf; $('#otHints').textContent = s.hints;
      $('#btnOtShuffle').disabled = !s.shuf; $('#btnOtHint').disabled = !s.hints;
      $$('.ot-peach i').forEach((x, k) => x.classList.toggle('off', s.lives <= k * 3));
      this.hudTime();
    },
    hudTime() { const s = this.s, p = Math.max(0, s.left / s.total); $('#otBar').style.width = (p * 100).toFixed(2) + '%'; $('#otBar').classList.toggle('low', p < .2); $('#otSec').textContent = fmtT(Math.max(0, Math.ceil(s.left / 1000))); },
    renderBoard() {
      const g = this.s.g, el = $('#otBoard');
      el.style.setProperty('--cols', g.W); el.style.setProperty('--rows', g.H);
      let h = '';
      for (let p = 0; p < g.a.length; p++) {
        const r = (p / g.W) | 0, c = p % g.W, edge = r === 0 || c === 0 || r === g.H - 1 || c === g.W - 1;
        const v = g.a[p];
        h += edge ? `<span class="ot-c edge" data-p="${p}"></span>` : v ? `<button class="ot-c tile ${p === this.s.sel ? 'sel' : ''}" data-p="${p}" aria-label="${TDK_NAMES[v - 1]}" title="${TDK_NAMES[v - 1]}">${otTile(v)}</button>` : `<span class="ot-c" data-p="${p}"></span>`;
      }
      el.innerHTML = h;
      el.onclick = e => { const b = e.target.closest('.ot-c.tile'); if (b) this.pick(+b.dataset.p); };
    },
    cell(p) { return $(`#otBoard [data-p="${p}"]`); },
    pick(p) {
      const s = this.s; if (!s || s.busy || s.paused || s.over) return;
      if (s.sel === p) { s.sel = -1; this.cell(p).classList.remove('sel'); return; }
      if (s.sel < 0 || s.g.a[s.sel] !== s.g.a[p]) {
        if (s.sel >= 0) { this.cell(s.sel).classList.remove('sel'); if (s.g.a[s.sel] !== s.g.a[p]) Sfx.bad(); }
        s.sel = p; this.cell(p).classList.add('sel'); Sfx.tick && Sfx.tick(); return;
      }
      const path = ONET.path(s.g, s.sel, p);
      if (!path) { Sfx.bad(); this.cell(s.sel).classList.remove('sel'); s.sel = p; this.cell(p).classList.add('sel'); this.cell(p).classList.add('nope'); setTimeout(() => this.cell(p) && this.cell(p).classList.remove('nope'), 300); return; }
      const a = s.sel; s.sel = -1; s.busy = true;
      this.zap(path); this.cell(a).classList.add('gone'); this.cell(p).classList.add('gone'); Sfx.ok();
      setTimeout(() => {
        ONET.remove(s.g, a, p, s.lvIdx); s.score += 10 * (1 + ((s.lv - 1) / 3 | 0)); s.busy = false;
        $$('#otBoard .hint').forEach(x => x.classList.remove('hint'));
        this.renderBoard(); this.hud();
        if (!s.g.left) return this.clear();
        if (!ONET.anyMove(s.g)) { ONET.shuffle(s.g); this.renderBoard(); toast('Hết đường nối, bàn tự đổi vị trí ☯'); }
      }, 260);
    },
    zap(path) {
      const svg = $('#otZap'), box = $('#otStage').getBoundingClientRect();
      const pt = p => { const r = this.cell(p).getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2]; };
      const pts = path.map(pt); let d = '';
      for (let k = 0; k < pts.length - 1; k++) {
        const [x1, y1] = pts[k], [x2, y2] = pts[k + 1], len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.round(len / 18));
        if (!k) d += `M${x1},${y1}`;
        for (let j = 1; j <= n; j++) {
          const t = j / n, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t, j2 = j === n ? 0 : (Math.random() - .5) * 8;
          d += ` L${(x + (y1 === y2 ? 0 : j2)).toFixed(1)},${(y + (x1 === x2 ? 0 : j2)).toFixed(1)}`;
        }
      }
      svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
      svg.innerHTML = `<path d="${d}" class="z1"/><path d="${d}" class="z2"/>`;
      svg.classList.remove('on'); void svg.getBoundingClientRect(); svg.classList.add('on');
      clearTimeout(this.zt); this.zt = setTimeout(() => { svg.innerHTML = ''; svg.classList.remove('on'); }, 420);
    },
    hint() {
      const s = this.s; if (!s || s.paused || s.over || s.busy) return;
      if (!s.hints) return toast('Hết gợi ý ở cấp này rồi');
      const m = ONET.anyMove(s.g); if (!m) return;
      s.hints--; this.hud(); m.forEach(p => this.cell(p).classList.add('hint'));
    },
    shuffle() {
      const s = this.s; if (!s || s.paused || s.over || s.busy || !s.shuf) return;
      s.shuf--; s.sel = -1; ONET.shuffle(s.g); this.renderBoard(); this.hud(); Sfx.tick && Sfx.tick();
    },
    pause(on) { const s = this.s; if (!s || s.over) return; s.paused = on; $('#otPause').hidden = !on; $('#otBoard').classList.toggle('blur', on); },
    clear() {
      const s = this.s; s.over = true; clearInterval(this.timer);
      const bonus = Math.ceil(s.left / 1000) * 5 + s.lv * 100; s.score += bonus; this.hud();
      const rec = this.rec(); rec.maxLv = Math.max(rec.maxLv, Math.min(OT_LEVELS, s.lv + 1)); rec.best = Math.max(rec.best, s.score); store.set('hp_ot', rec);
      Sfx.win();
      if (s.lv >= OT_LEVELS) return showResult({ art: '🏆', title: 'Thỉnh kinh thành công!', text: `Qua cả ${OT_LEVELS} cấp với ${s.score.toLocaleString('vi-VN')} điểm. Kỷ lục: ${rec.best.toLocaleString('vi-VN')}.`, again: () => { this.start0 = 1; this.start(); }, againLabel: 'Chơi lại từ đầu', closeLabel: 'Về màn chọn', onClose: () => this.ready() });
      showResult({ art: '🎉', title: `Qua cấp ${s.lv}!`, text: `Thưởng thời gian +${bonus}. Tổng ${s.score.toLocaleString('vi-VN')} điểm. Cấp ${s.lv + 1}: ${ONET.LEVELS[s.lv % ONET.LEVELS.length].name}.`,
        again: () => { s.lv++; this.level(); }, againLabel: `Chơi cấp ${s.lv + 1}`, closeLabel: 'Nghỉ đã', onClose: () => this.ready() });
    },
    timeout() {
      const s = this.s; s.over = true; clearInterval(this.timer); s.lives--; this.hud(); Sfx.lose();
      const rec = this.rec(); rec.best = Math.max(rec.best, s.score); store.set('hp_ot', rec);
      if (s.lives <= 0) return showResult({ art: '⏰', title: 'Hết mạng rồi', text: `Dừng ở cấp ${s.lv} với ${s.score.toLocaleString('vi-VN')} điểm. Kỷ lục: ${rec.best.toLocaleString('vi-VN')}.`, again: () => this.start(), againLabel: 'Chơi lại', closeLabel: 'Về màn chọn', onClose: () => this.ready() });
      showResult({ art: '⏰', title: 'Hết giờ!', text: `Mất 1 mạng, còn ${s.lives} mạng. Chơi lại cấp ${s.lv} với bàn mới nhé.`, again: () => this.level(), againLabel: 'Chơi lại cấp này', closeLabel: 'Thoát', onClose: () => this.ready() });
    },
  };

  const XqSolo = {
    s: null, token: 0,
    opt: { variant: store.get('hp_xq_v', 'tuong'), level: store.get('hp_xq_l', 'hard'), side: store.get('hp_xq_s', 1) },
    tab: (() => { const t = store.get('hp_xq_tab', 'bot'); return t === 'bot' && store.get('hp_xq_v', 'tuong') === 'up' ? 'up' : t; })(),
    ready() {
      this.stop(); XqPz.leave();
      showView('xq'); $('#xqPlay').hidden = true;
      $$('#xqTabs button').forEach(b => { b.classList.toggle('active', b.dataset.t === this.tab); b.onclick = () => { this.tab = b.dataset.t; store.set('hp_xq_tab', this.tab); this.ready(); }; });
      if (this.tab !== 'pz') { this.opt.variant = this.tab === 'up' ? 'up' : 'tuong'; store.set('hp_xq_v', this.opt.variant); }
      $('#xqVarNote').innerHTML = this.tab === 'up' ? '🎴 <b>Cờ úp</b>: trừ Tướng, mọi quân đều úp và xếp ngẫu nhiên. Quân úp đi nước đầu theo quân vốn đứng ở ô đó, đi xong mới lật ra quân thật.' : '♟️ <b>Cờ tướng</b> luật truyền thống, đấu với máy.';
      $('#xqSetup').hidden = this.tab === 'pz'; $('#xqPuzzles').hidden = this.tab !== 'pz';
      if (this.tab === 'pz') XqPz.list();
      $('#btnXqUndo').textContent = '↶ Đi lại'; $('#btnXqNew').textContent = 'Ván mới'; $('#btnXqResign').hidden = false; $('#btnPzNext').hidden = true;
      const pick = (id, key, attr, cast = x => x) => {
        $$(`#${id} button`).forEach(b => {
          b.classList.toggle('active', String(this.opt[key]) === b.dataset[attr]);
          b.onclick = () => { this.opt[key] = cast(b.dataset[attr]); store.set('hp_xq_' + key[0], this.opt[key]); this.ready(); };
        });
      };
      pick('xqVariant', 'variant', 'v'); pick('xqLevel', 'level', 'l'); pick('xqSide', 'side', 's', Number);
      const st = store.get('hp_xq_stats', {}), lv = st[this.opt.level] || { w: 0, l: 0, d: 0 };
      $('#xqRecord').textContent = `Thành tích với máy (${XQ_LEVEL_NAME[this.opt.level]}): thắng ${lv.w} · thua ${lv.l} · hòa ${lv.d}`;
    },
    stop() { this.token++; XqAI.cancel(); },
    start() {
      XqPz.leave(); $('#xqTabs').hidden = true; $('#btnXqUndo').textContent = '↶ Đi lại'; $('#btnXqNew').textContent = 'Ván mới'; $('#btnXqResign').hidden = false; $('#btnPzNext').hidden = true;
      const side = this.opt.side || (Math.random() < .5 ? 1 : -1);
      const g = XQ.newGame(this.opt.variant);
      this.s = { g, side, level: this.opt.level, variant: this.opt.variant, init: { b: Array.from(g.pos.b), secret: Array.from(g.pos.secret) }, moves: [], recorded: false };
      XqView.flipped = side < 0; XqView.clearSel(); XqView.hint = null; XqView.lastAnimKey = '';
      $('#xqSetup').hidden = true; $('#xqPlay').hidden = false; $('#xqChat').hidden = true;
      $('#btnXqUndo').hidden = false; $('#btnXqHint').hidden = false; $('#btnXqDraw').hidden = true; $('#btnXqNew').hidden = false;
      XqUI.msg(Fun.on() ? Fun.say('begin') : (side > 0 ? 'Bạn đi trước' : 'Máy đi trước'), 'info');
      this.update();
    },
    players() {
      const s = this.s, me = { name: Auth.user.name, avatar: avatarOf(Auth.user), side: s.side },
        bot = { name: `Máy · ${XQ_LEVEL_NAME[s.level]}`, avatar: '🤖', side: -s.side, thinking: s.thinking, note: s.thinking ? 'đang tính' : (s.variant === 'up' ? 'Cờ úp' : 'Cờ tướng') };
      return { me, bot };
    },
    update() {
      const s = this.s, g = s.g, { me, bot } = this.players();
      const myTurn = !g.result && g.pos.side === s.side && !s.thinking;
      XqView.render(g, { mySide: s.side, canMove: myTurn, onMove: (f, t) => this.move(f, t) });
      XqUI.bars(g, XqView.flipped === (s.side < 0) ? bot : me, XqView.flipped === (s.side < 0) ? me : bot);
      XqUI.moves(g);
      $('#btnXqUndo').disabled = s.thinking || g.history.length < 1;
      $('#btnXqHint').disabled = !myTurn;
      if (g.result) return this.finish();
      if (!myTurn && !s.thinking) this.aiTurn();
    },
    move(from, to) {
      const s = this.s, g = s.g;
      const rec = XQ.play(g, from, to);
      if (!rec) return XqUI.msg(Fun.pick('wrong', 'Nước đi không hợp lệ'), 'err');
      s.moves.push([from, to]);
      XqUI.sound(rec, true);
      if (rec.check) XqUI.msg(Fun.pick('xqCheck', 'Chiếu tướng!'), 'ok');
      else if (rec.cap) XqUI.msg(Fun.pick('ok', 'Ăn quân!') + ` · ăn ${XQ.NAMES[rec.cap]}`, 'ok');
      else if (rec.revealed) XqUI.msg(`Lật ra ${XQ.NAMES[rec.revealed]} ${rec.revealed === XQ.R ? '🔥' : ''}`, 'info');
      else XqUI.msg('');
      this.update();
    },
    async aiTurn() {
      const s = this.s, tk = this.token; s.thinking = true;
      XqUI.msg(Fun.pick('xqThink', 'Máy đang suy nghĩ…'), 'info'); Peek.show('Máy đang tính kế…');
      this.update();
      const t0 = Date.now();
      const mv = await XqAI.ask(s.g, s.level);
      await sleep(Math.max(0, 350 - (Date.now() - t0)));
      if (tk !== this.token || this.s !== s) return;
      s.thinking = false;
      if (!mv) { this.update(); return; }
      const rec = XQ.play(s.g, mv.from, mv.to);
      s.moves.push([mv.from, mv.to]);
      XqUI.sound(rec, false);
      if (rec && rec.check) XqUI.msg(Fun.pick('xqChecked', 'Bạn đang bị chiếu!'), 'err');
      else if (rec && rec.cap) XqUI.msg(Fun.pick('xqLost', 'Bị ăn quân!') + ` · mất ${XQ.NAMES[rec.cap]}`, 'err');
      else XqUI.msg(rec && rec.revealed ? `Máy lật ra ${XQ.NAMES[rec.revealed]}` : '', 'info');
      this.update();
    },
    async hint() {
      const s = this.s; if (!s || s.thinking || s.g.pos.side !== s.side) return;
      XqUI.msg(Fun.pick('hint', 'Gợi ý') + '…', 'info');
      $('#btnXqHint').disabled = true;
      const mv = await XqAI.ask(s.g, 'hard', true);
      if (!mv || this.s !== s) return;
      XqView.hint = mv; XqView.sel = mv.from;
      XqView.targets = XQ.legalMoves(s.g.pos).filter(m => m.from === mv.from).map(m => m.to);
      XqUI.msg(`${Fun.pick('hint', 'Gợi ý')}: ${XQ.notation(s.g.pos, mv.from, mv.to)}`, 'info');
      XqView.render(s.g, { mySide: s.side, canMove: true });
      $('#btnXqHint').disabled = false;
    },
    undo() {
      const s = this.s; if (!s || s.thinking) return;
      // lùi đến lượt của mình (thường là 2 nước: của máy và của mình)
      const n = s.g.history.length;
      if (!n) return;
      const sideAfter = k => k % 2 === 0 ? 1 : -1;
      let keep = n - 1;
      while (keep > 0 && sideAfter(keep) !== s.side) keep--;
      const pos = XQ.makePos(Int8Array.from(s.init.b), 1, s.variant, Int8Array.from(s.init.secret));
      const fresh = { pos, variant: s.variant, history: [], captured: { r: [], b: [] }, seen: new Map([[XQ.posKey(pos), 1]]), quiet: 0, result: null, keys: [XQ.posKey(pos)] };
      const mv = s.moves.slice(0, keep);
      for (const [f, t] of mv) XQ.play(fresh, f, t);
      s.g = fresh; s.moves = mv; s.recorded = false;
      this.token++; XqAI.cancel(); s.thinking = false;
      XqView.clearSel(); XqView.hint = null; XqView.lastAnimKey = '';
      XqUI.msg(Fun.on() ? `Đi lại nè ${Math.random() < .5 ? 'ní' : 'fen'}, lần này cẩn thận nha 😌` : 'Đã đi lại', 'info');
      this.update();
    },
    resign() {
      const s = this.s; if (!s || s.g.result) return;
      if (!confirm('Đầu hàng ván này?')) return;
      s.g.result = { winner: -s.side, reason: 'Bạn đầu hàng' };
      this.token++; XqAI.cancel(); s.thinking = false;
      this.update();
    },
    finish() {
      const s = this.s; if (s.recorded) return; s.recorded = true;
      const r = s.g.result, won = r.winner === s.side, draw = r.winner === 0;
      const st = store.get('hp_xq_stats', {}), lv = st[s.level] || { w: 0, l: 0, d: 0 };
      if (draw) lv.d++; else if (won) lv.w++; else lv.l++;
      st[s.level] = lv; store.set('hp_xq_stats', st);
      Stats.record({ won, words: 0, lang: 'xq', chain: 0, online: false });
      won ? Sfx.win() : draw ? Sfx.ok() : Sfx.lose();
      XqView.render(s.g, { mySide: s.side, canMove: false });
      showResult({
        art: won ? '🏆' : draw ? '🤝' : '🏳️',
        title: won ? Fun.pick('win', 'Bạn thắng!') : draw ? 'Hòa cờ' : Fun.pick('lose', 'Bạn thua rồi'),
        text: `${r.reason}. ${won ? 'Bạn đã hạ máy' : draw ? 'Hòa với máy' : 'Máy thắng'} ở mức ${XQ_LEVEL_NAME[s.level]} sau ${Math.ceil(s.g.history.length / 2)} nước.`,
        again: () => this.start(), againLabel: 'Chơi ván mới', closeLabel: 'Xem lại bàn cờ',
      });
    },
  };

  /* ================= Cờ cá ngựa: bàn cờ, xúc xắc ================= */
  const HORSE_SVG = '<svg viewBox="0 0 24 24"><path fill="#fff" d="M5 21.5h14v-2.4c0-3.6-.8-6.6-2.2-9.2-.9-1.7-1.4-3.4-1.6-5.4L14.6 2l-1.4 2.6c-2.7.3-5 1.7-6.6 3.9L4.4 11.2c-.5.7-.2 1.6.6 1.9l1 .4c.8.3 1.7.1 2.3-.5l1.6-1.5c.5 1.4.2 2.9-.8 4C7.4 17.1 5 18.6 5 21.5z"/><path d="M15.2 4.6c.4 2.4 1.3 4.4 2.3 6.3" stroke="rgba(0,0,0,.22)" stroke-width="1.3" fill="none" stroke-linecap="round"/><circle cx="11.2" cy="7.3" r="1" fill="#3b2a5c"/></svg>';
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const DICE_ROT = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [90, 0], 4: [-90, 0] };
  const LD_KEYS = ['r', 'b', 'y', 'g'];
  const LdView = {
    built: -1, rotSteps: 0, myColor: 0, pcs: {}, busy: Promise.resolve(), spin: 0, shown: null,
    // xoay toạ độ (tâm ô) theo chiều kim đồng hồ để màu của mình nằm góc dưới bên trái
    rot(y, x) { for (let k = 0; k < this.rotSteps; k++) [y, x] = [x, 15 - y]; return [y, x]; },
    // Bàn vẽ sẵn (img/ld-board.webp, 1024px): tâm 15 hàng/cột ô đo trên ảnh, đơn vị px
    GRID: [59, 124, 189, 254, 318, 383, 447, 512, 577, 643, 708, 773, 837, 902, 967],
    // 4 bệ tròn trong chuồng theo góc: trên trái (xanh lá), trên phải (đỏ), dưới phải (xanh dương), dưới trái (vàng)
    PLATS: [[[157, 174], [285, 174], [157, 296], [285, 296]], [[737, 174], [866, 174], [737, 296], [866, 296]],
      [[737, 757], [866, 757], [737, 879], [866, 879]], [[157, 757], [285, 757], [157, 879], [285, 879]]],
    gpx(v) {   // toạ độ lưới (tâm ô = k + .5) → px trên ảnh
      const G = this.GRID, k = v - .5, i = Math.max(0, Math.min(13, Math.floor(k)));
      return G[i] + (G[i + 1] - G[i]) * (k - i);
    },
    build() {
      if (this.built === 1) return; this.built = 1;
      $('#ldSvg').innerHTML = '';
      // 4 bệ tròn mỗi chuồng làm thành lớp riêng để nhún nhảy khi ra 1 / 6
      $('#ldPlats').innerHTML = this.PLATS.map((q, ci) => q.map(([x, y], h) =>
        `<i class="ld-plat" data-q="${ci}" style="left:${(x / 1024 * 100).toFixed(3)}%;top:${((y - 40) / 1024 * 100).toFixed(3)}%;background-position:${((ci * 4 + h) * 100 / 15).toFixed(3)}% 0"></i>`).join('')).join('');
      if (!Object.keys(this.pcs).length) {
        const pieces = $('#ldPieces');
        for (let c = 0; c < 4; c++) for (let h = 0; h < 4; h++) {
          const d = document.createElement('div'); d.className = 'ld-pc'; d.hidden = true;
          d.innerHTML = `<i class="sh"></i><img src="${IMG}ld-${LD_KEYS[c]}.webp" alt="" draggable="false">`;
          d.dataset.c = c; d.dataset.h = h;
          pieces.appendChild(d); this.pcs[c + ':' + h] = d;
        }
      }
    },
    // bàn đứng yên đúng như ảnh: Đỏ trên phải, Xanh dương dưới phải, Vàng dưới trái, Xanh lá trên trái
    orient(myColor) {
      this.myColor = myColor; this.rotSteps = 1;
      $('#ldRot').style.transform = 'none';
      this.build();
      $$('#ldPlats .ld-plat').forEach(e => e.classList.toggle('mine', +e.dataset.q === this.corner(myColor)));
      $('#ldBoard').dataset.me = this.corner(myColor);
    },
    corner(color) { return (color + this.rotSteps) % 4; },   // 0 trên trái, 1 trên phải, 2 dưới phải, 3 dưới trái
    place(el, rc, k = 0, n = 1) {
      let [r, c] = rc, px, py;
      // ngựa trong chuồng: đứng giữa bệ tròn
      for (let col = 0; col < 4 && px == null; col++) LUDO.BASE[col].forEach((b, h) => {
        if (px == null && b[0] === r && b[1] === c) { const [x, y] = this.PLATS[this.corner(col)][h]; px = x; py = y; }
      });
      if (px == null) {
        if (n > 1) { const a = k / n * Math.PI * 2; r += Math.sin(a) * .25; c += Math.cos(a) * .25; }
        const [y, x] = this.rot(r + .5, c + .5);
        px = this.gpx(x); py = this.gpx(y);
      }
      el.style.left = (px / 1024 * 100) + '%'; el.style.top = (py / 1024 * 100) + '%';
      el.style.zIndex = String(10 + Math.round(py / 1024 * 60));
    },
    // ra 1 hoặc 6: 4 bệ tròn của chuồng đó nhún nhảy, ngựa trong chuồng nhảy theo
    platFx(color, on) {
      const q = this.corner(color);
      $$('#ldPlats .ld-plat').forEach(e => e.classList.toggle('lift', on && +e.dataset.q === q));
      $$('#ldPieces .ld-pc').forEach(e => e.classList.toggle('ready', on && +e.dataset.c === color && e.dataset.yard === '1'));
      if (on) Sfx.tone([660, 880, 1100], .07, 'triangle', .05);
    },
    // vẽ ngựa theo trạng thái g; movable: danh sách nước đi của mình (để bấm)
    draw(g, movable, onPick) {
      this.build();
      $$('.ld-target', $('#ldPieces')).forEach(e => e.remove());
      const used = new Set();
      for (const c in g.horses) {
        const done = g.horses[c].map((p, h) => p >= LUDO.FINISH ? h : -1).filter(h => h >= 0);
        g.horses[c].forEach((p, h) => {
          const el = this.pcs[c + ':' + h]; used.add(el);
          el.hidden = false; el.className = 'ld-pc' + (p >= LUDO.FINISH ? ' done' : ''); el.dataset.yard = p < 0 ? '1' : '0';
          this.place(el, LUDO.cellOf(+c, h, p), p >= LUDO.FINISH ? done.indexOf(h) : 0, p >= LUDO.FINISH ? done.length : 1);
          el.onclick = null;
        });
      }
      Object.values(this.pcs).forEach(el => { if (!used.has(el)) el.hidden = true; });
      if (movable && movable.length) {
        const color = g.seats[g.turn].color;
        movable.forEach(m => {
          const el = this.pcs[color + ':' + m.h]; el.classList.add('can');
          const opts = movable.filter(x => x.h === m.h);
          el.onclick = () => {
            if (!onPick) return;
            if (opts.length === 1) return onPick(m.h, m.die);
            // ngựa này đi được nhiều kiểu: làm nổi các ô đích để chọn
            $$('.ld-target', $('#ldPieces')).forEach(t => t.classList.toggle('pick', +t.dataset.h === m.h));
            this.msg(`Chọn ô muốn tới: ${opts.map(o => '+' + o.die).join(' hoặc ')}`, 'info');
          };
          const t = document.createElement('div'); t.className = 'ld-target'; t.dataset.h = m.h;
          if (g.nd === 2) t.innerHTML = `<b>${m.die}</b>`;
          t.onclick = () => onPick && onPick(m.h, m.die);
          this.place(t, LUDO.cellOf(color, m.h, m.to)); t.style.zIndex = '6'; $('#ldPieces').appendChild(t);
        });
      }
    },
    // hiệu ứng bị đá: ngựa bay vèo về chuồng, nổ sao và câu chọc vui
    kickFx(last, victimName) {
      const box = $('#ldPieces'), k = this.pcs[last.kick.color + ':' + last.kick.h];
      if (!k) return;
      const from = { l: k.style.left, t: k.style.top };
      const fx = document.createElement('div'); fx.className = 'ld-kick'; fx.style.left = from.l; fx.style.top = from.t;
      const lines = Fun.on() ? Fun.say('ldKickFx', { who: victimName || 'bạn' }) : 'Bị đá về chuồng!';
      fx.innerHTML = `<b class="ring"></b><b class="ring r2"></b><span class="boom">💥</span>${'<i></i>'.repeat(10)}<span class="bubble">${esc(lines)}</span><span class="foot">🦶</span>`;
      box.appendChild(fx); setTimeout(() => fx.remove(), 2300);
      $('#ldBoard').classList.remove('shake'); void $('#ldBoard').offsetWidth; $('#ldBoard').classList.add('shake');
      // ngựa bị đá bay vòng cung rồi rơi vào chuồng
      const dst = document.createElement('div'); this.place(dst, LUDO.cellOf(last.kick.color, last.kick.h, -1));
      const W = box.clientWidth, H = box.clientHeight;
      const x0 = parseFloat(from.l) / 100 * W, y0 = parseFloat(from.t) / 100 * H, x1 = parseFloat(dst.style.left) / 100 * W, y1 = parseFloat(dst.style.top) / 100 * H;
      k.style.transition = 'none'; k.style.left = dst.style.left; k.style.top = dst.style.top; k.style.zIndex = '90';
      const frames = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14, x = x0 + (x1 - x0) * t - x1, y = y0 + (y1 - y0) * t - Math.sin(Math.PI * t) * H * .28 - y1;
        frames.push({ transform: `translate(calc(-50% + ${x}px), calc(-92% + ${y}px)) rotate(${t * 720}deg) scale(${1 + Math.sin(Math.PI * t) * .7})` });
      }
      const an = k.animate(frames, { duration: 950, easing: 'cubic-bezier(.3,.1,.5,1)' });
      an.onfinish = () => {
        k.style.transition = ''; k.style.zIndex = ''; this.place(k, LUDO.cellOf(last.kick.color, last.kick.h, -1));
        // rơi phịch xuống bệ: bụi tung + bệ rung
        const dust = document.createElement('div'); dust.className = 'ld-dust'; dust.style.left = dst.style.left; dust.style.top = dst.style.top;
        dust.innerHTML = '<i></i>'.repeat(8); box.appendChild(dust); setTimeout(() => dust.remove(), 900);
        const pl = $$('#ldPlats .ld-plat')[this.corner(last.kick.color) * 4 + last.kick.h];
        if (pl) pl.animate([{ opacity: 1, transform: 'translate(-50%,0) scale(1)' }, { opacity: 1, transform: 'translate(-50%,6%) scale(1.08,.9)' }, { opacity: 0, transform: 'translate(-50%,0) scale(1)' }], { duration: 500 });
        Sfx.tone([110, 70], .07, 'square', .06);
      };
      Sfx.tone([180, 120], .08, 'square', .08); setTimeout(() => Sfx.tone([900, 1200, 600, 300], .06, 'triangle', .06), 200);
    },
    // ngựa nhảy từng ô
    async walk(last) {
      const el = this.pcs[last.color + ':' + last.h]; if (!el) return;
      const steps = last.from < 0 ? [0] : Array.from({ length: last.to - last.from }, (_, i) => last.from + 1 + i);
      for (const p of steps) {
        this.place(el, LUDO.cellOf(last.color, last.h, p));
        el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop');
        Sfx.tone([420 + Math.min(p, 56) * 6], .04, 'triangle', .03);
        await sleep(150);
      }
      if (last.kick) { this.kickFx(last, last.victimName); await sleep(1000); }
      if (last.home) Sfx.tone([523, 659, 784, 1046], .1, 'triangle', .07);
    },
    setDiceCount(n) { $('#ldDice2').hidden = n !== 2; },
    face(i, val) { const el = $(i ? '#ldCube2' : '#ldCube'); el.style.backgroundPosition = `${((val - 1) * 20)}% 0`; },
    // xúc xắc rơi từ trên xuống khay gỗ, xoay rồi dừng đúng mặt (mặt trên cùng là số ra)
    async rollAnim(v, color, g) {
      const vals = Array.isArray(v) ? v : [v];
      this.platFx(0, false);
      const fx = $('#ldDfx'); fx.classList.remove('go'); void fx.offsetWidth; fx.classList.add('go');
      const land = 560, dur = 980;
      vals.forEach((val, i) => {
        const d = $(i ? '#ldDice2' : '#ldDice');
        d.classList.remove('idle', 'six', 'used', 'landed');
        let t = 0; clearInterval(d._spin);
        d._spin = setInterval(() => { this.face(i, 1 + Math.floor(Math.random() * 6)); if ((t += 60) > land + 120) clearInterval(d._spin); }, 60);
        const dx = (i ? 1 : -1) * (vals.length > 1 ? 6 : 0), sp = (i ? -1 : 1) * (540 + Math.random() * 180);
        d.animate([
          { transform: `translate(${dx * 3}px, -190px) rotate(${sp}deg) scale(1.25)`, opacity: 0 },
          { transform: `translate(${dx * 2}px, -120px) rotate(${sp * .6}deg) scale(1.18)`, opacity: 1, offset: .2 },
          { transform: `translate(${dx}px, 0) rotate(${sp * .08}deg) scale(1)`, offset: land / dur, easing: 'cubic-bezier(.2,.7,.3,1)' },
          { transform: `translate(${dx * .5}px, -26px) rotate(${-sp * .02}deg) scale(1.03)`, offset: .74 },
          { transform: 'translate(0, 0) rotate(0deg) scale(1)', offset: .88 },
          { transform: 'translate(0, -6px) rotate(0deg) scale(1)', offset: .94 },
          { transform: 'translate(0, 0) rotate(0deg) scale(1)' },
        ], { duration: dur, easing: 'ease-in', delay: i * 70 });
        setTimeout(() => { clearInterval(d._spin); this.face(i, val); }, land + 160 + i * 70);
        setTimeout(() => {
          this.face(i, val); d.classList.add('landed');
          if (val === 6 || val === 1 || (vals.length === 2 && vals[0] === vals[1])) d.classList.add('six');
        }, dur + i * 70);
      });
      Sfx.tone([300, 360, 300, 420], .05, 'square', .03);
      setTimeout(() => {   // chạm khay: tóe tia lửa + tiếng cạch
        const sp = $('#ldSpark'); sp.classList.remove('go'); void sp.offsetWidth; sp.classList.add('go');
        Sfx.tone([140, 90], .06, 'square', .07);
      }, land);
      await sleep(dur + 80);
      this.shown = vals;
      // ra 1 hoặc 6 mà còn ngựa trong chuồng: bệ tròn của chuồng đó nhún nhảy
      if (color != null && g && vals.some(x => x === 1 || x === 6) && (g.horses[color] || []).some(p => p < 0)) {
        this.platFx(color, true);
        clearTimeout(this._platT); this._platT = setTimeout(() => this.platFx(color, false), 2600);
      }
    },
    // làm mờ viên đã dùng (chơi 2 xúc xắc)
    usedDice(g) {
      if (g.nd !== 2 || !g.dice) { $('#ldDice').classList.remove('used'); $('#ldDice2').classList.remove('used'); return; }
      const left = g.left.slice();
      [0, 1].forEach(i => {
        const k = left.indexOf(g.dice[i]);
        if (k >= 0) left.splice(k, 1);
        $(i ? '#ldDice2' : '#ldDice').classList.toggle('used', k < 0 && g.phase === 'move');
      });
    },
    idle() { ['#ldDice', '#ldDice2'].forEach((id, i) => { $(id).classList.add('idle'); $(id).classList.remove('six', 'used'); this.face(i, (this.shown && this.shown[i]) || 6); }); this.platFx(0, false); },
    // thẻ người chơi ở 4 góc
    seats(g, info = {}) {
      const C = LUDO.COLORS;
      const byCorner = [null, null, null, null];
      g.seats.forEach((s, i) => { byCorner[this.corner(s.color)] = { s, i }; });
      const card = (slot, right) => {
        if (!slot) return `<div class="ld-seat empty ${right ? 'right' : ''}"><span class="av sm">·</span><span class="who"><b>Trống</b></span></div>`;
        const { s, i } = slot, col = C[s.color];
        const turn = g.winner == null && g.turn === i && !s.left;
        const home = LUDO.doneCount(g, s.color);
        const clock = turn && info.secs != null ? `<span class="clock ${info.secs <= 5 ? 'low' : ''}" data-ldclock>${info.secs}s</span>` : '';
        const note = s.left ? 'đã rời' : g.winner === i ? '🏆 thắng' : turn ? (info.thinking && s.isBot ? 'đang đi…' : 'tới lượt') : '';
        return `<div class="ld-seat ${right ? 'right' : ''} ${turn ? 'turn' : ''} ${s.left ? 'out' : ''}" style="--seat:${col.hex};--seat-soft:${col.soft}">
          ${avH({ id: s.id, avatar: s.avatar || (s.isBot ? '🤖' : '🐱'), frame: s.frame }, 'sm')}
          <span class="who"><b>${esc(s.name)}${s.id === info.me ? ' (bạn)' : ''}</b><small><span class="cdot"></span>${col.name} · 🏁 ${home}/${g.goal}${note ? ' · ' + note : ''}</small></span>${clock}</div>`;
      };
      $('#ldSeatsTop').innerHTML = card(byCorner[0], false) + card(byCorner[1], true);
      $('#ldSeatsBottom').innerHTML = card(byCorner[3], false) + card(byCorner[2], true);
    },
    msg(text, kind = 'info') { const m = $('#ldMsg'); m.textContent = text || ''; m.className = 'play-msg ' + kind; },
  };

  /* ---------- Pháo hoa khi thắng ---------- */
  const Fireworks = {
    go(ms = 4000) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const cv = $('#fireworks'), ctx = cv.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
      cv.hidden = false; cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
      const W = innerWidth, H = innerHeight, parts = [], rockets = [], end = performance.now() + ms;
      const COL = ['#ff4d6d', '#ffd34d', '#4dd6ff', '#7cff7a', '#ff9bf0', '#ffffff', '#ffa94d'];
      let last = 0, raf;
      const boom = (x, y) => {
        const c = COL[(Math.random() * COL.length) | 0], c2 = COL[(Math.random() * COL.length) | 0], n = 70 + (Math.random() * 40 | 0);
        for (let i = 0; i < n; i++) {
          const a = Math.PI * 2 * i / n + Math.random() * .1, v = 2.2 + Math.random() * 3.6;
          parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c: Math.random() < .5 ? c : c2, s: 1.6 + Math.random() * 1.8 });
        }
        Sfx.tone([90 + Math.random() * 60, 60], .09, 'sawtooth', .04);
      };
      const step = now => {
        if (now - last > 260 && now < end) { last = now; rockets.push({ x: W * (.15 + Math.random() * .7), y: H, vy: -(8 + Math.random() * 4), ty: H * (.15 + Math.random() * .35) }); }
        ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i]; r.y += r.vy; r.vy *= .985;
          ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(r.x, r.y, 2.4, 0, 7); ctx.fill();
          if (r.y <= r.ty || r.vy > -1.5) { boom(r.x, r.y); rockets.splice(i, 1); }
        }
        for (let i = parts.length - 1; i >= 0; i--) {
          const p = parts[i]; p.x += p.vx; p.y += p.vy; p.vy += .05; p.vx *= .985; p.vy *= .985; p.life -= .012;
          if (p.life <= 0) { parts.splice(i, 1); continue; }
          ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 1;
        if (now < end || parts.length || rockets.length) raf = requestAnimationFrame(step);
        else { ctx.clearRect(0, 0, W, H); cv.hidden = true; }
      };
      cancelAnimationFrame(this.raf); this.raf = raf = requestAnimationFrame(step);
      for (let i = 0; i < 3; i++) setTimeout(() => boom(W * (.25 + i * .25), H * (.25 + Math.random() * .15)), i * 180);
    },
  };
  const LD_NOTE = {
    roll: (name, v, mine) => {
      const d = Array.isArray(v) ? v : [v];
      if (d.length === 2) {
        const dbl = d[0] === d[1];
        return `${mine ? 'Bạn' : name} đổ được ${d[0]} và ${d[1]}` + (dbl ? (mine ? ' · ' + Fun.pick('ldDouble', 'Ra đôi! Được đổ thêm') : ', ra đôi được đổ thêm') : '');
      }
      return d[0] === 6 || d[0] === 1 ? (mine ? `Ra ${d[0]}! ` + Fun.pick('ldSix', 'Được đổ thêm') : `${name} ra ${d[0]}, được đổ thêm`) : `${mine ? 'Bạn' : name} đổ được ${d[0]}`;
    },
    rollDice: nd => nd === 2 ? [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] : [1 + Math.floor(Math.random() * 6)],
  };

  /* ================= Cờ cá ngựa: chơi với máy ================= */
  const LD_BOT_NAMES = ['Máy Mít', 'Máy Xoài', 'Máy Ổi'];
  const LdSolo = {
    s: null, token: 0, auto: false,
    opt: { n: store.get('hp_ld_n', 2), color: store.get('hp_ld_c', 0), goal: store.get('hp_ld_g', 2), dice: store.get('hp_ld_d', 1) },
    ready() {
      this.stop();
      showView('ludo'); $('#ldSetup').hidden = false; $('#ldPlay').hidden = true;
      $('#ldColor').innerHTML = LUDO.COLORS.map((c, i) => `<button data-c="${i}"><img class="ld-pick-ic" src="${IMG}ld-${LD_KEYS[i]}.webp" alt=""><b>${c.name}</b></button>`).join('');
      const pick = (id, key, attr) => $$(`#${id} button`).forEach(b => {
        b.classList.toggle('active', String(this.opt[key]) === b.dataset[attr]);
        b.onclick = () => { this.opt[key] = +b.dataset[attr]; store.set('hp_ld_' + key[0], this.opt[key]); this.ready(); };
      });
      pick('ldCount', 'n', 'n'); pick('ldColor', 'color', 'c'); pick('ldGoal', 'goal', 'g'); pick('ldDiceN', 'dice', 'd');
      const st = store.get('hp_ld_stats', { w: 0, l: 0 });
      $('#ldRecord').textContent = `Thành tích với máy: thắng ${st.w} · thua ${st.l}`;
    },
    stop() { this.token++; },
    start() {
      const me = this.opt.color, n = this.opt.n;
      const colors = n === 2 ? [me, (me + 2) % 4] : n === 3 ? [me, (me + 1) % 4, (me + 2) % 4] : [0, 1, 2, 3];
      colors.sort((a, b) => a - b);
      let bot = 0;
      const seats = colors.map(c => c === me ? { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), frame: Auth.user.frame, color: c }
        : { id: 'bot' + c, name: LD_BOT_NAMES[bot++], avatar: ['🤖', '👾', '🦾'][bot - 1], color: c, isBot: true });
      const g = LUDO.newGame({ seats, goal: this.opt.goal, dice: this.opt.dice });
      g.turn = Math.floor(Math.random() * seats.length);
      this.s = { g, me, recorded: false };
      LdView.setDiceCount(g.nd);
      this.token++;
      $('#ldSetup').hidden = true; $('#ldPlay').hidden = false; $('#ldChat').hidden = true;
      $('#btnLdNew').hidden = false; $('#btnLdNew').textContent = 'Ván mới'; $('#btnLdQuit').textContent = '🏳️ Bỏ cuộc';
      LdView.orient(me); LdView.idle();
      const first = g.seats[g.turn];
      LdView.msg(Fun.on() ? Fun.say('begin') : (first.color === me ? 'Bạn đi trước, đổ xúc xắc đi!' : `${first.name} đi trước`), 'info');
      this.update();
    },
    mySeat() { return this.s.g.seats.find(x => x.color === this.s.me); },
    update() {
      const s = this.s, g = s.g, cur = g.seats[g.turn];
      const mine = g.winner == null && cur.color === s.me;
      LdView.seats(g, { me: Auth.user.id, thinking: true });
      LdView.draw(g, mine && g.phase === 'move' && !this.auto ? g.moves : null, (h, die) => this.move(h, die));
      LdView.usedDice(g);
      $('#btnLdRoll').disabled = !(mine && g.phase === 'roll') || this.auto || this.anim;
      $('#btnLdQuit').disabled = g.winner != null;
      if (g.winner != null) return this.finish();
      if (this.anim) return;
      if (!mine || this.auto) this.botStep();
      else if (g.phase === 'move' && g.moves.length === 1) { const tk = this.token, m = g.moves[0]; setTimeout(() => { if (tk === this.token && this.s === s && g.phase === 'move') this.move(m.h, m.die); }, 650); }
    },
    async botStep() {
      { const g = this.s && this.s.g, cur = g && g.seats[g.turn]; if (cur && cur.color !== this.s.me) Peek.show(`${cur.name} đang đi…`); }
      const s = this.s, tk = this.token, g = s.g;
      this.anim = true;
      await sleep(g.phase === 'roll' ? 550 : 350);
      if (tk !== this.token || this.s !== s) return;
      this.anim = false;
      if (g.phase === 'roll') return this.roll(true);
      const m = LUDO.botMove(g); if (m) this.move(m.h, m.die);
    },
    async roll(byBot) {
      const s = this.s, g = s.g; if (!s || g.phase !== 'roll' || g.winner != null) return;
      const tk = this.token, seat = g.seats[g.turn], mine = seat.color === s.me;
      const v = LD_NOTE.rollDice(g.nd);
      this.anim = true; $('#btnLdRoll').disabled = true;
      await LdView.rollAnim(v, seat.color, g);
      if (tk !== this.token) return;
      LUDO.roll(g, v);
      this.anim = false;
      const lucky = g.nd === 2 ? v[0] === v[1] : v[0] === 6;
      if (g.last.none) LdView.msg(`${LD_NOTE.roll(seat.name, v, mine)} · ${mine ? Fun.pick('ldNoMove', 'không đi được') : 'không đi được'}`, mine ? 'err' : 'info');
      else LdView.msg(LD_NOTE.roll(seat.name, v, mine) + (mine && g.moves.length > 1 ? ' · chọn ngựa để đi' : ''), lucky ? 'ok' : 'info');
      this.update();
    },
    async move(h, die) {
      const s = this.s, g = s.g; if (this.anim || g.phase !== 'move') return;
      const seat = g.seats[g.turn], mine = seat.color === s.me;
      if (!LUDO.move(g, h, die)) return;
      if (g.last.kick) { const v = g.seats.find(x => x.color === g.last.kick.color); g.last.victimName = v ? (v.color === s.me ? 'bạn' : v.name) : ''; }
      const tk = this.token; this.anim = true;
      LdView.draw({ ...g, horses: this.prevHorses(g) }, null);
      await LdView.walk(g.last);
      if (tk !== this.token) return;
      this.anim = false;
      const L = g.last;
      if (L.kick) {
        const victim = g.seats.find(x => x.color === L.kick.color);
        const meHit = victim && victim.color === s.me;
        LdView.msg(mine ? Fun.pick('ldKick', 'Đá văng ngựa đối thủ!') : meHit ? Fun.pick('ldKicked', 'Bị đá về chuồng rồi!') : `${seat.name} đá ngựa của ${victim ? victim.name : ''}`, mine ? 'ok' : meHit ? 'err' : 'info');
      } else if (L.home) LdView.msg(mine ? Fun.pick('ldHome', 'Về đích một ngựa!') : `${seat.name} về đích một ngựa`, mine ? 'ok' : 'info');
      this.update();
    },
    // vị trí ngựa trước nước vừa đi (để vẽ rồi cho ngựa nhảy từng ô)
    prevHorses(g) {
      const L = g.last, hs = JSON.parse(JSON.stringify(g.horses));
      hs[L.color][L.h] = L.from;
      if (L.kick) hs[L.kick.color][L.kick.h] = this._kickPrev(L);
      return hs;
    },
    _kickPrev(L) {
      // tiến độ của ngựa bị đá ngay trước khi bị đá (máy đã ghi lại)
      if (L.kick.p != null) return L.kick.p;
      const a = LUDO.abs(L.color, L.to);
      return ((LUDO.START[L.kick.color] - a) % 52 + 52) % 52;
    },
    toggleAuto() {
      this.auto = !this.auto;
      $('#btnLdAuto').textContent = this.auto ? '🤖 Tự đi: bật' : '🤖 Tự đi: tắt';
      if (this.s && !this.anim) this.update();
    },
    quit() {
      const s = this.s; if (!s || s.g.winner != null) return;
      if (!confirm('Bỏ cuộc ván này?')) return;
      this.token++; this.anim = false;
      const idx = s.g.seats.findIndex(x => x.color === s.me);
      s.g.seats[idx].left = true;
      const others = s.g.seats.filter(x => x.color !== s.me);
      s.g.winner = s.g.seats.indexOf(others.sort((a, b) => LUDO.progress(s.g, b.color) - LUDO.progress(s.g, a.color))[0]);
      this.update();
    },
    finish() {
      const s = this.s; if (s.recorded) return; s.recorded = true;
      const g = s.g, w = g.seats[g.winner], won = w.color === s.me;
      const st = store.get('hp_ld_stats', { w: 0, l: 0 }); won ? st.w++ : st.l++; store.set('hp_ld_stats', st);
      won ? Sfx.win() : Sfx.lose();
      if (won) Fireworks.go(4200);
      LdView.seats(g, { me: Auth.user.id });
      showResult({
        art: won ? '🏆' : '🐴', title: won ? Fun.pick('win', 'Bạn thắng!') : `${w.name} thắng!`,
        text: (won ? `Bạn đưa ${g.goal} ngựa về đích trước tiên.` : (Fun.on() ? Fun.say('lose') + ' ' : '') + `${w.name} về đích ${g.goal} ngựa trước.`) + ` Ngựa của bạn về đích: ${LUDO.doneCount(g, s.me)}/${g.goal}.`,
        again: () => this.start(), againLabel: 'Chơi ván mới', closeLabel: 'Xem lại bàn cờ',
      });
    },
  };

  /* ================= Cờ tỷ phú: bàn cờ, quân, thẻ ================= */
  const TP_COLORS = [
    { name: 'Đỏ', hex: '#e53935', dark: '#a61b1b', soft: '#ffd9d6' },
    { name: 'Xanh dương', hex: '#1e6fd9', dark: '#164a99', soft: '#d6e6ff' },
    { name: 'Vàng', hex: '#f2b705', dark: '#b07f00', soft: '#fff0c2' },
    { name: 'Xanh lá', hex: '#2e9e4f', dark: '#1d6b34', soft: '#cdf3df' },
  ];
  const money = v => `${Math.round(v).toLocaleString('vi-VN')}K`;
  const TpView = {
    built: false, seq: -1, busy: Promise.resolve(), toks: {}, onAct: null, ctx: null, g: null,
    // toạ độ ô (đơn vị: 1/10 cạnh bàn)
    rect(i) {
      if (i === 0) return { x: 8.5, y: 8.5, w: 1.5, h: 1.5, side: 'c' };
      if (i < 8) return { x: 8.5 - i, y: 8.5, w: 1, h: 1.5, side: 'b' };
      if (i === 8) return { x: 0, y: 8.5, w: 1.5, h: 1.5, side: 'c' };
      if (i < 16) return { x: 0, y: 8.5 - (i - 8), w: 1.5, h: 1, side: 'l' };
      if (i === 16) return { x: 0, y: 0, w: 1.5, h: 1.5, side: 'c' };
      if (i < 24) return { x: 1.5 + (i - 17), y: 0, w: 1, h: 1.5, side: 't' };
      if (i === 24) return { x: 8.5, y: 0, w: 1.5, h: 1.5, side: 'c' };
      return { x: 8.5, y: 1.5 + (i - 25), w: 1.5, h: 1, side: 'r' };
    },
    build() {
      if (this.built) return; this.built = true;
      const B = TP.BOARD, el = $('#tpBoard');
      let html = `<div class="tp-center"><img class="tp-city" src="${IMG}tp-city.webp" alt="">
        <img class="tp-deck c" src="${IMG}tp-back-c.webp" alt="Cơ hội"><img class="tp-deck k" src="${IMG}tp-back-k.webp" alt="Khí vận">
        <div class="tp-dice"><div class="dice" id="tpDice1"><div class="cube" id="tpCube1"></div></div><div class="dice" id="tpDice2"><div class="cube" id="tpCube2"></div></div></div>
        <div class="tp-banner" id="tpBanner"></div></div>`;
      B.forEach((b, i) => {
        const r = this.rect(i), grp = b.group ? TP.GROUPS[b.group] : null;
        const st = `left:${r.x * 10}%;top:${r.y * 10}%;width:${r.w * 10}%;height:${r.h * 10}%`;
        if (r.side === 'c') {
          const label = { start: 'BẮT ĐẦU<small>+200K</small>', jail: 'NHÀ TÙ<small>Thăm tù</small>', parking: 'BÃI ĐỖ XE<small>Miễn phí</small>', gotojail: 'VÀO TÙ' }[b.t];
          html += `<div class="tp-tile corner ${b.t}" data-i="${i}" style="${st}"><span class="ic">${b.icon}</span><b>${label}</b></div>`;
          return;
        }
        const price = b.price ? `<span class="pr">${b.price}K</span>` : b.amount ? `<span class="pr">${b.amount}K</span>` : '';
        const bar = grp && b.t === 'prop' ? `<span class="bar" style="background:${grp.hex}"><span class="hs" data-hs="${i}"></span></span>` : '';
        html += `<div class="tp-tile ${r.side} t-${b.t} ${b.tour ? 'tour' : ''}" data-i="${i}" style="${st}"><div class="in">${bar}
          ${b.tour ? '<span class="tag">Du lịch</span>' : ''}<span class="ic">${b.icon}</span><span class="nm">${esc(b.name)}</span>${price}<span class="own" data-own="${i}"></span></div></div>`;
      });
      html += '<div class="tp-toks" id="tpToks"></div><div class="tp-card" id="tpCard" hidden></div>';
      el.innerHTML = html;
      const faces = [1, 2, 3, 4, 5, 6].map(n => `<div class="face f${n}">${PIPS[n].map(p => `<i style="grid-area:${Math.ceil(p / 3)}/${(p - 1) % 3 + 1}"></i>`).join('')}</div>`).join('');
      $('#tpCube1').innerHTML = faces; $('#tpCube2').innerHTML = faces;
      el.onclick = e => { const t = e.target.closest('.tp-tile'); if (t) this.info(+t.dataset.i); };
      const ro = new ResizeObserver(() => el.style.setProperty('--u', (el.clientWidth / 10) + 'px')); ro.observe(el);
    },
    tilePos(i, k, n) {
      const r = this.rect(i), cx = (r.x + r.w / 2) * 10, cy = (r.y + r.h / 2) * 10;
      if (n <= 1) return [cx, cy + 1];
      const off = [[-1.8, -1.2], [1.8, -1.2], [-1.8, 2.2], [1.8, 2.2]][k] || [0, 0];
      return [cx + off[0], cy + off[1]];
    },
    tokens(g) {
      const box = $('#tpToks');
      g.seats.forEach((s, si) => {
        let t = this.toks[si];
        if (!t) {
          t = document.createElement('div'); t.className = 'tp-tok';
          t.innerHTML = `<span class="fig">${avIn(s.avatar || '🙂')}</span><span class="ped" style="--c:${TP_COLORS[s.color].hex};--d:${TP_COLORS[s.color].dark}"></span>`;
          box.appendChild(t); this.toks[si] = t;
        }
        t.hidden = s.out;
      });
      Object.keys(this.toks).forEach(k => { if (!g.seats[k]) { this.toks[k].remove(); delete this.toks[k]; } });
      const at = {};
      g.seats.forEach((s, si) => { if (!s.out) (at[s.pos] = at[s.pos] || []).push(si); });
      for (const pos in at) at[pos].forEach((si, k) => this.placeTok(si, +pos, k, at[pos].length));
    },
    placeTok(si, pos, k = 0, n = 1) {
      const t = this.toks[si]; if (!t) return;
      const [x, y] = this.tilePos(pos, k, n);
      t.style.left = x + '%'; t.style.top = y + '%'; t.style.zIndex = String(20 + Math.round(y));
    },
    async walk(g, mv) {
      const t = this.toks[mv.si]; if (!t) return;
      if (!mv.path || mv.jump) { t.classList.add('fly'); this.placeTok(mv.si, mv.to); await sleep(500); t.classList.remove('fly'); return; }
      for (const p of mv.path) {
        this.placeTok(mv.si, p);
        t.classList.remove('hop'); void t.offsetWidth; t.classList.add('hop');
        Sfx.tone([480 + (p % 8) * 40], .04, 'triangle', .03);
        await sleep(170);
      }
    },
    async rollAnim(d) {
      this.spin = (this.spin || 0) + 2;
      [d[0], d[1]].forEach((v, i) => {
        const cube = $(i ? '#tpCube2' : '#tpCube1'), [rx, ry] = DICE_ROT[v], sp = this.spin + i;
        cube.style.transform = `rotateX(${rx + 360 * sp + 30}deg) rotateY(${ry + 360 * sp - 25}deg)`;
        setTimeout(() => { cube.style.transform = `rotateX(${rx + 360 * sp}deg) rotateY(${ry + 360 * sp}deg)`; }, 850);
      });
      $('#tpDice1').classList.toggle('six', d[0] === d[1]); $('#tpDice2').classList.toggle('six', d[0] === d[1]);
      Sfx.tone([300, 360, 300, 420], .05, 'square', .03);
      await sleep(900);
    },
    async showCard(c) {
      const el = $('#tpCard'), deck = c.kind === 'chance' ? 'c' : 'k';
      el.innerHTML = `<div class="flip"><img class="back" src="${IMG}tp-back-${deck}.webp" alt=""><span class="front" role="img" aria-label="${deck === 'c' ? 'Cơ hội' : 'Khí vận'}" style="background-position:${((deck === 'c' ? 0 : 16) + c.idx) % 4 * 100 / 3}% ${Math.floor(((deck === 'c' ? 0 : 16) + c.idx) / 4) * 100 / 7}%"></span></div>
        <p>${esc((c.kind === 'chance' ? TP.CHANCE : TP.CHEST)[c.idx].text)}</p>`;
      el.hidden = false; el.className = 'tp-card ' + deck; void el.offsetWidth; el.classList.add('open');
      Sfx.tone([660, 880, 990], .08, 'triangle', .06);
      await sleep(2300);
      el.classList.remove('open'); el.hidden = true;
    },
    banner(text, kind = '') {
      const b = $('#tpBanner'); b.textContent = text; b.className = 'tp-banner show ' + kind;
      clearTimeout(this._bT); this._bT = setTimeout(() => { b.className = 'tp-banner'; }, 1800);
    },
    float(si, text, good) {
      const card = $(`.tp-seat[data-si="${si}"]`); if (!card) return;
      const f = document.createElement('span'); f.className = 'tp-float ' + (good ? 'up' : 'down'); f.textContent = text;
      card.appendChild(f); setTimeout(() => f.remove(), 1500);
    },
    // vẽ chủ sở hữu, nhà
    marks(g) {
      for (const i of TP.BUYABLE) {
        const o = g.own[i], el = $(`[data-own="${i}"]`), tile = $(`.tp-tile[data-i="${i}"]`);
        tile.classList.toggle('owned', o != null); tile.classList.toggle('mort', !!g.mort[i]);
        tile.style.setProperty('--oc', o != null ? TP_COLORS[g.seats[o].color].hex : 'transparent');
        if (el) el.textContent = o != null ? (g.mort[i] ? '🔒' : '') : '';
        const hs = $(`[data-hs="${i}"]`);
        if (hs) { const lv = g.lvl[i] || 0; hs.innerHTML = lv === 4 ? '<i class="hotel"></i>' : '<i class="house"></i>'.repeat(lv); }
      }
    },
    seats(g, me, secs) {
      const card = (s, si) => {
        if (!s) return '<div class="tp-seat empty"></div>';
        const col = TP_COLORS[s.color], turn = g.winner == null && g.turn === si && !s.out;
        const props = TP.ownedBy(g, si).length;
        return `<div class="tp-seat ${turn ? 'turn' : ''} ${s.out ? 'out' : ''}" data-si="${si}" style="--seat:${col.hex};--seatd:${col.dark}">
          ${avH({ id: s.id, avatar: s.avatar || '🙂', frame: s.frame }, 'sm')}
          <span class="who"><b>${esc(s.name)}${s.id === me ? ' (bạn)' : ''}</b><span class="mn">🪙 ${money(s.money)}</span>
          <small>🏠 ${props} ô${s.jail ? ' · 🚔 trong tù' : ''}${s.jailCards ? ' · 🗝️' + s.jailCards : ''}${s.out ? ' · phá sản' : ''}</small></span>
          ${turn && secs != null ? `<span class="clock ${secs <= 5 ? 'low' : ''}" data-tpclock>${secs}s</span>` : ''}</div>`;
      };
      const S = g.seats;
      $('#tpSeatsTop').innerHTML = card(S[0], 0) + card(S[1], 1);
      $('#tpSeatsBottom').innerHTML = card(S[3], 3) + card(S[2], 2);
    },
    log(g) { $('#tpLog').innerHTML = g.log.slice(0, 6).map(l => `<li class="${l.kind}">${esc(l.msg)}</li>`).join(''); },
    // nút hành động của mình
    actions(g, si, canAct) {
      const box = $('#tpActions'), s = g.seats[si];
      if (!canAct || !s) { box.innerHTML = g.winner == null && g.seats[g.turn] ? `<p class="muted center">Lượt của <b>${esc(g.seats[g.turn].name)}</b>…</p>` : ''; return; }
      const B = TP.BOARD; let h = '';
      if (g.phase === 'roll') {
        h += `<button class="btn tp-roll" data-a="roll">🎲 ${s.jail ? 'Đổ tìm đôi để ra tù' : 'Đổ xúc xắc'}</button>`;
        if (s.jail) {
          h += `<button class="btn btn-ghost sm" data-a="payjail" ${s.money < TP.JAIL_FINE ? 'disabled' : ''}>Nộp ${TP.JAIL_FINE}K ra tù</button>`;
          if (s.jailCards) h += `<button class="btn btn-ghost sm" data-a="usecard">🗝️ Dùng thẻ ra tù</button>`;
        }
      } else if (g.phase === 'buy' && g.offer) {
        const i = g.offer.tile, b = B[i];
        h += `<div class="tp-offer"><span class="ic">${b.icon}</span><span><b>${esc(b.name)}</b><small>${b.t === 'util' ? 'Thuê: 10× tổng xúc xắc (có cả 2: 25×)' : `Thuê ${money(TP.rentOf({ ...g, own: { [i]: si } }, i))} · nhà ${money(TP.buildCost(i))}/căn`}${b.tour ? ' · 🏝️ khu du lịch' : ''}</small></span></div>
          <button class="btn btn-green" data-a="buy" ${s.money < g.offer.price ? 'disabled' : ''}>Mua ${money(g.offer.price)}</button><button class="btn btn-ghost" data-a="skip">Bỏ qua</button>`;
      } else if (g.phase === 'act') {
        const here = s.pos, canB = TP.canBuild(g, si, here), lv = g.lvl[here] || 0;
        if (g.own[here] === si && TP.BOARD[here].t === 'prop' && lv < 4) h += `<button class="btn btn-green sm" data-a="build" ${canB ? '' : 'disabled'} title="${lv === 3 && !canB ? 'Cần đủ bộ cùng màu mới lên khách sạn' : ''}">🏠 ${lv === 3 ? 'Lên khách sạn' : 'Xây nhà ' + (lv + 1)} · ${money(TP.buildCost(here))}</button>`;
        h += `
          <button class="btn btn-ghost sm" data-a="mortmenu" ${TP.ownedBy(g, si).length ? '' : 'disabled'}>💼 Cầm cố</button>
          <button class="btn btn-accent" data-a="end">${g.again && !s.jail ? '🎲 Đổ tiếp' : 'Kết thúc lượt ➜'}</button>`;
      }
      box.innerHTML = h;
      $$('[data-a]', box).forEach(b => b.onclick = () => {
        const a = b.dataset.a;
        if (a === 'build') return this.onAct && this.onAct({ t: 'build', tile: s.pos });
        if (a === 'mortmenu') return this.menu(g, si, 'mort');
        this.onAct && this.onAct({ t: a });
      });
    },
    menu(g, si, kind) {
      const B = TP.BOARD, mine = TP.ownedBy(g, si);
      const rows = kind === 'build'
        ? mine.filter(i => TP.canBuild(g, si, i)).map(i => `<li><span>${B[i].icon} ${esc(B[i].name)} · ${(g.lvl[i] || 0) === 3 ? 'lên khách sạn' : 'nhà thứ ' + ((g.lvl[i] || 0) + 1)}</span><button class="btn btn-green sm" data-t="build" data-i="${i}">${money(TP.buildCost(i))}</button></li>`)
        : mine.map(i => {
          const lv = g.lvl[i] || 0;
          const btn = lv > 0 ? `<button class="btn btn-ghost sm" data-t="sell" data-i="${i}">Bán nhà +${money(TP.buildCost(i) / 2)}</button>`
            : g.mort[i] ? `<button class="btn btn-green sm" data-t="unmortgage" data-i="${i}">Chuộc ${money(TP.unmortgageCost(i))}</button>`
            : `<button class="btn btn-ghost sm" data-t="mortgage" data-i="${i}">Cầm cố +${money(TP.mortgageValue(i))}</button>`;
          return `<li><span>${B[i].icon} ${esc(B[i].name)}${lv ? ' · ' + (lv === 4 ? 'khách sạn' : lv + ' nhà') : ''}${g.mort[i] ? ' · 🔒' : ''}</span>${btn}</li>`;
        });
      $('#tpMenuTitle').textContent = kind === 'build' ? '🏠 Xây nhà' : '💼 Cầm cố · bán nhà';
      $('#tpMenuList').innerHTML = rows.join('') || '<li class="muted">Chưa có ô nào</li>';
      $$('#tpMenuList [data-t]').forEach(b => b.onclick = () => { closeModal('#dlgTp'); this.onAct && this.onAct({ t: b.dataset.t, tile: +b.dataset.i }); });
      openModal('#dlgTp');
    },
    info(i) {
      const g = this.g; if (!g) return;
      const b = TP.BOARD[i], o = g.own[i];
      let body = `<p class="tp-info-ic">${b.icon}</p>`;
      if (b.t === 'prop') {
        const rents = TP.RENT_MUL.map((m, k) => `<li><span>${['Đất trống', '1 nhà', '2 nhà', '3 nhà', 'Khách sạn'][k]}</span><b>${money(Math.max(5, Math.round(b.price * m / 5) * 5))}</b></li>`).join('');
        body += `<p>Giá ${money(b.price)} · nhóm <b style="color:${TP.GROUPS[b.group].hex}">${TP.GROUPS[b.group].name}</b>${b.tour ? ' · 🏝️ khu du lịch' : ''}</p><ul class="tp-rents">${rents}</ul>
          <p class="muted small">Có đủ bộ màu mà chưa xây thì tiền thuê đất trống gấp đôi. Mỗi nhà ${money(TP.buildCost(i))}.</p>`;
      } else if (b.t === 'util') body += `<p>Giá ${money(b.price)}. Tiền thuê = 10× tổng xúc xắc, có cả Thủy điện và Sân bay thì 25×.</p>`;
      else body += `<p>${{ start: 'Đi qua nhận 200K lương.', jail: 'Đứng ở đây là thăm tù. Ở tù: đổ đôi, nộp 50K hoặc dùng thẻ để ra.', parking: 'Nghỉ chân, không mất gì.', gotojail: 'Dừng ở đây là vào tù ngay!', chance: 'Rút một thẻ Cơ hội.', chest: 'Rút một thẻ Khí vận.', tax: 'Nộp thuế 150K.' }[b.t] || ''}</p>`;
      if (o != null) body += `<p>Chủ: <b style="color:${TP_COLORS[g.seats[o].color].hex}">${esc(g.seats[o].name)}</b>${g.mort[i] ? ' (đang cầm cố)' : ''} · thuê hiện tại ${money(TP.rentOf(g, i))}</p>`;
      $('#tpMenuTitle').textContent = b.name; $('#tpMenuList').innerHTML = `<li class="tp-info">${body}</li>`;
      openModal('#dlgTp');
    },
    // vẽ một trạng thái (có hiệu ứng cho sự kiện mới). ctx: { me, canAct(g), onAct, secs }
    show(gIn, ctx) {
      const g = JSON.parse(JSON.stringify(gIn));
      const job = async () => {
        this.build();
        const L = g.last, fresh = !this.g || ctx.fresh;
        const prev = this.g;
        if (L && g.seq !== this.seq && !fresh) {
          if (L.dice) await this.rollAnim(L.dice);
          if (L.move) { this.tokens(prev || g); await this.walk(g, L.move); }
          if (L.card) await this.showCard(L.card);
          if (L.rent) { this.banner(`${g.seats[L.rent.si].name} trả ${money(L.rent.amount)} cho ${g.seats[L.rent.to].name}`, 'bad'); this.float(L.rent.si, '-' + money(L.rent.amount)); this.float(L.rent.to, '+' + money(L.rent.amount), true); Sfx.tone([330, 260], .1, 'square', .05); }
          if (L.bought != null) { this.banner(`${Fun.on() ? Fun.pick('tpBuy', 'Đã mua') : 'Đã mua'} ${TP.BOARD[L.bought].name}`, 'good'); Sfx.tone([523, 784], .1, 'triangle', .07); }
          if (L.built != null) { this.banner(`🏠 Xây ở ${TP.BOARD[L.built].name}`, 'good'); Sfx.tone([600, 900], .08, 'triangle', .06); }
          if (L.tax) { this.float(L.tax.si, '-' + money(L.tax.amount)); }
          if (L.jailed != null) { this.banner(Fun.on() ? Fun.pick('tpJail', 'Vào tù!') : 'Vào tù!', 'bad'); Sfx.tone([400, 300, 200], .12, 'sawtooth', .07); }
          if (L.bankrupt != null) { this.banner(`💸 ${g.seats[L.bankrupt].name} phá sản!`, 'bad'); }
        }
        this.seq = g.seq; this.g = g;
        this.tokens(g); this.marks(g);
        this.seats(g, ctx.me, ctx.secs);
        this.log(g);
        const mySi = g.seats.findIndex(s => s.id === ctx.me);
        const can = ctx.canAct ? ctx.canAct(g) : false;
        this.onAct = ctx.onAct;
        this.actions(g, mySi, can);
        if (ctx.after) ctx.after(g);
      };
      this.busy = this.busy.then(job, job);
      return this.busy;
    },
    reset() { this.g = null; this.seq = -1; Object.values(this.toks).forEach(t => t.remove()); this.toks = {}; },
  };

  /* ================= Cờ tỷ phú: chơi với máy ================= */
  const TP_BOTS = [{ name: 'Máy Bầu', avatar: '🤖' }, { name: 'Máy Bí', avatar: '👾' }, { name: 'Máy Bắp', avatar: '🦾' }];
  const TpSolo = {
    g: null, token: 0, auto: false,
    opt: { n: store.get('hp_tp_n', 4) },
    ready() {
      this.stop();
      showView('tp'); $('#tpSetup').hidden = false; $('#tpPlay').hidden = true;
      $$('#tpCount button').forEach(b => {
        b.classList.toggle('active', +b.dataset.n === this.opt.n);
        b.onclick = () => { this.opt.n = +b.dataset.n; store.set('hp_tp_n', this.opt.n); this.ready(); };
      });
      const st = store.get('hp_tp_stats', { w: 0, l: 0 });
      $('#tpRecord').textContent = `Thành tích với máy: thắng ${st.w} · thua ${st.l}`;
    },
    stop() { this.token++; },
    start() {
      const n = this.opt.n;
      const seats = [{ id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), frame: Auth.user.frame, color: 0 }];
      for (let k = 1; k < n; k++) seats.push({ id: 'bot' + k, name: TP_BOTS[k - 1].name, avatar: TP_BOTS[k - 1].avatar, color: k, isBot: true });
      this.g = TP.newGame({ seats });
      this.g.turn = Math.floor(Math.random() * n);
      this.recorded = false; this.token++;
      $('#tpSetup').hidden = true; $('#tpPlay').hidden = false; $('#tpChat').hidden = true;
      $('#btnTpNew').textContent = 'Ván mới';
      TpView.reset();
      this.render(true);
    },
    canAct(g) { return g.winner == null && g.seats[g.turn] && g.seats[g.turn].id === Auth.user.id && !this.auto; },
    render(fresh) {
      const tk = this.token;
      TpView.show(this.g, { me: Auth.user.id, fresh, canAct: g => this.canAct(g), onAct: a => this.act(a),
        after: g => { if (tk !== this.token) return; this.after(); } });
    },
    act(a) {
      const g = this.g; if (!g || g.winner != null) return;
      if (a.t === 'roll') a = { t: 'roll', dice: [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] };
      if (!TP.act(g, g.turn, a)) { if (g.seats[g.turn].isBot || this.auto) TP.act(g, g.turn, { t: 'end' }); else return toast('Chưa làm được việc này'); }
      this.render(false);
    },
    after() {
      const g = this.g;
      if (g.winner != null) return this.finish();
      const cur = g.seats[g.turn];
      if (cur.isBot || (this.auto && cur.id === Auth.user.id)) {
        const tk = this.token; if (cur.isBot) Peek.show(`${cur.name} đang tính…`);
        setTimeout(() => { if (tk !== this.token || this.g !== g) return; const a = TP.botAction(g); if (a) this.act(a); }, g.phase === 'roll' ? 650 : 500);
      }
    },
    toggleAuto() { this.auto = !this.auto; $('#btnTpAuto').textContent = this.auto ? '🤖 Tự chơi: bật' : '🤖 Tự chơi: tắt'; if (this.g) this.render(false); },
    quit() {
      const g = this.g; if (!g || g.winner != null) return;
      if (!confirm('Bỏ cuộc ván này?')) return;
      TP.bankrupt(g, g.seats.findIndex(s => s.id === Auth.user.id), null);
      if (g.winner == null) { const live = g.seats.map((s, k) => k).filter(k => !g.seats[k].out).sort((a, b) => TP.netWorth(g, b) - TP.netWorth(g, a)); g.winner = live[0]; g.winWhy = 'Đối thủ bỏ cuộc'; g.phase = 'end'; }
      g.seq++; this.render(false);
    },
    finish() {
      if (this.recorded) return; this.recorded = true;
      const g = this.g, w = g.seats[g.winner], won = w.id === Auth.user.id;
      const st = store.get('hp_tp_stats', { w: 0, l: 0 }); won ? st.w++ : st.l++; store.set('hp_tp_stats', st);
      won ? Sfx.win() : Sfx.lose();
      showResult({
        art: won ? '🏆' : '💸', title: won ? Fun.pick('win', 'Bạn thắng!') : `${w.name} thắng!`,
        text: `${g.winWhy}. ` + g.seats.map((s, k) => k).sort((a, b) => TP.netWorth(g, b) - TP.netWorth(g, a)).map((k, r) => `${r + 1}. ${g.seats[k].name}: ${money(TP.netWorth(g, k))}${g.seats[k].out ? ' (phá sản)' : ''}`).join(' · '),
        again: () => this.start(), againLabel: 'Chơi ván mới', closeLabel: 'Xem lại bàn cờ',
      });
    },
  };

  /* ================= Đoán Ai (Guess Who) ================= */
  const gwHist = (log, id) => log.filter(e => e.by === id && e.q).map(e => ({ q: e.q, a: e.a }));
  const GwView = {
    gid: null, down: new Set(), guessMode: false, grp: 'p', o: null,
    reset(gid) { this.gid = gid; this.down = new Set(); this.guessMode = false; this.grp = 'p'; this.lastLog = 0; $('#gwLog').innerHTML = ''; },
    left() { return this.o ? this.o.board.filter(id => !this.down.has(id)).length : 0; },
    card(id, extra = '') {
      const c = GW.byId[id];
      return `<button class="gw-card ${extra}" data-id="${id}" title="${esc(c.name)} · ${esc(c.fun)}"><span class="gw-face" style="background:${c.bg}">${GW.svg(c)}</span><span class="gw-nm">${esc(c.name)}</span></button>`;
    },
    /* o: { gid, board, mine, myId, oppId, log, myTurn, playing, me, opp, oppLeft, turnText, onAsk(q), onGuess(id), onCount(n) } */
    render(o) {
      if (o.gid !== this.gid) this.reset(o.gid);
      this.o = o;
      if (!o.playing) this.guessMode = false;
      // bàn thẻ
      const reveal = o.reveal || {};
      $('#gwBoard').innerHTML = o.board.map(id => this.card(id, [this.down.has(id) ? 'down' : '', id === o.mine ? 'mine' : '', this.guessMode ? 'pickable' : '', reveal[o.oppId] === id ? 'answer' : ''].join(' '))).join('');
      $('#gwBoard').classList.toggle('guessing', this.guessMode);
      $$('#gwBoard .gw-card').forEach(b => b.onclick = () => this.tap(b.dataset.id));
      // hai bên
      const myLeft = this.left();
      const side = (p, left, tag, isTurn) => p ? `<div class="gw-who ${isTurn ? 'turn' : ''}">${avH(p)}<div><b>${esc(p.name)}</b><small>${tag}</small></div></div><div class="gw-left"><b>${left}</b><small>thẻ còn</small></div>` : '';
      const mineC = GW.byId[o.mine];
      $('#gwMe').innerHTML = side(o.me, myLeft, 'Bạn', o.playing && o.myTurn) + (mineC ? `<div class="gw-mine" title="${esc(mineC.fun)}"><span class="gw-face" style="background:${mineC.bg}">${GW.svg(mineC)}</span><small>Bạn là<br><b>${esc(mineC.name)}</b></small></div>` : '');
      $('#gwOpp').innerHTML = side(o.opp, o.oppLeft == null ? '?' : o.oppLeft, 'Đối thủ', o.playing && !o.myTurn);
      $('#gwTurn').innerHTML = o.turnText || '';
      // câu hỏi
      const myH = gwHist(o.log, o.myId), asked = {}; myH.forEach(h => { asked[h.q] = h.a; });
      $('#gwTabs').innerHTML = GW.GROUPS.map(g => `<button data-g="${g.id}" class="${g.id === this.grp ? 'active' : ''}">${g.name}</button>`).join('');
      $$('#gwTabs button').forEach(b => b.onclick = () => { this.grp = b.dataset.g; this.render(this.o); });
      const can = o.playing && o.myTurn && !this.guessMode;
      $('#gwQs').innerHTML = GW.QUESTIONS.filter(q => q.grp === this.grp).map(q => {
        const a = asked[q.id];
        return `<button class="gw-q ${a === true ? 'yes' : a === false ? 'no' : ''}" data-q="${q.id}" ${!can || a !== undefined ? 'disabled' : ''}>${q.dot ? `<i style="background:${q.dot}"></i>` : ''}${esc(q.text)}${a === undefined ? '' : `<em>${a ? 'Có' : 'Không'}</em>`}</button>`;
      }).join('');
      $$('#gwQs .gw-q').forEach(b => b.onclick = () => { if (!b.disabled) { Sfx.click && Sfx.click(); o.onAsk(b.dataset.q); } });
      $('#gwAsk').classList.toggle('off', !can);
      $('#btnGwGuess').textContent = this.guessMode ? '✖ Hủy đoán' : '🎯 Chốt đoán';
      $('#btnGwGuess').disabled = !o.playing || !o.myTurn;
      $('#btnGwAuto').disabled = !myH.length || !o.playing;
      $('#btnGwReset').disabled = !o.playing;
      $('#btnGwQuit').disabled = !o.playing;
      this.renderLog(o);
      if (o.onCount) o.onCount(myLeft);
    },
    renderLog(o) {
      const L = o.log, nm = id => id === o.myId ? 'Bạn' : (o.opp ? o.opp.name : 'Đối thủ');
      $('#gwLog').innerHTML = L.slice().reverse().map(e => {
        if (e.q) {
          const q = GW.Q[e.q], who = e.by === o.myId;
          return `<li class="${who ? 'me' : 'op'}"><b>${esc(nm(e.by))}</b> hỏi: ${esc(q ? q.text : e.q)} <em class="${e.a ? 'y' : 'n'}">${e.a ? 'Có' : 'Không'}</em>${who ? '' : ' <small>(theo nhân vật của bạn)</small>'}</li>`;
        }
        if (e.g) return `<li class="${e.ok ? 'win' : 'lose'}"><b>${esc(nm(e.by))}</b> chốt đoán: ${esc(GW.byId[e.g] ? GW.byId[e.g].name : '?')} ${e.ok ? '🎯 Đúng!' : '❌ Sai!'}</li>`;
        if (e.t) return `<li class="sys">${esc(e.t)}</li>`;
        return '';
      }).join('');
      // thông báo câu trả lời mới
      if (L.length > this.lastLog) {
        const e = L[L.length - 1];
        if (e && e.q && this.lastLog) {
          const q = GW.Q[e.q];
          if (e.by === o.myId) { this.msg(`${q.text} → ${e.a ? 'CÓ ✅' : 'KHÔNG ❌'} · ${Fun.pick('gwFlip', 'Lật úp những thẻ không khớp nhé!')}`, e.a ? 'ok' : 'err'); e.a ? Sfx.ok() : Sfx.bad(); }
          else { if (!o.myTurn) Peek.show(`${o.opp ? o.opp.name : 'Đối thủ'} đang hỏi…`); this.msg(`${o.opp ? o.opp.name : 'Đối thủ'} hỏi: ${q.text} → ${e.a ? 'Có' : 'Không'}. ${o.myTurn ? 'Tới lượt bạn!' : ''}`, 'info'); Sfx.turn(); }
        }
        this.lastLog = L.length;
      }
    },
    msg(t, cls = 'info') { const el = $('#gwMsg'); el.textContent = t; el.className = 'play-msg ' + cls; },
    tap(id) {
      const o = this.o; if (!o) return;
      if (this.guessMode) {
        if (this.down.has(id)) return toast('Thẻ này đã lật úp rồi');
        const c = GW.byId[id];
        if (!confirm(`Chốt đoán đối thủ là "${c.name}"?\nĐoán sai là thua luôn đó!`)) return;
        this.guessMode = false; o.onGuess(id); return;
      }
      if (!o.playing) return;
      this.down.has(id) ? this.down.delete(id) : this.down.add(id);
      Sfx.click && Sfx.click();
      this.render(o);
    },
    autoFlip() {
      const o = this.o; if (!o) return;
      const keep = new Set(GW.remaining(o.board, gwHist(o.log, o.myId)));
      let n = 0; o.board.forEach(id => { if (!keep.has(id) && !this.down.has(id)) { this.down.add(id); n++; } });
      this.render(o);
      toast(n ? `Đã lật úp ${n} thẻ · còn ${keep.size} người` : 'Không còn thẻ nào cần lật');
    },
    resetAll() { if (!this.o) return; this.down.clear(); this.render(this.o); },
    toggleGuess() { if (!this.o || !this.o.playing || !this.o.myTurn) return; this.guessMode = !this.guessMode; if (this.guessMode) this.msg('Bấm vào thẻ bạn đoán là nhân vật của đối thủ', 'info'); this.render(this.o); },
  };

  const GW_BOT = { name: 'Máy Thám Tử', avatar: '🕵️' };
  const GW_SEEN_KEY = 'hp_gw_seen';
  const gwPickBoard = n => {
    const seen = store.get(GW_SEEN_KEY, []);
    const b = GW.pickBoard(n, seen);
    let next = seen.concat(b); if (next.length > GW.TOTAL - 90) next = b.slice();
    store.set(GW_SEEN_KEY, next);
    return b;
  };
  const GwSolo = {
    g: null, token: 0,
    opt: { level: store.get('hp_gw_l', 'hard'), n: store.get('hp_gw_n', 24) },
    ready() {
      this.stop();
      showView('gw'); $('#gwSetup').hidden = false; $('#gwPlay').hidden = true;
      $$('#gwLevel button').forEach(b => { b.classList.toggle('active', b.dataset.l === this.opt.level); b.onclick = () => { this.opt.level = b.dataset.l; store.set('hp_gw_l', b.dataset.l); this.ready(); }; });
      $$('#gwSize button').forEach(b => { b.classList.toggle('active', +b.dataset.n === this.opt.n); b.onclick = () => { this.opt.n = +b.dataset.n; store.set('hp_gw_n', this.opt.n); this.ready(); }; });
      const st = store.get('hp_gw_stats', { w: 0, l: 0, s: 0, best: 0 });
      $('#gwRecord').textContent = `Thành tích với máy: thắng ${st.w} · thua ${st.l} · chuỗi thắng ${st.s} (cao nhất ${st.best})`;
    },
    stop() { this.token++; clearTimeout(this.botT); },
    start() {
      this.stop();
      const board = gwPickBoard(this.opt.n);
      const a = board[Math.floor(Math.random() * board.length)];
      let b = a; while (b === a) b = board[Math.floor(Math.random() * board.length)];
      const me = { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), frame: Auth.user.frame };
      this.g = { id: 'solo' + Date.now(), board, players: [me, { id: 'bot', ...GW_BOT }], sec: { [me.id]: a, bot: b }, turn: Math.random() < .5 ? 0 : 1, log: [], winner: null, reason: '' };
      this.recorded = false;
      $('#gwSetup').hidden = true; $('#gwPlay').hidden = false; $('#gwChat').hidden = true;
      $('#btnGwNew').textContent = 'Ván mới'; $('#btnGwQuit').hidden = false;
      GwView.reset(this.g.id);
      GwView.msg(this.g.turn === 0 ? Fun.pick('myTurn', 'Bạn hỏi trước!') + ' Chọn 1 câu hỏi bên dưới.' : 'Máy hỏi trước, chờ chút nhé...', 'info');
      this.render();
      if (this.g.turn === 1) this.botTurn();
    },
    render() {
      const g = this.g, myId = Auth.user.id, playing = g.winner == null, myTurn = g.turn === 0;
      const botLeft = GW.remaining(g.board, gwHist(g.log, 'bot')).length;
      GwView.render({ gid: g.id, board: g.board, mine: g.sec[myId], myId, oppId: 'bot', log: g.log, myTurn, playing, me: g.players[0], opp: g.players[1], oppLeft: botLeft,
        reveal: playing ? null : g.sec,
        turnText: !playing ? '🏁 Hết ván' : myTurn ? '<b>Lượt của bạn</b><small>hỏi 1 câu hoặc chốt đoán</small>' : '<b>Máy đang nghĩ…</b><small>🤔</small>',
        onAsk: q => this.ask(0, q), onGuess: id => this.guess(0, id) });
    },
    ask(pi, q) {
      const g = this.g; if (!g || g.winner != null || g.turn !== pi) return;
      const p = g.players[pi], opp = g.players[1 - pi];
      g.log.push({ by: p.id, q, a: GW.answer(q, g.sec[opp.id]) });
      g.turn = 1 - pi; this.render();
      if (g.turn === 1) this.botTurn();
    },
    guess(pi, id) {
      const g = this.g; if (!g || g.winner != null || g.turn !== pi) return;
      const p = g.players[pi], opp = g.players[1 - pi], ok = g.sec[opp.id] === id;
      g.log.push({ by: p.id, g: id, ok });
      g.winner = ok ? pi : 1 - pi;
      g.reason = ok ? `${pi === 0 ? 'Bạn' : 'Máy'} đoán trúng ${GW.byId[id].name}` : `${pi === 0 ? 'Bạn' : 'Máy'} đoán sai (${GW.byId[id].name})`;
      this.render(); this.finish();
    },
    botTurn() {
      const tk = this.token, g = this.g; Peek.show('Máy đang soi bàn…');
      this.botT = setTimeout(() => {
        if (tk !== this.token || this.g !== g || g.winner != null) return;
        const m = GW.botChoose(g.board, gwHist(g.log, 'bot'), this.opt.level, GwView.left());
        if (m.t === 'guess') this.guess(1, m.id); else this.ask(1, m.q);
      }, 1100 + Math.random() * 700);
    },
    quit() {
      const g = this.g; if (!g || g.winner != null) return;
      if (!confirm('Bỏ cuộc ván này?')) return;
      g.winner = 1; g.reason = 'Bạn bỏ cuộc'; this.render(); this.finish();
    },
    finish() {
      if (this.recorded) return; this.recorded = true;
      const g = this.g, won = g.winner === 0, myC = GW.byId[g.sec[Auth.user.id]], botC = GW.byId[g.sec.bot];
      const st = store.get('hp_gw_stats', { w: 0, l: 0, s: 0, best: 0 });
      if (won) { st.w++; st.s++; st.best = Math.max(st.best, st.s); } else { st.l++; st.s = 0; }
      store.set('hp_gw_stats', st);
      GwView.msg(g.reason, won ? 'ok' : 'err');
      won ? Sfx.win() : Sfx.lose();
      const asks = g.log.filter(e => e.by === Auth.user.id && e.q).length;
      showResult({
        art: won ? '🕵️' : '🙈', title: won ? Fun.pick('win', 'Bạn thắng!') : Fun.pick('lose', 'Máy thắng rồi!'),
        text: `${g.reason}. Nhân vật của máy: ${botC.name} (${botC.fun}). Bạn là ${myC.name}. Bạn đã hỏi ${asks} câu.${won && st.s > 1 ? ` Chuỗi thắng: ${st.s} 🔥` : ''}`,
        again: () => this.start(), againLabel: 'Chơi ván mới', closeLabel: 'Xem lại bàn',
      });
    },
  };

  const GwAll = {
    shown: 0,
    open() { this.shown = 0; $('#gwAllGrid').innerHTML = ''; $('#gwAllInfo').textContent = `Tất cả ${GW.CHARS.length} nhân vật đều do Tieu Cuu tự vẽ. Mỗi ván bốc ngẫu nhiên 20–30 người.`; this.more(); openModal('#dlgGwAll'); },
    more() {
      const next = GW.CHARS.slice(this.shown, this.shown + 120);
      $('#gwAllGrid').insertAdjacentHTML('beforeend', next.map(c => GwView.card(c.id)).join(''));
      this.shown += next.length;
      $('#btnGwMore').hidden = this.shown >= GW.CHARS.length;
      $('#btnGwMore').textContent = `Xem thêm (${this.shown}/${GW.CHARS.length})`;
      $$('#gwAllGrid .gw-card').forEach(b => b.onclick = () => { const c = GW.byId[b.dataset.id]; toast(`${c.name}: ${GW.describe(c)} · ${c.fun}`, 3500); });
    },
  };

  function showResult({ art, title, text, again, againLabel = 'Chơi lại', closeLabel = 'Đóng', onClose }) {
    // ảnh sticker "Hội Tieu Cuu": thắng thì hình tươi, thua thì hình chu môi / nháy mắt
    const sad = /🙈|😢|😭|😵|💀|🥲|😅|🏳|🤝|😿|🙀|💔|🐔|⏰/.test(art || '');
    const pool = sad ? [2, 4, 6] : [1, 3, 5, 7];
    $('#resultStk').style.cssText = stkStyle(pool[Math.floor(Math.random() * pool.length)]); $('#resultStk').hidden = false;
    $('#resultEmo').textContent = art; $('#resultTitle').textContent = title; $('#resultText').textContent = text;
    $('#resultNote').textContent = ''; $('#resultNote').hidden = true;
    const a = $('#btnResultAgain'); a.hidden = !again; a.textContent = againLabel;
    a.onclick = () => { closeModal('#dlgResult'); again && again(); };
    $('#btnResultClose').textContent = closeLabel;
    $('#btnResultClose').onclick = () => { closeModal('#dlgResult'); onClose && onClose(); };
    openModal('#dlgResult');
  }

  const BACK_MS = (CFG.backToRoomSeconds || 8) * 1000;   // hết ván bao lâu thì cả phòng tự về phòng chờ

  /* ================= Mạng: online, chat chung, danh sách phòng ================= */
  const Net = {
    global: null, lobby: null, online: [], rooms: [], chatOpen: false, unread: false, announced: null, people: new Map(),
    meta() {
      const r = Room.current;
      return { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), frame: Auth.user.frame || '', at: this.at || (this.at = Date.now()),
        g: App.game.id, r: r && !r.opts.quick && r.verified ? r.code : '', gu: !!Auth.user.isGuest };
    },
    ping(type, to, extra = {}) {
      if (!this.global || !Auth.user) return;
      this.global.send({ type: 'broadcast', event: 'ping', payload: { type, to, from: { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), frame: Auth.user.frame || '' }, ...extra } });
    },
    start() {
      if (!ONLINE || !Auth.user || this.global) return;
      const sb = Auth.sb;
      this.global = sb.channel('hp-global', { config: { broadcast: { self: false }, presence: { key: Auth.user.id } } });
      this.global
        .on('presence', { event: 'sync' }, () => {
          const st = this.global.presenceState();
          this.online = Object.values(st).map(a => a[0]).filter(Boolean);
          this.online.forEach(u => this.people.set(u.id, u));
          if ($('#dlgFriends').open) Friends.render();
          $('#onlineCount').textContent = this.online.length; $('#onlineCount2').textContent = this.online.length;
          this.renderOnline();
        })
        .on('broadcast', { event: 'msg' }, ({ payload }) => this.addMsg(payload))
        .on('broadcast', { event: 'ping' }, ({ payload }) => Friends.onPing(payload))
        .subscribe(st => { if (st === 'SUBSCRIBED') this.global.track(this.meta()); });
      this.lobby = sb.channel('hp-rooms', { config: { presence: { key: 'v-' + Auth.user.id } } });
      this.lobby
        .on('presence', { event: 'sync' }, () => {
          this.rooms = Object.values(this.lobby.presenceState()).map(a => a[0]).filter(r => r && r.code);
          this.renderRooms();
        })
        .subscribe(st => { if (st === 'SUBSCRIBED' && this.announced) this.lobby.track(this.announced); });
    },
    stop() {
      try { if (this.global) Auth.sb.removeChannel(this.global); if (this.lobby) Auth.sb.removeChannel(this.lobby); } catch { /* bỏ qua */ }
      this.global = this.lobby = null; this.online = []; this.rooms = [];
    },
    retrack() { if (this.global && Auth.user) this.global.track(this.meta()); },
    announce(room) {   // chủ phòng báo phòng đang chờ (null = gỡ khỏi danh sách)
      this.announced = room;
      if (!this.lobby) return;
      if (room) this.lobby.track(room); else this.lobby.untrack();
    },
    renderRooms() {
      const list = this.rooms.filter(r => r.game === App.game.id && r.count < (r.max || MAXP));
      $('#openRoomCount').textContent = list.length;
      $('#openRooms').innerHTML = list.length ? list.map(r => `
        <li class="room"><span class="av sm">${avIn(r.avatar || '🐱')}</span>
          <span class="info"><b>Phòng của ${esc(r.hostName)}</b><small>Mã ${esc(r.code)} · ${r.count}/${r.max || MAXP} người · ${r.cat ? esc(r.cat) + ' · ' : ''}${r.turn}${esc(r.unit || (r.max === 2 ? 's/nước' : r.cat ? 's/câu' : 's/lượt'))}</small></span>
          <button class="btn btn-green sm" data-join="${esc(r.code)}">Vào</button></li>`).join('')
        : '<li class="empty">Chưa có phòng nào. Tạo phòng đầu tiên nhé!</li>';
      $$('#openRooms [data-join]').forEach(b => b.onclick = () => Room.join(b.dataset.join));
    },
    renderOnline() {
      $('#onlineList').innerHTML = this.online.map(u => `<li data-card="${esc(u.id)}" class="${u.id !== Auth.user?.id ? 'clickable' : ''}"><span class="av sm">${avIn(u.avatar || '🐱')}</span>${esc(u.name)}${u.id === Auth.user?.id ? ' (bạn)' : Friends.isFriend(u.id) ? ' <small class="fr-tag">bạn bè</small>' : ''}</li>`).join('');
    },
    async openChat() {
      $('#chatPanel').classList.add('open'); $('#chatPanel').setAttribute('aria-hidden', 'false');
      this.chatOpen = true; this.unread = false; $('#chatDot').hidden = true;
      if (!ONLINE) { $('#globalChatLog').innerHTML = `<p class="muted center">${offlineHtml()}</p>`; return; }
      if (!this.loadedHistory) {
        this.loadedHistory = true;
        const { data } = await Auth.sb.from('chat_messages').select('user_id,name,avatar,text,created_at').order('created_at', { ascending: false }).limit(40);
        $('#globalChatLog').innerHTML = '';
        (data || []).reverse().forEach(m => this.addMsg({ id: m.user_id, name: m.name, avatar: m.avatar, text: m.text, at: Date.parse(m.created_at) }, true));
      }
      const log = $('#globalChatLog'); log.scrollTop = log.scrollHeight;
    },
    closeChat() { $('#chatPanel').classList.remove('open'); $('#chatPanel').setAttribute('aria-hidden', 'true'); this.chatOpen = false; },
    async send(text) {
      text = text.trim().slice(0, 200); if (!text || !this.global) return;
      const m = { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), frame: Auth.user.frame || '', text, at: Date.now() };
      this.global.send({ type: 'broadcast', event: 'msg', payload: m });
      this.addMsg(m);
      Auth.sb.from('chat_messages').insert({ user_id: m.id, name: m.name, avatar: m.avatar, text }).then(() => {}, () => {});
    },
    addMsg(m, silent) {
      const log = $('#globalChatLog');
      const mine = Auth.user && m.id === Auth.user.id;
      if (m.id && Friends.isBlocked(m.id)) return;
      if (m.id) this.people.set(m.id, { id: m.id, name: m.name, avatar: m.avatar, frame: m.frame });
      log.insertAdjacentHTML('beforeend', `<div class="cmsg ${mine ? 'mine' : ''}"><span class="av sm ${frameCls(m.frame)}" ${m.id && !mine ? `data-card="${esc(m.id)}"` : ''}>${avIn(m.avatar || '🐱')}</span>
        <div class="body"><span class="who">${esc(m.name)}</span><div class="bubble">${esc(m.text)}</div><time>${fmtTime(m.at)}</time></div></div>`);
      while (log.children.length > 120) log.firstChild.remove();
      log.scrollTop = log.scrollHeight;
      if (!silent && !this.chatOpen && !mine) { this.unread = true; $('#chatDot').hidden = false; }
    },
  };

  /* ================= Ghép nhanh =================
   * Người tìm trận vào kênh hàng chờ của từng game. Người chờ lâu nhất làm "trọng tài":
   * đủ 4 người, hoặc chờ quá N giây mà có ≥2 người, thì tạo phòng và gọi mọi người vào.
   */
  const Quick = {
    ch: null, timer: 0, since: 0, matched: false,
    async find() {
      if (!ONLINE) return;
      setBusy('queue');
      this.matched = false; this.since = Date.now();
      $('#quickIdle').hidden = true; $('#quickSearching').hidden = false;
      $('#radarAvatar').innerHTML = avIn(avatarOf(Auth.user));
      $('#searchTitle').textContent = Fun.pick('searching', 'Đang tìm đối thủ');
      this.ch = Auth.sb.channel('hp-queue-' + App.game.id, { config: { broadcast: { self: false }, presence: { key: Auth.user.id } } });
      this.ch
        .on('presence', { event: 'sync' }, () => { $('#queueCount').textContent = this.list().length; })
        .on('broadcast', { event: 'match' }, ({ payload }) => {
          if (payload.ids.includes(Auth.user.id)) this.go(payload.code, payload.ids);
        })
        .subscribe(st => { if (st === 'SUBSCRIBED') this.ch.track({ id: Auth.user.id, name: Auth.user.name, since: this.since }); });
      clearInterval(this.timer);
      this.timer = setInterval(() => this.loop(), 1000);
    },
    list() {
      if (!this.ch) return [];
      return Object.values(this.ch.presenceState()).map(a => a[0]).filter(Boolean)
        .sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
    },
    loop() {
      $('#queueTime').textContent = Math.floor((Date.now() - this.since) / 1000) + 's';
      const L = this.list();
      if (!L.length || L[0].id !== Auth.user.id || this.matched) return;
      const waited = Date.now() - L[0].since;
      const cap = capOf(App.kind), group = L.slice(0, cap);
      const N = (CFG.quickMatchWaitSeconds || 8) * 1000;
      const newest = Date.now() - Math.max(...group.map(p => p.since));   // chờ thêm chút nếu vừa có người vào
      if (group.length >= cap || (group.length >= 2 && waited >= N && (newest >= 2000 || waited >= N * 2))) {
        const code = Room.newCode(), ids = group.map(p => p.id);
        this.ch.send({ type: 'broadcast', event: 'match', payload: { code, ids } });
        this.go(code, ids);
      }
    },
    go(code, ids) {
      if (this.matched) return;
      this.matched = true;
      this.leaveQueue();
      Sfx.turn(); toast(Fun.pick('matchFound', 'Đã tìm thấy trận!'));
      Room.join(code, { quick: true, expected: ids });
    },
    leaveQueue() {
      clearInterval(this.timer);
      try { if (this.ch) { this.ch.untrack(); Auth.sb.removeChannel(this.ch); } } catch { /* bỏ qua */ }
      this.ch = null;
    },
    cancel() {
      this.leaveQueue(); setBusy(null);
      $('#quickIdle').hidden = false; $('#quickSearching').hidden = true;
    },
  };

  /* ================= Phòng online =================
   * Không cần server riêng: người vào phòng sớm nhất làm "chủ phòng", giữ ván chơi,
   * kiểm tra từ, đếm giờ và gửi trạng thái cho mọi người. Chủ phòng thoát thì người kế tiếp thay.
   */
  // phòng cờ tướng chỉ 2 người, các game khác tối đa MAXP
  const capOf = kind => kind === 'xq' || kind === 'gw' || kind === 'caro' ? 2 : kind === 'g2048' ? 4 : kind === 'ludo' || kind === 'tp' ? 4 : MAXP;
  /* ================= Bạn bè ================= */
  const friendCode = id => String(id || '').replace(/-/g, '').slice(0, 8).toUpperCase();
  const errText = e => String((e && (e.message || e.error_description)) || e || 'Có lỗi, thử lại nhé').replace(/^.*exception:\s*/i, '');
  const Friends = {
    rows: [], slots: 10, tab: 'list', found: null, missing: false,
    can() { return ONLINE && !!Auth.user && !Auth.user.isGuest && !String(Auth.user.id).startsWith('local-'); },
    get friends() { return this.rows.filter(r => r.status === 'accepted'); },
    get incoming() { return this.rows.filter(r => r.status === 'pending' && !r.outgoing); },
    get outgoing() { return this.rows.filter(r => r.status === 'pending' && r.outgoing); },
    get blocked() { return this.rows.filter(r => r.status === 'blocked'); },
    rel(id) { const r = this.rows.find(x => x.id === id); return !r ? '' : r.status === 'pending' ? (r.outgoing ? 'out' : 'in') : r.status; },
    isFriend(id) { return this.rel(id) === 'accepted'; },
    isBlocked(id) { return this.rel(id) === 'blocked'; },
    async load() {
      if (!this.can()) { this.rows = []; this.badge(); return; }
      try {
        const [res, prof] = await Promise.all([Auth.sb.rpc('my_friends'), Auth.sb.from('profiles').select('friend_slots').eq('id', Auth.user.id).maybeSingle()]);
        if (res.error) { this.missing = true; return; }
        this.missing = false; this.rows = (res.data || []).map(r => ({ ...r, name: r.display_name }));
        this.slots = (prof && prof.data && prof.data.friend_slots) || 10;
      } catch { return; }
      this.badge();
      if ($('#dlgFriends').open) this.render();
      Voice.ui(); DM.start(); DM.renderHeads();
    },
    badge() {
      const n = this.incoming.length, all = n + DM.total();
      $('#friendBadge').hidden = !all; $('#friendBadge').textContent = all > 99 ? '99+' : all;
      $('#frReqBadge').hidden = !n; $('#frReqBadge').textContent = n;
    },
    open(tab) {
      if (!Auth.user) return openModal('#dlgWelcome');
      this.tab = tab || (this.incoming.length ? 'req' : 'list');
      openModal('#dlgFriends'); this.render(); this.load();
    },
    onlineOf(id) { return Net.online.find(u => u.id === id); },
    statusText(u) {
      if (!u) return 'Offline';
      const g = GAMES.find(x => x.id === u.g);
      return (u.r ? 'Đang trong phòng' : 'Đang online') + (g ? ' · ' + g.short : '');
    },
    row(p, actions, sub) {
      const on = this.onlineOf(p.id);
      return `<li class="fr-row"><button class="fr-who" data-card="${esc(p.id)}"><span class="fr-av">${avH(p, 'sm')}<i class="fr-dot ${on ? 'on' : ''}"></i></span>
        <span class="fr-info"><b>${esc(p.name)}</b><small>${sub != null ? sub : this.statusText(on)}</small></span></button><span class="fr-act">${actions}</span></li>`;
    },
    render() {
      $$('#frTabs button').forEach(b => b.classList.toggle('active', b.dataset.ft === this.tab));
      const body = $('#frBody');
      $('#frSlots').textContent = this.can() ? `${this.friends.length}/${this.slots} bạn` : '';
      if (!ONLINE) { body.innerHTML = `<p class="muted center">${offlineHtml()}</p>`; return; }
      if (!this.can()) {
        body.innerHTML = `<div class="fr-empty"><b>Đăng nhập để kết bạn</b><p class="muted small">Tài khoản khách không kết bạn được (xóa trình duyệt là mất). Gắn Google hoặc email trong Hồ sơ rồi quay lại nhé.</p><button class="btn btn-accent" id="frGoProfile">Mở hồ sơ</button></div>`;
        $('#frGoProfile').onclick = () => { closeModal('#dlgFriends'); openProfile(); };
        return;
      }
      if (this.missing) { body.innerHTML = '<p class="muted center small">Máy chủ chưa bật tính năng kết bạn (chưa chạy file friends.sql trên Supabase).</p>'; return; }
      const r = Room.current, inRoom = r && !r.opts.quick && r.verified;
      if (this.tab === 'list') {
        const fr = this.friends.slice().sort((a, b) => (!!this.onlineOf(b.id)) - (!!this.onlineOf(a.id)));
        body.innerHTML = (fr.length ? `<ul class="fr-list">${fr.map(p => {
          const on = this.onlineOf(p.id), un = DM.threads.get(p.id); let act = `<button class="btn btn-ghost sm fr-dm" data-dm="${esc(p.id)}" title="Nhắn tin">💬${un && un.unread ? `<i class="badge">${un.unread}</i>` : ''}</button>`;
          if (on && on.r && (!r || r.code !== on.r)) act += `<button class="btn btn-green sm" data-joinf="${esc(p.id)}">Vào cùng</button>`;
          if (on && inRoom && (!on.r || on.r !== r.code)) act += `<button class="btn btn-accent sm" data-inv="${esc(p.id)}">Mời</button>`;
          return this.row(p, act);
        }).join('')}</ul>` : `<div class="fr-empty"><b>Chưa có bạn nào</b><p class="muted small">Bấm vào ảnh đại diện người chơi trong phòng, hoặc dùng mã kết bạn ở tab "Thêm bạn".</p></div>`)
          + (this.blocked.length ? `<details class="fr-blocked"><summary>Đã chặn (${this.blocked.length})</summary><ul class="fr-list">${this.blocked.map(p => this.row(p, `<button class="btn btn-ghost sm" data-unblock="${esc(p.id)}">Bỏ chặn</button>`, 'Đã chặn')).join('')}</ul></details>` : '')
          + `<p class="muted small center fr-note">Mỗi tài khoản kết được tối đa ${this.slots} bạn.</p>`;
      } else if (this.tab === 'req') {
        const inc = this.incoming, out = this.outgoing;
        body.innerHTML = (inc.length ? `<p class="fr-sub">Lời mời gửi tới bạn</p><ul class="fr-list">${inc.map(p => this.row(p, `<button class="btn btn-green sm" data-acc="${esc(p.id)}">Đồng ý</button><button class="btn btn-ghost sm" data-dec="${esc(p.id)}">Từ chối</button>`)).join('')}</ul>` : '')
          + (out.length ? `<p class="fr-sub">Bạn đã gửi</p><ul class="fr-list">${out.map(p => this.row(p, `<button class="btn btn-ghost sm" data-cancel="${esc(p.id)}">Hủy</button>`, 'Đang chờ đồng ý')).join('')}</ul>` : '')
          + (!inc.length && !out.length ? '<div class="fr-empty"><b>Không có lời mời nào</b></div>' : '');
      } else {
        const others = Net.online.filter(u => u.id !== Auth.user.id && !u.gu && !this.rel(u.id)).slice(0, 12);
        body.innerHTML = `<div class="fr-code"><small>Mã kết bạn của bạn</small><b>${friendCode(Auth.user.id)}</b><button class="btn btn-ghost sm" id="frCopy">Sao chép</button></div>
          <form class="inline fr-find" id="frFind"><input id="frCode" maxlength="9" placeholder="Nhập mã kết bạn (8 ký tự)" autocomplete="off" /><button class="btn btn-dark sm">Tìm</button></form>
          <div id="frFound"></div>
          ${others.length ? `<p class="fr-sub">Đang online</p><ul class="fr-list">${others.map(u => this.row(u, `<button class="btn btn-accent sm" data-add="${esc(u.id)}">Kết bạn</button>`)).join('')}</ul>` : ''}`;
        $('#frCopy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(friendCode(Auth.user.id)).then(() => toast('Đã sao chép mã kết bạn'), () => {}); };
        $('#frFind').onsubmit = async e => {
          e.preventDefault();
          const code = $('#frCode').value.replace(/[^0-9a-f]/gi, '');
          if (code.length !== 8) return toast('Mã kết bạn gồm 8 ký tự');
          const { data, error } = await Auth.sb.rpc('find_player', { p_code: code });
          const p = !error && data && data[0];
          $('#frFound').innerHTML = !p ? '<p class="muted small center">Không tìm thấy người chơi này</p>'
            : p.id === Auth.user.id ? '<p class="muted small center">Đây là mã của bạn 😄</p>'
              : `<ul class="fr-list">${this.row({ ...p, name: p.display_name }, this.rel(p.id) ? `<small class="muted">${{ accepted: 'Đã là bạn', out: 'Đã gửi lời mời', in: 'Đang chờ bạn đồng ý', blocked: 'Đã chặn' }[this.rel(p.id)]}</small>` : `<button class="btn btn-accent sm" data-add="${esc(p.id)}">Kết bạn</button>`)}</ul>`;
          this.bind();
        };
      }
      this.bind();
    },
    bind() {
      const B = (sel, fn) => $$(`#frBody [${sel}]`).forEach(b => b.onclick = e => { e.stopPropagation(); fn(b.getAttribute(sel)); });
      B('data-acc', id => this.accept(id)); B('data-dec', id => this.decline(id)); B('data-cancel', id => this.remove(id, null, true));
      B('data-add', id => this.request(id)); B('data-unblock', id => this.unblock(id));
      B('data-inv', id => this.invite(id)); B('data-joinf', id => this.joinFriend(id));
      B('data-dm', id => { closeModal('#dlgFriends'); DM.open(id); });
      B('data-card', id => { const p = this.rows.find(x => x.id === id) || Net.people.get(id) || this.onlineOf(id); if (p) PlayerCard.open(p); });
    },
    async act(fn, args, okMsg) {
      try {
        const { data, error } = await Auth.sb.rpc(fn, args); if (error) throw error;
        if (okMsg) toast(typeof okMsg === 'function' ? okMsg(data) : okMsg);
        await this.load(); return data || 'ok';
      } catch (e) { toast(errText(e), 3600); return null; }
    },
    guard() { if (this.can()) return true; toast('Gắn Google hoặc email trong Hồ sơ để kết bạn nhé', 3200); return false; },
    async request(id) {
      if (!this.guard()) return;
      const r = await this.act('send_friend_request', { p_target: id }, d => ({ accepted: 'Hai bạn đã là bạn bè 🎉', already: 'Hai bạn đã là bạn rồi', pending: 'Đã gửi rồi, chờ người kia đồng ý nhé' }[d] || 'Đã gửi lời mời kết bạn 💌'));
      if (r) Net.ping('frq', id); return r;
    },
    async accept(id) { const r = await this.act('respond_friend_request', { p_other: id, p_accept: true }, 'Đã thành bạn bè 🎉'); if (r) Net.ping('frq', id); return r; },
    decline(id) { return this.act('respond_friend_request', { p_other: id, p_accept: false }, 'Đã từ chối lời mời'); },
    async remove(id, name, isCancel) {
      if (!isCancel && !confirm(`Hủy kết bạn với ${name || 'người này'}?`)) return;
      const r = await this.act('remove_friend', { p_other: id }, isCancel ? 'Đã hủy lời mời' : 'Đã hủy kết bạn'); if (r) Net.ping('frq', id); return r;
    },
    async block(id, name) {
      if (!this.guard()) return;
      if (!confirm(`Chặn ${name || 'người này'}? Hai bạn sẽ không kết bạn được, bạn không nghe voice và không thấy tin nhắn của họ nữa.`)) return;
      return this.act('block_user', { p_other: id }, `Đã chặn ${name || ''}`);
    },
    unblock(id) { return this.act('unblock_user', { p_other: id }, 'Đã bỏ chặn'); },
    invite(id) {
      const r = Room.current;
      if (!r || r.opts.quick || !r.verified) return toast('Vào một phòng chơi với bạn bè trước rồi mời nhé');
      Net.ping('inv', id, { code: r.code, game: (r.state && r.state.game) || App.game.id });
      toast('Đã gửi lời mời vào phòng 📨');
    },
    joinFriend(id) { const u = this.onlineOf(id); if (!u || !u.r) return toast('Bạn này không còn trong phòng'); closeModal('#dlgFriends'); goRoom(u.r, u.g); },
    onPing(p) {
      if (!Auth.user || !p || p.to !== Auth.user.id || !p.from) return;
      if (this.isBlocked(p.from.id)) return;
      if (p.type === 'frq') {
        const before = this.rel(p.from.id);
        this.load().then(() => {
          const now = this.rel(p.from.id);
          if (now === 'in' && before !== 'in') { toast(`${p.from.name} muốn kết bạn với bạn 💌`, 3600); Sfx.turn && Sfx.turn(); }
          if (now === 'accepted' && before !== 'accepted') toast(`${p.from.name} đã đồng ý kết bạn 🎉`, 3200);
        });
      } else if (p.type === 'inv' && this.isFriend(p.from.id)) showInvite(p);
    },
  };
  // vào phòng của bạn bè (đổi đúng game rồi vào)
  function goRoom(code, gameId) {
    if (Room.current) { if (Room.current.code === code) return; Room.current.leave(true); }
    else if (App.busy) return toast('Hãy hủy tìm trận trước nhé');
    if (gameId && GAMES.find(g => g.id === gameId && g.ready)) setGame(gameId, true);
    App.mode = 'friends'; Room.join(code);
  }
  function showInvite(p) {
    const el = $('#invitePop'), g = GAMES.find(x => x.id === p.game);
    el.innerHTML = `<span class="ip-av">${avH(p.from, 'sm')}</span><div class="ip-txt"><b>${esc(p.from.name)}</b><small>mời bạn vào phòng ${esc(p.code)}${g ? ' · ' + esc(g.name) : ''}</small></div>
      <button class="btn btn-green sm" data-go>Vào phòng</button><button class="btn btn-ghost sm" data-no>Để sau</button>`;
    el.hidden = false; Sfx.turn && Sfx.turn();
    clearTimeout(showInvite.t); showInvite.t = setTimeout(() => { el.hidden = true; }, 25000);
    el.querySelector('[data-go]').onclick = () => { el.hidden = true; goRoom(p.code, p.game); };
    el.querySelector('[data-no]').onclick = () => { el.hidden = true; };
  }

  /* ================= Tin nhắn riêng (bong bóng chat) ================= */
  const DM = {
    threads: new Map(), heads: [], openId: null, ch: null, started: false,
    pos: store.get('hp_dm_pos', { side: 'right', top: 150 }),
    can() { return Friends.can() && !Friends.missing; },
    person(id) {
      const r = Friends.rows.find(x => x.id === id) || Net.people.get(id) || Friends.onlineOf(id) || {};
      return { id, name: r.name || r.display_name || 'Bạn bè', avatar: r.avatar, frame: r.frame };
    },
    thread(id) {
      if (!this.threads.has(id)) this.threads.set(id, { id, msgs: [], unread: 0, loaded: false, more: true });
      return this.threads.get(id);
    },
    total() { let n = 0; for (const t of this.threads.values()) n += t.unread; return n; },
    async start() {
      if (this.started || !this.can()) return;
      this.started = true;
      const me = Auth.user.id;
      try {
        this.ch = Auth.sb.channel('dm-' + me)
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `recipient=eq.${me}` }, ({ new: m }) => this.onIncoming(m))
          .subscribe();
      } catch { /* bỏ qua */ }
      const { data, error } = await Auth.sb.rpc('dm_unread');
      if (error) { this.missing = true; return; }
      (data || []).forEach(u => { if (Friends.isBlocked(u.sender)) return; const t = this.thread(u.sender); t.unread = u.n; this.addHead(u.sender, true); });
      this.renderHeads(); Friends.badge();
    },
    stop() {
      try { if (this.ch) Auth.sb.removeChannel(this.ch); } catch { /* bỏ qua */ }
      this.ch = null; this.started = false; this.threads.clear(); this.heads = []; this.openId = null;
      this.renderHeads(); $('#dmWin').hidden = true;
    },
    onIncoming(m) {
      if (!m || !Auth.user || m.recipient !== Auth.user.id || Friends.isBlocked(m.sender)) return;
      const t = this.thread(m.sender);
      if (t.loaded && !t.msgs.some(x => x.id === m.id)) t.msgs.push(m);
      const viewing = this.openId === m.sender && !$('#dmWin').hidden && !document.hidden;
      if (viewing) { this.renderLog(); Auth.sb.rpc('dm_mark_read', { p_other: m.sender }).then(() => {}, () => {}); Sfx.tick && Sfx.tick(); return; }
      t.unread++; this.addHead(m.sender); this.renderHeads(); Friends.badge();
      this.preview(m.sender, this.textOf(m.body));
      Sfx.turn && Sfx.turn();
      if (document.hidden) this.notify(m);
    },
    textOf(body) { return body.startsWith('::') && window.Shop && Shop.BY_ID[body.slice(2)] ? `${Shop.BY_ID[body.slice(2)].e} Sticker` : body; },
    notify(m) {
      try {
        if (!('Notification' in window) || Notification.permission !== 'granted') return;
        const p = this.person(m.sender);
        const n = new Notification(`💬 ${p.name}`, { body: this.textOf(m.body), icon: 'img/logo.webp', tag: 'dm-' + m.sender });
        n.onclick = () => { window.focus(); this.open(m.sender); n.close(); };
      } catch { /* bỏ qua */ }
    },
    addHead(id, quiet) {
      this.heads = [id, ...this.heads.filter(x => x !== id)].slice(0, 5);
      if (!quiet) this.renderHeads();
    },
    removeHead(id) {
      this.heads = this.heads.filter(x => x !== id);
      if (this.openId === id) this.close();
      this.renderHeads();
    },
    renderHeads() {
      const box = $('#chatHeads');
      box.className = 'chat-heads ' + this.pos.side;
      box.style.top = Math.max(70, Math.min(innerHeight - 120, this.pos.top)) + 'px';
      box.innerHTML = this.heads.map(id => {
        const p = this.person(id), t = this.thread(id);
        return `<button class="chat-head ${this.openId === id && !$('#dmWin').hidden ? 'active' : ''}" data-head="${esc(id)}" aria-label="Chat với ${esc(p.name)}">${avH(p)}${t.unread ? `<i class="ch-badge">${t.unread > 9 ? '9+' : t.unread}</i>` : ''}<i class="ch-dot ${Friends.onlineOf(id) ? 'on' : ''}"></i></button>`;
      }).join('');
      $$('#chatHeads [data-head]').forEach(el => this.dragable(el));
    },
    preview(id, text) {
      const el = $(`#chatHeads [data-head="${CSS.escape(id)}"]`); if (!el) return;
      $$('.ch-preview').forEach(x => x.remove());
      const r = el.getBoundingClientRect(), d = document.createElement('div');
      d.className = 'ch-preview ' + this.pos.side; d.textContent = `${this.person(id).name}: ${text}`.slice(0, 80);
      d.style.top = (r.top + r.height / 2) + 'px';
      if (this.pos.side === 'right') d.style.right = (innerWidth - r.left + 8) + 'px'; else d.style.left = (r.right + 8) + 'px';
      d.onclick = () => { d.remove(); this.open(id); };
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 3800);
    },
    // kéo bong bóng: thả gần mép thì dính mép, kéo xuống vùng ✕ để tắt
    dragable(el) {
      const id = el.dataset.head;
      el.onpointerdown = e => {
        if (e.button > 0) return;
        const sx = e.clientX, sy = e.clientY, r = el.getBoundingClientRect(); let moved = false;
        el.setPointerCapture(e.pointerId);
        const trash = $('#dmTrash');
        el.onpointermove = ev => {
          const dx = ev.clientX - sx, dy = ev.clientY - sy;
          if (!moved && Math.hypot(dx, dy) < 7) return;
          moved = true; el.classList.add('drag'); trash.hidden = false;
          el.style.transform = `translate(${dx}px, ${dy}px)`;
          const tr = trash.getBoundingClientRect();
          trash.classList.toggle('hot', Math.hypot(ev.clientX - (tr.left + tr.width / 2), ev.clientY - (tr.top + tr.height / 2)) < 70);
        };
        el.onpointerup = ev => {
          el.onpointermove = el.onpointerup = null;
          const hot = trash.classList.contains('hot');
          trash.hidden = true; trash.classList.remove('hot'); el.classList.remove('drag'); el.style.transform = '';
          if (!moved) return this.toggle(id);
          if (hot) return this.removeHead(id);
          this.pos = { side: ev.clientX < innerWidth / 2 ? 'left' : 'right', top: Math.round(ev.clientY - (r.height / 2) - this.heads.indexOf(id) * 62) };
          store.set('hp_dm_pos', this.pos); this.renderHeads(); if (!$('#dmWin').hidden) this.place();
        };
        el.onpointercancel = () => { el.onpointermove = el.onpointerup = null; trash.hidden = true; el.classList.remove('drag'); el.style.transform = ''; };
      };
    },
    toggle(id) { if (this.openId === id && !$('#dmWin').hidden) this.close(); else this.open(id); },
    async open(id) {
      if (!this.can()) return toast('Gắn Google hoặc email trong Hồ sơ để nhắn tin nhé', 3200);
      if (!Friends.isFriend(id)) return toast('Chỉ nhắn tin được với bạn bè');
      const t = this.thread(id);
      this.openId = id; this.addHead(id, true);
      const w = $('#dmWin'); w.hidden = false; this.place();
      const p = this.person(id), on = Friends.onlineOf(id);
      $('#dmWho').innerHTML = `${avH(p, 'sm')}<span><b>${esc(p.name)}</b><small>${on ? '🟢 ' + esc(Friends.statusText(on)) : 'Offline · tin nhắn vẫn được lưu'}</small></span>`;
      $('#btnDmBell').hidden = !('Notification' in window) || Notification.permission !== 'default';
      this.renderHeads();
      if (!t.loaded) { $('#dmLog').innerHTML = '<p class="muted center small">Đang tải…</p>'; await this.loadMore(id); }
      this.renderLog(true);
      if (t.unread) { t.unread = 0; this.renderHeads(); Friends.badge(); Auth.sb.rpc('dm_mark_read', { p_other: id }).then(() => {}, () => {}); }
      if (matchMedia('(pointer: fine)').matches) $('#dmText').focus();
    },
    async loadMore(id) {
      const t = this.thread(id), before = t.msgs.length ? t.msgs[0].id : null;
      const { data, error } = await Auth.sb.rpc('dm_history', { p_other: id, p_before: before, p_limit: 40 });
      if (error) { $('#dmLog').innerHTML = '<p class="muted center small">Chưa tải được tin nhắn. Máy chủ chưa chạy file messages.sql?</p>'; return; }
      const rows = (data || []).slice().reverse();
      t.msgs = [...rows.filter(r => !t.msgs.some(x => x.id === r.id)), ...t.msgs];
      t.loaded = true; t.more = (data || []).length >= 40;
    },
    close() { $('#dmWin').hidden = true; this.openId = null; this.renderHeads(); },
    place() {
      const w = $('#dmWin');
      w.classList.toggle('left', this.pos.side === 'left');
    },
    renderLog(scroll) {
      const t = this.thread(this.openId), log = $('#dmLog'), me = Auth.user.id;
      const near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
      let day = '';
      log.innerHTML = (t.more ? '<button class="btn btn-ghost sm dm-more" id="dmMore">Xem tin cũ hơn</button>' : '')
        + (!t.msgs.length ? `<p class="muted center small dm-empty">Chưa có tin nhắn nào. Gửi lời chào đi 👋</p>` : '')
        + t.msgs.map(m => {
          const d = new Date(m.created_at), dk = d.toDateString();
          const sep = dk !== day ? `<p class="dm-day">${d.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' })}</p>` : ''; day = dk;
          const stk = m.body.startsWith('::') && window.Shop && Shop.BY_ID[m.body.slice(2)];
          return `${sep}<div class="dm-msg ${m.sender === me ? 'mine' : ''} ${stk ? 'stk' : ''}"><div class="dm-bub">${stk ? Shop.FX.stickerHtml(m.body.slice(2)) : esc(m.body)}</div><time>${fmtTime(d)}</time></div>`;
        }).join('');
      if (t.more) $('#dmMore').onclick = async () => { const h = log.scrollHeight; await this.loadMore(this.openId); this.renderLog(); log.scrollTop = log.scrollHeight - h; };
      if (scroll || near) log.scrollTop = log.scrollHeight;
    },
    async send(text) {
      const id = this.openId; text = String(text || '').trim().slice(0, 500);
      if (!id || !text) return;
      const { data, error } = await Auth.sb.rpc('send_dm', { p_to: id, p_body: text });
      if (error) return toast(errText(error), 3200);
      const m = Array.isArray(data) ? data[0] : data;
      if (m) { const t = this.thread(id); if (!t.msgs.some(x => x.id === m.id)) t.msgs.push(m); this.renderLog(true); }
    },
  };

  /* ---------- Thẻ người chơi: kết bạn, chặn, tắt tiếng voice ---------- */
  const PlayerCard = {
    p: null,
    open(p) {
      if (!p || !p.id || (Auth.user && p.id === Auth.user.id)) return;
      this.p = { id: p.id, name: p.name || p.display_name || 'Người chơi', avatar: p.avatar, frame: p.frame };
      openModal('#dlgPlayer'); this.render();
    },
    render() {
      const p = this.p; if (!p) return;
      const rel = Friends.rel(p.id), on = Friends.onlineOf(p.id), vp = Voice.peers.get(p.id), inVoice = Voice.room && Voice.members().some(m => m.id === p.id);
      $('#pcCard').innerHTML = `${avH(p, 'xl')}<b>${esc(p.name)}</b><small class="muted">${rel === 'accepted' ? '💞 Bạn bè · ' : ''}${Friends.statusText(on)}</small>`;
      const B = [];
      if (!Friends.can()) B.push(['login', 'Gắn Google/email để kết bạn', 'btn-ghost']);
      else if (rel === '') B.push(['add', '➕ Kết bạn', 'btn-accent']);
      else if (rel === 'out') B.push(['cancel', 'Đã gửi lời mời · Hủy', 'btn-ghost']);
      else if (rel === 'in') { B.push(['acc', 'Đồng ý kết bạn', 'btn-green']); B.push(['dec', 'Từ chối', 'btn-ghost']); }
      else if (rel === 'accepted') {
        B.push(['dm', '💬 Nhắn tin', 'btn-accent']);
        const r = Room.current;
        if (on && r && !r.opts.quick && r.verified && on.r !== r.code) B.push(['inv', '📨 Mời vào phòng', 'btn-accent']);
        if (on && on.r && (!r || r.code !== on.r)) B.push(['join', 'Vào phòng cùng bạn', 'btn-green']);
      }
      if (inVoice) B.push(['mute', Voice.isMuted(p.id) ? '🔊 Nghe lại người này' : '🔇 Tắt tiếng người này', 'btn-ghost']);
      if (rel === 'accepted') B.push(['rm', 'Hủy kết bạn', 'btn-ghost danger']);
      if (Friends.can()) B.push(rel === 'blocked' ? ['unblock', 'Bỏ chặn', 'btn-ghost'] : ['block', '🚫 Chặn', 'btn-ghost danger']);
      $('#pcActions').innerHTML = B.map(([k, t, c]) => `<button class="btn ${c} wide" data-k="${k}">${t}</button>`).join('');
      $$('#pcActions [data-k]').forEach(b => b.onclick = async () => {
        const k = b.dataset.k;
        if (k === 'login') { closeModal('#dlgPlayer'); return openProfile(); }
        if (k === 'dm') { closeModal('#dlgPlayer'); return DM.open(p.id); }
        if (k === 'add') await Friends.request(p.id);
        if (k === 'cancel') await Friends.remove(p.id, p.name, true);
        if (k === 'acc') await Friends.accept(p.id);
        if (k === 'dec') await Friends.decline(p.id);
        if (k === 'inv') Friends.invite(p.id);
        if (k === 'join') { closeModal('#dlgPlayer'); return Friends.joinFriend(p.id); }
        if (k === 'mute') Voice.toggleMute(p.id);
        if (k === 'rm') await Friends.remove(p.id, p.name);
        if (k === 'block') { await Friends.block(p.id, p.name); Voice.ui(); DM.removeHead(p.id); }
        if (k === 'unblock') await Friends.unblock(p.id);
        this.render();
      });
    },
  };


  /* ---------- Chat trong phòng: lời nhắn bật ra ngay từ ảnh đại diện người gửi ---------- */
  const ChatBub = {
    live: new Map(),
    anchor(pid) {
      if (!pid) return null;
      const inView = e => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 60 && r.top < innerHeight - 20; };
      const list = [...document.querySelectorAll(`#panel [data-pid="${CSS.escape(pid)}"]`)].filter(e => e.offsetParent !== null);
      return list.find(inView) || [...document.querySelectorAll(`#vdPeers [data-vid="${CSS.escape(pid)}"]`)].find(inView) || null;
    },
    show(pid, name, html) {
      if (!Room.current) return;
      const old = this.live.get(pid); if (old) { clearInterval(old.t); old.el.remove(); }
      const el = document.createElement('div'); el.className = 'chat-bub';
      el.innerHTML = `<b>${esc(name || '')}</b><span>${html}</span>`;
      document.body.appendChild(el);
      const item = { el, pid, t: 0 };
      const place = () => {
        const a = this.anchor(pid);
        if (!a) {   // không thấy ảnh người gửi trên màn hình: hiện ở góc trên
          el.classList.add('floating'); el.classList.remove('below');
          el.style.left = '50%'; el.style.top = (78 + [...this.live.values()].filter(x => x.el.classList.contains('floating') && x !== item).length * 54) + 'px';
          return;
        }
        el.classList.remove('floating');
        const r = a.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
        let x = r.left + r.width / 2 - w / 2; x = Math.max(8, Math.min(innerWidth - w - 8, x));
        let y = r.top - h - 10, below = false; if (y < 70) { y = r.bottom + 10; below = true; }
        el.classList.toggle('below', below);
        el.style.left = x + 'px'; el.style.top = y + 'px';
        el.style.setProperty('--tail', (r.left + r.width / 2 - x) + 'px');
      };
      place(); item.t = setInterval(place, 120);
      this.live.set(pid, item);
      const ms = Math.min(7000, 3200 + String(html).length * 45);
      setTimeout(() => { el.classList.add('out'); }, ms);
      setTimeout(() => { clearInterval(item.t); el.remove(); if (this.live.get(pid) === item) this.live.delete(pid); }, ms + 350);
    },
  };
  // Khung chat nổi trong phòng (nút 💬 cạnh nút voice). Màn hình rộng thì tự mở khi vào phòng.
  const RoomChat = {
    open() { $('#roomChatPop').hidden = false; $('#btnRoomChat').classList.add('on'); $('#roomChatDot').hidden = true; const l = $('#popChatLog'); l.scrollTop = l.scrollHeight; store.set('hp_rchat', true); },
    close(silent) { $('#roomChatPop').hidden = true; $('#btnRoomChat').classList.remove('on'); if (!silent) store.set('hp_rchat', false); },
    toggle() { if ($('#roomChatPop').hidden) this.open(); else this.close(); },
    // chỉ tự mở khi bên phải khung game còn chỗ trống, để không che bàn chơi
    auto() { const r = $('#panel').getBoundingClientRect(); if (innerWidth - r.right >= 320 && store.get('hp_rchat', false)) this.open(); },
    ping() { if ($('#roomChatPop').hidden) $('#roomChatDot').hidden = false; },
  };

  /* ================= Voice chat trong phòng (WebRTC, mỗi người nối thẳng với nhau, tối đa 7) ================= */
  const Voice = {
    room: null, mic: false, spk: true, track: null, stream: null, peers: new Map(), mutedIds: new Set(), ctx: null, levels: new Map(), loopT: null,
    supported() { return ONLINE && typeof RTCPeerConnection !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); },
    stun: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }],
    iceList: null,
    ice() { return this.iceList || CFG.iceServers || this.stun; },
    // Máy chủ TURN (chuyển tiếp khi 2 máy không nối thẳng được, hay gặp ở 4G): lấy từ CFG.turnApi (vd. Metered) nếu có
    async loadIce() {
      if (this.iceList || !CFG.turnApi) return;
      try { const r = await fetch(CFG.turnApi); const list = await r.json(); if (Array.isArray(list) && list.length) this.iceList = [...this.stun, ...list]; } catch { /* dùng STUN */ }
    },
    // điện thoại (nhất là iPhone) chỉ cho phát tiếng sau khi người dùng chạm vào trang
    unlock() {
      if (!this.room) return;
      this.audioCtx();
      for (const p of this.peers.values()) if (p.audio && !p.audio.muted) p.audio.play().catch(() => {});
    },
    debug() { return [...this.peers.values()].map(p => ({ id: p.id, conn: p.pc.connectionState, ice: p.pc.iceConnectionState, sig: p.pc.signalingState, audio: !!p.audio, muted: p.audio && p.audio.muted, paused: p.audio && p.audio.paused })); },
    flags() { return { mic: this.mic, spk: this.spk }; },
    joined() { return this.mic || this.spk; },
    me() { return Auth.user && Auth.user.id; },
    attach(room) {
      if (!this.supported()) { this.room = room; this.ui(); RoomChat.auto(); return; }
      this.detach();
      this.room = room; this.mic = false; this.warned = new Set();
      this.spk = store.get('hp_vspk', true) && !room.opts.quick;   // ghép nhanh với người lạ: tắt sẵn cả loa
      this.loadIce(); this.ui(); this.loop(); RoomChat.auto();
    },
    detach() {
      for (const id of [...this.peers.keys()]) this.close(id);
      if (this.track) { this.track.stop(); this.track = null; this.stream = null; }
      this.room = null; this.mic = false; clearInterval(this.loopT); this.loopT = null; this.levels.clear();
      $('#vdock').hidden = true; document.body.classList.remove('has-vdock'); RoomChat.close(true);
    },
    members() { const r = this.room; return r ? r.members.filter(m => m.id === this.me() ? this.joined() : m.vo && (m.vo.mic || m.vo.spk)) : []; },
    announce() { const r = this.room; if (r && r.ch) r.ch.track(r.meta()); },
    audioCtx() { try { if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === 'suspended') this.ctx.resume(); } catch { /* bỏ qua */ } return this.ctx; },
    async setMic(on) {
      if (!this.room) return;
      this.audioCtx();
      if (on && !this.track) {
        try {
          this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
          this.track = this.stream.getAudioTracks()[0];
          this.watch(this.me(), this.stream);
        } catch (e) {
          return toast('Chưa dùng được micro. Bấm biểu tượng 🔒 cạnh địa chỉ web để cho phép micro nhé.', 4500);
        }
      }
      this.mic = on;
      for (const p of this.peers.values()) this.applyTrack(p);
      this.announce(); this.sync(); this.ui();
      toast(on ? '🎙️ Đã bật micro' : 'Đã tắt micro', 1400);
    },
    setSpk(on) {
      this.audioCtx(); this.spk = on; store.set('hp_vspk', on);
      for (const p of this.peers.values()) this.applyOut(p);
      this.announce(); this.sync(); this.ui();
      toast(on ? '🔊 Đã bật âm thanh voice' : 'Đã tắt âm thanh voice', 1400);
    },
    isMuted(id) { return this.mutedIds.has(id) || Friends.isBlocked(id); },
    toggleMute(id) { if (this.mutedIds.has(id)) this.mutedIds.delete(id); else this.mutedIds.add(id); const p = this.peers.get(id); if (p) this.applyOut(p); this.ui(); },
    applyOut(p) {
      if (!p.audio) return;
      p.audio.muted = !this.spk || this.isMuted(p.id);
      if (!p.audio.muted) p.audio.play().catch(() => { if (!this.tapHint) { this.tapHint = true; toast('Chạm vào màn hình một cái để nghe voice nhé 🔊', 3500); } });
    },
    applyTrack(p) {
      if (!p.sender) return;
      const t = this.mic && this.track && !Friends.isBlocked(p.id) ? this.track : null;
      p.sender.replaceTrack(t).catch(() => {});
      try { const pr = p.sender.getParameters(); if (!pr.encodings || !pr.encodings.length) pr.encodings = [{}]; pr.encodings[0].maxBitrate = 24000; p.sender.setParameters(pr).catch(() => {}); } catch { /* bỏ qua */ }
    },
    // nối/ngắt với từng người theo trạng thái voice trong phòng
    sync() {
      const r = this.room; if (!r) return;
      const want = new Set();
      if (this.joined()) for (const m of r.members) if (m.id !== this.me() && m.vo && (m.vo.mic || m.vo.spk) && (this.mic || m.vo.mic)) want.add(m.id);
      for (const id of [...this.peers.keys()]) if (!want.has(id)) this.close(id);
      for (const id of want) if (!this.peers.has(id) && this.me() < id) this.create(id, true);
      this.ui();
    },
    create(id, initiator) {
      const pc = new RTCPeerConnection({ iceServers: this.ice() });
      const p = { id, pc, sender: null, audio: null, pend: [], initiator };
      this.peers.set(id, p);
      pc.onicecandidate = e => { if (e.candidate) this.signal(id, { k: 'ice', c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
      pc.ontrack = e => {
        const st = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]);
        if (!p.audio) { p.audio = document.createElement('audio'); p.audio.autoplay = true; p.audio.setAttribute('playsinline', ''); document.body.appendChild(p.audio); }
        p.audio.srcObject = st; this.applyOut(p); this.watch(id, st);
      };
      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') p.fails = 0;
        if (st === 'failed' && this.peers.get(id) === p) {
          const m = this.room && this.room.members.find(x => x.id === id);
          if (!this.warned.has(id)) {
            this.warned.add(id);
            toast(`Chưa nối voice được với ${m ? m.name : 'một người'}: mạng (thường là 4G) chặn kết nối trực tiếp. Đang thử lại…`, 5000);
          }
          if (p.initiator) { this.close(id); setTimeout(() => this.sync(), 2500); }
        }
        this.ui();
      };
      if (initiator) {
        const tr = pc.addTransceiver('audio', { direction: 'sendrecv' });
        p.sender = tr.sender; this.applyTrack(p);
        this.offer(p);
      }
      return p;
    },
    async offer(p) {
      try {
        const o = await p.pc.createOffer(); o.sdp = this.tune(o.sdp);
        await p.pc.setLocalDescription(o); this.signal(p.id, { k: 'offer', sdp: p.pc.localDescription.sdp });
      } catch { /* bỏ qua */ }
    },
    // Opus giọng nói: 24 kbps, mono, im lặng thì không gửi (DTX)
    tune(sdp) {
      const m = sdp.match(/a=rtpmap:(\d+) opus\/48000/i); if (!m) return sdp;
      return sdp.replace(new RegExp(`a=fmtp:${m[1]} ([^\\r\\n]*)`), (all, prm) => `a=fmtp:${m[1]} ${prm.replace(/;?(usedtx|stereo|maxaveragebitrate)=[^;]*/g, '')};usedtx=1;stereo=0;maxaveragebitrate=24000`);
    },
    signal(to, msg) { const r = this.room; if (r) r.send('rtc', { ...msg, from: this.me(), to }); },
    async onSignal(m) {
      if (!this.room || !m || m.to !== this.me() || !m.from) return;
      let p = this.peers.get(m.from);
      try {
        if (m.k === 'offer') {
          if (!this.joined()) return;
          if (p && p.pc.remoteDescription) { this.close(m.from); p = null; }
          if (!p) p = this.create(m.from, false);
          await p.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
          const tr = p.pc.getTransceivers()[0];
          if (tr) { tr.direction = 'sendrecv'; p.sender = tr.sender; this.applyTrack(p); }
          const a = await p.pc.createAnswer(); a.sdp = this.tune(a.sdp);
          await p.pc.setLocalDescription(a); this.signal(m.from, { k: 'answer', sdp: p.pc.localDescription.sdp });
          this.flush(p);
        } else if (m.k === 'answer' && p && p.pc.signalingState === 'have-local-offer') {
          await p.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); this.flush(p);
        } else if (m.k === 'ice' && p) {
          if (p.pc.remoteDescription) await p.pc.addIceCandidate(m.c).catch(() => {}); else p.pend.push(m.c);
        }
      } catch { /* bỏ qua tín hiệu hỏng */ }
    },
    flush(p) { const q = p.pend; p.pend = []; q.forEach(c => p.pc.addIceCandidate(c).catch(() => {})); },
    close(id) {
      const p = this.peers.get(id); if (!p) return;
      this.peers.delete(id);
      try { p.pc.close(); } catch { /* bỏ qua */ }
      if (p.audio) { p.audio.srcObject = null; p.audio.remove(); }
      const lv = this.levels.get(id); if (lv && lv.src) try { lv.src.disconnect(); } catch { /* bỏ qua */ }
      this.levels.delete(id);
    },
    // đo âm lượng để biết ai đang nói
    watch(id, stream) {
      const ctx = this.audioCtx(); if (!ctx) return;
      try {
        const old = this.levels.get(id); if (old && old.src) old.src.disconnect();
        const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser(); an.fftSize = 256; src.connect(an);
        this.levels.set(id, { src, an, buf: new Uint8Array(an.fftSize), until: 0 });
      } catch { /* bỏ qua */ }
    },
    loop() {
      clearInterval(this.loopT);
      this.loopT = setInterval(() => {
        if (!this.room) return;
        const now = Date.now(); let changed = false;
        for (const [id, lv] of this.levels) {
          if (id === this.me() && !this.mic) { if (lv.on) { lv.on = false; changed = true; } continue; }
          lv.an.getByteTimeDomainData(lv.buf); let s = 0; for (const v of lv.buf) s += (v - 128) * (v - 128);
          if (Math.sqrt(s / lv.buf.length) > 6) lv.until = now + 350;
          const on = lv.until > now; if (on !== lv.on) { lv.on = on; changed = true; }
        }
        if (changed) $$('#vdPeers [data-vid]').forEach(el => { const lv = this.levels.get(el.dataset.vid); el.classList.toggle('talk', !!(lv && lv.on)); });
      }, 120);
    },
    ui() {
      const dock = $('#vdock'), r = this.room;
      if (!r) { dock.hidden = true; document.body.classList.remove('has-vdock'); RoomChat.close(true); return; }
      dock.hidden = false; document.body.classList.add('has-vdock');
      $('#btnVMic').hidden = $('#btnVSpk').hidden = !this.supported();
      $('#btnVMic').classList.toggle('on', this.mic); $('#btnVMic').setAttribute('aria-pressed', this.mic);
      $('#btnVSpk').classList.toggle('on', this.spk); $('#btnVSpk').setAttribute('aria-pressed', this.spk);
      $('#btnVMic').title = this.mic ? 'Đang bật micro · bấm để tắt' : 'Bật micro để nói';
      $('#btnVSpk').title = this.spk ? 'Đang nghe voice · bấm để tắt' : 'Bật để nghe mọi người';
      const list = this.members();
      $('#vdPeers').innerHTML = list.map(m => {
        const me = m.id === this.me(), vo = me ? this.flags() : m.vo, p = this.peers.get(m.id);
        const bad = !me && p && /failed|disconnected/.test(p.pc.connectionState), wait = !me && (!p || /new|connecting/.test(p.pc.connectionState)) && (this.mic || (vo && vo.mic));
        return `<button class="vd-peer ${me ? 'me' : ''} ${this.isMuted(m.id) ? 'muted' : ''} ${bad ? 'bad' : ''} ${wait ? 'wait' : ''}" data-vid="${esc(m.id)}" title="${esc(m.name)}${me ? ' (bạn)' : ''}${vo && !vo.mic ? ' · tắt mic' : ''}${this.isMuted(m.id) ? ' · đã tắt tiếng' : ''}">${avH(m, 'sm')}${vo && !vo.mic ? '<i class="vd-nomic">🔇</i>' : ''}</button>`;
      }).join('');
      $$('#vdPeers [data-vid]').forEach(b => b.onclick = () => { const id = b.dataset.vid; if (id === this.me()) return; const m = r.members.find(x => x.id === id); if (m) PlayerCard.open(m); });
    },
  };

  const Room = {
    current: null,
    newCode() { return String(Math.floor(10000 + Math.random() * 90000)); },
    async join(code, opts = {}) {
      if (!ONLINE) return toast('Cần cấu hình Supabase để chơi online (xem README).', 4000);
      code = String(code).replace(/\D/g, '').slice(0, 5);
      if (code.length !== 5) return toast('Mã phòng gồm 5 chữ số');
      if (opts.create) while (Net.rooms.some(r => r.code === code)) code = this.newCode();   // tránh trùng mã phòng đang có
      if (this.current) this.current.leave(true);
      Solo.stop();
      setBusy('room');
      this.current = new OnlineRoom(code, opts);
      document.body.classList.add('can-throw');
      await this.current.connect();
    },
  };

  class OnlineRoom {
    constructor(code, opts) {
      this.code = code; this.opts = opts;
      this.me = { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), frame: Auth.user.frame || '' };
      this.joinedAt = Date.now(); this.members = []; this.state = null; this.isHost = false;
      this.dict = null; this.tick = 0; this.recorded = null; this.closed = false; this.view = 'room';
      this.isPublic = !opts.quick;
      // phòng tự tạo hoặc ghép nhanh: hợp lệ ngay; nhập mã: phải kiểm tra phòng có tồn tại không
      this.verified = !!(opts.create || opts.quick);
    }

    async connect() {
      this.ch = Auth.sb.channel('hp-room-' + this.code, { config: { broadcast: { self: false }, presence: { key: this.me.id } } });
      this.ch
        .on('presence', { event: 'sync' }, () => this.onPresence())
        .on('broadcast', { event: 'state' }, ({ payload }) => this.onState(payload))
        .on('broadcast', { event: 'submit' }, ({ payload }) => this.isHost && this.hostSubmit(payload.from, payload.word))
        .on('broadcast', { event: 'xqmove' }, ({ payload }) => this.isHost && this.hostXqMove(payload.from, payload.f, payload.t))
        .on('broadcast', { event: 'xqdraw' }, ({ payload }) => this.isHost && this.hostXqDraw(payload.from, payload.act))
        .on('broadcast', { event: 'rtc' }, ({ payload }) => Voice.onSignal(payload))
        .on('broadcast', { event: 'g2act' }, ({ payload }) => this.isHost && this.hostG2Act(payload.from, payload.a))
        .on('broadcast', { event: 'caact' }, ({ payload }) => this.isHost && this.hostCaAct(payload.from, payload.a))
        .on('broadcast', { event: 'gwact' }, ({ payload }) => this.isHost && this.hostGwAct(payload.from, payload.a))
        .on('broadcast', { event: 'gwsec' }, ({ payload }) => { if (payload.to === this.me.id) { this.gwMine = { gid: payload.gid, cid: payload.cid }; if (this.view === 'gw' && this.state) this.renderGw(this.state, this._gwClock ? this._gwClock.ms - (Date.now() - this._gwClock.at) : 0); } })
        .on('broadcast', { event: 'tpact' }, ({ payload }) => this.isHost && this.hostTpAct(payload.from, payload.a))
        .on('broadcast', { event: 'ldroll' }, ({ payload }) => this.isHost && this.hostLdRoll(payload.from))
        .on('broadcast', { event: 'ldmove' }, ({ payload }) => this.isHost && this.hostLdMove(payload.from, payload.h, payload.die))
        .on('broadcast', { event: 'qanswer' }, ({ payload }) => this.isHost && this.hostQuizAnswer(payload.from, payload.i))
        .on('broadcast', { event: 'quit' }, ({ payload }) => this.isHost && this.hostEliminate(payload.from, 'quit'))
        .on('broadcast', { event: 'back' }, () => { if (this.isHost && this.state && this.state.status === 'ended') this.hostBackToRoom(); })
        .on('broadcast', { event: 'reject' }, ({ payload }) => { if (payload.to === this.me.id) { Sfx.bad(); Play.msg(Fun.err(payload.reason), 'err'); } })
        .on('broadcast', { event: 'hello' }, () => this.isHost && this.broadcast())
        .on('broadcast', { event: 'chat' }, ({ payload }) => { if (payload.id && Friends.isBlocked(payload.id)) return; this.addChat(payload.name, payload.text); ChatBub.show(payload.id, payload.name, esc(payload.text)); RoomChat.ping(); })
        .on('broadcast', { event: 'fx' }, ({ payload }) => this.onFx(payload))
        .on('broadcast', { event: 'settings' }, ({ payload }) => this.isHost && this.hostSettings(payload));

      $('#roomCode').textContent = this.code;
      $('#popChatLog').innerHTML = ''; $('#roomChatLog').innerHTML = ''; $('#matchChatLog').innerHTML = ''; $('#quizChatLog').innerHTML = ''; $('#ldChatLog').innerHTML = ''; $('#tpChatLog').innerHTML = ''; $('#gwChatLog').innerHTML = ''; $('#caChatLog').innerHTML = ''; $('#g2ChatLog').innerHTML = '';
      if (this.verified) { history.replaceState(null, '', '#/phong/' + this.code); showView('room'); this.renderRoom(); }
      else toast(`Đang tìm phòng ${this.code}...`, 4000);
      const found = new Promise(res => { this._found = res; });
      await new Promise(resolve => {
        this.ch.subscribe(async st => {
          if (st === 'SUBSCRIBED') { await this.ch.track(this.meta()); this.send('hello', {}); resolve(); }
          else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { toast('Mất kết nối, đang thử lại...'); resolve(); }
        });
      });
      if (!this.verified) {
        // chờ tối đa 4 giây xem trong phòng có ai (đã ở sẵn) không
        const ok = await Promise.race([found, new Promise(r => setTimeout(() => r(false), 4000))]);
        if (!ok || this.closed) {
          if (!this.closed) {
            this.leave(true); setBusy(null); setMode(App.mode);
            toast(Fun.on() ? `Phòng ${this.code} không có thật nha ${Math.random() < .5 ? 'ní' : 'fen'} 👻 Kiểm tra lại mã nhé!` : `Không tìm thấy phòng ${this.code}. Kiểm tra lại mã nhé!`, 5000);
          }
          return;
        }
      }
      this.addChat(null, this.opts.quick ? 'Đã ghép trận! Ván sẽ bắt đầu ngay khi mọi người vào.' : `Bạn đã vào phòng ${this.code}`);
      Voice.attach(this); this.ch.track(this.meta()); Net.retrack();
      if (this.opts.quick) {
        clearTimeout(this.autoT);
        this.autoT = setTimeout(() => this.autoStartCheck(true), 6000);
      }
    }
    send(event, payload) { this.ch && this.ch.send({ type: 'broadcast', event, payload }); }
    meta() { return { ...this.me, joinedAt: this.joinedAt, v: this.verified, vo: Voice.room === this ? Voice.flags() : null }; }
    // phòng đã được xác nhận là có thật: hiện phòng chờ và báo cho người khác biết mình hợp lệ
    markVerified() {
      if (this.verified) return;
      this.verified = true;
      history.replaceState(null, '', '#/phong/' + this.code);
      if (this.view === 'room') { showView('room'); this.renderRoom(); }
      this.ch.track(this.meta());
      toast(`Đã vào phòng ${this.code} 🎉`, 1800);
      if (this._found) this._found(true);
    }

    leave(silent) {
      if (this.closed) return; this.closed = true;
      clearInterval(this.tick); clearTimeout(this.autoT); clearTimeout(this.backT); clearInterval(this.cdT);
      if (this.isHost) Net.announce(null);
      if (Voice.room === this) Voice.detach();
      try { this.ch.untrack(); Auth.sb.removeChannel(this.ch); } catch { /* bỏ qua */ }
      Play.stopTimer(); Play.onTimeout = null; QuizUI.stop();
      Room.current = null; document.body.classList.remove('can-throw'); setTimeout(() => Net.retrack(), 0);
      history.replaceState(null, '', location.pathname + location.search);
      if (!silent) { setBusy(null); setMode(this.opts.quick ? 'quick' : 'friends'); }
    }

    onPresence() {
      const raw = this.ch.presenceState(), list = [];
      for (const k in raw) { const m = raw[k][0]; if (m) list.push(m); }
      list.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
      // chưa xác nhận: phòng chỉ có thật khi có người hợp lệ (người tạo phòng / người đã ở trong phòng)
      if (!this.verified) {
        if (list.some(m => m.id !== this.me.id && m.v)) this.markVerified(); else return;
      }
      // chỉ tính người đã hợp lệ (người đang dò mã sai không được làm chủ phòng)
      for (let i = list.length - 1; i >= 0; i--) if (!list[i].v && list[i].id !== this.me.id) list.splice(i, 1);
      const before = new Set(this.members.map(m => m.id)), now = new Set(list.map(m => m.id));
      list.forEach(m => { if (this.members.length && !before.has(m.id) && m.id !== this.me.id) this.addChat(null, `${m.name} đã vào phòng`); });
      this.members.forEach(m => { if (!now.has(m.id)) this.addChat(null, `${m.name} đã rời phòng`); });
      this.members = list;
      if (Voice.room === this) setTimeout(() => Voice.sync(), 0);
      const cap = capOf(this.state ? this.state.kind : App.kind);
      if (list.findIndex(m => m.id === this.me.id) >= cap) { toast(`Phòng đã đủ ${cap} người`); this.leave(); return; }
      const was = this.isHost;
      this.isHost = list.length > 0 && list[0].id === this.me.id;
      if (was && !this.isHost) Net.announce(null);
      if (this.isHost) this.hostSync(!was);
      if (this.view === 'room') this.renderRoom();
    }

    async hostSync(becameHost) {
      let s = this.state || this.newWaiting();
      const ids = new Set(this.members.map(m => m.id));
      if (s.status === 'playing' && s.kind === 'xq') {
        if (becameHost) this.xqTakeover();
        const gone = s.players.find(p => !ids.has(p.id));
        if (gone) { this.xqEnd(s.players.find(p => p.id !== gone.id), `${gone.name} đã rời trận`); return; }
        if (becameHost) return this.setState({ ...this.state, deadline: Date.now() + s.turnMs });
      } else if (s.status === 'playing' && s.kind === 'g2048') {
        if (becameHost) this.startTick();
        let ch = false; for (const p of s.players) if (!ids.has(p.id) && s.scores[p.id] && !s.scores[p.id].over) { s.scores[p.id] = { ...s.scores[p.id], over: true }; ch = true; }
        if (s.players.filter(p => ids.has(p.id)).length < 2) { this.g2End('Chỉ còn 1 người trong trận'); return; }
        if (ch) this._g2dirty = true;
      } else if (s.status === 'playing' && s.kind === 'caro') {
        const gone = s.players.find(p => !ids.has(p.id));
        if (gone) { this.caEnd((s.players.find(p => p.id !== gone.id) || {}).id, `${gone.name} đã rời trận`); return; }
        if (becameHost) this.startTick();
      } else if (s.status === 'playing' && s.kind === 'gw') {
        const gone = s.players.find(p => !ids.has(p.id));
        if (gone) { this.gwEnd((s.players.find(p => p.id !== gone.id) || {}).id, `${gone.name} đã rời trận`); return; }
        if (becameHost && !this.gwSec) { this.gwEnd(null, 'Mất kết nối với chủ phòng'); return; }
      } else if (s.status === 'playing' && s.kind === 'tp') {
        if (becameHost) this.startTick();
        const g = JSON.parse(JSON.stringify(s.g)); let changed = false;
        g.seats.forEach((seat, i) => { if (!seat.out && !ids.has(seat.id)) { TP.bankrupt(g, i, null); g.log.unshift({ msg: `${seat.name} rời phòng`, kind: 'out' }); changed = true; } });
        if (changed && g.winner == null && g.seats[g.turn].out) TP.nextTurn(g);
        if (changed || becameHost) { g.seq++; this.tpSet(g); return; }
      } else if (s.status === 'playing' && s.kind === 'ludo') {
        if (becameHost) this.startTick();
        const g = JSON.parse(JSON.stringify(s.g));
        let changed = false;
        g.seats.forEach((seat, i) => { if (!seat.left && !ids.has(seat.id)) { LUDO.leave(g, i); changed = true; } });
        if (changed || becameHost) { this.ldSet(g, becameHost); return; }
      } else if (s.status === 'playing' && s.kind === 'quiz') {
        if (becameHost) { await this.quizTakeover(); return; }
        else if (s.phase === 'q') { this.setState(s); return this.quizMaybeReveal(); }
      } else if (s.status === 'playing') {
        if (becameHost) { s = { ...s, deadline: Date.now() + s.turnMs }; await this.ensureDict(s.lang); this.startTick(); }
        for (const p of s.players) if (p.alive && !ids.has(p.id)) s = E.eliminate(s, p.id, Date.now(), 'left');
      } else if (s.status === 'waiting') {
        s = { ...s, players: this.members.slice(0, MAXP).map(m => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '', isBot: false, alive: true, score: 0 })) };
      }
      this.setState(s);
      this.autoStartCheck(false);
    }
    newWaiting() {
      if (App.kind === 'xq') return { id: 'w', game: App.game.id, kind: 'xq', variant: store.get('hp_xq_v', 'tuong'), turnMs: (CFG.xqMoveSeconds || 60) * 1000, status: 'waiting', players: [], deadline: 0 };
      if (App.kind === 'g2048') return { id: 'w', game: App.game.id, kind: 'g2048', turnMs: (CFG.g2048Seconds || 180) * 1000, status: 'waiting', players: [], deadline: 0 };
      if (App.kind === 'caro') return { id: 'w', game: App.game.id, kind: 'caro', turnMs: (CFG.caroSeconds || 30) * 1000, status: 'waiting', players: [], deadline: 0 };
      if (App.kind === 'gw') return { id: 'w', game: App.game.id, kind: 'gw', n: store.get('hp_gw_rn', 24), turnMs: (CFG.gwSeconds || 45) * 1000, status: 'waiting', players: [], deadline: 0 };
      if (App.kind === 'tp') return { id: 'w', game: App.game.id, kind: 'tp', turnMs: (CFG.tpSeconds || 30) * 1000, status: 'waiting', players: [], deadline: 0 };
      if (App.kind === 'ludo') return { id: 'w', game: App.game.id, kind: 'ludo', goal: store.get('hp_ld_g', 2), nd: store.get('hp_ld_d', 1), turnMs: (CFG.ludoSeconds || 20) * 1000, status: 'waiting', players: [], deadline: 0 };
      if (App.kind === 'quiz') return { id: 'w', game: App.game.id, kind: 'quiz', cat: store.get('hp_qcat', 'mix'), turnMs: (CFG.quizSeconds || 10) * 1000, status: 'waiting', players: [], deadline: 0 };
      return { ...E.createGame({ lang: App.lang, turnSeconds: CFG.defaultTurnSeconds || 20, players: [] }), game: App.game.id, kind: 'chain' };
    }
    autoStartCheck(timeoutHit) {
      if (!this.opts.quick || !this.isHost || !this.state || this.state.status !== 'waiting' || this.startedOnce) return;
      const present = this.members.map(m => m.id);
      const all = this.opts.expected.every(id => present.includes(id));
      if ((all && present.length >= 2) || (timeoutHit && present.length >= 2)) { this.startedOnce = true; this.hostStart(); }
      else if (timeoutHit && present.length < 2) { toast('Đối thủ đã rời, đang tìm trận khác...'); this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); }
    }
    announce() {
      if (!this.isHost) return;
      const s = this.state;
      if (this.isPublic && s && s.status === 'waiting' && this.members.length < capOf(s.kind)) {
        Net.announce({ code: this.code, game: s.game, max: capOf(s.kind), unit: s.kind === 'quiz' ? 's/câu' : s.kind === 'xq' ? 's/nước' : 's/lượt',
          cat: s.kind === 'g2048' ? `Đua 2048 · ${Math.round(s.turnMs / 60000)} phút` : s.kind === 'caro' ? 'Caro 15×15' : s.kind === 'gw' ? `${s.n || 24} thẻ` : s.kind === 'tp' ? 'Cờ tỷ phú' : s.kind === 'quiz' ? Quiz.catName(s.cat) : s.kind === 'xq' ? (s.variant === 'up' ? 'Cờ úp' : 'Cờ tướng') : s.kind === 'ludo' ? (s.goal === 2 ? 'Nhanh · 2 ngựa' : '4 ngựa') + ((s.nd || 1) === 2 ? ' · 2 xúc xắc' : '') : null, count: this.members.length, turn: s.turnMs / 1000, hostName: this.me.name, avatar: this.me.avatar });
      } else Net.announce(null);
    }

    // chủ phòng đổi game khi đang ở phòng chờ: cả phòng chuyển theo, không ai phải rời phòng
    changeGame(id) {
      const g = GAMES.find(x => x.id === id && x.ready);
      if (!g || id === App.game.id) return;
      if (this.opts.quick) return toast('Trận ghép nhanh không đổi game được');
      if (!this.isHost) return toast('Chỉ chủ phòng được đổi game');
      if (!this.state || this.state.status !== 'waiting') return toast('Đang chơi, hết ván rồi đổi game nhé');
      const cap = capOf(g.kind);
      if (this.members.length > cap) return toast(`${g.name} chơi tối đa ${cap} người, phòng đang có ${this.members.length} người`);
      setGame(id, true);
      const s = { ...this.newWaiting(), players: this.members.slice(0, MAXP).map(m => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '', isBot: false, alive: true, score: 0 })) };
      if (s.kind === 'chain') this.ensureDict(s.lang).catch(() => {});
      this.addChat(null, `Đã đổi sang ${g.name}`);
      Sfx.ok(); this.setState(s);
    }
    hostSettings(p) {
      if (!this.state || this.state.status === 'playing') return;
      const s = { ...this.state };
      if (p.turnSeconds) s.turnMs = Math.min(60, Math.max(5, +p.turnSeconds)) * 1000;
      if (p.cat && Quiz.CATS.some(c => c.id === p.cat)) s.cat = p.cat;
      if (p.variant === 'tuong' || p.variant === 'up') s.variant = p.variant;
      if (p.goal === 2 || p.goal === 4) s.goal = p.goal;
      if (p.nd === 1 || p.nd === 2) s.nd = p.nd;
      if ([20, 24, 30].includes(p.gwn)) s.n = p.gwn;
      if (p.turnSeconds) s.turnMs = Math.min(300, Math.max(5, +p.turnSeconds)) * 1000;
      if (typeof p.isPublic === 'boolean') this.isPublic = p.isPublic;
      this.setState(s);
    }
    async hostStart() {
      if (this.members.length < 2) return toast('Cần ít nhất 2 người');
      $('#btnStartRoom').disabled = true;
      const base = this.state;
      if (base.kind === 'quiz') return this.quizStart();
      if (base.kind === 'xq') return this.xqStart();
      if (base.kind === 'ludo') return this.ldStart();
      if (base.kind === 'tp') return this.tpStart();
      if (base.kind === 'gw') return this.gwStart();
      if (base.kind === 'caro') return this.caStart();
      if (base.kind === 'g2048') return this.g2Start();
      try { await this.ensureDict(base.lang); } catch { $('#btnStartRoom').disabled = false; return toast('Không tải được từ điển'); }
      const players = this.members.slice(0, MAXP).map(m => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '' }));
      let s = { ...E.createGame({ lang: base.lang, turnSeconds: base.turnMs / 1000, players }), game: base.game, kind: 'chain' };
      s.players.forEach((p, i) => { p.avatar = players[i].avatar; p.frame = players[i].frame; });
      s = E.startGame(s, this.dict, Date.now());
      this.setState(s); this.startTick();
    }
    hostBackToRoom() {
      const b = this.state;
      this.setState(b.kind === 'xq' ? { id: 'w', game: b.game, kind: 'xq', variant: b.variant, turnMs: b.turnMs, status: 'waiting', players: [], deadline: 0 }
        : b.kind === 'tp' ? { id: 'w', game: b.game, kind: 'tp', turnMs: b.turnMs, status: 'waiting', players: [], deadline: 0 }
        : b.kind === 'g2048' ? { id: 'w', game: b.game, kind: 'g2048', turnMs: b.turnMs, status: 'waiting', players: [], deadline: 0 }
        : b.kind === 'caro' ? { id: 'w', game: b.game, kind: 'caro', turnMs: b.turnMs, status: 'waiting', players: [], deadline: 0 }
        : b.kind === 'gw' ? { id: 'w', game: b.game, kind: 'gw', n: b.n || 24, turnMs: b.turnMs, status: 'waiting', players: [], deadline: 0 }
        : b.kind === 'ludo' ? { id: 'w', game: b.game, kind: 'ludo', goal: b.goal, nd: b.nd || 1, turnMs: b.turnMs, status: 'waiting', players: [], deadline: 0 }
        : b.kind === 'quiz' ? { id: 'w', game: b.game, kind: 'quiz', cat: b.cat, turnMs: b.turnMs, status: 'waiting', players: [], deadline: 0 }
        : { ...b, status: 'waiting', chain: [], used: [], currentWord: null, winner: null, log: [], backAt: 0 });
      this.hostSync(false);
    }
    startTick() {
      clearInterval(this.tick);
      this.tick = setInterval(() => {
        if (!this.isHost || !this.state) return;
        if (this.state.kind === 'quiz') return this.quizTick();
        if (this.state.kind === 'xq') return this.xqTick();
        if (this.state.kind === 'ludo') return this.ldTick();
        if (this.state.kind === 'tp') return this.tpTick();
        if (this.state.kind === 'gw') return this.gwTick();
        if (this.state.kind === 'caro') return this.caTick();
        if (this.state.kind === 'g2048') return this.g2Tick();
        const n = E.tick(this.state, Date.now()); if (n) this.setState(n);
      }, 200);
    }
    async hostSubmit(from, word) {
      if (!this.state || this.state.status !== 'playing') return;
      await this.ensureDict(this.state.lang);
      const r = E.validateMove(this.state, this.dict, from, word);
      if (!r.ok) {
        if (from === this.me.id) { Sfx.bad(); Play.msg(Fun.err(r.reason), 'err'); } else this.send('reject', { to: from, reason: r.reason });
        return;
      }
      this.setState(E.applyMove(this.state, from, r.word, Date.now()));
    }
    hostEliminate(id, why) {
      if (!this.state || this.state.status !== 'playing') return;
      if (this.state.kind === 'tp') {
        const g = JSON.parse(JSON.stringify(this.state.g)), i = g.seats.findIndex(x => x.id === id);
        if (i >= 0 && !g.seats[i].out) { TP.bankrupt(g, i, null); if (g.winner == null && g.seats[g.turn].out) TP.nextTurn(g); g.seq++; this.tpSet(g); }
        return;
      }
      if (this.state.kind === 'ludo') {
        const g = JSON.parse(JSON.stringify(this.state.g)), i = g.seats.findIndex(x => x.id === id);
        if (i >= 0) { LUDO.leave(g, i); this.ldSet(g, true); }
        return;
      }
      if (this.state.kind === 'g2048') { if (this.state.scores[id]) { this.state.scores[id] = { ...this.state.scores[id], over: true }; this._g2dirty = true; if (this.state.players.filter(p => !this.state.scores[p.id].over).length === 0) this.g2End('Cả phòng đều dừng'); } return; }
      if (this.state.kind === 'caro') { const loser = this.state.players.find(p => p.id === id); if (loser) this.caEnd((this.state.players.find(p => p.id !== id) || {}).id, `${loser.name} bỏ cuộc`); return; }
      if (this.state.kind === 'gw') { const loser = this.state.players.find(p => p.id === id); if (loser) this.gwEnd((this.state.players.find(p => p.id !== id) || {}).id, `${loser.name} bỏ cuộc`); return; }
      if (this.state.kind === 'xq') { const loser = this.state.players.find(p => p.id === id); if (loser) this.xqEnd(this.state.players.find(p => p.id !== id), `${loser.name} đầu hàng`); return; }
      this.setState(E.eliminate(this.state, id, Date.now(), why));
    }

    /* ----- 2048 online: đua điểm, cùng chuỗi ô mới (cùng seed), hết giờ ai nhiều điểm nhất thắng ----- */
    g2Start() {
      const b = this.state, ps = this.members.slice(0, capOf('g2048'));
      const players = ps.map(m => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '' }));
      const scores = {}; players.forEach(p => scores[p.id] = { s: 0, m: 2, over: false });
      this.setState({ id: Math.random().toString(36).slice(2, 10), game: b.game, kind: 'g2048', turnMs: b.turnMs, status: 'playing', players, n: 4, seed: (Math.random() * 2 ** 31) | 0, scores, deadline: Date.now() + b.turnMs, winner: null, reason: '' });
      this.startTick();
    }
    hostG2Act(from, a) {
      const s = this.state; if (!s || s.kind !== 'g2048' || s.status !== 'playing' || !a || !s.scores[from]) return;
      const cur = s.scores[from];
      s.scores[from] = { s: Math.max(0, a.s | 0), m: Math.max(2, a.m | 0), over: !!a.over || cur.over };
      this._g2dirty = true;
      if (Object.values(s.scores).every(x => x.over)) this.g2End('Cả phòng đều hết đường đi');
    }
    g2Tick() {
      const s = this.state; if (s.status !== 'playing') return;
      if (Date.now() >= s.deadline) return this.g2End('Hết giờ');
      if (this._g2dirty && Date.now() - (this._g2last || 0) > 600) { this._g2dirty = false; this._g2last = Date.now(); this.setState({ ...s, scores: { ...s.scores } }); }
    }
    g2End(reason) {
      const s = this.state, rank = s.players.slice().sort((a, b) => (s.scores[b.id] || {}).s - (s.scores[a.id] || {}).s);
      const top = rank[0], tie = rank[1] && (s.scores[rank[1].id] || {}).s === (s.scores[top.id] || {}).s;
      this.setState({ ...s, scores: { ...s.scores }, status: 'ended', winner: tie ? null : top.id, draw: tie, reason, deadline: 0 });
    }
    g2Move(dir) {
      const L = this.g2; if (!L || !this.state || this.state.status !== 'playing' || L.g.over) return;
      const r = G2048.move(L.g, dir); if (!r.moved) return;
      if (r.gained) Sfx.tick && Sfx.tick();
      G2View.render(L.g); $('#g2Score').textContent = L.g.score; $('#g2Best').textContent = L.g.max;
      if (L.g.over) { G2Solo.msg('Hết đường đi rồi, chờ cả phòng xong nhé', 'err'); Sfx.lose(); }
      this.g2Report();
    }
    g2Report(now) {
      const L = this.g2; if (!L) return;
      const send = () => { L.sentAt = Date.now(); const a = { s: L.g.score, m: L.g.max, over: L.g.over }; if (this.isHost) this.hostG2Act(this.me.id, a); else this.send('g2act', { from: this.me.id, a }); };
      clearTimeout(L.t);
      if (now || L.g.over || Date.now() - (L.sentAt || 0) > 700) send(); else L.t = setTimeout(send, 700);
    }
    renderG2(prev, remaining) {
      const s = this.state, me = s.players.find(p => p.id === this.me.id);
      if (!this.g2 || this.g2.id !== s.id) {
        this.g2 = { id: s.id, g: G2048.newGame(s.n || 4, s.seed) };
        G2View.reset(this.g2.g.n); G2View.render(this.g2.g); $('#g2Score').textContent = 0; $('#g2Best').textContent = this.g2.g.max;
        G2Solo.msg(me ? 'Đua 2048! Cùng bàn, cùng ô mới, nhiều điểm nhất khi hết giờ thì thắng' : 'Bạn đang xem trận đấu', 'info');
      }
      this._g2Clock = { at: Date.now(), ms: remaining, playing: s.status === 'playing' };
      $('#g2Clock').textContent = fmtT(Math.max(0, Math.ceil(remaining / 1000)));
      const rank = s.players.slice().sort((a, b) => (s.scores[b.id] || {}).s - (s.scores[a.id] || {}).s);
      $('#g2Rivals').innerHTML = '<b class="g2-rv-title">Bảng điểm</b>' + rank.map((p, k) => {
        const sc = s.scores[p.id] || { s: 0, m: 2 }, mine = p.id === this.me.id;
        return `<div class="g2-rv ${mine ? 'me' : ''} ${sc.over ? 'over' : ''}"><span class="g2-rk">${k + 1}</span>${avH(p, 'sm')}<div><b>${esc(p.name)}${mine ? ' (bạn)' : ''}</b><small>ô lớn nhất ${sc.m}${sc.over ? ' · hết đường' : ''}</small></div><em>${mine && this.g2 ? Math.max(sc.s, this.g2.g.score) : sc.s}</em></div>`;
      }).join('');
      if (s.status === 'ended' && this.recorded !== s.id) this.finishG2();
    }
    finishG2() {
      const s = this.state; this.recorded = s.id;
      const me = s.players.find(p => p.id === this.me.id), won = s.winner === this.me.id, w = s.players.find(p => p.id === s.winner);
      if (me) Stats.record({ won, words: 0, lang: 'g2048', chain: 0, online: true });
      won ? Sfx.win() : s.draw ? Sfx.ok() : Sfx.lose();
      const rank = s.players.slice().sort((a, b) => (s.scores[b.id] || {}).s - (s.scores[a.id] || {}).s);
      const quick = this.opts.quick;
      showResult({ art: won ? '🏆' : s.draw ? '🤝' : '🙈', title: won ? Fun.pick('win', 'Bạn thắng!') : w ? `${w.name} thắng!` : 'Hòa điểm',
        text: `${s.reason}. ` + rank.map((p, k) => `${k + 1}. ${p.name}: ${(s.scores[p.id] || {}).s || 0}`).join(' · '),
        again: quick ? () => { this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); } : () => this.playAgain(),
        againLabel: quick ? 'Tìm trận mới' : this.againLabel(), closeLabel: quick ? 'Về sảnh' : 'Xem lại bàn', onClose: quick ? () => this.leave() : null });
      if (!quick) this.backCountdown();
    }

    /* ----- Caro online: 2 người, hết giờ là thua ----- */
    caStart() {
      const b = this.state, ps = this.members.slice(0, 2);
      if (ps.length < 2) { $('#btnStartRoom').disabled = false; return toast('Cần đủ 2 người'); }
      const order = Math.random() < .5 ? ps : [ps[1], ps[0]];
      const players = order.map((m, k) => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '', sym: k + 1 }));
      const g = CARO.newGame();
      this.setState({ id: Math.random().toString(36).slice(2, 10), game: b.game, kind: 'caro', turnMs: b.turnMs, status: 'playing', players, g, deadline: Date.now() + b.turnMs, winner: null, reason: '' });
      this.startTick();
    }
    hostCaAct(from, a) {
      const s = this.state; if (!s || s.kind !== 'caro' || s.status !== 'playing' || !a) return;
      const pl = s.players.find(p => p.id === from); if (!pl) return;
      if (a.t === 'move') {
        if (s.g.turn !== pl.sym) return;
        const g = JSON.parse(JSON.stringify(s.g));
        if (!CARO.play(g, a.i | 0)) return;
        if (g.winner || g.draw) return this.caEnd(g.winner ? s.players.find(p => p.sym === g.winner).id : null, g.winner ? `${pl.name} nối được 5 quân` : 'Kín bàn, hòa', g);
        this.setState({ ...s, g, deadline: Date.now() + s.turnMs });
      }
    }
    caEnd(winnerId, reason, g) { const s = this.state; this.setState({ ...s, g: g || s.g, status: 'ended', winner: winnerId || null, draw: !winnerId, reason, deadline: 0 }); }
    caTick() {
      const s = this.state; if (s.status !== 'playing' || Date.now() < s.deadline) return;
      const late = s.players.find(p => p.sym === s.g.turn), other = s.players.find(p => p.sym !== s.g.turn);
      this.caEnd(other.id, `${late.name} hết giờ`);
    }
    caAct(a) { if (this.isHost) this.hostCaAct(this.me.id, a); else this.send('caact', { from: this.me.id, a }); }
    renderCa(prev, remaining) {
      const s = this.state, me = s.players.find(p => p.id === this.me.id), g = s.g;
      const playing = s.status === 'playing', myTurn = playing && me && g.turn === me.sym;
      const secs = Math.max(0, Math.ceil(remaining / 1000));
      this._caClock = { at: Date.now(), ms: remaining, playing };
      const p1 = s.players.find(p => p.sym === 1), p2 = s.players.find(p => p.sym === 2);
      const tag = p => p && p.id === this.me.id ? { ...p, name: p.name + ' (bạn)' } : p;
      CaView.render({ g, mySym: me ? me.sym : 0, canMove: myTurn, onMove: i => this.caAct({ t: 'move', i }), p1: tag(p1), p2: tag(p2),
        turnText: !playing ? '🏁 Hết ván' : `<b>${myTurn ? 'Lượt của bạn' : 'Lượt đối thủ'}</b><span class="clock" data-caclock>${secs}s</span>` });
      if (prev && prev.kind === 'caro' && prev.g && prev.g.moves.length !== g.moves.length && !myTurn) Sfx.tick && Sfx.tick();
      if (playing && prev && prev.g && prev.g.turn !== g.turn && myTurn) { CaView.msg('Tới lượt bạn!', 'info'); Sfx.turn(); }
      if (!playing && prev && prev.status === 'playing') CaView.msg(s.reason || 'Hết ván', s.winner === this.me.id ? 'ok' : 'err');
      $('#btnCaQuit').disabled = !playing || !me;
      if (s.status === 'ended' && this.recorded !== s.id) this.finishCa();
    }
    finishCa() {
      const s = this.state; this.recorded = s.id;
      const me = s.players.find(p => p.id === this.me.id), won = s.winner === this.me.id, w = s.players.find(p => p.id === s.winner);
      if (me) Stats.record({ won, words: 0, lang: 'caro', chain: 0, online: true });
      won ? Sfx.win() : s.draw ? Sfx.ok() : Sfx.lose();
      const quick = this.opts.quick;
      showResult({ art: won ? '🏆' : s.draw ? '🤝' : '🙈', title: won ? Fun.pick('win', 'Bạn thắng!') : w ? `${w.name} thắng!` : 'Hòa',
        text: `${s.reason || ''}. Ván đấu ${s.g.moves.length} nước.`,
        again: quick ? () => { this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); } : () => this.playAgain(),
        againLabel: quick ? 'Tìm trận mới' : this.againLabel(), closeLabel: quick ? 'Về sảnh' : 'Xem lại bàn', onClose: quick ? () => this.leave() : null });
      if (!quick) this.backCountdown();
    }

    /* ----- Đoán Ai online: 2 người, chủ phòng giữ nhân vật bí mật và tự trả lời ----- */
    gwStart() {
      const b = this.state, ps = this.members.slice(0, 2);
      if (ps.length < 2) { $('#btnStartRoom').disabled = false; return toast('Cần đủ 2 người'); }
      const players = ps.map(m => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '' }));
      const board = gwPickBoard(b.n || 24);
      const x = board[Math.floor(Math.random() * board.length)];
      let y = x; while (y === x) y = board[Math.floor(Math.random() * board.length)];
      this.gwSec = { [players[0].id]: x, [players[1].id]: y };
      const id = Math.random().toString(36).slice(2, 10);
      this.setState({ id, game: b.game, kind: 'gw', n: b.n || 24, turnMs: b.turnMs, status: 'playing', players, board,
        turn: Math.random() < .5 ? 0 : 1, log: [], counts: {}, afk: {}, deadline: Date.now() + b.turnMs, winner: null, reason: '', reveal: null });
      this.gwSendSecrets();
      setTimeout(() => this.gwSendSecrets(), 1500);
      this.startTick();
    }
    gwSendSecrets(only) {
      const s = this.state; if (!s || s.kind !== 'gw' || !this.gwSec) return;
      s.players.forEach(p => { if (p.id !== this.me.id && (!only || only === p.id)) this.send('gwsec', { to: p.id, gid: s.id, cid: this.gwSec[p.id] }); });
    }
    hostGwAct(from, a) {
      const s = this.state; if (!s || s.kind !== 'gw' || s.status !== 'playing' || !a || !this.gwSec) return;
      if (a.t === 'need') return this.gwSendSecrets(from);
      if (a.t === 'count') { const n = Math.max(0, Math.min(s.board.length, a.n | 0)); if (s.counts[from] !== n) this.setState({ ...s, counts: { ...s.counts, [from]: n } }); return; }
      const pi = s.players.findIndex(p => p.id === from), opp = s.players[1 - pi];
      const reject = reason => { if (from === this.me.id) GwView.msg(reason, 'err'); else this.send('reject', { to: from, reason }); };
      if (pi < 0) return;
      if (pi !== s.turn) return reject('Chưa tới lượt bạn');
      const afk = { ...s.afk, [from]: 0 };
      if (a.t === 'ask') {
        if (!GW.Q[a.q]) return reject('Câu hỏi không hợp lệ');
        if (s.log.some(e => e.by === from && e.q === a.q)) return reject('Bạn hỏi câu này rồi');
        const log = s.log.concat([{ by: from, q: a.q, a: GW.answer(a.q, this.gwSec[opp.id]) }]);
        return this.setState({ ...s, log, afk, turn: 1 - pi, deadline: Date.now() + s.turnMs });
      }
      if (a.t === 'guess') {
        if (!s.board.includes(a.id)) return reject('Thẻ không có trên bàn');
        const ok = this.gwSec[opp.id] === a.id, c = GW.byId[a.id];
        const log = s.log.concat([{ by: from, g: a.id, ok }]);
        return this.gwEnd(ok ? from : opp.id, ok ? `${s.players[pi].name} đoán trúng ${c.name}` : `${s.players[pi].name} đoán sai (${c.name})`, { log });
      }
    }
    gwEnd(winnerId, reason, extra = {}) {
      const s = this.state;
      this.setState({ ...s, ...extra, status: 'ended', winner: winnerId || null, draw: !winnerId, reason, reveal: this.gwSec || null, deadline: 0 });
    }
    gwTick() {
      const s = this.state; if (s.status !== 'playing' || Date.now() < s.deadline) return;
      const p = s.players[s.turn], n = (s.afk[p.id] || 0) + 1;
      if (n >= 3) return this.gwEnd(s.players[1 - s.turn].id, `${p.name} hết giờ 3 lượt liền`);
      this.setState({ ...s, afk: { ...s.afk, [p.id]: n }, log: s.log.concat([{ t: `${p.name} hết giờ, mất lượt` }]), turn: 1 - s.turn, deadline: Date.now() + s.turnMs });
    }
    gwAct(a) { if (this.isHost) this.hostGwAct(this.me.id, a); else this.send('gwact', { from: this.me.id, a }); }
    renderGw(prev, remaining) {
      const s = this.state, me = s.players.find(p => p.id === this.me.id), opp = s.players.find(p => p.id !== this.me.id);
      const playing = s.status === 'playing' && !!me, myTurn = playing && s.players[s.turn] && s.players[s.turn].id === this.me.id;
      let mine = this.isHost && this.gwSec ? this.gwSec[this.me.id] : (this.gwMine && this.gwMine.gid === s.id ? this.gwMine.cid : null);
      if (!mine && s.reveal) mine = s.reveal[this.me.id];
      if (!mine && playing && !this.isHost && (!this._gwNeedAt || Date.now() - this._gwNeedAt > 2000)) { this._gwNeedAt = Date.now(); this.send('gwact', { from: this.me.id, a: { t: 'need' } }); }
      this._gwClock = { at: Date.now(), ms: remaining, playing };
      const secs = Math.max(0, Math.ceil(remaining / 1000)), turnP = s.players[s.turn];
      if (!prev || prev.kind !== 'gw' || prev.id !== s.id) GwView.msg(myTurn ? Fun.pick('myTurn', 'Bạn hỏi trước!') + ' Chọn 1 câu hỏi bên dưới.' : `${turnP ? turnP.name : 'Đối thủ'} hỏi trước`, 'info');
      GwView.render({ gid: s.id, board: s.board, mine, myId: this.me.id, oppId: opp ? opp.id : '', log: s.log, myTurn, playing, me: me || this.me, opp, oppLeft: opp ? s.counts[opp.id] : null,
        reveal: s.status === 'ended' ? s.reveal : null,
        turnText: s.status !== 'playing' ? '🏁 Hết ván' : `<b>${myTurn ? 'Lượt của bạn' : `Lượt của ${esc(turnP ? turnP.name : '…')}`}</b><span class="clock" data-gwclock>${secs}s</span>`,
        onAsk: q => this.gwAct({ t: 'ask', q }), onGuess: id => this.gwAct({ t: 'guess', id }),
        onCount: n => { if (playing && this._gwSent !== s.id + ':' + n) { this._gwSent = s.id + ':' + n; clearTimeout(this._gwCountT); this._gwCountT = setTimeout(() => this.gwAct({ t: 'count', n }), 250); } } });
      if (!mine && playing) GwView.msg('Đang nhận nhân vật bí mật của bạn...', 'info');
      if (s.status === 'ended' && this.recorded !== s.id) this.finishGw();
    }
    finishGw() {
      const s = this.state; this.recorded = s.id;
      const me = s.players.find(p => p.id === this.me.id), opp = s.players.find(p => p.id !== this.me.id), won = s.winner === this.me.id;
      if (me) Stats.record({ won, words: 0, lang: 'gw', chain: 0, online: true });
      GwView.msg(s.reason || 'Hết ván', won ? 'ok' : 'err');
      won ? Sfx.win() : s.draw ? Sfx.ok() : Sfx.lose();
      const quick = this.opts.quick, w = s.players.find(p => p.id === s.winner);
      const oc = s.reveal && opp ? GW.byId[s.reveal[opp.id]] : null;
      showResult({
        art: won ? '🕵️' : s.draw ? '🤝' : '🙈', title: won ? Fun.pick('win', 'Bạn thắng!') : w ? `${w.name} thắng!` : 'Hết ván',
        text: `${s.reason || ''}.${oc ? ` Nhân vật của ${opp.name}: ${oc.name} (${oc.fun}).` : ''} Cả ván có ${s.log.filter(e => e.q).length} câu hỏi.`,
        again: quick ? () => { this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); } : () => this.playAgain(),
        againLabel: quick ? 'Tìm trận mới' : this.againLabel(), closeLabel: quick ? 'Về sảnh' : 'Xem lại bàn',
        onClose: quick ? () => this.leave() : null,
      });
      if (!quick) this.backCountdown();
    }

    /* ----- Cờ tỷ phú online: 2–4 người, chủ phòng giữ ván và đổ xúc xắc ----- */
    tpStart() {
      const b = this.state, ps = this.members.slice(0, 4);
      if (ps.length < 2) { $('#btnStartRoom').disabled = false; return toast('Cần ít nhất 2 người'); }
      const order = ps.slice().sort(() => Math.random() - .5);
      const seats = order.map((m, i) => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '', color: i }));
      const g = TP.newGame({ seats });
      this.setState({ id: Math.random().toString(36).slice(2, 10), game: b.game, kind: 'tp', turnMs: b.turnMs, status: 'playing',
        players: seats.map(x => ({ id: x.id, name: x.name, avatar: x.avatar, frame: x.frame, color: x.color })), g, deadline: Date.now() + b.turnMs, winner: null });
      this.startTick();
    }
    tpSet(g) {
      const s = this.state, next = { ...s, g };
      const L = g.last || {};
      const anim = (L.dice ? 900 : 0) + (L.move && L.move.path ? L.move.path.length * 170 : 0) + (L.card ? 2300 : 0);
      next.deadline = Date.now() + s.turnMs + anim;
      if (g.winner != null) { next.status = 'ended'; next.deadline = 0; next.winner = g.seats[g.winner].id; }
      this.setState(next);
    }
    hostTpAct(from, a) {
      const s = this.state; if (!s || s.kind !== 'tp' || s.status !== 'playing' || !a) return;
      const g = JSON.parse(JSON.stringify(s.g)), si = g.seats.findIndex(x => x.id === from);
      if (si !== g.turn) return;
      if (a.t === 'roll') a = { t: 'roll', dice: [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] };
      const act = { t: a.t, dice: a.dice, tile: a.tile != null ? +a.tile : undefined };
      if (!TP.act(g, si, act)) { if (from === this.me.id) toast('Chưa làm được việc này'); return; }
      this.tpSet(g);
    }
    tpTick() {
      const s = this.state; if (s.status !== 'playing' || Date.now() < s.deadline) return;
      // hết giờ: máy làm giúp người đang tới lượt
      const g = JSON.parse(JSON.stringify(s.g)), a = TP.botAction(g);
      if (!a || !TP.act(g, g.turn, a)) TP.act(g, g.turn, { t: 'end' });
      this.tpSet(g);
    }
    tpAct(a) { if (this.isHost) this.hostTpAct(this.me.id, a); else this.send('tpact', { from: this.me.id, a }); }
    renderTp(prev, remaining) {
      const s = this.state, me = this.me.id;
      const fresh = this._tpGameId !== s.id;
      if (fresh) { this._tpGameId = s.id; TpView.reset(); }
      this._tpClock = { at: Date.now(), ms: remaining };
      TpView.show(s.g, { me, fresh, secs: s.status === 'playing' ? Math.ceil(Math.max(0, remaining) / 1000) : null,
        canAct: g => s.status === 'playing' && g.winner == null && g.seats[g.turn] && g.seats[g.turn].id === me && !TpSolo.auto,
        onAct: a => this.tpAct(a),
        after: g => {
          if (this.state !== s) return;
          const cur = g.seats[g.turn];
          if (TpSolo.auto && cur && cur.id === me && g.winner == null) setTimeout(() => { if (this.state === s) { const a = TP.botAction(g); if (a) this.tpAct(a); } }, 600);
          if (s.status === 'ended' && this.recorded !== s.id) this.finishTp();
        } });
    }
    finishTp() {
      const s = this.state; this.recorded = s.id;
      const g = s.g, w = g.seats[g.winner], won = s.winner === this.me.id, me = g.seats.find(x => x.id === this.me.id);
      if (me) Stats.record({ won, words: 0, lang: 'tp', chain: 0, online: true });
      won ? Sfx.win() : Sfx.lose();
      const quick = this.opts.quick;
      showResult({
        art: won ? '🏆' : '💸', title: won ? Fun.pick('win', 'Bạn thắng!') : (w ? `${w.name} thắng!` : 'Hết ván'),
        text: `${g.winWhy}. ` + g.seats.map((x, k) => k).sort((a, b) => TP.netWorth(g, b) - TP.netWorth(g, a)).map((k, r) => `${r + 1}. ${g.seats[k].name}: ${money(TP.netWorth(g, k))}${g.seats[k].out ? ' (phá sản)' : ''}`).join(' · '),
        again: quick ? () => { this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); } : () => this.playAgain(),
        againLabel: quick ? 'Tìm trận mới' : this.againLabel(),
        closeLabel: quick ? 'Về sảnh' : 'Xem lại bàn cờ',
        onClose: quick ? () => this.leave() : null,
      });
      if (!quick) this.backCountdown();
    }

    /* ----- Cờ cá ngựa online: 2–4 người, chủ phòng đổ xúc xắc và giữ ván ----- */
    ldStart() {
      const b = this.state, ps = this.members.slice(0, 4);
      if (ps.length < 2) { $('#btnStartRoom').disabled = false; return toast('Cần ít nhất 2 người'); }
      const colors = ps.length === 2 ? [0, 2] : ps.length === 3 ? [0, 1, 2] : [0, 1, 2, 3];
      const order = ps.slice().sort(() => Math.random() - .5);
      const seats = order.map((m, i) => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '', color: colors[i] }));
      const g = LUDO.newGame({ seats, goal: b.goal, dice: b.nd || 1 });
      g.turn = Math.floor(Math.random() * seats.length);
      this.setState({ id: Math.random().toString(36).slice(2, 10), game: b.game, kind: 'ludo', goal: b.goal, nd: b.nd || 1, turnMs: b.turnMs,
        status: 'playing', players: seats.map(x => ({ id: x.id, name: x.name, avatar: x.avatar, frame: x.frame, color: x.color })), g, deadline: Date.now() + b.turnMs, winner: null });
      this.startTick();
    }
    // cập nhật ván (chủ phòng)
    ldSet(g, resetClock = true) {
      const s = this.state, next = { ...s, g };
      // cho thêm thời gian để mọi người xem xúc xắc lăn và ngựa chạy
      if (resetClock) next.deadline = Date.now() + s.turnMs + (g.last && g.last.t === 'move' ? 900 + Math.max(0, g.last.to - Math.max(0, g.last.from)) * 150 : 900);
      if (g.winner != null) { next.status = 'ended'; next.deadline = 0; next.winner = g.seats[g.winner].id; }
      this.setState(next);
    }
    hostLdRoll(from) {
      const s = this.state; if (!s || s.kind !== 'ludo' || s.status !== 'playing') return;
      const g = JSON.parse(JSON.stringify(s.g));
      if (g.seats[g.turn].id !== from || g.phase !== 'roll') return;
      LUDO.roll(g, LD_NOTE.rollDice(g.nd));
      this.ldSet(g);
    }
    hostLdMove(from, h, die) {
      const s = this.state; if (!s || s.kind !== 'ludo' || s.status !== 'playing') return;
      const g = JSON.parse(JSON.stringify(s.g));
      if (g.seats[g.turn].id !== from || !LUDO.move(g, h, die)) return;
      this.ldSet(g);
    }
    ldTick() {
      const s = this.state; if (s.status !== 'playing' || Date.now() < s.deadline) return;
      // hết giờ: máy đi giúp người đang tới lượt
      const g = JSON.parse(JSON.stringify(s.g));
      if (g.phase === 'roll') LUDO.roll(g, LD_NOTE.rollDice(g.nd));
      else if (g.phase === 'move') { const m = LUDO.botMove(g); if (m) LUDO.move(g, m.h, m.die); }
      this.ldSet(g);
    }
    ldRoll() { const s = this.state; if (!s || s.kind !== 'ludo') return; if (this.isHost) this.hostLdRoll(this.me.id); else this.send('ldroll', { from: this.me.id }); $('#btnLdRoll').disabled = true; }
    ldMove(h, die) { if (this.isHost) this.hostLdMove(this.me.id, h, die); else this.send('ldmove', { from: this.me.id, h, die }); LdView.draw(this.state.g, null); }
    renderLd(prev, remaining) {
      const s = this.state, g = s.g, me = this.me.id;
      const mySeat = g.seats.find(x => x.id === me);
      const fresh = this._ldGameId !== s.id;
      if (fresh) { this._ldGameId = s.id; LdView.orient(mySeat ? mySeat.color : 0); LdView.setDiceCount(g.nd || 1); LdView.idle(); this._ldSeq = -1; this._ldShown = null; }
      this._ldClock = { at: Date.now(), ms: remaining };
      const job = async () => {
        if (this.closed) return;
        const before = this._ldShown;
        const L = g.last, newEvent = g.seq !== this._ldSeq && L;
        if (newEvent && before) {
          const actor = g.seats[L.seat], mine = actor && actor.id === me;
          if (L.t === 'roll') {
            const dv = L.dice || [L.die];
            await LdView.rollAnim(dv, actor ? actor.color : null, g);
            if (L.none) LdView.msg(`${LD_NOTE.roll(actor.name, dv, mine)} · ${mine ? Fun.pick('ldNoMove', 'không đi được') : 'không đi được'}`, mine ? 'err' : 'info');
            else LdView.msg(LD_NOTE.roll(actor.name, dv, mine) + (mine && g.moves.length > 1 ? ' · chọn ngựa để đi' : ''), (dv.length === 2 ? dv[0] === dv[1] : dv[0] === 6) ? 'ok' : 'info');
          } else if (L.t === 'move') {
            const hs = JSON.parse(JSON.stringify(g.horses));
            hs[L.color][L.h] = L.from; if (L.kick) hs[L.kick.color][L.kick.h] = LdSolo._kickPrev(L);
            LdView.draw({ ...g, horses: hs }, null);
            const vic = L.kick && g.seats.find(x => x.color === L.kick.color);
            await LdView.walk({ ...L, victimName: vic ? (vic.id === me ? 'bạn' : vic.name) : '' });
            const victim = L.kick && g.seats.find(x => x.color === L.kick.color), hitMe = victim && victim.id === me;
            if (L.kick) LdView.msg(mine ? Fun.pick('ldKick', 'Đá văng ngựa đối thủ!') : hitMe ? Fun.pick('ldKicked', 'Bị đá về chuồng rồi!') : `${actor.name} đá ngựa của ${victim ? victim.name : ''}`, mine ? 'ok' : hitMe ? 'err' : 'info');
            else if (L.home) LdView.msg(mine ? Fun.pick('ldHome', 'Về đích một ngựa!') : `${actor.name} về đích một ngựa`, mine ? 'ok' : 'info');
          }
        } else if (fresh) {
          const first = g.seats[g.turn];
          LdView.msg(first.id === me ? Fun.pick('myTurn', 'Bạn đi trước!') + ' Đổ xúc xắc đi!' : `${first.name} đi trước`, 'info');
        }
        this._ldSeq = g.seq; this._ldShown = g;
        if (this.state !== s) return;          // đã có trạng thái mới hơn, để lần sau vẽ
        const cur = g.seats[g.turn], myTurn = s.status === 'playing' && cur && cur.id === me;
        const left = Math.max(0, this._ldClock.ms - (Date.now() - this._ldClock.at));
        LdView.seats(g, { me, secs: s.status === 'playing' ? Math.ceil(left / 1000) : null });
        LdView.draw(g, myTurn && g.phase === 'move' ? g.moves : null, (h, die) => this.ldMove(h, die));
        LdView.usedDice(g);
        $('#btnLdRoll').disabled = !(myTurn && g.phase === 'roll');
        $('#btnLdQuit').disabled = s.status !== 'playing' || !mySeat || mySeat.left;
        if (myTurn && (newEvent || fresh)) {
          if (g.phase === 'roll') { Sfx.turn(); if (!(L && L.t === 'roll' && L.seat === g.turn)) LdView.msg(Fun.pick('myTurn', 'Tới lượt bạn!') + ' Đổ xúc xắc đi', 'info'); }
          if (LdSolo.auto) setTimeout(() => { if (this.state === s) { if (g.phase === 'roll') this.ldRoll(); else { const m = LUDO.botMove(g); if (m) this.ldMove(m.h, m.die); } } }, 500);
          else if (g.phase === 'move' && g.moves.length === 1) setTimeout(() => { if (this.state === s) this.ldMove(g.moves[0].h, g.moves[0].die); }, 650);
        }
        if (s.status === 'ended' && this.recorded !== s.id) this.finishLd();
      };
      LdView.busy = LdView.busy.then(job, job);
    }
    finishLd() {
      const s = this.state; this.recorded = s.id;
      const g = s.g, w = g.seats[g.winner], me = g.seats.find(x => x.id === this.me.id), won = s.winner === this.me.id;
      if (me) Stats.record({ won, words: 0, lang: 'ludo', chain: 0, online: true });
      won ? Sfx.win() : Sfx.lose();
      if (won) Fireworks.go(4200);
      const quick = this.opts.quick;
      const rank = g.seats.slice().sort((a, b) => (b === w) - (a === w) || LUDO.progress(g, b.color) - LUDO.progress(g, a.color));
      showResult({
        art: won ? '🏆' : '🐴', title: won ? Fun.pick('win', 'Bạn thắng!') : (w ? `${w.name} thắng!` : 'Hết ván'),
        text: rank.map((x, i) => `${i + 1}. ${x.name}: ${LUDO.doneCount(g, x.color)}/${g.goal} ngựa về đích${x.left ? ' (đã rời)' : ''}`).join(' · '),
        again: quick ? () => { this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); } : () => this.playAgain(),
        againLabel: quick ? 'Tìm trận mới' : this.againLabel(),
        closeLabel: quick ? 'Về sảnh' : 'Xem lại bàn cờ',
        onClose: quick ? () => this.leave() : null,
      });
      if (!quick) this.backCountdown();
    }

    /* ----- Cờ tướng online: 2 người, chủ phòng giữ ván (và giữ bí mật quân úp) ----- */
    xqStart() {
      const b = this.state, ps = this.members.slice(0, 2);
      if (ps.length < 2) { $('#btnStartRoom').disabled = false; return toast('Cần đủ 2 người'); }
      const redFirst = Math.random() < .5;
      const players = ps.map((m, i) => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '', side: (i === 0) === redFirst ? 1 : -1 }));
      this.xqGame = XQ.newGame(b.variant);
      this.setState({ id: Math.random().toString(36).slice(2, 10), game: b.game, kind: 'xq', variant: b.variant, turnMs: b.turnMs,
        status: 'playing', players, pub: XQ.publicState(this.xqGame), deadline: Date.now() + b.turnMs, winner: null, reason: '', drawOffer: null });
      this.startTick();
    }
    hostXqMove(from, f, t) {
      const s = this.state; if (!s || s.kind !== 'xq' || s.status !== 'playing' || !this.xqGame) return;
      const pl = s.players.find(p => p.id === from);
      const reject = reason => { if (from === this.me.id) XqUI.msg(reason, 'err'); else this.send('reject', { to: from, reason }); };
      if (!pl || pl.side !== this.xqGame.pos.side) return reject('Chưa tới lượt bạn');
      const rec = XQ.play(this.xqGame, f, t);
      if (!rec) return reject('Nước đi không hợp lệ');
      const g = this.xqGame;
      const next = { ...s, pub: XQ.publicState(g), deadline: Date.now() + s.turnMs, drawOffer: null };
      if (g.result) {
        const w = g.result.winner;
        next.status = 'ended'; next.deadline = 0; next.reason = g.result.reason;
        next.winner = w === 0 ? null : (s.players.find(p => p.side === w) || {}).id; next.draw = w === 0;
      }
      this.setState(next);
    }
    hostXqDraw(from, act) {
      const s = this.state; if (!s || s.kind !== 'xq' || s.status !== 'playing') return;
      if (act === 'offer') this.setState({ ...s, drawOffer: from });
      else if (act === 'accept' && s.drawOffer && s.drawOffer !== from) this.setState({ ...s, status: 'ended', draw: true, winner: null, reason: 'Hai bên đồng ý hòa', deadline: 0 });
      else if (act === 'decline') this.setState({ ...s, drawOffer: null });
    }
    xqEnd(winnerPl, reason) {
      const s = this.state;
      this.setState({ ...s, status: 'ended', winner: winnerPl ? winnerPl.id : null, draw: !winnerPl, reason, deadline: 0 });
    }
    xqTick() {
      const s = this.state; if (s.status !== 'playing' || Date.now() < s.deadline) return;
      const loser = s.players.find(p => p.side === s.pub.side);
      this.xqEnd(s.players.find(p => p.side !== s.pub.side), `${loser ? loser.name : 'Một bên'} hết giờ`);
    }
    xqTakeover() {
      // chủ phòng mới: dựng lại ván từ bản công khai và gán lại danh tính quân úp (chưa ai biết nên vẫn công bằng)
      this.xqGame = XQ.refillSecrets(XQ.fromPublic(this.state.pub));
      this.startTick();
    }
    xqMove(f, t) {
      if (this.isHost) this.hostXqMove(this.me.id, f, t); else this.send('xqmove', { from: this.me.id, f, t });
    }
    xqDraw() {
      const s = this.state; if (!s || s.status !== 'playing') return;
      const act = s.drawOffer && s.drawOffer !== this.me.id ? 'accept' : 'offer';
      if (act === 'offer' && s.drawOffer === this.me.id) return toast('Đã gửi lời mời hòa, chờ đối thủ trả lời');
      if (this.isHost) this.hostXqDraw(this.me.id, act); else this.send('xqdraw', { from: this.me.id, act });
      if (act === 'offer') toast('Đã gửi lời mời hòa 🤝');
    }
    renderXq(prev, remaining) {
      const s = this.state, me = s.players.find(p => p.id === this.me.id), opp = s.players.find(p => p.id !== this.me.id);
      const g = XQ.fromPublic(s.pub);
      const mySide = me ? me.side : 1;
      if (!prev || prev.kind !== 'xq' || prev.id !== s.id) { XqView.flipped = mySide < 0; XqView.clearSel(); XqView.hint = null; XqView.lastAnimKey = ''; }
      const myTurn = s.status === 'playing' && me && s.pub.side === me.side;
      this._xqClock = { at: Date.now(), ms: remaining, side: s.pub.side, playing: s.status === 'playing' };
      const secs = Math.max(0, Math.ceil(remaining / 1000));
      const pl = (p, fallbackSide) => p ? { id: p.id, frame: p.frame, name: p.name + (p.id === this.me.id ? ' (bạn)' : ''), avatar: p.avatar, side: p.side, clock: s.status === 'playing' && s.pub.side === p.side ? secs : null }
        : { name: 'Đang chờ…', avatar: '⏳', side: fallbackSide };
      XqView.render(g, { mySide, canMove: !!myTurn, onMove: (f, t) => this.xqMove(f, t) });
      const meBottom = XqView.flipped === (mySide < 0);
      XqUI.bars(g, pl(meBottom ? opp : me, -mySide), pl(meBottom ? me : opp, mySide));
      XqUI.moves(g);
      // âm thanh + thông báo cho nước mới
      const n = s.pub.history.length, pn = prev && prev.pub ? prev.pub.history.length : 0;
      if (n > pn) {
        const rec = s.pub.history[n - 1], mine = me && rec.side === me.side;
        XqUI.sound(rec, mine);
        if (rec.check) XqUI.msg(mine ? Fun.pick('xqCheck', 'Chiếu tướng!') : Fun.pick('xqChecked', 'Bạn đang bị chiếu!'), mine ? 'ok' : 'err');
        else if (rec.cap) XqUI.msg(mine ? Fun.pick('ok', 'Ăn quân!') + ` · ăn ${XQ.NAMES[rec.cap]}` : Fun.pick('xqLost', 'Bị ăn quân!') + ` · mất ${XQ.NAMES[rec.cap]}`, mine ? 'ok' : 'err');
        else if (rec.revealed) XqUI.msg(`${mine ? 'Bạn' : (opp ? opp.name : 'Đối thủ')} lật ra ${XQ.NAMES[rec.revealed]}`, 'info');
        else XqUI.msg(myTurn ? Fun.pick('myTurn', 'Tới lượt bạn') : '', 'info');
      } else if (!prev || prev.status !== 'playing') XqUI.msg(myTurn ? Fun.pick('myTurn', 'Bạn đi trước!') : `${opp ? opp.name : 'Đối thủ'} đi trước`, 'info');
      if (s.drawOffer && s.drawOffer !== this.me.id && (!prev || prev.drawOffer !== s.drawOffer)) { XqUI.msg(`${opp ? opp.name : 'Đối thủ'} xin hòa. Bấm "Đồng ý hòa" nếu bạn chịu.`, 'info'); Sfx.turn(); }
      $('#btnXqDraw').textContent = s.drawOffer && s.drawOffer !== this.me.id ? '✅ Đồng ý hòa' : '🤝 Xin hòa';
      $('#btnXqDraw').disabled = s.status !== 'playing' || !me; $('#btnXqResign').disabled = s.status !== 'playing' || !me;
    }
    finishXq() {
      const s = this.state; this.recorded = s.id;
      const me = s.players.find(p => p.id === this.me.id), won = s.winner === this.me.id, draw = !!s.draw;
      if (me) Stats.record({ won, words: 0, lang: 'xq', chain: 0, online: true });
      won ? Sfx.win() : draw ? Sfx.ok() : Sfx.lose();
      const quick = this.opts.quick, w = s.players.find(p => p.id === s.winner);
      showResult({
        art: won ? '🏆' : draw ? '🤝' : '🏳️',
        title: won ? Fun.pick('win', 'Bạn thắng!') : draw ? 'Hòa cờ' : (w ? `${w.name} thắng!` : 'Hết ván'),
        text: `${s.reason || ''}. Ván cờ dài ${Math.ceil(s.pub.history.length / 2)} nước.`,
        again: quick ? () => { this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); }
          : () => this.playAgain(),
        againLabel: quick ? 'Tìm trận mới' : this.againLabel(), closeLabel: quick ? 'Về sảnh' : 'Xem lại bàn cờ',
        onClose: quick ? () => this.leave() : null,
      });
      if (!quick) this.backCountdown();
    }

    /* ----- Đố vui online: ai đúng nhanh nhất ghi bàn, ai sai sớm nhất bị loại ----- */
    async quizStart() {
      try { await Quiz.load(loadDict); } catch { $('#btnStartRoom').disabled = false; return toast('Không tải được câu hỏi'); }
      const b = this.state;
      this.qs = Quiz.make(b.cat, CFG.quizQuestions || 25);
      const players = this.members.slice(0, MAXP).map(m => ({ id: m.id, name: m.name, avatar: m.avatar, frame: m.frame || '', score: 0, alive: true }));
      this.setState({ id: Math.random().toString(36).slice(2, 10), game: b.game, kind: 'quiz', cat: b.cat, turnMs: b.turnMs, shot: null,
        status: 'playing', players, total: this.qs.length, round: -1, phase: 'r', deadline: 0, winner: null });
      this.quizAsk(0); this.startTick();
    }
    quizAsk(r) {
      const q = this.qs[r];
      this.qAnswers = {};
      this.setState({ ...this.state, round: r, phase: 'q', q: { c: q.c, q: q.q, o: q.o }, ans: null, e: '', answered: [], picks: {}, shot: null, deadline: Date.now() + this.state.turnMs });
    }
    hostQuizAnswer(from, i) {
      const s = this.state;
      if (!s || s.kind !== 'quiz' || s.phase !== 'q' || this.qAnswers[from] || !s.players.some(p => p.id === from && p.alive)) return;
      this.qAnswers[from] = { i, left: s.deadline - Date.now(), n: Object.keys(this.qAnswers).length };
      this.setState({ ...s, answered: [...s.answered, from] });
      // đã có người trả lời đúng (người nhanh nhất ghi bàn) -> công bố luôn
      if (i === this.qs[s.round].a) return this.quizReveal();
      this.quizMaybeReveal();
    }
    quizMaybeReveal() {
      const s = this.state, present = new Set(this.members.map(m => m.id));
      const waiting = s.players.filter(p => p.alive && present.has(p.id) && !s.answered.includes(p.id));
      if (!waiting.length) this.quizReveal();
    }
    quizReveal() {
      // Luật: ai trả lời ĐÚNG nhanh nhất thì ghi bàn (+1). Ai trả lời SỚM NHẤT mà sai thì bị loại.
      const s = this.state, q = this.qs[s.round], picks = {};
      const order = Object.entries(this.qAnswers).sort((a, b) => a[1].n - b[1].n);   // theo thứ tự chủ phòng nhận được
      const first = order[0], scorer = order.find(([, a]) => a.i === q.a);
      const outId = first && first[1].i !== q.a ? first[0] : null;
      const players = s.players.map(p => {
        const a = this.qAnswers[p.id];
        const goal = !!scorer && scorer[0] === p.id, out = p.id === outId;
        picks[p.id] = { i: a ? a.i : null, goal, out, ok: !!a && a.i === q.a };
        return { ...p, score: p.score + (goal ? 1 : 0), alive: p.alive && !out };
      });
      const dir = Math.random() < .5 ? 'left' : 'right';
      const shot = scorer ? { by: scorer[0], result: 'goal', dir } : outId ? { by: outId, result: 'save', dir } : { by: null, result: 'miss', dir };
      this.setState({ ...s, players, phase: 'r', ans: q.a, e: q.e, picks, shot, deadline: Date.now() + 4600 });
    }
    quizTick() {
      const s = this.state; if (s.status !== 'playing' || Date.now() < s.deadline) return;
      if (s.phase === 'q') return this.quizReveal();
      const alive = s.players.filter(p => p.alive);
      const over = s.round + 1 >= s.total || alive.length === 0 || (s.players.length >= 2 && alive.length <= 1);
      if (!over) return this.quizAsk(s.round + 1);
      // thắng: người còn trụ lại nhiều bàn nhất (nếu chỉ còn 1 người thì người đó thắng)
      const pool = alive.length ? alive : s.players;
      const top = pool.slice().sort((a, b) => b.score - a.score)[0];
      const win = alive.length === 1 ? alive[0] : (top && top.score > 0 ? top : null);
      this.setState({ ...s, status: 'ended', phase: 'end', deadline: 0, winner: win ? win.id : null });
    }
    async quizTakeover() {
      // chủ phòng cũ thoát giữa chừng: tạo tiếp các câu còn lại
      await Quiz.load(loadDict);
      const s = this.state;
      this.qs = this.qs || [];
      const fresh = Quiz.make(s.cat, s.total);
      for (let i = 0; i < s.total; i++) if (!this.qs[i] || i >= s.round) this.qs[i] = fresh[i];
      this.startTick();
      if (s.phase === 'q') this.quizAsk(s.round);
    }
    quizAnswer(i) {
      const s = this.state; if (!s || s.phase !== 'q' || this.myPickRound === s.round) return;
      const meP = s.players.find(p => p.id === this.me.id); if (!meP || !meP.alive) return;
      this.myPickRound = s.round; this.myPick = i;
      QuizUI.mark(i);
      if (this.isHost) this.hostQuizAnswer(this.me.id, i); else this.send('qanswer', { from: this.me.id, i });
    }

    setState(s) {
      // hết ván trong phòng bạn bè: giữ mọi người trong phòng, tự về phòng chờ sau vài giây
      if (s.status === 'ended' && !this.opts.quick && !s.backAt) s = { ...s, backAt: Date.now() + BACK_MS };
      this.state = s; this.broadcast();
      this.onState({ state: s, remaining: s.deadline - Date.now(), backIn: s.backAt ? s.backAt - Date.now() : 0 }, true);
      this.announce(); this.scheduleBack();
    }
    broadcast() { if (this.state) this.send('state', { state: this.state, remaining: this.state.deadline - Date.now(), backIn: this.state.backAt ? this.state.backAt - Date.now() : 0 }); }
    scheduleBack() {
      clearTimeout(this.backT);
      const s = this.state;
      if (!this.isHost || !s || s.status !== 'ended' || !s.backAt) return;
      this.backT = setTimeout(() => { if (this.isHost && this.state && this.state.status === 'ended' && !this.closed) this.hostBackToRoom(); }, Math.max(0, s.backAt - Date.now()));
    }
    againLabel() { return this.isHost ? 'Chơi ván mới' : 'Về phòng chờ'; }
    // nút "Chơi ván mới" (chủ phòng) / "Về phòng chờ" (người chơi khác)
    playAgain() {
      if (this.opts.quick) return;
      if (!this.isHost) { this.send('back', { from: this.me.id }); this.backCountdown(true); return; }
      if (this.state && this.state.status === 'ended') this.hostBackToRoom();
      if (this.members.length >= 2) this.hostStart();
    }
    // dòng đếm ngược trong bảng kết quả
    backCountdown(asked) {
      clearInterval(this.cdT);
      const el = $('#resultNote');
      const draw = () => {
        const s = this.state;
        if (!s || s.status !== 'ended' || this.closed) { clearInterval(this.cdT); el.hidden = true; return; }
        const sec = Math.max(0, Math.ceil((this.backLocal - Date.now()) / 1000));
        el.hidden = false;
        el.textContent = asked ? 'Đang về phòng chờ...' : `Cả phòng vẫn ở lại, tự về phòng chờ sau ${sec} giây${this.isHost ? ' · bấm "Chơi ván mới" để đá tiếp luôn' : ''}`;
      };
      draw(); this.cdT = setInterval(draw, 250);
    }

    onState({ state, remaining, backIn }, fromSelf = false) {
      if (this.closed || (!fromSelf && this.isHost)) return;
      const prev = this.state; this.state = state;
      if (state.status === 'ended' && backIn) this.backLocal = Date.now() + backIn;
      if (state.game && state.game !== App.game.id) {
        setGame(state.game, true);
        if (prev && prev.game && prev.game !== state.game) { const g = GAMES.find(x => x.id === state.game); if (g) { this.addChat(null, `Chủ phòng đã đổi sang ${g.name}`); toast(`Phòng đã đổi sang ${g.name}`); } }
      }
      if (state.status === 'waiting') {
        if (this.view !== 'room') { this.view = 'room'; closeModal('#dlgResult'); showView('room'); Play.stopTimer(); QuizUI.stop(); }
        this.renderRoom(); return;
      }
      if (state.kind === 'xq') {
        if (this.view !== 'xq') {
          this.view = 'xq'; showView('xq'); XqPz.leave(); $('#xqTabs').hidden = true; $('#xqPuzzles').hidden = true; $('#xqSetup').hidden = true; $('#xqPlay').hidden = false; $('#btnPzNext').hidden = true; $('#btnXqUndo').textContent = '↶ Đi lại'; $('#btnXqNew').textContent = 'Ván mới'; $('#btnXqResign').hidden = false;
          $('#xqChat').hidden = false; $('#btnXqUndo').hidden = true; $('#btnXqHint').hidden = true; $('#btnXqNew').hidden = true; $('#btnXqDraw').hidden = false;
          $('#xqChatLog').innerHTML = $('#roomChatLog').innerHTML;
        }
        this.renderXq(prev, remaining);
        if (state.status === 'ended' && this.recorded !== state.id) this.finishXq();
        return;
      }
      if (state.kind === 'g2048') {
        if (this.view !== 'g2048') {
          this.view = 'g2048'; showView('g2048'); $('#g2Setup').hidden = true; $('#g2Play').hidden = false;
          $('#g2Chat').hidden = false; $('#g2Rivals').hidden = false; $('#g2ClockBox').hidden = false; $('#btnG2Undo').hidden = true; $('#btnG2New').textContent = '🚪 Rời phòng';
          $('#g2Best').previousElementSibling.textContent = 'Ô lớn nhất';
          $('#g2ChatLog').innerHTML = $('#roomChatLog').innerHTML;
        }
        this.renderG2(prev, remaining);
        return;
      }
      if (state.kind === 'caro') {
        if (this.view !== 'caro') {
          this.view = 'caro'; showView('caro'); $('#caSetup').hidden = true; $('#caPlay').hidden = false;
          $('#caChat').hidden = false; $('#btnCaUndo').hidden = true; $('#btnCaNew').textContent = '🚪 Rời phòng';
          $('#caChatLog').innerHTML = $('#roomChatLog').innerHTML; CaView.msg('');
        }
        this.renderCa(prev, remaining);
        return;
      }
      if (state.kind === 'gw') {
        if (this.view !== 'gw') {
          this.view = 'gw'; showView('gw'); $('#gwSetup').hidden = true; $('#gwPlay').hidden = false;
          $('#gwChat').hidden = false; $('#btnGwNew').textContent = '🚪 Rời phòng';
          $('#gwChatLog').innerHTML = $('#roomChatLog').innerHTML;
        }
        this.renderGw(prev, remaining);
        return;
      }
      if (state.kind === 'tp') {
        if (this.view !== 'tp') {
          this.view = 'tp'; showView('tp'); $('#tpSetup').hidden = true; $('#tpPlay').hidden = false;
          $('#tpChat').hidden = false; $('#btnTpNew').textContent = '🚪 Rời phòng';
          $('#tpChatLog').innerHTML = $('#roomChatLog').innerHTML;
        }
        this.renderTp(prev, remaining);
        return;
      }
      if (state.kind === 'ludo') {
        if (this.view !== 'ludo') {
          this.view = 'ludo'; showView('ludo'); $('#ldSetup').hidden = true; $('#ldPlay').hidden = false;
          $('#ldChat').hidden = false; $('#btnLdNew').hidden = false; $('#btnLdNew').textContent = '🚪 Rời phòng'; $('#btnLdQuit').textContent = '🏳️ Bỏ cuộc';
          $('#ldChatLog').innerHTML = $('#roomChatLog').innerHTML;
        }
        this.renderLd(prev, remaining);
        return;
      }
      if (state.kind === 'quiz') {
        if (this.view !== 'quiz') {
          this.view = 'quiz'; showView('quiz'); QuizUI.show('play');
          $('#quizChat').hidden = false; $('#leaveQuizRow').hidden = false; $('#btnQuizNext').hidden = true; $('#btnQuizQuit').hidden = true;
          $('#quizChatLog').innerHTML = $('#roomChatLog').innerHTML;
        }
        this.renderQuiz(prev, remaining);
        if (state.status === 'ended' && this.recorded !== state.id) this.finishQuiz();
        return;
      }
      this.ensureDict(state.lang).catch(() => {});
      if (this.view !== 'play') {
        this.view = 'play'; showView('play'); Play.lastWord = null;
        $('#btnStartSolo').hidden = true; $('#btnHint').hidden = true; $('#btnFlag').hidden = false;
        $('#matchChat').hidden = false; $('#leaveMatchRow').hidden = false;
        $('#matchChatLog').innerHTML = $('#roomChatLog').innerHTML;
        Play.msg(''); Play.clearInput();
      }
      this.renderPlay(prev, remaining);
      if (state.status === 'ended' && this.recorded !== state.id) this.finish();
    }

    renderQuiz(prev, remaining) {
      const s = this.state, me = this.me.id;
      const meP = s.players.find(p => p.id === me);
      const name = id => (s.players.find(p => p.id === id) || {}).name || '';
      const newRound = !prev || prev.round !== s.round || prev.kind !== 'quiz' || prev.id !== s.id;
      // cú sút mới: giữ kín đúng/sai tới khi bóng tới khung thành
      const holdKey = s.id + ':' + s.round, shotNew = s.phase === 'r' && (!prev || prev.phase !== 'r' || newRound) && !!s.shot;
      if (shotNew) this._qHold = holdKey;
      const hold = s.phase === 'r' && this._qHold === holdKey;
      if (newRound) {
        this.myPick = null; this.myPickRound = -1;
        QuizUI.msg(s.round === 0 && Fun.on() ? Fun.say('begin') : '', 'info');
        QuizUI.pitchReset(meP && meP.alive ? avEmoji(avatarOf(meP)) : '⚽', '');
      }
      // ghế ngồi: số bàn thắng + trạng thái
      $('#qSeats').hidden = false;
      $('#qSeats').innerHTML = s.players.map(p => {
        const done = s.phase === 'q' && s.answered && s.answered.includes(p.id);
        const pk = s.phase === 'r' && !hold && s.picks && s.picks[p.id];
        const mark = done ? '<span class="ok">✓</span>' : pk ? `<span class="ok">${pk.goal ? '⚽' : pk.out ? '🟥' : pk.ok ? '✅' : pk.i != null ? '❌' : ''}</span>` : '';
        const sc = hold && s.picks && s.picks[p.id] && s.picks[p.id].goal ? p.score - 1 : p.score;
        return `<li class="${p.id === me ? 'me' : ''} ${!p.alive && !hold ? 'out' : ''}">${mark}${avH(p, 'sm')}<span class="nm">${esc(p.name)}</span><span class="sc">⚽ ${sc}${pk && pk.goal ? ' (+1)' : ''}</span></li>`;
      }).join('');
      if (!s.q) return;
      const who = {};
      if (s.phase === 'r' && !hold && s.picks) for (const p of s.players) { const pk = s.picks[p.id]; if (pk && pk.i != null) (who[pk.i] = who[pk.i] || []).push(avEmoji(avatarOf(p))); }
      const canAnswer = s.phase === 'q' && meP && meP.alive && this.myPickRound !== s.round;
      QuizUI.question(s.q, { num: s.round + 1, total: s.total, score: meP ? meP.score - (hold && s.picks && s.picks[me] && s.picks[me].goal ? 1 : 0) : 0,
        picked: this.myPickRound === s.round ? this.myPick : (s.picks && s.picks[me] ? s.picks[me].i : null),
        correct: s.phase === 'r' && !hold ? s.ans : null, locked: !canAnswer, who,
        onPick: i => this.quizAnswer(i) });
      if (s.phase === 'q') QuizUI.timer(Math.max(0, remaining), s.turnMs, true);
      else QuizUI.timer(0, s.turnMs, false);
      if (shotNew) {
        const sh = s.shot, shooter = s.players.find(p => p.id === sh.by);
        QuizUI.msg(sh.result === 'miss' ? '⏰ Hết giờ! Sút đại nè...' : `⚽ ${shooter ? (shooter.id === me ? 'Bạn' : shooter.name) : ''} sút nè... vào hay không đây?`, 'info');
        QuizUI.shoot(sh.result, sh.dir, shooter ? avEmoji(avatarOf(shooter)) : '⚽', shooter ? shooter.name : '', () => {
          if (this._qHold !== holdKey || this.closed) return;
          this._qHold = null;
          if (!this.state || this.state.id !== s.id || this.state.round !== s.round || this.state.kind !== 'quiz' || this.view !== 'quiz') return;
          this.renderQuiz(this.state, 0);
          if (s.picks && s.picks[me] && s.picks[me].ok) earn($(`#qAnswers button[data-i="${s.ans}"]`));
          this.quizRevealMsg(s, sh);
        });
      } else if (s.phase === 'q' && this.myPickRound === s.round && newRoundPick(this, s)) QuizUI.msg(Fun.pick('waiting', 'Đã chọn, chờ mọi người...'), 'info');
      else if (s.phase === 'q' && newRound && meP && !meP.alive) QuizUI.msg('Bạn đã bị loại, đang xem tiếp trận đấu 👀', 'info');
      else if (s.phase === 'q' && newRound && !meP) QuizUI.msg('Bạn đang xem, sẽ chơi từ ván sau', 'info');
    }
    quizRevealMsg(s, sh) {
      const me = this.me.id, name = id => (s.players.find(p => p.id === id) || {}).name || '';
      {
        const ans = 'Đáp án: ' + s.q.o[s.ans] + (s.e ? ' · ' + s.e : '');
        if (sh.result === 'goal') {
          const mine = sh.by === me;
          if (mine) Sfx.ok();
          QuizUI.msg(mine ? `${Fun.pick('goal', 'Bạn ghi bàn!')} · ${ans}` : `${name(sh.by)} trả lời đúng nhanh nhất, sút tung lưới! · ${ans}`, mine ? 'ok' : 'info');
        } else if (sh.result === 'save') {
          const mine = sh.by === me;
          if (mine) { Sfx.lose(); toast(Fun.on() ? Fun.say('out', { who: 'Bạn' }) : 'Bạn bị loại', 3000); }
          QuizUI.msg(mine ? `${Fun.pick('saved', 'Thủ môn bắt bóng!')} Bạn trả lời sai đầu tiên nên bị loại 🟥 · ${ans}` : `${name(sh.by)} trả lời sai đầu tiên, thủ môn bắt gọn, bị loại 🟥 · ${ans}`, mine ? 'err' : 'info');
        } else QuizUI.msg(`${Fun.pick('timeout', 'Hết giờ!')} Không ai trả lời đúng · ${ans}`, 'info');
      }
    }
    finishQuiz() {
      const s = this.state; this.recorded = s.id; QuizUI.stop();
      const rank = s.players.slice().sort((a, b) => (b.alive - a.alive) || (b.score - a.score));
      const meP = s.players.find(p => p.id === this.me.id);
      const won = s.winner === this.me.id, w = s.players.find(p => p.id === s.winner);
      if (meP) Stats.record({ won, words: 0, lang: 'quiz', chain: meP.score, online: true });
      won ? Sfx.win() : Sfx.lose();
      const quick = this.opts.quick;
      showResult({
        art: won ? '🏆' : '⚽', title: won ? Fun.pick('win', 'Bạn vô địch!') : (w ? `${w.name} vô địch!` : 'Hết trận'),
        text: (!won && Fun.on() && meP ? Fun.say('lose') + ' ' : '') + rank.map((p, i) => `${i + 1}. ${p.name}: ${p.score} bàn${p.alive ? '' : ' (bị loại)'}`).join(' · '),
        again: quick ? () => { this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); }
          : () => this.playAgain(),
        againLabel: quick ? 'Tìm trận mới' : this.againLabel(),
        closeLabel: quick ? 'Về sảnh' : 'Đóng',
        onClose: quick ? () => this.leave() : null,
      });
      if (!quick) this.backCountdown();
    }

    renderPlay(prev, remaining) {
      const s = this.state, me = this.me.id, cur = E.currentPlayer(s);
      const meP = s.players.find(p => p.id === me);
      const myTurn = s.status === 'playing' && cur && cur.id === me && meP && meP.alive;
      Play.seats(s.players, s.turn, me, s.status);
      Play.stats(s.chain.length - 1, null);
      const last = s.chain[s.chain.length - 1];
      const byName = last && last.by ? (s.players.find(p => p.id === last.by) || {}).name : null;
      let label = s.status !== 'playing' ? 'Ván đã kết thúc'
        : myTurn ? (this._turnLabelKey === s.chain.length + ':' + s.turn ? this._turnLabel : (this._turnLabelKey = s.chain.length + ':' + s.turn, this._turnLabel = Fun.pick('myTurn', 'Tới lượt bạn!') + ' Nối tiếp từ'))
        : (this._turnLabelKey === s.chain.length + ':' + s.turn ? this._turnLabel : (this._turnLabelKey = s.chain.length + ':' + s.turn, Peek.show(`Chờ ${cur.name} nha…`), this._turnLabel = Fun.on() ? Fun.say('otherTurn', { who: cur.name }) : `Lượt của ${cur.name}`));
      if (s.status === 'playing' && meP && !meP.alive) label += ' · bạn đã bị loại';
      if (!meP) label += ' · bạn đang xem';
      Play.word(s.currentWord, s.lang, label, { sub: byName ? `${byName} vừa nối` : 'Từ mở đầu' });
      Play.history(s.chain.map(c => ({ word: c.word, mine: c.by === me, by: c.by ? (s.players.find(p => p.id === c.by) || {}).name : 'mở đầu' })));
      Play.timer(Math.max(0, s.status === 'playing' ? remaining : 0), s.turnMs, s.status === 'playing', myTurn);
      Play.onTimeout = null;  // chủ phòng xử lý hết giờ
      const chainChanged = !prev || !prev.chain || prev.chain.length !== s.chain.length;
      if (chainChanged) {
        Play.clearInput();
        if (last && last.by === me) { Sfx.ok(); Play.msg(Fun.ok(last.word), 'ok'); earn($('#answerForm')); } else if (prev && prev.status === 'playing') Play.msg('');
      }
      Play.input(!!myTurn, E.tailOf(s.lang, s.currentWord), chainChanged || (prev && E.currentPlayer(prev)?.id !== me));
      if (myTurn && prev && (E.currentPlayer(prev)?.id !== me || chainChanged)) Sfx.turn();
      $('#btnFlag').hidden = !(meP && meP.alive && s.status === 'playing');
      const ev = s.log && s.log[0];
      if (ev && ev.t === 'out' && prev && JSON.stringify(prev.log?.[0]) !== JSON.stringify(ev)) {
        const p = s.players.find(x => x.id === ev.by);
        const why = { timeout: 'hết giờ', quit: 'chịu thua', left: 'rời phòng' }[ev.why] || '';
        if (p) { toast(Fun.on() ? Fun.say('out', { who: p.id === me ? 'Bạn' : p.name }) + ` (${why})` : `${p.id === me ? 'Bạn' : p.name} bị loại (${why})`); if (p.id === me) Sfx.lose(); }
      }
    }

    finish() {
      const s = this.state; this.recorded = s.id;
      const meP = s.players.find(p => p.id === this.me.id);
      const won = s.winner === this.me.id;
      const w = s.players.find(p => p.id === s.winner);
      if (meP) Stats.record({ won, words: meP.score, lang: s.lang, chain: s.chain.length - 1, online: true });
      won ? Sfx.win() : Sfx.lose();
      const quick = this.opts.quick;
      showResult({
        art: won ? '🏆' : '💗', title: won ? Fun.pick('win', 'Bạn thắng!') : (w ? `${w.name} thắng!` : 'Hết ván'),
        text: (!won && Fun.on() && meP ? Fun.say('lose') + ' ' : '') + `Chuỗi dài ${s.chain.length - 1} từ.` + (meP ? ` Bạn nối được ${meP.score} từ.` : ''),
        again: quick ? () => { this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); }
          : () => this.playAgain(),
        againLabel: quick ? 'Tìm trận mới' : this.againLabel(),
        closeLabel: quick ? 'Về sảnh' : 'Đóng',
        onClose: quick ? () => this.leave() : null,
      });
      if (!quick) this.backCountdown();
    }

    async ensureDict(lang) { if (!this.dict || this.dict.lang !== lang) this.dict = await loadDict(lang); return this.dict; }

    submit(raw) {
      const s = this.state; if (!s || s.status !== 'playing') return;
      let word = Play.compose(s.lang, s.currentWord, raw);
      if (this.dict && this.dict.lang === s.lang) {
        const r = E.validateMove(s, this.dict, this.me.id, word);
        if (!r.ok) { Sfx.bad(); return Play.msg(Fun.err(r.reason), 'err', /từ điển/.test(r.reason) ? { word: r.word, lang: s.lang } : null); }
        word = r.word;
      }
      Play.msg('Đang gửi...', 'info');
      if (this.isHost) this.hostSubmit(this.me.id, word); else this.send('submit', { from: this.me.id, word });
    }
    giveUp() { if (this.isHost) this.hostEliminate(this.me.id, 'quit'); else this.send('quit', { from: this.me.id }); }

    renderRoom() {
      const s = this.state;
      $('#btnGamePicker').classList.toggle('no-switch', !this.isHost || !!this.opts.quick);
      const turnS = s ? s.turnMs / 1000 : (CFG.defaultTurnSeconds || 20);
      const hostId = this.members[0] && this.members[0].id;
      const cells = [], cap = capOf(s ? s.kind : App.kind);
      for (let i = 0; i < cap; i++) {
        const m = this.members[i];
        cells.push(m ? `<li>${avH(m)}<span class="nm">${esc(m.name)}${m.id === this.me.id ? ' (bạn)' : ''}</span>${m.id === hostId ? '<span class="tag">Chủ phòng</span>' : ''}</li>`
          : '<li class="empty"><span class="av">+</span><span class="nm">Đang chờ...</span></li>');
      }
      $('#roomSlots').innerHTML = cells.join('');
      const quiz = s && s.kind === 'quiz', xq = s && s.kind === 'xq', ld = s && s.kind === 'ludo';
      $('#roomVarRow').hidden = !xq;
      $('#roomGoalRow').hidden = !ld;
      $('#roomDiceRow').hidden = !ld;
      if (ld) { $$('#roomGoal button').forEach(b => b.classList.toggle('active', +b.dataset.g === s.goal)); $('#roomGoal').classList.toggle('readonly', !this.isHost);
        $$('#roomDiceN button').forEach(b => b.classList.toggle('active', +b.dataset.d === (s.nd || 1))); $('#roomDiceN').classList.toggle('readonly', !this.isHost); }
      if (xq) { $$('#roomVariant button').forEach(b => b.classList.toggle('active', b.dataset.v === s.variant)); $('#roomVariant').classList.toggle('readonly', !this.isHost); }
      const tp = s && s.kind === 'tp', gw = s && s.kind === 'gw';
      $('#roomGwRow').hidden = !gw;
      if (gw) { $$('#roomGwN button').forEach(b => b.classList.toggle('active', +b.dataset.n === (s.n || 24))); $('#roomGwN').classList.toggle('readonly', !this.isHost); }
      const ca = s && s.kind === 'caro', g2k = s && s.kind === 'g2048';
      const opts = g2k ? (CFG.g2048SecondOptions || [120, 180, 300]) : ca ? (CFG.caroSecondOptions || [20, 30, 45]) : gw ? (CFG.gwSecondOptions || [30, 45, 60]) : xq ? (CFG.xqMoveOptions || [30, 60, 120]) : quiz ? (CFG.quizSecondOptions || [10, 15, 20]) : ld ? (CFG.ludoSecondOptions || [15, 20, 30]) : tp ? (CFG.tpSecondOptions || [20, 30, 45]) : (CFG.turnSecondsOptions || [10, 15, 20, 30]);
      const tk = g2k ? 'g2' : ca ? 'ca' : gw ? 'gw' : xq ? 'xq' : quiz ? 'q' : ld ? 'ld' : tp ? 'tp' : 'x';
      if ($('#roomTime').dataset.kind !== tk) {
        $('#roomTime').dataset.kind = tk;
        $('#roomTime').innerHTML = opts.map(t => `<button data-s="${t}">${g2k ? t / 60 + ' phút' : t + 's'}</button>`).join('');
        $$('#roomTime button').forEach(b => b.onclick = () => { const r = Room.current; if (!r) return; if (!r.isHost) return toast('Chỉ chủ phòng được đổi cài đặt'); r.hostSettings({ turnSeconds: +b.dataset.s }); });
      }
      $('#roomCatRow').hidden = !quiz; $('#roomTimeLabel').textContent = g2k ? 'Thời gian đua' : quiz ? 'Thời gian mỗi câu' : xq || ca ? 'Thời gian mỗi nước' : 'Thời gian mỗi lượt';
      if (quiz) { $('#roomCat').value = s.cat; $('#roomCat').disabled = !this.isHost; }
      $('#roomTime').classList.toggle('readonly', !this.isHost);
      $$('#roomTime button').forEach(b => b.classList.toggle('active', +b.dataset.s === turnS));
      $('#roomPublic').checked = this.isPublic; $('#roomPublic').disabled = !this.isHost;
      $('#roomPublic').closest('.setting-row').hidden = !!this.opts.quick;
      $('#btnStartRoom').hidden = !this.isHost || !!this.opts.quick;
      $('#btnStartRoom').disabled = this.members.length < 2;
      $('#roomHint').textContent = this.opts.quick ? 'Đang chờ mọi người vào trận...'
        : this.isHost ? (this.members.length < 2 ? 'Gửi mã phòng cho bạn bè, cần ít nhất 2 người.' : 'Mọi người đã sẵn sàng? Bấm Bắt đầu!')
        : (s && s.status === 'playing' ? 'Ván đang diễn ra, bạn sẽ chơi từ ván sau.' : 'Đang chờ chủ phòng bắt đầu...');
    }
    // ném đồ / sticker
    sendFx(fx) {
      const p = { ...fx, from: this.me.id, name: this.me.name };
      this.send('fx', p); this.onFx(p);
    }
    onFx(p) {
      if (!p || !window.Shop || !Shop.BY_ID[p.item]) return;
      if (p.type === 'throw' && p.to) Shop.FX.throwItem(p.item, p.from, p.to);
      else if (p.type === 'sticker') { Shop.FX.stickerPop(p.item, p.from); this.addChat(p.name, '', Shop.FX.stickerHtml(p.item)); }
    }
    retrack() { this.me.frame = Auth.user.frame || ''; this.me.avatar = avatarOf(Auth.user); if (this.ch) this.ch.track(this.meta()); }
    chat(text) {
      text = text.trim().slice(0, 200); if (!text) return;
      this.send('chat', { id: this.me.id, name: this.me.name, text }); this.addChat(this.me.name, text); ChatBub.show(this.me.id, this.me.name, esc(text));
    }
    addChat(name, text, rawHtml) {
      const html = rawHtml ? `<div class="stk-msg"><b>${esc(name)}</b>${rawHtml}</div>` : name ? `<div><b>${esc(name)}</b>${esc(text)}</div>` : `<div class="sys">${esc(text)}</div>`;
      for (const id of ['#popChatLog', '#roomChatLog', '#matchChatLog', '#quizChatLog', '#xqChatLog', '#ldChatLog', '#tpChatLog', '#gwChatLog', '#caChatLog', '#g2ChatLog']) {
        const log = $(id); log.insertAdjacentHTML('beforeend', html);
        while (log.children.length > 80) log.firstChild.remove();
        log.scrollTop = log.scrollHeight;
      }
    }
  }
  // chỉ đổi câu "chờ mọi người" một lần mỗi câu hỏi (tránh nhảy chữ liên tục)
  function newRoundPick(room, s) { if (room._waitMsgRound === s.round) return false; room._waitMsgRound = s.round; return true; }

  /* ================= Bảng xếp hạng ================= */
  async function openLeaderboard(kind = 'wins') {
    openModal('#dlgLeaderboard');
    $$('#lbTabs button').forEach(b => b.classList.toggle('active', b.dataset.lb === kind));
    const pod = $('#podium'), list = $('#lbList');
    if (!ONLINE) { pod.innerHTML = ''; list.innerHTML = `<li class="empty">${offlineHtml()}</li>`; return; }
    pod.innerHTML = ''; list.innerHTML = '<li class="empty">Đang tải...</li>';
    try {
      const { data, error } = await Auth.sb.rpc('get_leaderboard', { p_kind: kind });
      if (error) throw error;
      const rows = data || [];
      const val = r => kind === 'wins' ? r.wins : kind === 'vi' ? r.best_chain_vi : kind === 'quiz' ? r.best_quiz : kind === 'sheep' ? (r.sheep_total || 0) : r.best_chain_en;
      const icon = kind === 'wins' ? '🏆' : kind === 'quiz' ? '⚽' : kind === 'sheep' ? '🐑' : '🔗';
      const top = [rows[1], rows[0], rows[2]];
      pod.innerHTML = rows.length ? top.map((r, i) => {
        const place = [2, 1, 3][i];
        if (!r) return '<div></div>';
        return `<div class="p p${place}"><span class="av ${frameCls(r.frame)}">${avIn(r.avatar || '🐱')}</span><span class="nm">${esc(r.display_name)}</span><span class="score">${icon} ${val(r)}</span><div class="block">${place}</div></div>`;
      }).join('') : '';
      list.innerHTML = rows.length > 3 ? rows.slice(3).map((r, i) => `<li><span class="r">${i + 4}</span><span class="av sm ${frameCls(r.frame)}">${avIn(r.avatar || '🐱')}</span><span>${esc(r.display_name)}</span><span>${icon} ${val(r)}</span></li>`).join('')
        : (rows.length ? '' : '<li class="empty">Chưa có ai. Hãy là người đầu tiên! (tài khoản khách không được xếp hạng)</li>');
    } catch (e) { list.innerHTML = '<li class="empty">Chưa tải được bảng xếp hạng (đã chạy file schema.sql chưa?)</li>'; }
  }

  /* ================= Hồ sơ ================= */
  const canChibi = () => ONLINE && Auth.user && !Auth.user.isGuest;
  function avatarPicker(el, current, onPick, withChibi = false) {
    const cur = normAv(current);
    let html = AVATARS.map(a => `<button type="button" class="img-pick ${a === cur ? 'active' : ''}" data-a="${a}" aria-label="${ANIMAL_EMO[animalNo(a) - 1]}">${avIn(a)}</button>`).join('');
    if (withChibi) {
      const vip = !!(Auth.user && Auth.user.vip);
      html += `<p class="chibi-head">Ảnh VIP <b class="vip-tag">VIP</b> <small>${vip ? 'độc quyền của bạn 👑' : '🔒 ảnh độc quyền, chỉ 1 tài khoản được dùng'}</small></p>`;
      html += `<button type="button" class="chibi-pick vip-pick ${cur === 'v:1' ? 'active' : ''} ${vip ? '' : 'locked vip-locked'}" data-a="v:1" aria-label="Ảnh VIP">${avIn('v:1')}<b class="vip-tag sm">VIP</b>${vip ? '' : '<b class="lock">🔒</b>'}</button>`;
      const open = canChibi();
      html += `<p class="chibi-head">Ảnh chibi ${open ? '<small>dành cho tài khoản đã đăng nhập ✨</small>' : '<small>🔒 Đăng nhập Google hoặc email để mở khóa</small>'}</p>`;
      for (let i = 1; i <= CHIBI_N; i++) {
        const a = 'c:' + i;
        html += `<button type="button" class="chibi-pick ${a === current ? 'active' : ''} ${open ? '' : 'locked'}" data-a="${a}" aria-label="Ảnh chibi ${i}${open ? '' : ' (cần đăng nhập)'}">${avIn(a)}${open ? '' : '<b class="lock">🔒</b>'}</button>`;
      }
    }
    el.innerHTML = html;
    $$('button', el).forEach(b => b.onclick = () => {
      if (b.classList.contains('vip-locked')) return toast('Ảnh VIP độc quyền 👑 chỉ dành cho 1 tài khoản đặc biệt thôi nha!', 3000);
      if (b.classList.contains('locked')) {
        toast('Ảnh chibi chỉ dành cho tài khoản đã đăng nhập. Gắn Google hoặc email ở bên dưới nhé!', 3500);
        const up = $('#upgradeBox'); if (up && !up.hidden) { up.scrollIntoView({ behavior: 'smooth', block: 'center' }); up.classList.remove('flash'); void up.offsetWidth; up.classList.add('flash'); }
        return;
      }
      $$('button', el).forEach(x => x.classList.toggle('active', x === b)); onPick(b.dataset.a);
    });
  }
  async function openProfile() {
    const u = Auth.user; if (!u) return;
    avatarPicker($('#profileAvatars'), avatarOf(u), async a => {
      if ((isChibi(a) && !canChibi()) || (isVip(a) && !(Auth.user && Auth.user.vip))) return;
      try { await Auth.updateProfile({ avatar: a }); refreshUserUI(); Net.retrack && Net.retrack(); } catch (e) { toast(authError(e)); }
    }, true);
    $('#profileName').value = u.name;
    $('#upgradeBox').hidden = !(ONLINE && u.isGuest);
    $('#passwordBox').hidden = !(ONLINE && !u.isGuest && u.email);
    $('#offlineNote').hidden = ONLINE;
    $('#btnSignOut').textContent = u.isGuest ? 'Thoát tài khoản khách (mất tiến trình)' : 'Đăng xuất';
    $('#profileStats').innerHTML = '<div><b>…</b><span>Đang tải</span></div>';
    openModal('#dlgProfile');
    const s = await Stats.get();
    $('#profileStats').innerHTML = [
      ['Trận online', s.games], ['Thắng', s.wins], ['Từ đã nối', s.words],
      ['Chuỗi Việt', Math.max(s.best_chain_vi, Stats.best('vi'))], ['Chuỗi Anh', Math.max(s.best_chain_en, Stats.best('en'))],
      ['Đố vui ⚽', Math.max((s.best_quiz || 0) > 100 ? 0 : (s.best_quiz || 0), Stats.best('quiz'))],
      ['Tỉ lệ thắng', s.games ? Math.round(s.wins / s.games * 100) + '%' : '–'],
      ['Cừu đang có', '🐑 ' + Shop.Wallet.sheep],
    ].map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
  }

  function helpHtml() {
    if (App.kind === 'caro') return `<h3>Cờ Caro</h3>
      <p>Bàn 15×15. Người cầm ✕ đi trước, hai bên lần lượt đặt quân vào ô trống.</p>
      <ul><li>Ai có <b>5 quân liền nhau</b> theo hàng ngang, dọc hoặc chéo trước là thắng.</li>
      <li>Luật Việt Nam: hàng 5 <b>bị chặn cả 2 đầu</b> thì không tính thắng.</li>
      <li>Chơi với máy: Dễ, Bình thường, Khó (máy Khó biết dồn ép liên tục). Được đi lại.</li>
      <li>Chơi online: đúng 2 người, mỗi nước có giới hạn thời gian, hết giờ là thua.</li></ul>`;
    if (App.kind === 'sudoku') return `<h3>Sudoku</h3>
      <p>Điền số 1–9 vào ô trống sao cho mỗi hàng, mỗi cột và mỗi khối 3×3 đều có đủ 1–9, không trùng nhau.</p>
      <ul><li>Bấm ô rồi bấm số (hoặc gõ phím 1–9, phím mũi tên để di chuyển). Số sai hiện màu đỏ và được tính lỗi.</li>
      <li><b>Ghi chú</b>: ghi số nháp nhỏ trong ô (phím N để bật tắt).</li>
      <li><b>Gợi ý</b>: mỗi màn 3 lần, điền đúng ô đang chọn (hoặc ô dễ suy ra nhất).</li>
      <li>4 mức: Dễ (chỉ cần dò số), Vừa (cần loại trừ theo cặp), Khó (cần kỹ thuật bộ ba, X-wing…), Siêu khó (phải thử và sai). Ván dở được lưu lại.</li></ul>`;
    if (App.kind === 'g2048') return `<h3>2048</h3>
      <p>Vuốt (hoặc phím mũi tên / WASD) để dồn tất cả ô về một phía. Hai ô cùng số chạm nhau gộp thành một và cộng điểm.</p>
      <ul><li>Mỗi lượt có ô 2 hoặc 4 mới xuất hiện. Hết chỗ trống và hết cặp gộp được là thua.</li>
      <li>Dễ 5×5, Thường 4×4, Khó 3×3. Tạo được 2048 là thắng, chơi tiếp để phá kỷ lục. Được đi lại 3 lần mỗi ván.</li>
      <li>Online (2–4 người): cùng một bàn và cùng chuỗi ô mới, đua trong ${Math.round((CFG.g2048Seconds || 180) / 60)} phút, ai nhiều điểm nhất thắng.</li></ul>`;
    if (App.kind === 'onet') return `<h3>Tây Du Ký Connect</h3>
      <p>Bấm 2 nhân vật giống nhau để nối và xóa chúng. Đường nối gấp khúc tối đa <b>2 lần rẽ</b>, chỉ đi qua ô trống hoặc vòng ra ngoài mép bàn.</p>
      <ul><li>Bàn 9×16 với ${OT_TYPES} nhân vật Tây Du Ký. Cấp nào cũng cùng bàn và cùng thời gian ${fmtT(CFG.onetSeconds || 360)}. Xóa hết bàn là qua cấp, thời gian còn dư được cộng điểm.</li>
      <li>Cấp càng cao, sau mỗi lần nối các ô càng bị dồn: rơi xuống, bay lên, dồn trái, dồn phải, tách đôi, dồn vào giữa…</li>
      <li>Mỗi cấp có 3 lần <b>Gợi ý</b> và 3 lần <b>Đổi vị trí</b>. Hết đường nối thì bàn tự đổi vị trí miễn phí.</li>
      <li>Hết giờ mất 1 mạng và chơi lại cấp đó. Có 10 mạng.</li>
      <li>Trên điện thoại game chơi màn hình ngang, toàn màn hình.</li></ul>`;
    if (App.kind === 'gw') return `<h3>Đoán Ai</h3>
      <p>Kho ${GW.TOTAL} nhân vật chibi do Tieu Cuu tự vẽ. Mỗi ván bốc ngẫu nhiên 20, 24 hoặc 30 người lên bàn. Bạn và đối thủ mỗi người được giao bí mật 1 nhân vật trên bàn (nhân vật của bạn hiện ở góc trên).</p>
      <ul><li>Đến lượt, chọn <b>1 câu hỏi Có/Không</b> về ngoại hình: giới tính, màu tóc, kiểu tóc, kính, râu, mũ, phụ kiện, màu áo… Máy tự trả lời theo nhân vật bí mật của đối thủ, không ai gian được.</li>
      <li>Bấm vào thẻ để <b>lật úp</b> người không khớp (bấm lần nữa để mở lại). Lười thì bấm <b>⚡ Lật theo câu trả lời</b>.</li>
      <li>Hỏi xong là hết lượt. Khi đã chắc, bấm <b>🎯 Chốt đoán</b> rồi chọn thẻ. <b>Đoán đúng thắng, đoán sai thua luôn</b>.</li>
      <li>Chơi với máy: Dễ (máy hỏi lung tung) hoặc Khó (máy hỏi rất khôn). Chơi online: 2 người, mã phòng như các game khác.</li></ul>`;
    if (App.kind === 'tp') return `<h3>Cờ tỷ phú</h3>
      <p>Bàn 32 ô với các địa danh Việt Nam. Mỗi người bắt đầu với ${TP.START_MONEY}K. Lần lượt đổ 2 xúc xắc và đi theo chiều kim đồng hồ.</p>
      <ul><li>Đi qua ô <b>BẮT ĐẦU</b> nhận ${TP.SALARY}K. Dừng ở đất chưa có chủ thì được mua.</li>
      <li>Dừng ở đất của người khác phải trả tiền thuê. Dừng ở đất của mình (hoặc vừa mua) thì xây nhà ngay trên ô đó, tối đa 3 nhà. Có đủ bộ cùng màu thì lên được khách sạn, và đất trống cũng thu gấp đôi.</li>
      <li>Ra đôi được đổ tiếp. Ra đôi 3 lần liền thì vào tù. Ở tù: đổ đôi, nộp ${TP.JAIL_FINE}K hoặc dùng thẻ để ra.</li>
      <li>Ô <b>Cơ hội</b> và <b>Khí vận</b>: rút thẻ may rủi (thưởng, phạt, dịch chuyển…).</li>
      <li>Thiếu tiền thì tự bán nhà, cầm cố đất. Vẫn không đủ là phá sản.</li></ul>
      <h3>Cách thắng</h3><ul>
      <li>🏘️ <b>Độc quyền 1 dãy:</b> mua hết đất trên một cạnh bàn cờ.</li>
      <li>🏝️ <b>Độc quyền du lịch:</b> sở hữu đủ 4 khu du lịch (Vịnh Hạ Long, Biển Nha Trang, Côn Đảo, Đảo Phú Quốc).</li>
      <li>💸 <b>Các đối thủ phá sản</b> hết.</li>
      <li>Hết ${TP.MAX_ROUNDS} vòng mà chưa ai thắng thì người có tổng tài sản lớn nhất thắng.</li></ul>
      <p class="muted small">Bấm vào ô bất kỳ để xem giá, tiền thuê và chủ sở hữu. Cờ tỷ phú chơi cho vui, không tính cừu 🐑.</p>`;
    if (App.kind === 'ludo') return `<h3>Cờ cá ngựa</h3>
      <p>Mỗi người 4 con ngựa trong chuồng. Lần lượt đổ xúc xắc và đi ngựa theo chiều kim đồng hồ, đi hết một vòng rồi vào đường về đích.</p>
      <ul><li>Đổ được <b>1 hoặc 6</b> mới được xuất ngựa ra ô xuất phát (ô có ngôi sao).</li>
      <li>Đổ <b>1 hoặc 6</b> được đổ thêm một lượt. Đá được ngựa đối thủ hoặc đưa ngựa vào đích cũng được đổ thêm.</li>
      <li><b>Đá ngựa:</b> đi đúng vào ô có ngựa đối thủ thì ngựa đó về chuồng.</li>
      <li><b>Không được nhảy qua</b> ngựa khác đang đứng trên đường, không được đứng chồng lên ngựa nhà.</li>
      <li>Đi hết vòng, ngựa phải dừng <b>đúng ở chân cầu thang</b> (ô ngay trước các bậc 1–5). Ví dụ còn 3 ô mà đổ ra 4 thì con ngựa đó không đi được.</li>
      <li>Lên cầu thang: đứng ở chân, đổ ra số mấy thì lên bậc số đó (đổ 6 là lên thẳng đích). Đang ở bậc 3 thì phải đổ 4, 5 hoặc 6 mới lên tiếp, và không được vượt qua ngựa nhà.</li>
      <li>Thể thức <b>Nhanh</b>: về đích 2 ngựa là thắng. <b>Truyền thống</b>: phải về đủ 4 ngựa.</li>
      <li><b>2 xúc xắc:</b> mỗi viên dùng cho một nước đi riêng (một ngựa đi 2 lần hoặc 2 ngựa khác nhau). Có viên ra 1 hoặc 6 là xuất ngựa được. Ra đôi thì được đổ thêm. Bấm vào ô đích có số để chọn đi bằng viên nào.</li></ul>
      <h3>Chế độ chơi</h3><ul>
      <li><b>Chơi với máy:</b> 2 đến 4 người, bạn chọn màu, còn lại là máy.</li>
      <li><b>Ghép nhanh / Chơi với bạn bè:</b> phòng 2–4 người, mỗi lượt có giới hạn thời gian. Hết giờ máy sẽ tự đi giúp bạn.</li>
      <li>Bật <b>Tự đi</b> nếu muốn máy đi thay bạn. Có 1 nước đi duy nhất thì ngựa tự chạy.</li></ul>
      <p class="muted small">Cờ cá ngựa chỉ để chơi cho vui, không tính cừu 🐑.</p>`;
    if (App.kind === 'xq') return `<h3>Cờ tướng</h3>
      <p>Chiếu bí Tướng đối phương để thắng. Đỏ đi trước. Chạm vào quân của bạn để xem các nước đi được (chấm xanh), rồi chạm vào chấm để đi.</p>
      <ul><li>Tướng 帥/將: đi 1 ô ngang dọc trong cung. Hai Tướng không được nhìn mặt nhau trên cùng một cột trống.</li>
      <li>Sĩ 仕/士: đi chéo 1 ô trong cung. Tượng 相/象: đi chéo 2 ô, bị cản mắt, không qua sông.</li>
      <li>Xe 俥/車: đi thẳng không giới hạn. Pháo 炮/砲: đi như Xe, ăn quân phải nhảy qua đúng 1 quân.</li>
      <li>Mã 傌/馬: đi chữ L, bị cản chân. Tốt 兵/卒: tiến 1 ô, qua sông được đi ngang.</li>
      <li>Hết nước đi cũng là thua. Lặp lại thế cờ 3 lần thì hòa, riêng bên chiếu dai liên tục sẽ bị xử thua.</li></ul>
      <h3>Cờ úp</h3>
      <ul><li>Mọi quân trừ Tướng được úp và xếp ngẫu nhiên vào các vị trí ban đầu.</li>
      <li>Quân úp đi nước đầu theo quân vốn đứng ở ô đó (ví dụ quân úp ở ô Xe thì đi như Xe), đi xong thì lật lên thành quân thật.</li>
      <li>Sĩ và Tượng sau khi lật được đi khắp bàn, không bị giới hạn trong cung hay bên sông.</li>
      <li>Quân úp bị ăn sẽ lộ ra cho cả hai bên thấy.</li></ul>
      <h3>Chế độ chơi</h3><ul>
      <li><b>Chơi với máy:</b> 4 mức Bình thường, Khó, Cao thủ, Đại kiện tướng. Mức nào máy cũng nghĩ khoảng 1,3 giây; mức càng cao máy tính càng sâu và càng ít sai. Có đi lại, gợi ý, lật bàn. Máy không nhìn trộm quân úp.</li>
      <li><b>Cờ thế:</b> 200 thế cờ xếp từ dễ tới khó, chia 5 bậc Nhập môn → Đại sư. Bạn cầm Đỏ đi trước và phải thắng; không giới hạn số nước. Đen cũng đang dọa chiếu hết Đỏ nên phải ép liên tục, đi chậm một nhịp là bị phản đòn. Máy cầm Đen luôn chọn cách chống cự lâu nhất. Đi hỏng thì bày lại, có gợi ý.</li>
      <li><b>Ghép nhanh / Chơi với bạn bè:</b> phòng 2 người, mỗi nước có giới hạn thời gian (hết giờ là thua). Có xin hòa và đầu hàng.</li></ul>
      <p class="muted small">Ký hiệu biên bản: P2-5 (Pháo cột 2 bình sang cột 5), M8.7 (Mã cột 8 tiến), X1/2 (Xe cột 1 thoái 2 bước). Quân úp có dấu "?".</p>`;
    if (App.kind === 'quiz') return `<h3>Đố vui</h3>
      <p>Mỗi ván ${CFG.quizQuestions || 25} câu trắc nghiệm, mỗi câu ${CFG.quizSeconds || 10} giây. Mỗi câu là một quả phạt đền ⚽.</p>
      <p class="eg">Ai trả lời ĐÚNG nhanh nhất: sút tung lưới, +1 bàn.<br>Ai trả lời SỚM NHẤT mà sai: thủ môn bắt bóng, bị loại 🟥.</p>
      <p>Người còn trụ lại với nhiều bàn thắng nhất sau ${CFG.quizQuestions || 25} câu là nhà vô địch. Nếu chỉ còn một người chưa bị loại, người đó thắng luôn.</p>
      <ul><li>Chủ đề: Việt Nam, Khoa học, Thế giới, Thiên nhiên, Ca dao – thành ngữ, Đố mẹo, Thể thao – giải trí, Từ vựng Anh, Toán tư duy, hoặc Tổng hợp.</li>
      <li>Câu Từ vựng Anh lấy từ cùng bộ từ điển Anh–Việt của game nối từ.</li></ul>
      <h3>Chế độ chơi</h3><ul>
      <li><b>Chơi đơn:</b> đá luân lưu một mình, đúng là vào lưới, sai thì thủ môn bắt. Phá kỷ lục số bàn thắng.</li>
      <li><b>Ghép nhanh:</b> ghép 2–${MAXP} người, cùng trả lời một câu hỏi.</li>
      <li><b>Chơi với bạn bè:</b> phòng 2–${MAXP} người, chủ phòng chọn chủ đề và thời gian mỗi câu.</li></ul>`;
    const vi = App.lang === 'vi';
    return (vi ? `<h3>Nối từ Tiếng Việt</h3>
      <p>Nhập một <b>từ ghép 2 tiếng</b> bắt đầu bằng tiếng cuối của từ trước.</p>
      <p class="eg">học sinh → sinh viên → viên chức</p>
      <ul><li>Chỉ cần gõ tiếng thứ hai (ví dụ gõ "viên"), hoặc gõ cả từ.</li>
      <li>Từ phải có nghĩa, có trong từ điển. Không lặp lại từ đã dùng.</li>
      <li>Không được đảo ngược từ vừa dùng (sinh học → học sinh).</li></ul>`
      : `<h3>Nối từ Tiếng Anh</h3>
      <p>Nhập một <b>từ tiếng Anh có nghĩa</b> bắt đầu bằng chữ cái cuối của từ trước.</p>
      <p class="eg">apple → egg → green</p>
      <ul><li>Không chấp nhận từ vô nghĩa hay viết tắt (ya, po, pu, tv…). Từ ngắn có nghĩa như go, do, up vẫn được.</li>
      <li>Chấp nhận số nhiều và động từ chia: cats, cities, played, running, went, children.</li>
      <li>Mỗi từ hiện phiên âm và nghĩa tiếng Việt, bấm loa để nghe đọc.</li></ul>`) +
      `<h3>Chế độ chơi</h3><ul>
      <li><b>Chơi đơn:</b> nối liên tục với máy, mỗi lượt ${CFG.soloSeconds || 30} giây, có ${CFG.hintsPerGame ?? 3} lần gợi ý. Phá kỷ lục của chính bạn!</li>
      <li><b>Ghép nhanh:</b> tự động ghép 2–${MAXP} người đang chờ.</li>
      <li><b>Chơi với bạn bè:</b> tạo phòng tối đa ${MAXP} người, gửi mã 5 số cho bạn bè.</li>
      <li>Ván online: hết giờ hoặc chịu thua là bị loại, người cuối cùng còn lại thắng.</li></ul>`;
  }

  function authError(e) {
    const m = (e && e.message) || String(e);
    if (/Anonymous sign-ins are disabled/i.test(m)) return 'Chưa bật "Anonymous sign-ins" trong Supabase (xem README).';
    if (/Invalid login credentials/i.test(m)) return 'Sai email hoặc mật khẩu.';
    if (/already registered|already been registered/i.test(m)) return 'Email này đã được đăng ký.';
    if (/provider is not enabled|Unsupported provider/i.test(m)) return 'Web chưa bật đăng nhập Google (chủ web cần cấu hình Google trong Supabase).';
    if (/Manual linking is disabled/i.test(m)) return 'Web chưa cho gắn tài khoản (chủ web cần bật "Allow manual linking" trong Supabase).';
    if (/rate limit|too many/i.test(m)) return 'Gửi email quá nhiều lần, chờ khoảng 1 giờ rồi thử lại nhé.';
    if (/Email logins are disabled|Signups not allowed/i.test(m)) return 'Web chưa bật đăng nhập bằng email (chủ web cần bật trong Supabase).';
    if (/invalid.*email|Unable to validate email/i.test(m)) return 'Email không hợp lệ, kiểm tra lại giúp mình nhé.';
    if (/Password should be/i.test(m)) return 'Mật khẩu cần ít nhất 6 ký tự.';
    return m;
  }

  /* ================= Gắn sự kiện ================= */
  function bind() {
    const name = CFG.appName || 'Tieu Cuu';
    $('#brandName').textContent = name; document.title = name + "'s Game";
    $('#brandLink').onclick = e => { e.preventDefault(); location.reload(); };

    $$('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
    $$('dialog.modal').forEach(d => d.addEventListener('click', e => { if (e.target === d && d.id !== 'dlgWelcome' && d.id !== 'dlgResult') d.close(); }));
    $('#dlgWelcome').addEventListener('cancel', e => e.preventDefault());

    // Chào / đăng nhập
    let pickAvatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
    avatarPicker($('#welcomeAvatars'), pickAvatar, a => { pickAvatar = a; });
    $('#welcomeAuth').hidden = !ONLINE;
    $('#btnGuest').onclick = async () => {
      const b = $('#btnGuest'); b.disabled = true;
      try { await Auth.guest($('#guestName').value, pickAvatar); closeModal('#dlgWelcome'); afterLogin(); }
      catch (e) { toast(authError(e), 5000); } finally { b.disabled = false; }
    };
    $('#guestName').onkeydown = e => { if (e.key === 'Enter') $('#btnGuest').click(); };
    $('#btnShowLogin').onclick = () => { $('#authForm').hidden = false; $('#btnShowLogin').hidden = true; $('#authEmail').focus(); };
    let authMode = 'login';
    $$('[data-authtab]').forEach(t => t.onclick = () => {
      authMode = t.dataset.authtab;
      $$('[data-authtab]').forEach(x => x.classList.toggle('active', x === t));
      $('#signupNameField').hidden = authMode !== 'signup';
      $('#authSubmit').textContent = authMode === 'signup' ? 'Tạo tài khoản' : 'Đăng nhập';
    });
    $('#authForm').onsubmit = async e => {
      e.preventDefault();
      const email = $('#authEmail').value.trim(), pass = $('#authPass').value;
      $('#authSubmit').disabled = true;
      try {
        if (authMode === 'signup') {
          const r = await Auth.signUp(email, pass, $('#authName').value.trim() || $('#guestName').value.trim(), pickAvatar);
          if (r === 'confirm') return toast('Kiểm tra email để xác nhận tài khoản rồi đăng nhập.', 6000);
        } else await Auth.signIn(email, pass);
        closeModal('#dlgWelcome'); afterLogin();
      } catch (err) { toast(authError(err), 5000); } finally { $('#authSubmit').disabled = false; }
    };
    $('#btnGoogle').onclick = () => Auth.google().catch(e => toast(authError(e), 5000));

    // Thanh trên
    $('#btnLeaderboard').onclick = () => openLeaderboard('wins');
    $('#btnFeedback').onclick = () => Feedback.open();
    $('#fbForm').onsubmit = e => Feedback.send(e);
    $('#btnShop').onclick = () => { if (!Auth.user) return openModal('#dlgWelcome'); Shop.open(); };
    // bấm vào ảnh đại diện bạn bè trong phòng để ném đồ
    document.addEventListener('click', e => {
      const r = Room.current; if (!r) return;
      const st = e.target.closest('[data-sticker]');
      if (st) { e.preventDefault(); return Shop.stickerMenu(st, id => r.sendFx({ type: 'sticker', item: id })); }
      const av = e.target.closest('#panel [data-pid]'); if (!av) return;
      const pid = av.dataset.pid, m = r.members.find(x => x.id === pid);
      if (!m || pid === r.me.id) return;
      Shop.throwMenu(av, m.name, id => r.sendFx({ type: 'throw', item: id, to: pid }), { label: `👤 ${m.name} · kết bạn, tắt tiếng…`, onClick: () => PlayerCard.open(m) });
    });
    $$('#lbTabs button').forEach(b => b.onclick = () => openLeaderboard(b.dataset.lb));
    $('#btnChat').onclick = () => (Net.chatOpen ? Net.closeChat() : Net.openChat());
    $('#btnFriends').onclick = () => Friends.open();
    $$('#frTabs button').forEach(b => b.onclick = () => { Friends.tab = b.dataset.ft; Friends.render(); });
    ['#globalChatLog', '#onlineList'].forEach(sel => $(sel).addEventListener('click', e => {
      const t = e.target.closest('[data-card]'); if (!t) return;
      const id = t.dataset.card, p = Net.people.get(id); if (p) PlayerCard.open(p);
    }));
    $('#btnVMic').onclick = () => Voice.setMic(!Voice.mic);
    $('#btnRoomChat').onclick = () => RoomChat.toggle();
    $('#btnRoomChatClose').onclick = () => RoomChat.close();
    $('#dmForm').onsubmit = e => { e.preventDefault(); const i = $('#dmText'); DM.send(i.value); i.value = ''; };
    $('#btnDmClose').onclick = () => { const id = DM.openId; DM.close(); if (id) DM.removeHead(id); };
    $('#btnDmMin').onclick = () => DM.close();
    $('#btnDmStk').onclick = e => Shop.stickerMenu(e.currentTarget, id => DM.send('::' + id));
    $('#btnDmBell').onclick = () => { try { Notification.requestPermission().then(p => { $('#btnDmBell').hidden = true; if (p === 'granted') toast('Đã bật thông báo tin nhắn 🔔'); }); } catch { /* bỏ qua */ } };
    $('#dmWho').onclick = () => { if (DM.openId) PlayerCard.open(DM.person(DM.openId)); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && DM.openId && !$('#dmWin').hidden) DM.open(DM.openId); });
    window.addEventListener('resize', () => DM.renderHeads());
    document.addEventListener('pointerdown', () => Voice.unlock(), { capture: true });
    $('#btnVSpk').onclick = () => Voice.setSpk(!Voice.spk);
    $('#btnCloseChat').onclick = () => Net.closeChat();
    $$('#chatTabs button').forEach(b => b.onclick = () => {
      $$('#chatTabs button').forEach(x => x.classList.toggle('active', x === b));
      $('#globalChatLog').hidden = b.dataset.ct !== 'msgs'; $('#onlineList').hidden = b.dataset.ct !== 'online';
      $('#globalChatForm').hidden = b.dataset.ct !== 'msgs';
    });
    $('#globalChatForm').onsubmit = e => { e.preventDefault(); const i = $('input', e.target); Net.send(i.value); i.value = ''; };
    $('#btnSettings').onclick = () => openModal('#dlgSettings');
    $('#btnProfile').onclick = openProfile;

    // Cài đặt
    $$('#themeTabs button').forEach(b => b.onclick = () => { Settings.v.theme = b.dataset.theme; Settings.save(); });
    $('#setSound').onchange = e => { Settings.v.sound = e.target.checked; Settings.save(); };
    $('#setVolume').oninput = e => { Settings.v.volume = +e.target.value; Settings.save(); };
    $('#setVolume').onchange = () => Sfx.ok();
    $('#setSpeak').onchange = e => { Settings.v.speak = e.target.checked; Settings.save(); };
    $('#setFun').onchange = e => { Settings.v.fun = e.target.checked; Settings.save(); };
    $('#btnMute').onclick = () => { Settings.v.sound = !Settings.v.sound; Settings.save(); };

    // Khung game
    $('#btnGamePicker').onclick = () => {
      if (App.busy === 'queue') return toast('Hãy hủy tìm trận trước khi đổi game');
      const r = Room.current;
      if (App.busy === 'room' && r) {
        if (r.opts.quick) return toast('Trận ghép nhanh không đổi game được');
        if (!r.isHost) return toast('Chỉ chủ phòng được đổi game');
        if (r.state && r.state.status !== 'waiting') return toast('Đang chơi, hết ván rồi đổi game nhé');
      }
      openModal('#dlgGames');
    };
    $('#btnHelp').onclick = () => { $('#helpBody').innerHTML = helpHtml(); openModal('#dlgHelp'); };
    $$('#modeTabs button').forEach(b => b.onclick = () => setMode(b.dataset.mode));

    // Chơi
    $('#btnStartSolo').onclick = () => Solo.start();
    $('#btnHint').onclick = () => Solo.hint();
    $('#answerForm').onsubmit = e => {
      e.preventDefault();
      const raw = $('#answerInput').value; if (!raw.trim()) return;
      if (Room.current && Room.current.view === 'play') Room.current.submit(raw); else Solo.submit(raw);
    };
    $('#btnFlag').onclick = () => {
      if (Room.current && Room.current.view === 'play') { if (confirm('Chịu thua ván này?')) Room.current.giveUp(); }
      else if (Solo.s && Solo.s.status === 'playing') Solo.over('flag');
    };
    $('#btnLeaveMatch').onclick = () => {
      const r = Room.current; if (!r) return;
      const s = r.state, meP = s && s.players.find(p => p.id === r.me.id);
      if (s && s.status === 'playing' && meP && meP.alive) { if (!confirm('Rời trận sẽ bị tính là thua. Tiếp tục?')) return; r.giveUp(); }
      r.leave();
    };

    // Báo từ thiếu: lưu lên Supabase (bảng word_reports) để chủ web xem và bổ sung
    $('#btnReportWord').onclick = async () => {
      const r = Play.reportWord; if (!r) return;
      $('#reportRow').hidden = true;
      try {
        if (ONLINE) { const { error } = await Auth.sb.from('word_reports').insert({ word: r.word, lang: r.lang, name: Auth.user.name }); if (error) throw error; }
        else store.set('hp_reports', store.get('hp_reports', []).concat([{ ...r, at: Date.now() }]).slice(-200));
        toast(Fun.on() ? `Đã ghi nhận "${r.word}" rồi nha ${Math.random() < .5 ? 'ní' : 'fen'} 📝 Cảm ơn nhiều!` : `Đã ghi nhận "${r.word}". Cảm ơn bạn!`, 3500);
      } catch (e) { toast('Chưa gửi được, thử lại sau nhé (đã chạy schema.sql mới chưa?)', 4000); }
    };

    // Sudoku
    $('#btnSdStart').onclick = () => Sudoku.start(false);
    $('#btnSdResume').onclick = () => Sudoku.start(true);
    $('#btnSdErase').onclick = () => Sudoku.erase();
    $('#btnSdUndo').onclick = () => Sudoku.undoMove();
    $('#btnSdHint').onclick = () => Sudoku.hint();
    $('#btnSdNote').onclick = () => { Sudoku.note = !Sudoku.note; Sudoku.s && Sudoku.render(); };
    $('#btnSdBack').onclick = () => Sudoku.ready();
    // 2048
    $('#btnG2Start').onclick = () => G2Solo.start();
    $('#btnG2Undo').onclick = () => G2Solo.undo();
    $('#btnG2New').onclick = () => { const r = Room.current; if (r && r.view === 'g2048') { if (confirm('Rời phòng?')) r.leave(); } else G2Solo.start(); };
    {
      let sx = 0, sy = 0, on = false;
      const bd = $('#g2Board');
      bd.addEventListener('pointerdown', e => { on = true; sx = e.clientX; sy = e.clientY; });
      bd.addEventListener('pointerup', e => {
        if (!on) return; on = false;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
        g2Move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      });
      bd.addEventListener('pointercancel', () => on = false);
    }
    setInterval(() => {
      const r = Room.current; if (!r || r.view !== 'g2048' || !r._g2Clock || !r._g2Clock.playing) return;
      const sec = Math.max(0, Math.ceil((r._g2Clock.ms - (Date.now() - r._g2Clock.at)) / 1000));
      $('#g2Clock').textContent = fmtT(sec); $('#g2Clock').classList.toggle('low', sec <= 15);
    }, 250);
    // Tây Du Ký Connect
    $('#btnOtStart').onclick = () => Onet.start();
    $('#btnOtHint').onclick = () => Onet.hint();
    $('#btnOtShuffle').onclick = () => Onet.shuffle();
    $('#btnOtPause').onclick = () => Onet.pause(true);
    $('#btnOtResume').onclick = () => Onet.pause(false);
    $('#btnOtQuit').onclick = () => { if (confirm('Thoát ván này?')) Onet.ready(); };
    $('#btnOtRotQuit').onclick = () => { if (confirm('Thoát ván này?')) Onet.ready(); };
    $('#btnOtFull').onclick = () => Onet.goFull().then(ok => { if (!ok) $('#otRotTip').textContent = 'Máy này không tự xoay được. Bạn tắt Khóa xoay màn hình rồi xoay ngang điện thoại nhé.'; setTimeout(() => Onet.orient(), 300); });
    if (!document.documentElement.requestFullscreen) $('#btnOtFull').hidden = true;
    // iPhone: chặn phóng to bằng 2 ngón / chạm 2 lần khi đang chơi toàn màn hình
    ['gesturestart', 'gesturechange'].forEach(ev => document.addEventListener(ev, e => { if (document.body.classList.contains('ot-immersive')) e.preventDefault(); }, { passive: false }));
    $('#otPlay').addEventListener('dblclick', e => e.preventDefault());
    $('#otPlay').addEventListener('touchmove', e => { if (document.body.classList.contains('ot-immersive') && e.touches.length > 1) e.preventDefault(); }, { passive: false });
    const otResize = () => { if (Onet.s && !$('#otPlay').hidden) Onet.orient(); };
    window.addEventListener('resize', otResize); window.addEventListener('orientationchange', () => setTimeout(otResize, 250));
    document.addEventListener('fullscreenchange', () => setTimeout(otResize, 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden && Onet.s && !Onet.s.over && !$('#view-onet').hidden && !$('#otPlay').hidden) Onet.pause(true); });
    // phím tắt cho Sudoku và 2048
    document.addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return;
      if (!$('#view-sudoku').hidden && !$('#sdPlay').hidden && Sudoku.s) {
        const k = e.key;
        if (/^[1-9]$/.test(k)) { Sudoku.input(+k); e.preventDefault(); }
        else if (k === 'Backspace' || k === 'Delete' || k === '0') { Sudoku.erase(); e.preventDefault(); }
        else if (k === 'ArrowUp') { Sudoku.move(-1, 0); e.preventDefault(); } else if (k === 'ArrowDown') { Sudoku.move(1, 0); e.preventDefault(); }
        else if (k === 'ArrowLeft') { Sudoku.move(0, -1); e.preventDefault(); } else if (k === 'ArrowRight') { Sudoku.move(0, 1); e.preventDefault(); }
        else if (k === 'n' || k === 'N') { Sudoku.note = !Sudoku.note; Sudoku.render(); }
        return;
      }
      if (!$('#view-g2048').hidden && !$('#g2Play').hidden) {
        const m = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' }[e.key];
        if (m) { e.preventDefault(); g2Move(m); }
      }
    });

    // Caro
    $('#btnCaStart').onclick = () => CaSolo.start();
    $('#btnCaUndo').onclick = () => CaSolo.undo();
    $('#btnCaQuit').onclick = () => { const r = Room.current; if (r && r.view === 'caro') { if (confirm('Bỏ cuộc? Bạn sẽ bị tính là thua.')) r.giveUp(); } else CaSolo.quit(); };
    $('#btnCaNew').onclick = () => { const r = Room.current; if (r && r.view === 'caro') { if (confirm('Rời phòng?')) r.leave(); } else CaSolo.ready(); };
    setInterval(() => {
      const r = Room.current, el = $('[data-caclock]');
      if (!r || r.view !== 'caro' || !r._caClock || !r._caClock.playing || !el) return;
      const sec = Math.max(0, Math.ceil((r._caClock.ms - (Date.now() - r._caClock.at)) / 1000));
      el.textContent = sec + 's'; el.classList.toggle('low', sec <= 5);
    }, 250);

    // Đoán Ai
    $('#btnGwStart').onclick = () => GwSolo.start();
    $('#btnGwAll').onclick = () => GwAll.open();
    $('#btnGwMore').onclick = () => GwAll.more();
    $('#btnGwAuto').onclick = () => GwView.autoFlip();
    $('#btnGwReset').onclick = () => GwView.resetAll();
    $('#btnGwGuess').onclick = () => GwView.toggleGuess();
    $('#btnGwQuit').onclick = () => { const r = Room.current; if (r && r.view === 'gw') { if (confirm('Bỏ cuộc? Bạn sẽ bị tính là thua.')) r.giveUp(); } else GwSolo.quit(); };
    $$('#roomGwN button').forEach(b => b.onclick = () => {
      const r = Room.current; if (!r) return;
      if (!r.isHost) return toast('Chỉ chủ phòng được đổi cài đặt');
      store.set('hp_gw_rn', +b.dataset.n); r.hostSettings({ gwn: +b.dataset.n });
    });
    setInterval(() => {
      const r = Room.current, el = $('[data-gwclock]');
      if (!r || r.view !== 'gw' || !r._gwClock || !r._gwClock.playing || !el) return;
      const sec = Math.max(0, Math.ceil((r._gwClock.ms - (Date.now() - r._gwClock.at)) / 1000));
      el.textContent = sec + 's'; el.classList.toggle('low', sec <= 5);
    }, 250);
    $('#btnGwNew').onclick = () => { const r = Room.current; if (r && r.view === 'gw') { if (confirm('Rời phòng?')) r.leave(); } else GwSolo.ready(); };

    // Cờ tỷ phú
    $('#btnTpStart').onclick = () => TpSolo.start();
    $('#btnTpAuto').onclick = () => { TpSolo.toggleAuto(); const r = Room.current; if (r && r.view === 'tp' && r.state) r.renderTp(r.state, r._tpClock ? r._tpClock.ms - (Date.now() - r._tpClock.at) : 0); };
    $('#btnTpQuit').onclick = () => { const r = Room.current; if (r && r.view === 'tp') { if (confirm('Bỏ cuộc? Bạn sẽ bị tính là phá sản.')) r.giveUp(); } else TpSolo.quit(); };
    $('#btnTpNew').onclick = () => { const r = Room.current; if (r && r.view === 'tp') { if (confirm('Rời phòng?')) r.leave(); } else TpSolo.ready(); };
    setInterval(() => {
      const r = Room.current, el = $('[data-tpclock]');
      if (!r || r.view !== 'tp' || !r._tpClock || !el) return;
      const sec = Math.max(0, Math.ceil((r._tpClock.ms - (Date.now() - r._tpClock.at)) / 1000));
      el.textContent = sec + 's'; el.classList.toggle('low', sec <= 5);
    }, 250);

    // Cờ cá ngựa
    $('#btnLdStart').onclick = () => LdSolo.start();
    $('#btnLdRoll').onclick = () => { const r = Room.current; if (r && r.view === 'ludo') r.ldRoll(); else LdSolo.roll(); };
    $('#btnLdAuto').onclick = () => { LdSolo.toggleAuto(); const r = Room.current; if (r && r.view === 'ludo' && r.state) r.renderLd(r.state, r._ldClock ? r._ldClock.ms - (Date.now() - r._ldClock.at) : 0); };
    $('#btnLdQuit').onclick = () => { const r = Room.current; if (r && r.view === 'ludo') { if (confirm('Bỏ cuộc ván này? Ngựa của bạn sẽ rút khỏi bàn.')) r.giveUp(); } else LdSolo.quit(); };
    $('#btnLdNew').onclick = () => { const r = Room.current; if (r && r.view === 'ludo') { if (confirm('Rời phòng?')) r.leave(); } else LdSolo.ready(); };
    $$('#roomDiceN button').forEach(b => b.onclick = () => {
      const r = Room.current; if (!r) return;
      if (!r.isHost) return toast('Chỉ chủ phòng được đổi cài đặt');
      store.set('hp_ld_d', +b.dataset.d); r.hostSettings({ nd: +b.dataset.d });
    });
    $$('#roomGoal button').forEach(b => b.onclick = () => {
      const r = Room.current; if (!r) return;
      if (!r.isHost) return toast('Chỉ chủ phòng được đổi cài đặt');
      store.set('hp_ld_g', +b.dataset.g); r.hostSettings({ goal: +b.dataset.g });
    });
    // đồng hồ lượt cá ngựa
    setInterval(() => {
      const r = Room.current, el = $('[data-ldclock]');
      if (!r || r.view !== 'ludo' || !r._ldClock || !el) return;
      const sec = Math.max(0, Math.ceil((r._ldClock.ms - (Date.now() - r._ldClock.at)) / 1000));
      el.textContent = sec + 's'; el.classList.toggle('low', sec <= 5);
    }, 250);

    // Cờ tướng
    $('#btnXqStart').onclick = () => XqSolo.start();
    $('#btnXqUndo').onclick = () => XqPz.active ? XqPz.retry() : XqSolo.undo();
    $('#btnXqHint').onclick = () => XqPz.active ? XqPz.hint() : XqSolo.hint();
    $('#btnXqNew').onclick = () => XqSolo.ready();
    $('#btnPzNext').onclick = () => XqPz.s && XqPz.start(XqPz.s.i + 1);
    $('#btnPzContinue').onclick = () => XqPz.load().then(() => XqPz.start(Math.min(XqPz.unlockedUpTo(), XqPz.data.length - 1)));
    $('#btnXqFlip').onclick = () => {
      XqView.flipped = !XqView.flipped; XqView.lastAnimKey = 'flip' + Date.now();
      const r = Room.current;
      if (r && r.view === 'xq') { const c = r._xqClock || { ms: 0, at: Date.now() }; r.renderXq(r.state, c.ms - (Date.now() - c.at)); }
      else if (XqSolo.s) XqSolo.update();
    };
    $('#btnXqResign').onclick = () => {
      const r = Room.current;
      if (r && r.view === 'xq') { if (confirm('Đầu hàng ván này?')) r.giveUp(); }
      else XqSolo.resign();
    };
    $('#btnXqDraw').onclick = () => Room.current && Room.current.xqDraw();
    $$('#roomVariant button').forEach(b => b.onclick = () => {
      const r = Room.current; if (!r) return;
      if (!r.isHost) return toast('Chỉ chủ phòng được đổi cài đặt');
      store.set('hp_xq_v', b.dataset.v); r.hostSettings({ variant: b.dataset.v });
    });
    // đồng hồ đếm giờ nước đi (cờ tướng online)
    setInterval(() => {
      const r = Room.current; if (!r || r.view !== 'xq' || !r._xqClock || !r._xqClock.playing) return;
      const c = r._xqClock, left = Math.max(0, Math.ceil((c.ms - (Date.now() - c.at)) / 1000));
      const el = document.querySelector(`#view-xq .clock[data-clock="${c.side}"]`);
      if (el) { el.textContent = left + 's'; el.classList.toggle('low', left <= 10); if (left <= 5 && left > 0 && el.dataset.t !== String(left)) { el.dataset.t = left; Sfx.tick(); } }
    }, 250);

    // Đố vui
    $('#btnQuizStart').onclick = () => QuizSolo.start();
    $('#btnQuizNext').onclick = () => QuizSolo.next();
    $('#btnQuizQuit').onclick = () => QuizSolo.quit();
    $('#btnLeaveQuiz').onclick = () => { const r = Room.current; if (r && confirm('Rời trận đố vui?')) r.leave(); };
    $('#roomCat').innerHTML = Quiz.CATS.map(c => `<option value="${c.id}">${c.icon} ${esc(c.name)}</option>`).join('');
    $('#roomCat').onchange = e => { const r = Room.current; if (r && r.isHost) { store.set('hp_qcat', e.target.value); r.hostSettings({ cat: e.target.value }); } };
    document.addEventListener('keydown', e => {
      if (!$('#view-quiz').hidden && /^[1-4]$/.test(e.key) && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
        const b = $$('#qAnswers button')[+e.key - 1]; if (b && !b.disabled) b.click();
      }
    });

    // Ghép nhanh
    $('#btnFindMatch').onclick = () => Quick.find();
    $('#btnCancelMatch').onclick = () => Quick.cancel();

    // Bạn bè / phòng
    $('#btnCreateRoom').onclick = () => Room.join(Room.newCode(), { create: true });
    $('#joinForm').onsubmit = e => { e.preventDefault(); Room.join($('#joinCode').value); $('#joinCode').value = ''; };
    const times = CFG.turnSecondsOptions || [10, 15, 20, 30];
    $('#roomTime').innerHTML = times.map(t => `<button data-s="${t}">${t}s</button>`).join('');
    $$('#roomTime button').forEach(b => b.onclick = () => {
      const r = Room.current; if (!r) return;
      if (!r.isHost) return toast('Chỉ chủ phòng được đổi cài đặt');
      r.hostSettings({ turnSeconds: +b.dataset.s });
    });
    $('#roomPublic').onchange = e => { const r = Room.current; if (r && r.isHost) r.hostSettings({ isPublic: e.target.checked }); };
    $('#btnStartRoom').onclick = () => Room.current && Room.current.hostStart();
    $('#btnLeaveRoom').onclick = () => Room.current && Room.current.leave();
    const copyInvite = async () => {
      const url = location.origin + location.pathname + '#/phong/' + Room.current.code;
      try { await navigator.clipboard.writeText(url); toast('Đã sao chép link mời!'); } catch { toast(url, 6000); }
    };
    $('#roomCode').onclick = copyInvite; $('#btnCopyLink').onclick = copyInvite;
    $$('[data-roomchat]').forEach(f => f.onsubmit = e => { e.preventDefault(); const i = $('input', f); Room.current && Room.current.chat(i.value); i.value = ''; });

    // Hồ sơ
    $('#btnSaveName').onclick = async () => { try { await Auth.updateProfile({ name: $('#profileName').value }); refreshUserUI(); toast('Đã đổi tên'); } catch (e) { toast(authError(e)); } };
    $('#linkEmailForm').onsubmit = async e => {
      e.preventDefault();
      try { await Auth.linkEmail($('#linkEmail').value.trim()); toast('Đã gửi email xác nhận. Bấm link trong email rồi đặt mật khẩu trong Hồ sơ.', 7000); }
      catch (err) { toast(authError(err), 5000); }
    };
    $('#btnLinkGoogle').onclick = () => Auth.linkGoogle().catch(e => toast(authError(e), 5000));
    $('#passwordForm').onsubmit = async e => {
      e.preventDefault();
      try { await Auth.setPassword($('#newPassword').value); $('#newPassword').value = ''; toast('Đã lưu mật khẩu'); } catch (err) { toast(authError(err), 5000); }
    };
    const signOut = async () => {
      if (Auth.user && Auth.user.isGuest && !confirm('Tài khoản khách sẽ mất toàn bộ tiến trình. Thoát?')) return;
      closeModal('#dlgProfile'); closeModal('#dlgSettings');
      if (Room.current) Room.current.leave(true); Quick.leaveQueue(); setBusy(null);
      await Shop.Wallet.flush(); Net.stop(); DM.stop(); await Auth.signOut();
      Object.assign(Shop.Wallet, { sheep: 0, items: new Set(), frame: '', loaded: false }); Shop.Wallet.ui();
      refreshUserUI(); setMode('solo'); openModal('#dlgWelcome');
    };
    $('#btnSignOut').onclick = signOut; $('#btnSignOut2').onclick = signOut;

    window.addEventListener('hashchange', () => {
      const m = location.hash.match(/^#\/phong\/(\d{5})$/);
      if (m && Auth.user && (!Room.current || Room.current.code !== m[1])) Room.join(m[1]);
    });
    window.addEventListener('beforeunload', () => { if (Room.current) Room.current.leave(true); Quick.leaveQueue(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) Shop.Wallet.flush(); });
  }

  function afterLogin() {
    refreshUserUI();
    Shop.Wallet.load().then(() => { refreshUserUI(); Net.retrack(); });
    Net.start(); Friends.load();
    const m = location.hash.match(/^#\/phong\/(\d{5})$/);
    if (m) Room.join(m[1]);
  }

  /* ================= Góp ý: gửi về email chủ web (FormSubmit) + lưu bảng feedback trên Supabase ================= */
  const Feedback = {
    open() {
      $('#fbName').value = Auth.user ? Auth.user.name : '';
      $('#fbMsg').value = ''; $('#fbStatus').textContent = '';
      openModal('#dlgFeedback'); setTimeout(() => $('#fbMsg').focus(), 60);
    },
    async send(e) {
      e.preventDefault();
      const msg = $('#fbMsg').value.trim();
      if (msg.length < 5) return toast('Bạn viết thêm chút nữa nha (ít nhất 5 ký tự)');
      const last = store.get('hp_fb_at', 0);
      if (Date.now() - last < 30000) return toast('Bạn vừa gửi rồi, chờ 30 giây nhé');
      const data = {
        _subject: `[Tieu Cuu] ${$('#fbType').value} từ ${$('#fbName').value || 'Ẩn danh'}`,
        loai: $('#fbType').value, ten: $('#fbName').value.slice(0, 40), lien_he: $('#fbContact').value.slice(0, 80),
        noi_dung: msg.slice(0, 2000), game: App.game.name, che_do: App.mode, trang: location.href,
        thiet_bi: navigator.userAgent.slice(0, 200), luc: new Date().toLocaleString('vi-VN'), _template: 'table', _captcha: 'false',
      };
      const btn = $('#fbSend'); btn.disabled = true; $('#fbStatus').textContent = 'Đang gửi...';
      // gửi song song email (FormSubmit) + lưu Supabase; cái nào xong trước báo thành công luôn, không bắt chờ
      const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(false), ms))]);
      const mail = CFG.web3formsKey ? (async () => {
        // Web3Forms: gửi thẳng vào email đã đăng ký key, không cần bấm kích hoạt
        try {
          const r = await fetch('https://api.web3forms.com/submit', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ access_key: CFG.web3formsKey, subject: data._subject, from_name: 'Tieu Cuu', 'Loại': data.loai, 'Tên': data.ten || 'Ẩn danh',
              'Liên hệ': data.lien_he || '(không để lại)', 'Nội dung': data.noi_dung, 'Game': data.game, 'Chế độ': data.che_do, 'Trang': data.trang, 'Thiết bị': data.thiet_bi, 'Lúc': data.luc }) });
          const j = await r.json().catch(() => ({}));
          if (!j.success) { console.warn('Web3Forms chưa gửi được:', j.message || r.status); return false; }
          return true;
        } catch (err) { console.warn('Web3Forms', err); return false; }
      })() : !CFG.feedbackEmail ? Promise.resolve(false) : (async () => {
        try {
          const r = await fetch('https://formsubmit.co/ajax/' + encodeURIComponent(CFG.feedbackEmail), {
            method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
          const j = await r.json().catch(() => ({}));
          // FormSubmit trả success:"false" khi email chưa bấm kích hoạt (Activate)
          if (String(j.success) !== 'true') { console.warn('FormSubmit chưa gửi được:', j.message || r.status); return false; }
          return true;
        } catch (err) { console.warn('FormSubmit', err); return false; }
      })();
      const db = !(ONLINE && Auth.sb) ? Promise.resolve(false) : (async () => {
        try {
          const { error } = await Auth.sb.from('feedback').insert({ kind: data.loai, name: data.ten || null, contact: data.lien_he || null, message: data.noi_dung, game: data.game, device: data.thiet_bi });
          return !error;
        } catch (err) { console.warn('feedback', err); return false; }
      })();
      const firstOk = new Promise(res => { let n = 0; const done = v => { if (v) res(true); else if (++n === 2) res(false); }; mail.then(done); db.then(done); });
      const ok = await withTimeout(firstOk, 8000);
      btn.disabled = false;
      if (!ok) { $('#fbStatus').textContent = 'Chưa gửi được, bạn thử lại sau nhé.'; return; }
      store.set('hp_fb_at', Date.now());
      closeModal('#dlgFeedback');
      toast(Fun.on() ? `Cảm ơn ${Math.random() < .5 ? 'ní' : 'fen'} nhiều nha 💌 Mình sẽ đọc hết!` : 'Cảm ơn bạn đã góp ý! 💌', 3500);
    },
  };

  /* ================= Cài app (PWA) ================= */
  const Install = {
    prompt: null,
    standalone: () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    isIos: () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    isMobile: () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1,
    init() {
      if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
      }
      window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); this.prompt = e; this.refresh(); });
      window.addEventListener('appinstalled', () => { this.prompt = null; this.refresh(); toast(Fun.on() ? 'Cài xong rồi ní ơi 🎉 Ra màn hình chính mở app nha!' : 'Đã cài app! 🎉', 4000); });
      $('#btnInstall').onclick = () => this.open();
      this.refresh();
    },
    refresh() {
      // hiện nút khi chưa cài và (có lời mời cài của Chrome, hoặc đang dùng điện thoại)
      $('#btnInstall').hidden = this.standalone() || !(this.prompt || this.isMobile());
    },
    async open() {
      if (this.prompt) {
        this.prompt.prompt();
        const r = await this.prompt.userChoice.catch(() => null);
        this.prompt = null; this.refresh();
        if (r && r.outcome === 'accepted') return;
      }
      $('#installIos').hidden = !this.isIos(); $('#installAndroid').hidden = this.isIos();
      openModal('#dlgInstall');
    },
  };

  async function main() {
    Settings.apply();
    Shop.init({ Auth, ONLINE, store, toast, Sfx, esc, avatarOf, avIn, openModal, closeModal,
      onFrameChange: () => { refreshUserUI(); Net.retrack(); if (Room.current) Room.current.retrack(); } });
    bind();
    Install.init();
    setGame(App.game.id);
    setMode('solo');
    refreshUserUI();
    try { await Auth.init(); } catch (e) { console.error(e); toast('Không kết nối được Supabase, kiểm tra config.js', 6000); }
    refreshUserUI();
    if (Auth.user) afterLogin(); else openModal('#dlgWelcome');
  }

  window.__hp = { Fireworks, LdView, DM, Friends, Voice, PlayerCard, Sudoku, G2Solo, Onet, CaSolo, XqPz, GwSolo, GwView, TpSolo, TpView, LdSolo, LdView, XqSolo, XqAI, XqView, App, Auth, Solo, QuizSolo, Room, Quick, Net, Play, loadDict, setGame, setMode };
  main();
})();

;
