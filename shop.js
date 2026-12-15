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
    open(anchor, title, items, onPick, emptyText) {
      this.close();
      const d = document.createElement('div'); d.className = 'fx-pop';
      d.innerHTML = `<div class="fx-pop-head"><b>${A.esc(title)}</b><button class="close" data-x>✕</button></div>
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
      document.getElementById('shopMe').innerHTML = `<span class="av big ${frameClass(Wallet.frame)}">${A.esc(u ? A.avatarOf(u) : '🙂')}</span>`;
      const list = CATALOG.filter(i => i.kind === this.tab);
      const hint = { throw: 'Trong phòng chơi online, bấm vào ảnh đại diện của bạn bè để ném. Mua 1 lần, ném thoải mái.',
        sticker: 'Bấm nút 😀 cạnh ô chat trong phòng để gửi sticker. Sticker bay lên từ ảnh đại diện của bạn.',
        frame: 'Khung hiện quanh ảnh đại diện của bạn trong phòng chơi, bảng xếp hạng và hồ sơ.' }[this.tab];
      document.getElementById('shopHint').textContent = hint;
      document.getElementById('shopGrid').innerHTML = list.map(i => {
        const own = Wallet.owns(i.id), on = i.kind === 'frame' && Wallet.frame === i.id;
        const look = i.kind === 'frame' ? `<span class="av ${frameClass(i.id)}">${A.esc(u ? A.avatarOf(u) : '🐱')}</span>`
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
    throwMenu(anchor, toName, onPick) {
      const owned = CATALOG.filter(i => i.kind === 'throw' && Wallet.owns(i.id));
      Pop.open(anchor, `Ném gì vào ${toName}?`, owned, id => {
        const now = Date.now();
        if (now - this.lastThrow < 1500) return A.toast('Từ từ thôi ní, ném chậm lại xíu 😆');
        this.lastThrow = now; onPick(id);
      });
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
