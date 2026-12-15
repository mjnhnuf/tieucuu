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
