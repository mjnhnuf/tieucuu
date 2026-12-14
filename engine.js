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
