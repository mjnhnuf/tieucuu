/*
 * Cờ tướng & Cờ úp — luật chơi + máy chơi (alpha-beta).
 * Dùng được ở trình duyệt (window.XQ), trong Web Worker và trong Node.
 *
 * Bàn cờ: 90 ô, sq = hàng * 9 + cột. Hàng 0 ở trên (bên Đen), hàng 9 ở dưới (bên Đỏ).
 * Quân: 1 Tướng, 2 Sĩ, 3 Tượng, 4 Mã, 5 Xe, 6 Pháo, 7 Tốt, 8 quân úp (chưa lật).
 * Đỏ là số dương, Đen là số âm. Đỏ đi trước.
 *
 * Cờ úp: mọi quân trừ Tướng được úp và xếp ngẫu nhiên vào các vị trí ban đầu.
 * Quân úp đi nước đầu theo quân vốn đứng ở ô đó, đi xong thì lật lên thành quân thật.
 * Sĩ và Tượng sau khi lật được đi khắp bàn (không bị giới hạn cung / sông).
 */
(function (root) {
  'use strict';

  const K = 1, A = 2, E = 3, H = 4, R = 5, C = 6, P = 7, HID = 8;
  const NAMES = ['', 'Tướng', 'Sĩ', 'Tượng', 'Mã', 'Xe', 'Pháo', 'Tốt', 'Quân úp'];
  const LETTERS = ['', 'Tg', 'S', 'T', 'M', 'X', 'P', 'B', '?'];
  const HAN = { 1: ['帥', '將'], 2: ['仕', '士'], 3: ['相', '象'], 4: ['傌', '馬'], 5: ['俥', '車'], 6: ['炮', '砲'], 7: ['兵', '卒'] };

  const rowOf = sq => (sq / 9) | 0, colOf = sq => sq % 9;

  // Loại quân vốn đứng ở từng ô lúc bắt đầu (để quân úp biết đi thế nào)
  const START_ROW = [R, H, E, A, K, A, E, H, R];
  const STARTTYPE = new Int8Array(90);
  const START = new Int8Array(90);
  for (let c = 0; c < 9; c++) {
    START[c] = -START_ROW[c]; START[81 + c] = START_ROW[c];
    STARTTYPE[c] = STARTTYPE[81 + c] = START_ROW[c];
  }
  for (const c of [1, 7]) { START[18 + c] = -C; START[63 + c] = C; STARTTYPE[18 + c] = STARTTYPE[63 + c] = C; }
  for (const c of [0, 2, 4, 6, 8]) { START[27 + c] = -P; START[54 + c] = P; STARTTYPE[27 + c] = STARTTYPE[54 + c] = P; }
  const POOL = [A, A, E, E, H, H, R, R, C, C, P, P, P, P, P];   // 15 quân (trừ Tướng) mỗi bên

  const inPalace = (sq, side) => { const r = rowOf(sq), c = colOf(sq); return c >= 3 && c <= 5 && (side > 0 ? r >= 7 : r <= 2); };
  const ownHalf = (sq, side) => side > 0 ? rowOf(sq) >= 5 : rowOf(sq) <= 4;

  /* ---------- Zobrist ---------- */
  let seed = 0x2545F491;
  const rnd32 = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
  const ZA = new Uint32Array(17 * 90), ZB = new Uint32Array(17 * 90);
  for (let i = 0; i < ZA.length; i++) { ZA[i] = rnd32(); ZB[i] = rnd32(); }
  const ZSIDE_A = rnd32(), ZSIDE_B = rnd32();
  const pidx = v => v > 0 ? v : 8 - v;   // 1..16

  /* ---------- Vị thế ---------- */
  // variant: 'tuong' (cờ tướng) | 'up' (cờ úp)
  function newPosition(variant = 'tuong', rng = Math.random) {
    const b = new Int8Array(START);
    const secret = new Int8Array(90);   // loại quân thật của quân úp (chỉ dùng trong cờ úp)
    if (variant === 'up') {
      for (const side of [1, -1]) {
        const pool = POOL.slice();
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        let k = 0;
        for (let sq = 0; sq < 90; sq++) {
          if (START[sq] * side > 0 && Math.abs(START[sq]) !== K) { b[sq] = side * HID; secret[sq] = pool[k++]; }
        }
      }
    }
    return makePos(b, 1, variant, secret);
  }
  function makePos(b, side, variant, secret) {
    const p = { b, side, variant, secret: secret || new Int8Array(90), kpos: { 1: -1, '-1': -1 }, ha: 0, hb: 0 };
    for (let sq = 0; sq < 90; sq++) {
      const v = b[sq]; if (!v) continue;
      if (v === K) p.kpos[1] = sq; else if (v === -K) p.kpos[-1] = sq;
      p.ha ^= ZA[pidx(v) * 90 + sq]; p.hb ^= ZB[pidx(v) * 90 + sq];
    }
    if (side < 0) { p.ha ^= ZSIDE_A; p.hb ^= ZSIDE_B; }
    return p;
  }
  function clonePos(p) {
    const q = makePos(new Int8Array(p.b), p.side, p.variant, new Int8Array(p.secret));
    return q;
  }

  // loại quân dùng để tính cách đi (quân úp đi theo ô đang đứng)
  const moveType = (b, sq) => { const t = Math.abs(b[sq]); return t === HID ? STARTTYPE[sq] : t; };
  // Sĩ/Tượng có bị giới hạn không: cờ tướng luôn bị; cờ úp chỉ khi còn úp
  const restricted = (p, sq) => p.variant !== 'up' || Math.abs(p.b[sq]) === HID;

  /* ---------- Sinh nước đi (chưa kiểm tra tự chiếu) ---------- */
  const DIRS = [-9, 9, -1, 1];
  const HORSE = [[-2, -1, -1, 0], [-2, 1, -1, 0], [2, -1, 1, 0], [2, 1, 1, 0], [-1, -2, 0, -1], [1, -2, 0, -1], [-1, 2, 0, 1], [1, 2, 0, 1]];
  const ok = (r, c) => r >= 0 && r < 10 && c >= 0 && c < 9;

  function genMoves(p, side, out, capturesOnly) {
    const b = p.b;
    out.length = 0;
    const push = (f, t) => { const v = b[t]; if (v * side > 0) return; if (capturesOnly && !v) return; out.push(f << 7 | t); };
    for (let sq = 0; sq < 90; sq++) {
      const v = b[sq]; if (v * side <= 0) continue;
      const t = moveType(b, sq), r = rowOf(sq), c = colOf(sq);
      switch (t) {
        case K:
          for (const d of DIRS) { const to = sq + d; if (to < 0 || to >= 90 || (d === -1 && c === 0) || (d === 1 && c === 8)) continue; if (inPalace(to, side)) push(sq, to); }
          break;
        case A: {
          const lim = restricted(p, sq);
          for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
            const rr = r + dr, cc = c + dc; if (!ok(rr, cc)) continue; const to = rr * 9 + cc;
            if (lim && !inPalace(to, side)) continue; push(sq, to);
          }
          break;
        }
        case E: {
          const lim = restricted(p, sq);
          for (const [dr, dc] of [[-2, -2], [-2, 2], [2, -2], [2, 2]]) {
            const rr = r + dr, cc = c + dc; if (!ok(rr, cc)) continue; const to = rr * 9 + cc;
            if (b[(r + dr / 2) * 9 + c + dc / 2]) continue;           // cản mắt tượng
            if (lim && !ownHalf(to, side)) continue; push(sq, to);
          }
          break;
        }
        case H:
          for (const [dr, dc, lr, lc] of HORSE) {
            const rr = r + dr, cc = c + dc; if (!ok(rr, cc)) continue;
            if (b[(r + lr) * 9 + c + lc]) continue;                    // cản chân mã
            push(sq, rr * 9 + cc);
          }
          break;
        case R: case C:
          for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            let rr = r + dr, cc = c + dc, jumped = false;
            while (ok(rr, cc)) {
              const to = rr * 9 + cc, w = b[to];
              if (t === R) { if (!w) { if (!capturesOnly) out.push(sq << 7 | to); } else { if (w * side < 0) out.push(sq << 7 | to); break; } }
              else if (!jumped) { if (!w) { if (!capturesOnly) out.push(sq << 7 | to); } else jumped = true; }
              else if (w) { if (w * side < 0) out.push(sq << 7 | to); break; }
              rr += dr; cc += dc;
            }
          }
          break;
        case P: {
          const fr = r - side;
          if (fr >= 0 && fr < 10) push(sq, fr * 9 + c);
          if (!ownHalf(sq, side)) { if (c > 0) push(sq, sq - 1); if (c < 8) push(sq, sq + 1); }
          break;
        }
      }
    }
    return out;
  }

  /* ---------- Ô có bị bên `by` tấn công không (gồm cả lộ mặt tướng) ---------- */
  function attacked(p, sq, by) {
    const b = p.b, r = rowOf(sq), c = colOf(sq);
    // đường thẳng: Xe, Pháo, Tướng đối mặt
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let rr = r + dr, cc = c + dc, screen = false;
      while (ok(rr, cc)) {
        const w = b[rr * 9 + cc];
        if (w) {
          const mt = moveType(b, rr * 9 + cc);
          if (!screen) {
            if (w * by > 0 && (mt === R || (mt === K && dc === 0))) return true;
            screen = true;
          } else { if (w * by > 0 && mt === C) return true; break; }
        }
        rr += dr; cc += dc;
      }
    }
    // Mã: tìm mã có thể nhảy tới ô này
    for (const [dr, dc, lr, lc] of HORSE) {
      const sr = r - dr, sc = c - dc; if (!ok(sr, sc)) continue;
      const w = b[sr * 9 + sc]; if (w * by <= 0 || moveType(b, sr * 9 + sc) !== H) continue;
      if (!b[(sr + lr) * 9 + sc + lc]) return true;
    }
    // Tốt
    const pr = r + by;                          // tốt bên `by` đứng ngay phía sau ô (theo chiều tiến của nó)
    if (pr >= 0 && pr < 10) { const s2 = pr * 9 + c; if (b[s2] * by > 0 && moveType(b, s2) === P) return true; }
    for (const dc of [-1, 1]) {
      const cc = c + dc; if (cc < 0 || cc > 8) continue; const s2 = r * 9 + cc;
      if (b[s2] * by > 0 && moveType(b, s2) === P && !ownHalf(s2, by)) return true;
    }
    // Sĩ / Tượng đã lật trong cờ úp (đi tự do) có thể tấn công
    if (p.variant === 'up') {
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const rr = r + dr, cc = c + dc;
        if (ok(rr, cc)) { const s2 = rr * 9 + cc; if (b[s2] * by > 0 && Math.abs(b[s2]) === A) return true; }
        const r2 = r + 2 * dr, c2 = c + 2 * dc;
        if (ok(r2, c2)) { const s2 = r2 * 9 + c2; if (b[s2] * by > 0 && Math.abs(b[s2]) === E && !b[(r + dr) * 9 + c + dc]) return true; }
      }
    }
    return false;
  }
  // Bản nhanh cho cờ tướng thường (không có quân úp): không cấp phát bộ nhớ trong vòng lặp
  const HDR = Int8Array.from(HORSE.map(h => h[0])), HDC = Int8Array.from(HORSE.map(h => h[1])), HLR = Int8Array.from(HORSE.map(h => h[2])), HLC = Int8Array.from(HORSE.map(h => h[3]));
  const DR4 = [-1, 1, 0, 0], DC4 = [0, 0, -1, 1];
  function attackedT(b, sq, by) {
    const r = (sq / 9) | 0, c = sq - r * 9;
    for (let d = 0; d < 4; d++) {
      const dr = DR4[d], dc = DC4[d]; let rr = r + dr, cc = c + dc, screen = false;
      while (rr >= 0 && rr < 10 && cc >= 0 && cc < 9) {
        const w = b[rr * 9 + cc];
        if (w) {
          const t = w * by;
          if (!screen) { if (t === R || (t === K && dc === 0)) return true; screen = true; }
          else { if (t === C) return true; break; }
        }
        rr += dr; cc += dc;
      }
    }
    for (let k = 0; k < 8; k++) {
      const sr = r - HDR[k], sc = c - HDC[k]; if (sr < 0 || sr > 9 || sc < 0 || sc > 8) continue;
      if (b[sr * 9 + sc] * by !== H) continue;
      if (!b[(sr + HLR[k]) * 9 + sc + HLC[k]]) return true;
    }
    const pr = r + by;
    if (pr >= 0 && pr < 10 && b[pr * 9 + c] * by === P) return true;
    if ((by > 0 && r <= 4) || (by < 0 && r >= 5)) {   // tốt đã qua sông mới ăn ngang
      if (c > 0 && b[sq - 1] * by === P) return true;
      if (c < 8 && b[sq + 1] * by === P) return true;
    }
    return false;
  }
  const inCheck = (p, side) => p.kpos[side] >= 0 && (p.variant === 'up' ? attacked(p, p.kpos[side], -side) : attackedT(p.b, p.kpos[side], -side));

  /* ---------- Đi / lùi nước (dùng trong tìm kiếm) ---------- */
  // reveal(sq) -> loại quân thật khi quân úp ở ô sq được lật
  function doMove(p, m, reveal) {
    const f = m >> 7, t = m & 127, b = p.b, v = b[f], cap = b[t];
    let nv = v;
    if (Math.abs(v) === HID) nv = Math.sign(v) * (reveal ? reveal(f) : p.secret[f]);
    if (cap) { p.ha ^= ZA[pidx(cap) * 90 + t]; p.hb ^= ZB[pidx(cap) * 90 + t]; }
    p.ha ^= ZA[pidx(v) * 90 + f] ^ ZA[pidx(nv) * 90 + t] ^ ZSIDE_A;
    p.hb ^= ZB[pidx(v) * 90 + f] ^ ZB[pidx(nv) * 90 + t] ^ ZSIDE_B;
    b[t] = nv; b[f] = 0;
    if (nv === K) p.kpos[1] = t; else if (nv === -K) p.kpos[-1] = t;
    p.side = -p.side;
    return { m, v, nv, cap };
  }
  function undoMove(p, u) {
    const f = u.m >> 7, t = u.m & 127, b = p.b;
    b[f] = u.v; b[t] = u.cap;
    if (u.v === K) p.kpos[1] = f; else if (u.v === -K) p.kpos[-1] = f;
    if (u.cap) { p.ha ^= ZA[pidx(u.cap) * 90 + t]; p.hb ^= ZB[pidx(u.cap) * 90 + t]; }
    p.ha ^= ZA[pidx(u.v) * 90 + f] ^ ZA[pidx(u.nv) * 90 + t] ^ ZSIDE_A;
    p.hb ^= ZB[pidx(u.v) * 90 + f] ^ ZB[pidx(u.nv) * 90 + t] ^ ZSIDE_B;
    p.side = -p.side;
  }

  // Nước đi hợp lệ của bên đang tới lượt: [{from, to}]
  function legalMoves(p) {
    const side = p.side, out = [], res = [];
    genMoves(p, side, out, false);
    for (const m of out) {
      const u = doMove(p, m, () => P);      // lật thử thành Tốt (không ảnh hưởng chuyện tự chiếu)
      if (!inCheck(p, side)) res.push({ from: m >> 7, to: m & 127 });
      undoMove(p, u);
    }
    return res;
  }

  /* ---------- Đánh giá thế cờ ---------- */
  const VAL = [0, 0, 200, 200, 400, 900, 450, 100, 333];
  const VAL_UP = [0, 0, 250, 250, 400, 900, 450, 100, 333];
  const PST = {};                                   // PST[type][sq] theo góc nhìn bên Đỏ
  (function buildPST() {
    for (const t of [K, A, E, H, R, C, P]) PST[t] = new Int16Array(90);
    for (let sq = 0; sq < 90; sq++) {
      const r = rowOf(sq), c = colOf(sq), center = 4 - Math.abs(c - 4), adv = 9 - r;   // adv: càng lên trên càng tiến
      PST[H][sq] = center * 8 + Math.min(adv, 6) * 6 - (c === 0 || c === 8 ? 20 : 0) - (r === 9 ? 15 : 0);
      PST[R][sq] = (c === 3 || c === 5 ? 12 : 0) + (adv >= 5 ? 20 : 0) + (r === 2 || r === 3 ? 15 : 0) + center * 2;
      PST[C][sq] = (c === 4 ? 25 : 0) + (r === 7 ? 10 : 0) + (adv >= 3 && adv <= 7 ? 8 : 0) + center * 2;
      if (r <= 4) PST[P][sq] = 60 + (4 - r) * 18 + center * 10 - (r === 0 ? 50 : 0);
      else PST[P][sq] = (r === 5 ? 10 : 0) + (c === 4 ? 8 : 0);
      PST[K][sq] = (c === 4 ? 10 : 0) + (r === 9 ? 6 : 0);
      PST[A][sq] = (sq === 76 ? 10 : 0);
      PST[E][sq] = (sq === 76 || sq === 67 ? 12 : 0);
    }
  })();
  const mirror = sq => (9 - rowOf(sq)) * 9 + colOf(sq);

  function evaluate(p) {
    const b = p.b, V = p.variant === 'up' ? VAL_UP : VAL;
    let s = 0;
    const att = { 1: 0, '-1': 0 }, guard = { 1: 0, '-1': 0 }, big = { 1: 0, '-1': 0 };
    for (let sq = 0; sq < 90; sq++) {
      const v = b[sq]; if (!v) continue;
      const t = Math.abs(v), side = v > 0 ? 1 : -1;
      let x = V[t];
      if (t !== HID) x += PST[t][side > 0 ? sq : mirror(sq)];
      else x += 5;
      if (t === R) { att[side] += 2; big[side] += 2; }
      else if (t === H || t === C) { att[side] += 1; big[side] += 1; }
      else if (t === A || t === E) guard[side]++;
      s += side * x;
    }
    // Tướng thiếu Sĩ/Tượng che chắn mà đối phương còn nhiều quân tấn công thì nguy hiểm
    s -= (4 - guard[1]) * att[-1] * 6;
    s += (4 - guard[-1]) * att[1] * 6;
    // tàn cuộc: Tốt qua sông quý hơn
    const endg = big[1] + big[-1] <= 5;
    if (endg) for (let sq = 0; sq < 45; sq++) { if (b[sq] === P) s += 30; if (b[89 - sq] === -P) s -= 30; }
    return s * p.side;
  }
  function hasBig(p, side) {
    const b = p.b;
    for (let sq = 0; sq < 90; sq++) { const v = b[sq] * side; if (v === R || v === H || v === C) return true; }
    return false;
  }

  /* ---------- Tìm kiếm ---------- */
  const MATE = 30000;
  class Searcher {
    constructor() { this.tt = new Map(); this.history = new Int32Array(128 * 128); }
    search(pos, opts) {
      const p = clonePos(pos);
      this.useNull = !!opts.nullMove; this.useLmr = !!opts.lmr;
      this.reveal = opts.reveal || (() => P);
      this.deadline = Date.now() + (opts.timeMs || 1000);
      this.nodes = 0; this.stop = false; this.killers = [];
      this.path = opts.pathHashes ? new Set(opts.pathHashes) : new Set();
      if (this.tt.size > 400000) this.tt.clear();
      let best = null, bestScore = 0, rootScores = null;
      const maxDepth = opts.maxDepth || 64;
      for (let d = 1; d <= maxDepth; d++) {
        const r = this.root(p, d, best, !!opts.exactRoot);
        if (this.stop && d > 1) break;
        best = r.best; bestScore = r.score; rootScores = r.scores;
        if (Math.abs(bestScore) > MATE - 100) break;
        if (Date.now() > this.deadline) break;
      }
      return { best, score: bestScore, scores: rootScores, nodes: this.nodes };
    }
    // exact: tính điểm chính xác cho MỌI nước ở gốc (cần khi máy cố ý chọn ngẫu nhiên giữa các nước gần tốt nhất)
    root(p, depth, prevBest, exact) {
      const moves = this.ordered(p, [], prevBest ? (prevBest.from << 7 | prevBest.to) : 0, 0, false);
      let alpha = -MATE - 1, best = null; const scores = [];
      for (const m of moves) {
        const u = doMove(p, m, this.reveal);
        if (inCheck(p, -p.side)) { undoMove(p, u); continue; }
        const sc = -this.ab(p, depth - 1, -MATE - 1, exact ? MATE + 1 : -alpha, 1);
        undoMove(p, u);
        if (this.stop && best) break;
        scores.push({ from: m >> 7, to: m & 127, score: sc });
        if (sc > alpha || !best) { alpha = sc; best = { from: m >> 7, to: m & 127 }; }
      }
      return { best, score: alpha, scores };
    }
    ab(p, depth, alpha, beta, ply, canNull = true) {
      if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) this.stop = true;
      if (this.stop) return 0;
      const key = p.ha * 2097152 + (p.hb >>> 11);
      if (this.path.has(key)) return 0;        // lặp lại thế cờ: coi như hòa
      const chk = inCheck(p, p.side);
      if (chk) depth++;
      if (depth <= 0) return this.quiesce(p, alpha, beta, ply, 0);
      const e = this.tt.get(key);
      let ttMove = 0;
      if (e) {
        ttMove = e.m;
        if (e.d >= depth) {
          if (e.f === 0) return e.s;
          if (e.f === 1 && e.s >= beta) return e.s;
          if (e.f === -1 && e.s <= alpha) return e.s;
        }
      }
      // nước đi "không": nếu bỏ lượt mà đối thủ vẫn không gỡ được thì nhánh này quá tốt, cắt luôn
      if (this.useNull && canNull && !chk && depth >= 3 && beta < MATE - 500 && hasBig(p, p.side)) {
        p.side = -p.side; p.ha ^= ZSIDE_A; p.hb ^= ZSIDE_B;
        const R2 = depth >= 6 ? 3 : 2;
        const ns = -this.ab(p, depth - 1 - R2, -beta, -beta + 1, ply + 1, false);
        p.side = -p.side; p.ha ^= ZSIDE_A; p.hb ^= ZSIDE_B;
        if (this.stop) return 0;
        if (ns >= beta) return beta;
      }
      this.path.add(key);
      const moves = this.ordered(p, [], ttMove, ply, false);
      const kl = this.killers[ply] || [0, 0];
      let best = -MATE + ply, bestM = 0, legal = 0;
      const a0 = alpha;
      for (const m of moves) {
        const u = doMove(p, m, this.reveal);
        if (inCheck(p, -p.side)) { undoMove(p, u); continue; }
        legal++;
        let sc;
        if (legal > 1) {
          // nước đi muộn, yên tĩnh (không ăn quân, không chiếu): xét nông hơn trước, có triển vọng mới xét lại đủ sâu
          let red = 0;
          if (this.useLmr && legal > 3 && depth >= 3 && !chk && !u.cap && m !== kl[0] && m !== kl[1] && !inCheck(p, p.side)) red = legal > 8 && depth >= 5 ? 2 : 1;
          sc = -this.ab(p, depth - 1 - red, -alpha - 1, -alpha, ply + 1);
          if (red && sc > alpha) sc = -this.ab(p, depth - 1, -alpha - 1, -alpha, ply + 1);
          if (sc > alpha && sc < beta) sc = -this.ab(p, depth - 1, -beta, -alpha, ply + 1);
        } else sc = -this.ab(p, depth - 1, -beta, -alpha, ply + 1);
        undoMove(p, u);
        if (this.stop) { this.path.delete(key); return 0; }
        if (sc > best) { best = sc; bestM = m; }
        if (sc > alpha) alpha = sc;
        if (alpha >= beta) {
          if (!u.cap) {
            const k = this.killers[ply] || (this.killers[ply] = [0, 0]);
            if (k[0] !== m) { k[1] = k[0]; k[0] = m; }
            this.history[(m >> 7) * 128 + (m & 127)] += depth * depth;
          }
          break;
        }
      }
      this.path.delete(key);
      if (!legal) return -MATE + ply;            // bị chiếu bí hoặc hết nước đi: thua
      this.tt.set(key, { d: depth, s: best, f: best <= a0 ? -1 : best >= beta ? 1 : 0, m: bestM });
      return best;
    }
    quiesce(p, alpha, beta, ply, qd) {
      if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) this.stop = true;
      if (this.stop) return 0;
      const stand = evaluate(p);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      if (qd > 6) return stand;
      const moves = this.ordered(p, [], 0, ply, true);
      for (const m of moves) {
        const u = doMove(p, m, this.reveal);
        if (inCheck(p, -p.side)) { undoMove(p, u); continue; }
        const sc = -this.quiesce(p, -beta, -alpha, ply + 1, qd + 1);
        undoMove(p, u);
        if (this.stop) return 0;
        if (sc >= beta) return sc;
        if (sc > alpha) alpha = sc;
      }
      return alpha;
    }
    ordered(p, out, ttMove, ply, capsOnly) {
      genMoves(p, p.side, out, capsOnly);
      const b = p.b, V = p.variant === 'up' ? VAL_UP : VAL, k = this.killers[ply] || [0, 0];
      const n = out.length, sc = new Float64Array(n), idx = new Array(n);
      for (let i = 0; i < n; i++) {
        const m = out[i], f = m >> 7, t = m & 127;
        let s = 0;
        if (m === ttMove) s = 1e9;
        else if (b[t]) s = 1e6 + V[Math.abs(b[t])] * 10 - V[Math.abs(b[f])];
        else if (m === k[0]) s = 9e5; else if (m === k[1]) s = 8e5;
        else s = this.history[f * 128 + t];
        sc[i] = s; idx[i] = i;
      }
      idx.sort((x, y) => sc[y] - sc[x]);
      for (let i = 0; i < n; i++) idx[i] = out[idx[i]];
      return idx;
    }
  }

  /* ---------- Máy chơi ---------- */
  // Mọi cấp độ đều nghĩ 1,3 giây; khác nhau ở độ sâu tối đa, độ "lỏng tay" và kỹ thuật tìm kiếm
  const LEVELS = {
    normal: { timeMs: 1300, maxDepth: 3, noise: 40, samples: 1 },
    hard: { timeMs: 1300, maxDepth: 5, noise: 8, samples: 2, nullMove: true, lmr: true },
    master: { timeMs: 1300, maxDepth: 7, noise: 0, samples: 2, nullMove: true, lmr: true, keep: true },
    grand: { timeMs: 1300, maxDepth: 64, noise: 0, samples: 3, nullMove: true, lmr: true, keep: true },
  };
  let keptSearcher = null;   // Cao thủ / Đại kiện tướng nhớ các thế cờ đã tính từ nước trước
  // Chọn nước cho bên đang tới lượt. Máy KHÔNG nhìn trộm quân úp: nó đoán ngẫu nhiên nhiều lần rồi chọn nước tốt nhất chung.
  function think(pos, level = 'hard', opts = {}) {
    const L = LEVELS[level] || LEVELS.hard, rng = opts.rng || Math.random;
    const searcher = L.keep ? (keptSearcher || (keptSearcher = new Searcher())) : new Searcher();
    if (L.keep) for (let i = 0; i < searcher.history.length; i++) searcher.history[i] >>= 2;
    const hasHidden = pos.variant === 'up' && pos.b.some(v => Math.abs(v) === HID);
    const samples = hasHidden ? L.samples : 1;
    const votes = new Map();
    for (let i = 0; i < samples; i++) {
      let reveal = () => P;
      if (hasHidden) {
        const guess = sampleHidden(pos, opts.captured, rng);
        reveal = sq => guess[sq] || P;
      }
      const r = searcher.search(pos, { timeMs: L.timeMs / samples, maxDepth: L.maxDepth, reveal, pathHashes: opts.pathHashes, exactRoot: L.noise > 0, nullMove: L.nullMove, lmr: L.lmr });
      if (!r.best) continue;
      let pick = r.best;
      if (L.noise && r.scores && r.scores.length > 1) {
        const top = r.scores.reduce((a, s) => Math.max(a, s.score), -Infinity);
        const near = r.scores.filter(s => s.score >= top - L.noise && s.score > -MATE + 200);
        if (near.length) pick = near[Math.floor(rng() * near.length)];
      }
      const k = pick.from << 7 | pick.to, cur = votes.get(k) || { n: 0, s: 0, mv: { from: pick.from, to: pick.to } };
      cur.n++; cur.s += r.score; votes.set(k, cur);
    }
    let best = null;
    for (const v of votes.values()) if (!best || v.n > best.n || (v.n === best.n && v.s > best.s)) best = v;
    if (best) return best.mv;
    const lm = legalMoves(pos);
    return lm.length ? lm[Math.floor(rng() * lm.length)] : null;
  }
  // Đoán danh tính các quân úp từ những quân chưa lộ diện
  function sampleHidden(pos, captured, rng) {
    const guess = new Int8Array(90);
    for (const side of [1, -1]) {
      const pool = POOL.slice();
      const take = t => { const i = pool.indexOf(t); if (i >= 0) pool.splice(i, 1); };
      for (let sq = 0; sq < 90; sq++) { const v = pos.b[sq]; if (v * side > 0 && Math.abs(v) !== HID && Math.abs(v) !== K) take(Math.abs(v)); }
      for (const t of (captured && captured[side > 0 ? 'r' : 'b']) || []) if (t !== HID) take(t);
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      let k = 0;
      for (let sq = 0; sq < 90; sq++) if (pos.b[sq] === side * HID) guess[sq] = pool[k++] || P;
    }
    return guess;
  }

  /* ---------- Ván cờ (dùng cho giao diện / phòng online) ---------- */
  // game: { pos, history: [{from,to,piece,revealed,cap,check,note}], captured:{r:[],b:[]}, seen: Map(hash->count), quiet }
  function newGame(variant = 'tuong', rng = Math.random) {
    const pos = newPosition(variant, rng);
    const g = { pos, variant, history: [], captured: { r: [], b: [] }, seen: new Map(), quiet: 0, result: null, keys: [] };
    const k = posKey(pos); g.seen.set(k, 1); g.keys.push(k);
    return g;
  }
  const posKey = p => p.ha * 2097152 + (p.hb >>> 11);   // khóa 53 bit (số nguyên an toàn của JS)

  // Đi một nước trong ván thật. Trả về thông tin nước đi hoặc null nếu không hợp lệ.
  function play(g, from, to, revealType) {
    if (g.result) return null;
    const p = g.pos, side = p.side;
    if (!legalMoves(p).some(m => m.from === from && m.to === to)) return null;
    const moved = p.b[from], target = p.b[to];
    const note = notation(p, from, to);
    const reveal = Math.abs(moved) === HID ? (revealType || p.secret[from] || P) : 0;
    const u = doMove(p, from << 7 | to, () => reveal);
    if (reveal) p.secret[from] = 0;
    let capType = 0;
    if (target) {
      capType = Math.abs(target) === HID ? (p.secret[to] || HID) : Math.abs(target);
      if (Math.abs(target) === HID) p.secret[to] = 0;
      g.captured[target > 0 ? 'r' : 'b'].push(capType);       // quân của bên nào bị ăn
      g.quiet = 0;
    } else g.quiet++;
    const check = inCheck(p, p.side);
    const rec = { from, to, side, piece: Math.abs(u.nv), wasHidden: !!reveal, revealed: reveal || 0, cap: capType, check, note: note + (reveal ? ` (lật: ${NAMES[reveal]})` : '') };
    g.history.push(rec);
    const k = posKey(p); g.keys.push(k); g.seen.set(k, (g.seen.get(k) || 0) + 1);
    g.result = judge(g);
    return rec;
  }

  // Kết thúc ván? { winner: 1|-1|0, reason }
  function judge(g) {
    const p = g.pos;
    if (!legalMoves(p).length) {
      return { winner: -p.side, reason: inCheck(p, p.side) ? 'Chiếu bí' : 'Hết nước đi' };
    }
    const k = posKey(p);
    if (g.seen.get(k) >= 3) {
      // chiếu dai: bên nào chiếu liên tục trong vòng lặp thì bị xử thua
      const first = g.keys.indexOf(k), moves = g.history.slice(first);
      const chkBy = s => moves.filter(m => m.side === s).every(m => m.check) && moves.some(m => m.side === s);
      const r = chkBy(1), b = chkBy(-1);
      if (r && !b) return { winner: -1, reason: 'Đỏ chiếu dai' };
      if (b && !r) return { winner: 1, reason: 'Đen chiếu dai' };
      return { winner: 0, reason: 'Lặp lại thế cờ 3 lần' };
    }
    if (g.quiet >= 120) return { winner: 0, reason: '60 nước không ăn quân' };
    const attackers = s => p.b.some(v => v * s > 0 && [H, R, C, P, HID].includes(Math.abs(v)) || (p.variant === 'up' && v * s > 0 && [A, E].includes(Math.abs(v))));
    if (!attackers(1) && !attackers(-1)) return { winner: 0, reason: 'Không còn quân tấn công' };
    return null;
  }

  // Ký hiệu nước đi kiểu Việt Nam: P2-5 (bình), M8.7 (tiến), X1/2 (thoái)
  function notation(p, from, to) {
    const v = p.b[from], side = v > 0 ? 1 : -1, t = moveType(p.b, from);
    const file = sq => side > 0 ? 9 - colOf(sq) : colOf(sq) + 1;
    const fr = rowOf(from), tr = rowOf(to);
    const fwd = side > 0 ? fr - tr : tr - fr;
    let act, num;
    if (fr === tr) { act = '-'; num = file(to); }
    else {
      act = fwd > 0 ? '.' : '/';
      num = [R, C, P, K].includes(t) ? Math.abs(fr - tr) : file(to);
    }
    const hid = Math.abs(v) === HID;
    return `${LETTERS[t]}${hid ? '?' : ''}${file(from)}${act}${num}`;
  }

  // Bản công khai (giấu danh tính quân úp) để gửi cho người chơi online
  function publicState(g) {
    return { b: Array.from(g.pos.b), side: g.pos.side, variant: g.variant, captured: g.captured,
      history: g.history.map(h => ({ from: h.from, to: h.to, side: h.side, note: h.note, check: h.check, cap: h.cap, revealed: h.revealed })),
      result: g.result };
  }
  // Dựng lại ván từ bản công khai (dùng ở máy người chơi; quân úp không biết danh tính)
  function fromPublic(s) {
    const pos = makePos(Int8Array.from(s.b), s.side, s.variant, new Int8Array(90));
    return { pos, variant: s.variant, history: s.history, captured: s.captured, seen: new Map(), quiet: 0, result: s.result, keys: [] };
  }

  // Chủ phòng mới (khi chủ cũ thoát) không biết quân úp là gì: gán ngẫu nhiên lại từ các quân chưa lộ diện.
  // Công bằng vì chưa ai biết danh tính những quân này.
  function refillSecrets(g, rng = Math.random) {
    const guess = sampleHidden(g.pos, g.captured, rng);
    for (let sq = 0; sq < 90; sq++) if (Math.abs(g.pos.b[sq]) === HID) g.pos.secret[sq] = guess[sq];
    return g;
  }

  // ===== Bộ giải cờ thế: chiếu liên tục tới chiếu hết (dùng cho mục Cờ thế) =====
  // memo: khóa thế cờ -> [n nhỏ nhất đã chứng minh thắng (0 = chưa), n lớn nhất đã chứng minh không thắng]
  const Mate = {
    memo: new Map(), nodes: 0, budget: Infinity,
    reset() { this.memo = new Map(); },
    legal(p) { const out = [], res = []; genMoves(p, p.side, out, false); for (const m of out) { const u = doMove(p, m); if (!inCheck(p, -p.side)) res.push(m); undoMove(p, u); } return res; },
    // bên đang đi chiếu hết được trong <= n nước, nước nào cũng chiếu?
    att(p, n) {
      const key = posKey(p), e = this.memo.get(key);
      if (e) { if (e[0] && e[0] <= n) return true; if (e[1] >= n) return false; }
      if (++this.nodes > this.budget) throw 'budget';
      let ok = false; const me = p.side, out = [];
      genMoves(p, me, out, false);
      for (const m of out) {
        const u = doMove(p, m);
        // chỉ xét nước chiếu (rẻ hơn kiểm tra hợp lệ trước)
        if (inCheck(p, -me) && !inCheck(p, me) && this.def(p, n)) ok = true;
        undoMove(p, u); if (ok) break;
      }
      const f = this.memo.get(key) || [0, 0];
      if (ok) { if (!f[0] || n < f[0]) f[0] = n; } else if (n > f[1]) f[1] = n;
      this.memo.set(key, f); return ok;
    },
    // bên bị chiếu đi: mọi cách đỡ đều vẫn bị chiếu hết trong (n - 1) nước nữa?
    def(p, n) {
      const ms = this.legal(p); if (!ms.length) return true;
      if (n <= 1) return false;
      for (const m of ms) { const u = doMove(p, m); const ok = this.att(p, n - 1); undoMove(p, u); if (!ok) return false; }
      return true;
    },
    len(p, cap) { for (let n = 1; n <= cap; n++) if (this.att(p, n)) return n; return 0; },   // số nước chiếu hết ít nhất
    // sau khi bên tấn công vừa chiếu: cần tổng cộng bao nhiêu nước (kể cả nước vừa đi)
    lenAfter(p, cap) { for (let n = 1; n <= cap; n++) if (this.def(p, n)) return n; return 0; },
    best(p, n) {   // nước thắng nhanh nhất
      for (const m of this.legal(p)) { const u = doMove(p, m); const ok = inCheck(p, p.side) && this.def(p, n); undoMove(p, u); if (ok) return m; }
      return 0;
    },
    // bên bị chiếu chọn cách đỡ kéo dài nhất (hoặc thoát hẳn nếu được)
    defend(p, cap) {
      let best = 0, bestD = -1;
      for (const m of this.legal(p)) {
        const u = doMove(p, m); let d = this.len(p, cap); if (!d) d = 999; undoMove(p, u);
        if (d > bestD || (d === bestD && Math.random() < .5)) { bestD = d; best = m; }
      }
      return { move: best, left: bestD === 999 ? 0 : bestD };
    },
  };
  // Một bước của cờ thế (gọi sau khi Đỏ vừa đi, tới lượt Đen). Trả về nước Đen + tình trạng.
  function pzStep(b, cap) {
    const p = makePos(Int8Array.from(b), -1, 'tuong');
    Mate.nodes = 0; Mate.budget = 4e6;
    try {
      if (!Mate.legal(p).length) return { result: 'win' };
      if (inCheck(p, -1)) {
        const n = Mate.lenAfter(p, cap);
        const d = Mate.defend(p, Math.max(1, (n || cap) - 1));
        if (!n) return { result: 'fail', why: 'escape', move: d.move };
        return { result: 'ok', move: d.move, left: d.left };
      }
      // Đỏ không chiếu: Đen có chiếu hết ngược được không?
      const k = Mate.len(p, 5);
      if (k) return { result: 'fail', why: 'counter', move: Mate.best(p, k), k };
      // không thì Đen đi nước tốt nhất theo máy, rồi xem Đỏ còn ép thắng được không
      const mv = think(p, 'hard', {});
      if (!mv) return { result: 'win' };
      const m = (mv.from << 7) | mv.to, u = doMove(p, m);
      const n = Mate.len(p, cap); undoMove(p, u);
      return n ? { result: 'ok', move: m, left: n } : { result: 'fail', why: 'slow', move: m };
    } catch (e) { if (e === 'budget') return { result: 'unknown' }; throw e; }
  }
  function pzHint(b, cap) {
    const p = makePos(Int8Array.from(b), 1, 'tuong');
    Mate.nodes = 0; Mate.budget = 4e6;
    try { const n = Mate.len(p, cap); return n ? { move: Mate.best(p, n), left: n } : { move: 0, left: 0 }; } catch { return { move: 0, left: 0 }; }
  }

  const XQ = { Mate, pzStep, pzHint, refillSecrets, K, A, E, H, R, C, P, HID, NAMES, LETTERS, HAN, STARTTYPE, rowOf, colOf,
    newPosition, makePos, clonePos, genMoves, legalMoves, inCheck, attacked, doMove, undoMove, evaluate,
    Searcher, think, LEVELS, newGame, play, judge, notation, publicState, fromPublic, posKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = XQ;
  else root.XQ = XQ;
  // Đường dẫn tới worker (cùng thư mục với file này)
  try {
    if (typeof document !== 'undefined' && document.currentScript) XQ.workerUrl = document.currentScript.src.replace(/xiangqi\.js(\?.*)?$/, 'xq-ai.js');
  } catch { /* bỏ qua */ }
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : globalThis));
