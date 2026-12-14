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
    { id: 'math', name: 'Toán nhanh', icon: '➗' },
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

  /* ---------- Toán nhanh ---------- */
  function mathQ(rng = Math.random) {
    const R = (a, b) => a + Math.floor(rng() * (b - a + 1));
    let q, ans;
    switch (R(0, 5)) {
      case 0: { const a = R(12, 89), b = R(12, 89); q = `${a} + ${b} = ?`; ans = a + b; break; }
      case 1: { const a = R(40, 150), b = R(11, a - 5); q = `${a} − ${b} = ?`; ans = a - b; break; }
      case 2: { const a = R(3, 15), b = R(3, 12); q = `${a} × ${b} = ?`; ans = a * b; break; }
      case 3: { const b = R(3, 12), ans0 = R(3, 15); q = `${b * ans0} : ${b} = ?`; ans = ans0; break; }
      case 4: { const p = pick([10, 20, 25, 50], rng), base = R(2, 20) * (p === 25 ? 4 : 10); q = `${p}% của ${base} là bao nhiêu?`; ans = base * p / 100; break; }
      default: { const n = R(4, 15); q = `${n}² (${n} bình phương) = ?`; ans = n * n; }
    }
    const wrong = new Set();
    const deltas = shuffle([1, 2, 3, 5, 10, -1, -2, -3, -5, -10], rng);
    for (const d of deltas) { const v = ans + d; if (v >= 0 && v !== ans) wrong.add(v); if (wrong.size === 3) break; }
    return build('math', q, String(ans), [...wrong].map(String), '', rng);
  }

  /* ---------- Từ vựng Anh (từ điển Anh–Việt của game nối từ) ---------- */
  function vocabPool(dict) {
    if (dict._quizPool) return dict._quizPool;
    const pool = [];
    for (const w of dict.botList) {
      const inf = dict.info.get(w);
      if (!inf || w.length < 3 || !inf[2] || !inf[1] || inf[1].length > 42) continue;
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
        const nGen = Math.min(3, Math.round(n * 0.3));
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
