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
