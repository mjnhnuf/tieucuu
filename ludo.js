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
