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
