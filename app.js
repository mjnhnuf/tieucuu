/* Tieu Cuu — giao diện, tài khoản, chơi đơn, ghép trận, phòng online, chat */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const E = window.Engine;
  const GAMES = window.GAMES;
  const ONLINE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  const MAXP = CFG.maxPlayersPerRoom || 4;
  const AVATARS = ['🐱', '🐰', '🦊', '🐼', '🐨', '🐯', '🐸', '🐵', '🐧', '🦄', '🐹', '🐻'];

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
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const avatarOf = p => (p && p.avatar) || '🐱';
  const IMG = '';     // thư mục hình (bản đưa lên GitHub để chung thư mục gốc)
  const XQ_IMG = { 1: 'K', 2: 'A', 3: 'E', 4: 'H', 5: 'R', 6: 'C', 7: 'P', 8: 'X' };
  const xqImg = (t, side) => `${IMG}xq-${side > 0 ? 'r' : 'b'}${XQ_IMG[t]}.webp`;
  const frameCls = f => (window.Shop ? Shop.frameClass(f) : '');
  // ảnh đại diện có khung + data-pid (để bấm vào ném đồ)
  function avH(p, cls = '') {
    const me = p && Auth.user && p.id === Auth.user.id;
    return `<span class="av ${cls} ${frameCls(p && p.frame)} ${me ? 'me-av' : ''}"${p && p.id ? ` data-pid="${esc(p.id)}"` : ''}>${esc(avatarOf(p))}</span>`;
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
      this.user = { id: u.id, name: name || 'Người chơi', avatar: avatar || '🐱', isGuest: !!u.is_anonymous, email: u.email || '' };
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
  function renderGameLists() {
    const html = GAMES.map(g => gameCard(g, g.id === App.game.id)).join('');
    $('#pickerGames').innerHTML = html; $('#moreGames').innerHTML = html;
    $$('.game-card').forEach(b => b.onclick = () => {
      const g = GAMES.find(x => x.id === b.dataset.game);
      closeModal('#dlgGames');
      if (!g.ready) return toast(`${g.name} sắp ra mắt, bạn chờ nhé!`);
      setGame(g.id); window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function setGame(id, force = false) {
    const g = GAMES.find(x => x.id === id && x.ready); if (!g) return;
    if (App.busy && !force) return toast('Hãy rời phòng hoặc hủy tìm trận trước');
    App.game = g; store.set('hp_game', g.id);
    document.body.dataset.game = g.theme;
    $('#curGameIcon').innerHTML = g.icon; $('#curGameName').textContent = g.name;
    renderGameLists();
    $('#modeTabs [data-mode="solo"]').textContent = g.kind === 'xq' || g.kind === 'ludo' || g.kind === 'tp' || g.kind === 'gw' ? 'Chơi với máy' : 'Chơi đơn';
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
    Solo.stop(); QuizSolo.stop(); XqSolo.stop(); LdSolo.stop(); TpSolo.stop(); GwSolo.stop();
    if (mode === 'solo') {
      if (App.kind === 'xq') XqSolo.ready();
      else if (App.kind === 'tp') TpSolo.ready();
      else if (App.kind === 'gw') GwSolo.ready();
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
    $$('#modeTabs button').forEach(x => { x.disabled = !!b && !x.classList.contains('active'); });
    $('#btnGamePicker').disabled = !!b;
  }

  function refreshUserUI() {
    const u = Auth.user;
    $('#myAvatar').textContent = u ? avatarOf(u) : '🙂';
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
      s.status = 'thinking'; Play.stopTimer(); Play.onTimeout = null;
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
      QuizUI.pitchReset(avatarOf(Auth.user), Auth.user.name);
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
        html += `<button class="${cls.join(' ')}" data-sq="${sq}" style="left:${p.left};top:${p.top};background-image:url(${xqImg(t, side)})" title="${title}" aria-label="${title} ${side > 0 ? 'đỏ' : 'đen'}"><span class="lbl">${label}</span></button>`;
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
        return `<i class="${s}" title="${XQ.NAMES[t]}" style="background-image:url(${xqImg(t, s === 'r' ? 1 : -1)})"></i>`;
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
  const XQ_LEVEL_NAME = { normal: 'Bình thường', hard: 'Khó', master: 'Cao thủ' };
  const XqSolo = {
    s: null, token: 0,
    opt: { variant: store.get('hp_xq_v', 'tuong'), level: store.get('hp_xq_l', 'hard'), side: store.get('hp_xq_s', 1) },
    ready() {
      this.stop();
      showView('xq'); $('#xqSetup').hidden = false; $('#xqPlay').hidden = true;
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
      XqUI.msg(Fun.pick('xqThink', 'Máy đang suy nghĩ…'), 'info');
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
    // vẽ bàn theo hướng hiện tại (chữ luôn đứng thẳng)
    build() {
      if (this.built === this.rotSteps) return; this.built = this.rotSteps;
      const C = LUDO.COLORS, R = (r, c) => this.rot(r + .5, c + .5);
      let svg = `<svg viewBox="0 0 15 15" xmlns="http://www.w3.org/2000/svg" font-family="Nunito, system-ui, sans-serif">
        <defs><radialGradient id="ldGold" cx=".35" cy=".3"><stop offset="0" stop-color="#fff3c4"/><stop offset=".55" stop-color="#e9b949"/><stop offset="1" stop-color="#a8741c"/></radialGradient>
        <filter id="ldSh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy=".06" stdDeviation=".06" flood-opacity=".35"/></filter></defs>
        <rect width="15" height="15" rx=".25" fill="#f4e6c8"/>`;
      // ô đường đi
      const cellAt = ([y, x], fill, stroke = '#d3bd94') => `<rect x="${x - .5}" y="${y - .5}" width="1" height="1" fill="${fill}" stroke="${stroke}" stroke-width=".04"/>`;
      LUDO.TRACK.forEach(([r, c], i) => {
        const p = R(r, c), st = LUDO.START.indexOf(i);
        svg += cellAt(p, '#fbf3e1');
        if (st >= 0) svg += `<circle cx="${p[1]}" cy="${p[0]}" r=".36" fill="${C[st].hex}" stroke="${C[st].dark}" stroke-width=".06" filter="url(#ldSh)"/><text x="${p[1]}" y="${p[0] + .17}" font-size=".46" text-anchor="middle" fill="#fff" font-weight="900">★</text>`;
        else svg += `<circle cx="${p[1]}" cy="${p[0]}" r=".33" fill="#fffaf0" stroke="#b99a6b" stroke-width=".05"/>`;
      });
      // đường về đích
      LUDO.HOME.forEach((list, i) => list.forEach(([r, c], k) => {
        const p = R(r, c);
        svg += cellAt(p, C[i].hex, C[i].dark);
        svg += `<text x="${p[1]}" y="${p[0] + .2}" font-size=".56" text-anchor="middle" fill="#fff" font-weight="900" stroke="${C[i].dark}" stroke-width=".08" paint-order="stroke">${k + 1}</text>`;
      }));
      // chuồng 4 góc
      const corner = [[0, 0], [0, 9], [9, 9], [9, 0]], NAMES = ['CHUỒNG ĐỎ', 'CHUỒNG XANH DƯƠNG', 'CHUỒNG VÀNG', 'CHUỒNG XANH LÁ'];
      for (let i = 0; i < 4; i++) {
        const q = this.corner(i), [y0, x0] = corner[q], col = C[i];
        svg += `<rect x="${x0 + .1}" y="${y0 + .1}" width="5.8" height="5.8" rx=".35" fill="${col.hex}" stroke="${col.dark}" stroke-width=".12"/>`;
        svg += `<rect x="${x0 + .45}" y="${y0 + .45}" width="5.1" height="5.1" rx=".3" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width=".05" stroke-dasharray=".15 .1"/>`;
        svg += `<rect x="${x0 + .95}" y="${y0 + .8}" width="4.1" height="4.1" rx=".9" fill="${col.soft}" stroke="#fff" stroke-width=".1"/>`;
        svg += `<image href="${IMG}ld-${LD_KEYS[i]}.webp" x="${x0 + .2}" y="${y0 + 1.6}" width=".8" height="2.2" opacity=".22"/>`;
        svg += `<image href="${IMG}ld-${LD_KEYS[i]}.webp" x="${x0 + 5}" y="${y0 + 1.6}" width=".8" height="2.2" opacity=".22" transform="translate(${2 * x0 + 10.8} 0) scale(-1 1)"/>`;
        LUDO.BASE[i].forEach(([br, bc]) => { const p = R(br, bc); svg += `<circle cx="${p[1]}" cy="${p[0]}" r=".62" fill="#fffdf6" stroke="${col.hex}" stroke-width=".1"/><circle cx="${p[1]}" cy="${p[0]}" r=".42" fill="none" stroke="${col.hex}" stroke-opacity=".35" stroke-width=".06"/>`; });
        const long = NAMES[i].length > 12, bw = long ? 4.7 : 3.6;
        svg += `<rect x="${x0 + 3 - bw / 2}" y="${y0 + 5.1}" width="${bw}" height=".66" rx=".33" fill="${col.dark}" stroke="#fff" stroke-opacity=".6" stroke-width=".04"/>`;
        svg += `<text x="${x0 + 3}" y="${y0 + 5.56}" font-size="${long ? .34 : .38}" text-anchor="middle" fill="#fff" font-weight="900" textLength="${bw - .5}" lengthAdjust="spacingAndGlyphs">${NAMES[i]}</text>`;
      }
      // đích ở giữa: 4 tam giác theo hướng về đích + la bàn vàng
      const tri = { 0: '6,6 9,6 7.5,7.5', 1: '9,6 9,9 7.5,7.5', 2: '6,9 9,9 7.5,7.5', 3: '6,6 6,9 7.5,7.5' };
      for (let i = 0; i < 4; i++) svg += `<polygon points="${tri[this.corner(i)]}" fill="${C[i].hex}" stroke="${C[i].dark}" stroke-width=".05"/>`;
      const star = n => { let pts = []; for (let k = 0; k < 16; k++) { const a = Math.PI / 8 * k - Math.PI / 2, rr = k % 2 ? .32 : (k % 4 ? .7 : 1.05); pts.push((7.5 + Math.cos(a) * rr).toFixed(3) + ',' + (7.5 + Math.sin(a) * rr).toFixed(3)); } return pts.join(' '); };
      svg += `<circle cx="7.5" cy="7.5" r="1.15" fill="#fff6dc" stroke="#b8862f" stroke-width=".1"/><circle cx="7.5" cy="7.5" r=".98" fill="none" stroke="#e3b85a" stroke-width=".05" stroke-dasharray=".08 .08"/>`;
      svg += `<polygon points="${star()}" fill="url(#ldGold)" stroke="#8a5a14" stroke-width=".04"/><circle cx="7.5" cy="7.5" r=".18" fill="#fff" stroke="#8a5a14" stroke-width=".04"/>`;
      svg += '</svg>';
      $('#ldSvg').innerHTML = svg;
      if (!Object.keys(this.pcs).length) {
        const pieces = $('#ldPieces');
        for (let c = 0; c < 4; c++) for (let h = 0; h < 4; h++) {
          const d = document.createElement('div'); d.className = 'ld-pc'; d.hidden = true;
          d.innerHTML = `<i class="sh"></i><img src="${IMG}ld-${LD_KEYS[c]}.webp" alt="" draggable="false">`;
          d.dataset.c = c; d.dataset.h = h;
          pieces.appendChild(d); this.pcs[c + ':' + h] = d;
        }
        const faces = [1, 2, 3, 4, 5, 6].map(n => `<div class="face f${n}">${PIPS[n].map(p => `<i style="grid-area:${Math.ceil(p / 3)}/${(p - 1) % 3 + 1}"></i>`).join('')}</div>`).join('');
        $('#ldCube').innerHTML = faces; $('#ldCube2').innerHTML = faces;
      }
    },
    orient(myColor) {
      this.myColor = myColor; this.rotSteps = (3 - myColor + 4) % 4;
      $('#ldRot').style.transform = 'none';
      this.build();
    },
    corner(color) { return (color + this.rotSteps) % 4; },   // 0 trên trái, 1 trên phải, 2 dưới phải, 3 dưới trái
    place(el, rc, k = 0, n = 1) {
      let [r, c] = rc;
      if (n > 1) { const a = k / n * Math.PI * 2; r += Math.sin(a) * .25; c += Math.cos(a) * .25; }
      const [y, x] = this.rot(r + .5, c + .5);
      el.style.left = (x / 15 * 100) + '%'; el.style.top = (y / 15 * 100) + '%';
      el.style.zIndex = String(10 + Math.round(y * 4));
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
          el.hidden = false; el.className = 'ld-pc' + (p >= LUDO.FINISH ? ' done' : '');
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
      fx.innerHTML = `<span class="boom">💥</span>${'<i></i>'.repeat(10)}<span class="bubble">${esc(lines)}</span><span class="foot">🦶</span>`;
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
      an.onfinish = () => { k.style.transition = ''; k.style.zIndex = ''; this.place(k, LUDO.cellOf(last.kick.color, last.kick.h, -1)); };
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
    async rollAnim(v) {
      const vals = Array.isArray(v) ? v : [v];
      this.spin += 2;
      vals.forEach((val, i) => {
        const d = $(i ? '#ldDice2' : '#ldDice'), cube = $(i ? '#ldCube2' : '#ldCube');
        d.classList.remove('idle', 'six', 'used');
        const [rx, ry] = DICE_ROT[val], sp = this.spin + i;
        cube.style.transform = `rotateX(${rx + 360 * sp + 25}deg) rotateY(${ry + 360 * sp - 20}deg)`;
        setTimeout(() => { cube.style.transform = `rotateX(${rx + 360 * sp}deg) rotateY(${ry + 360 * sp}deg)`; if (val === 6 || (vals.length === 2 && vals[0] === vals[1])) d.classList.add('six'); }, 900);
      });
      Sfx.tone([300, 360, 300, 420], .05, 'square', .03);
      await sleep(950);
      this.shown = vals;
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
    idle() { ['#ldDice', '#ldDice2'].forEach(id => { $(id).classList.add('idle'); $(id).classList.remove('six', 'used'); }); },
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
      await LdView.rollAnim(v);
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
          t.innerHTML = `<span class="fig">${esc(s.avatar || '🙂')}</span><span class="ped" style="--c:${TP_COLORS[s.color].hex};--d:${TP_COLORS[s.color].dark}"></span>`;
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
      el.innerHTML = `<div class="flip"><img class="back" src="${IMG}tp-back-${deck}.webp" alt=""><img class="front" src="${IMG}tp-${deck}${String(c.idx + 1).padStart(2, '0')}.webp" alt=""></div>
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
        const tk = this.token;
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
          else { this.msg(`${o.opp ? o.opp.name : 'Đối thủ'} hỏi: ${q.text} → ${e.a ? 'Có' : 'Không'}. ${o.myTurn ? 'Tới lượt bạn!' : ''}`, 'info'); Sfx.turn(); }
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
      const tk = this.token, g = this.g;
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
    $('#resultArt').textContent = art; $('#resultTitle').textContent = title; $('#resultText').textContent = text;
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
    global: null, lobby: null, online: [], rooms: [], chatOpen: false, unread: false, announced: null,
    meta() { return { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), frame: Auth.user.frame || '', at: this.at || (this.at = Date.now()) }; },
    start() {
      if (!ONLINE || !Auth.user || this.global) return;
      const sb = Auth.sb;
      this.global = sb.channel('hp-global', { config: { broadcast: { self: false }, presence: { key: Auth.user.id } } });
      this.global
        .on('presence', { event: 'sync' }, () => {
          const st = this.global.presenceState();
          this.online = Object.values(st).map(a => a[0]).filter(Boolean);
          $('#onlineCount').textContent = this.online.length; $('#onlineCount2').textContent = this.online.length;
          this.renderOnline();
        })
        .on('broadcast', { event: 'msg' }, ({ payload }) => this.addMsg(payload))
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
    retrack() { if (this.global) this.global.track(this.meta()); },
    announce(room) {   // chủ phòng báo phòng đang chờ (null = gỡ khỏi danh sách)
      this.announced = room;
      if (!this.lobby) return;
      if (room) this.lobby.track(room); else this.lobby.untrack();
    },
    renderRooms() {
      const list = this.rooms.filter(r => r.game === App.game.id && r.count < (r.max || MAXP));
      $('#openRoomCount').textContent = list.length;
      $('#openRooms').innerHTML = list.length ? list.map(r => `
        <li class="room"><span class="av sm">${esc(r.avatar || '🐱')}</span>
          <span class="info"><b>Phòng của ${esc(r.hostName)}</b><small>Mã ${esc(r.code)} · ${r.count}/${r.max || MAXP} người · ${r.cat ? esc(r.cat) + ' · ' : ''}${r.turn}${esc(r.unit || (r.max === 2 ? 's/nước' : r.cat ? 's/câu' : 's/lượt'))}</small></span>
          <button class="btn btn-green sm" data-join="${esc(r.code)}">Vào</button></li>`).join('')
        : '<li class="empty">Chưa có phòng nào. Tạo phòng đầu tiên nhé!</li>';
      $$('#openRooms [data-join]').forEach(b => b.onclick = () => Room.join(b.dataset.join));
    },
    renderOnline() {
      $('#onlineList').innerHTML = this.online.map(u => `<li><span class="av sm">${esc(u.avatar || '🐱')}</span>${esc(u.name)}${u.id === Auth.user?.id ? ' (bạn)' : ''}</li>`).join('');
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
      log.insertAdjacentHTML('beforeend', `<div class="cmsg ${mine ? 'mine' : ''}"><span class="av sm ${frameCls(m.frame)}">${esc(m.avatar || '🐱')}</span>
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
      $('#radarAvatar').textContent = avatarOf(Auth.user);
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
  const capOf = kind => kind === 'xq' || kind === 'gw' ? 2 : kind === 'ludo' || kind === 'tp' ? 4 : MAXP;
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
        .on('broadcast', { event: 'chat' }, ({ payload }) => this.addChat(payload.name, payload.text))
        .on('broadcast', { event: 'fx' }, ({ payload }) => this.onFx(payload))
        .on('broadcast', { event: 'settings' }, ({ payload }) => this.isHost && this.hostSettings(payload));

      $('#roomCode').textContent = this.code;
      $('#roomChatLog').innerHTML = ''; $('#matchChatLog').innerHTML = ''; $('#quizChatLog').innerHTML = ''; $('#ldChatLog').innerHTML = ''; $('#tpChatLog').innerHTML = ''; $('#gwChatLog').innerHTML = '';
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
      if (this.opts.quick) {
        clearTimeout(this.autoT);
        this.autoT = setTimeout(() => this.autoStartCheck(true), 6000);
      }
    }
    send(event, payload) { this.ch && this.ch.send({ type: 'broadcast', event, payload }); }
    meta() { return { ...this.me, joinedAt: this.joinedAt, v: this.verified }; }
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
      try { this.ch.untrack(); Auth.sb.removeChannel(this.ch); } catch { /* bỏ qua */ }
      Play.stopTimer(); Play.onTimeout = null; QuizUI.stop();
      Room.current = null; document.body.classList.remove('can-throw');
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
          cat: s.kind === 'gw' ? `${s.n || 24} thẻ` : s.kind === 'tp' ? 'Cờ tỷ phú' : s.kind === 'quiz' ? Quiz.catName(s.cat) : s.kind === 'xq' ? (s.variant === 'up' ? 'Cờ úp' : 'Cờ tướng') : s.kind === 'ludo' ? (s.goal === 2 ? 'Nhanh · 2 ngựa' : '4 ngựa') + ((s.nd || 1) === 2 ? ' · 2 xúc xắc' : '') : null, count: this.members.length, turn: s.turnMs / 1000, hostName: this.me.name, avatar: this.me.avatar });
      } else Net.announce(null);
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
      if (this.state.kind === 'gw') { const loser = this.state.players.find(p => p.id === id); if (loser) this.gwEnd((this.state.players.find(p => p.id !== id) || {}).id, `${loser.name} bỏ cuộc`); return; }
      if (this.state.kind === 'xq') { const loser = this.state.players.find(p => p.id === id); if (loser) this.xqEnd(this.state.players.find(p => p.id !== id), `${loser.name} đầu hàng`); return; }
      this.setState(E.eliminate(this.state, id, Date.now(), why));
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
            await LdView.rollAnim(dv);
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
      if (state.game && state.game !== App.game.id) setGame(state.game, true);
      if (state.status === 'waiting') {
        if (this.view !== 'room') { this.view = 'room'; closeModal('#dlgResult'); showView('room'); Play.stopTimer(); QuizUI.stop(); }
        this.renderRoom(); return;
      }
      if (state.kind === 'xq') {
        if (this.view !== 'xq') {
          this.view = 'xq'; showView('xq'); $('#xqSetup').hidden = true; $('#xqPlay').hidden = false;
          $('#xqChat').hidden = false; $('#btnXqUndo').hidden = true; $('#btnXqHint').hidden = true; $('#btnXqNew').hidden = true; $('#btnXqDraw').hidden = false;
          $('#xqChatLog').innerHTML = $('#roomChatLog').innerHTML;
        }
        this.renderXq(prev, remaining);
        if (state.status === 'ended' && this.recorded !== state.id) this.finishXq();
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
        QuizUI.pitchReset(meP && meP.alive ? avatarOf(meP) : '⚽', '');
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
      if (s.phase === 'r' && !hold && s.picks) for (const p of s.players) { const pk = s.picks[p.id]; if (pk && pk.i != null) (who[pk.i] = who[pk.i] || []).push(avatarOf(p)); }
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
        QuizUI.shoot(sh.result, sh.dir, shooter ? avatarOf(shooter) : '⚽', shooter ? shooter.name : '', () => {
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
        : (this._turnLabelKey === s.chain.length + ':' + s.turn ? this._turnLabel : (this._turnLabelKey = s.chain.length + ':' + s.turn, this._turnLabel = Fun.on() ? Fun.say('otherTurn', { who: cur.name }) : `Lượt của ${cur.name}`));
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
      const opts = gw ? (CFG.gwSecondOptions || [30, 45, 60]) : xq ? (CFG.xqMoveOptions || [30, 60, 120]) : quiz ? (CFG.quizSecondOptions || [10, 15, 20]) : ld ? (CFG.ludoSecondOptions || [15, 20, 30]) : tp ? (CFG.tpSecondOptions || [20, 30, 45]) : (CFG.turnSecondsOptions || [10, 15, 20, 30]);
      const tk = gw ? 'gw' : xq ? 'xq' : quiz ? 'q' : ld ? 'ld' : tp ? 'tp' : 'x';
      if ($('#roomTime').dataset.kind !== tk) {
        $('#roomTime').dataset.kind = tk;
        $('#roomTime').innerHTML = opts.map(t => `<button data-s="${t}">${t}s</button>`).join('');
        $$('#roomTime button').forEach(b => b.onclick = () => { const r = Room.current; if (!r) return; if (!r.isHost) return toast('Chỉ chủ phòng được đổi cài đặt'); r.hostSettings({ turnSeconds: +b.dataset.s }); });
      }
      $('#roomCatRow').hidden = !quiz; $('#roomTimeLabel').textContent = quiz ? 'Thời gian mỗi câu' : xq ? 'Thời gian mỗi nước' : 'Thời gian mỗi lượt';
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
      this.send('chat', { name: this.me.name, text }); this.addChat(this.me.name, text);
    }
    addChat(name, text, rawHtml) {
      const html = rawHtml ? `<div class="stk-msg"><b>${esc(name)}</b>${rawHtml}</div>` : name ? `<div><b>${esc(name)}</b>${esc(text)}</div>` : `<div class="sys">${esc(text)}</div>`;
      for (const id of ['#roomChatLog', '#matchChatLog', '#quizChatLog', '#xqChatLog', '#ldChatLog', '#tpChatLog', '#gwChatLog']) {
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
        return `<div class="p p${place}"><span class="av ${frameCls(r.frame)}">${esc(r.avatar || '🐱')}</span><span class="nm">${esc(r.display_name)}</span><span class="score">${icon} ${val(r)}</span><div class="block">${place}</div></div>`;
      }).join('') : '';
      list.innerHTML = rows.length > 3 ? rows.slice(3).map((r, i) => `<li><span class="r">${i + 4}</span><span class="av sm ${frameCls(r.frame)}">${esc(r.avatar || '🐱')}</span><span>${esc(r.display_name)}</span><span>${icon} ${val(r)}</span></li>`).join('')
        : (rows.length ? '' : '<li class="empty">Chưa có ai. Hãy là người đầu tiên! (tài khoản khách không được xếp hạng)</li>');
    } catch (e) { list.innerHTML = '<li class="empty">Chưa tải được bảng xếp hạng (đã chạy file schema.sql chưa?)</li>'; }
  }

  /* ================= Hồ sơ ================= */
  function avatarPicker(el, current, onPick) {
    el.innerHTML = AVATARS.map(a => `<button type="button" class="${a === current ? 'active' : ''}" data-a="${a}">${a}</button>`).join('');
    $$('button', el).forEach(b => b.onclick = () => { $$('button', el).forEach(x => x.classList.toggle('active', x === b)); onPick(b.dataset.a); });
  }
  async function openProfile() {
    const u = Auth.user; if (!u) return;
    avatarPicker($('#profileAvatars'), avatarOf(u), async a => {
      try { await Auth.updateProfile({ avatar: a }); refreshUserUI(); } catch (e) { toast(authError(e)); }
    });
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
      <li><b>Chơi với máy:</b> 3 mức Bình thường, Khó, Cao thủ. Có đi lại, gợi ý, lật bàn. Máy không nhìn trộm quân úp.</li>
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
    if (/provider is not enabled/i.test(m)) return 'Chưa bật đăng nhập Google trong Supabase (xem README).';
    if (/Manual linking is disabled/i.test(m)) return 'Chưa bật "Manual linking" trong Supabase (xem README).';
    if (/Password should be/i.test(m)) return 'Mật khẩu cần ít nhất 6 ký tự.';
    return m;
  }

  /* ================= Gắn sự kiện ================= */
  function bind() {
    const name = CFG.appName || 'Tieu Cuu';
    $('#brandName').textContent = name; document.title = name + ' – Game nối từ online';
    $('#brandLink').onclick = e => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); };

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
      Shop.throwMenu(av, m.name, id => r.sendFx({ type: 'throw', item: id, to: pid }));
    });
    $$('#lbTabs button').forEach(b => b.onclick = () => openLeaderboard(b.dataset.lb));
    $('#btnChat').onclick = () => (Net.chatOpen ? Net.closeChat() : Net.openChat());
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
    $('#btnGamePicker').onclick = () => { if (App.busy) return toast('Hãy rời phòng trước khi đổi game'); openModal('#dlgGames'); };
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
    $('#btnXqUndo').onclick = () => XqSolo.undo();
    $('#btnXqHint').onclick = () => XqSolo.hint();
    $('#btnXqNew').onclick = () => XqSolo.ready();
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
      await Shop.Wallet.flush(); Net.stop(); await Auth.signOut();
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
    Net.start();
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
    Shop.init({ Auth, ONLINE, store, toast, Sfx, esc, avatarOf, openModal, closeModal,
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

  window.__hp = { GwSolo, GwView, TpSolo, TpView, LdSolo, LdView, XqSolo, XqAI, XqView, App, Auth, Solo, QuizSolo, Room, Quick, Net, Play, loadDict, setGame, setMode };
  main();
})();
