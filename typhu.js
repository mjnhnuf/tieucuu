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
