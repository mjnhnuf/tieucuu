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
  const avatarOf = p => (p && p.avatar) || '🐱';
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
      $('#setSound').checked = this.v.sound; $('#setVolume').value = this.v.volume; $('#setSpeak').checked = this.v.speak;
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

  /* ================= Từ điển ================= */
  const dictCache = {};
  function loadDict(lang) {
    if (!dictCache[lang]) {
      dictCache[lang] = (async () => {
        const text = f => fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.text(); });
        const lines = t => t.split('\n').filter(Boolean);
        if (lang === 'en') {
          const [all, bot] = await Promise.all([fetch('en.json').then(r => r.json()), text('en-bot.txt')]);
          return new E.Dictionary('en', all, lines(bot));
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
      const { data } = await Auth.sb.from('profiles').select('games,wins,words,best_chain_vi,best_chain_en').eq('id', Auth.user.id).maybeSingle();
      return { ...EMPTY_STATS, ...(data || {}) };
    },
    best(lang) { return store.get('hp_best_' + lang, 0); },
    async record({ won, words, lang, chain, online }) {
      if (!online) store.set('hp_best_' + lang, Math.max(this.best(lang), chain));
      try {
        if (!ONLINE) {
          const s = { ...EMPTY_STATS, ...store.get('hp_local_stats', {}) };
          if (online) { s.games++; if (won) s.wins++; }
          s.words += words; const k = 'best_chain_' + lang; s[k] = Math.max(s[k], chain);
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
    document.body.dataset.game = g.lang;
    $('#curGameIcon').innerHTML = g.icon; $('#curGameName').textContent = g.name;
    renderGameLists();
    loadDict(g.lang).catch(() => {});
    if (!App.busy) setMode(App.mode);
  }

  function showView(name) {
    $$('#panel .view').forEach(v => { v.hidden = v.id !== 'view-' + name; });
  }

  function setMode(mode) {
    if (App.busy) return toast('Hãy rời phòng hoặc hủy tìm trận trước');
    App.mode = mode;
    $$('#modeTabs button').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    Solo.stop();
    if (mode === 'solo') { showView('play'); Solo.ready(); }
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
            const ipa = m.ipa ? (m.ipa.startsWith('/') ? m.ipa : '/' + m.ipa + '/') : '';
            html = `<span class="ipa">${esc(ipa)}</span>${esc(m.mean)}` + (m.form ? `<span class="form">${esc(m.form)} của "${esc(m.base)}"</span>` : '');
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
    msg(text, kind = 'info') {
      const m = $('#playMsg'); m.textContent = text || ''; m.className = 'play-msg ' + kind;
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
          <span class="av sm">${esc(avatarOf(p))}</span><span class="nm">${esc(p.name)}</span><span class="sc">${p.score} từ</span></li>`);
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
      Play.msg(''); Play.clearInput();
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
      if (!r.ok) { Sfx.bad(); return Play.msg(r.reason, 'err'); }
      Sfx.ok(); Play.msg('✓ ' + r.word, 'ok'); Play.clearInput();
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
          Play.msg('Máy bí từ! Bạn được cộng 1 điểm 🎉', 'info'); Sfx.win();
        } else {
          s.current = w; s.used.push(w); s.hist.push({ word: w, by: 'máy' });
          Play.msg('');
        }
        this.myTurn();
      }, 450 + Math.random() * 700);
    },
    hint() {
      const s = this.s; if (!s || s.status !== 'playing') return;
      if (s.hints <= 0) return toast('Bạn đã dùng hết gợi ý');
      const w = E.pickWord(s.lang, this.dict, s.current, s.used);
      if (!w) return Play.msg('Không còn từ nào để nối, hãy bấm cờ để qua lượt', 'info');
      s.hints--; $('#hintLeft').textContent = s.hints;
      Play.msg('Gợi ý: ' + Play.hintText(s.lang, w), 'info');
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
        title: newRec ? 'Kỷ lục mới!' : (why === 'timeout' ? 'Hết giờ!' : 'Bạn chịu thua'),
        text: `Bạn nối được ${s.count} từ. Kỷ lục: ${Math.max(prev, s.count)}.` + (answer ? ` Có thể nối: "${answer}".` : ''),
        again: () => this.start(), againLabel: 'Chơi lại',
        onClose: () => this.ready(),
      });
    },
  };

  function showResult({ art, title, text, again, againLabel = 'Chơi lại', closeLabel = 'Đóng', onClose }) {
    $('#resultArt').textContent = art; $('#resultTitle').textContent = title; $('#resultText').textContent = text;
    const a = $('#btnResultAgain'); a.hidden = !again; a.textContent = againLabel;
    a.onclick = () => { closeModal('#dlgResult'); again && again(); };
    $('#btnResultClose').textContent = closeLabel;
    $('#btnResultClose').onclick = () => { closeModal('#dlgResult'); onClose && onClose(); };
    openModal('#dlgResult');
  }

  /* ================= Mạng: online, chat chung, danh sách phòng ================= */
  const Net = {
    global: null, lobby: null, online: [], rooms: [], chatOpen: false, unread: false, announced: null,
    meta() { return { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), at: this.at || (this.at = Date.now()) }; },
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
      const list = this.rooms.filter(r => r.lang === App.lang && r.count < MAXP);
      $('#openRoomCount').textContent = list.length;
      $('#openRooms').innerHTML = list.length ? list.map(r => `
        <li class="room"><span class="av sm">${esc(r.avatar || '🐱')}</span>
          <span class="info"><b>Phòng của ${esc(r.hostName)}</b><small>Mã ${esc(r.code)} · ${r.count}/${MAXP} người · ${r.turn}s/lượt</small></span>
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
      const m = { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user), text, at: Date.now() };
      this.global.send({ type: 'broadcast', event: 'msg', payload: m });
      this.addMsg(m);
      Auth.sb.from('chat_messages').insert({ user_id: m.id, name: m.name, avatar: m.avatar, text }).then(() => {}, () => {});
    },
    addMsg(m, silent) {
      const log = $('#globalChatLog');
      const mine = Auth.user && m.id === Auth.user.id;
      log.insertAdjacentHTML('beforeend', `<div class="cmsg ${mine ? 'mine' : ''}"><span class="av sm">${esc(m.avatar || '🐱')}</span>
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
      const lang = App.lang;
      this.ch = Auth.sb.channel('hp-queue-' + lang, { config: { broadcast: { self: false }, presence: { key: Auth.user.id } } });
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
      const group = L.slice(0, MAXP);
      const N = (CFG.quickMatchWaitSeconds || 8) * 1000;
      const newest = Date.now() - Math.max(...group.map(p => p.since));   // chờ thêm chút nếu vừa có người vào
      if (group.length >= MAXP || (group.length >= 2 && waited >= N && (newest >= 2000 || waited >= N * 2))) {
        const code = Room.newCode(), ids = group.map(p => p.id);
        this.ch.send({ type: 'broadcast', event: 'match', payload: { code, ids } });
        this.go(code, ids);
      }
    },
    go(code, ids) {
      if (this.matched) return;
      this.matched = true;
      this.leaveQueue();
      Sfx.turn(); toast('Đã tìm thấy trận!');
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
  const Room = {
    current: null,
    newCode() { return String(Math.floor(10000 + Math.random() * 90000)); },
    async join(code, opts = {}) {
      if (!ONLINE) return toast('Cần cấu hình Supabase để chơi online (xem README).', 4000);
      code = String(code).replace(/\D/g, '').slice(0, 5);
      if (code.length !== 5) return toast('Mã phòng gồm 5 chữ số');
      if (this.current) this.current.leave(true);
      Solo.stop();
      setBusy('room');
      this.current = new OnlineRoom(code, opts);
      await this.current.connect();
    },
  };

  class OnlineRoom {
    constructor(code, opts) {
      this.code = code; this.opts = opts;
      this.me = { id: Auth.user.id, name: Auth.user.name, avatar: avatarOf(Auth.user) };
      this.joinedAt = Date.now(); this.members = []; this.state = null; this.isHost = false;
      this.dict = null; this.tick = 0; this.recorded = null; this.closed = false; this.view = 'room';
      this.isPublic = !opts.quick;
    }

    async connect() {
      this.ch = Auth.sb.channel('hp-room-' + this.code, { config: { broadcast: { self: false }, presence: { key: this.me.id } } });
      this.ch
        .on('presence', { event: 'sync' }, () => this.onPresence())
        .on('broadcast', { event: 'state' }, ({ payload }) => this.onState(payload))
        .on('broadcast', { event: 'submit' }, ({ payload }) => this.isHost && this.hostSubmit(payload.from, payload.word))
        .on('broadcast', { event: 'quit' }, ({ payload }) => this.isHost && this.hostEliminate(payload.from, 'quit'))
        .on('broadcast', { event: 'reject' }, ({ payload }) => { if (payload.to === this.me.id) { Sfx.bad(); Play.msg(payload.reason, 'err'); } })
        .on('broadcast', { event: 'hello' }, () => this.isHost && this.broadcast())
        .on('broadcast', { event: 'chat' }, ({ payload }) => this.addChat(payload.name, payload.text))
        .on('broadcast', { event: 'settings' }, ({ payload }) => this.isHost && this.hostSettings(payload));

      history.replaceState(null, '', '#/phong/' + this.code);
      $('#roomCode').textContent = this.code;
      $('#roomChatLog').innerHTML = ''; $('#matchChatLog').innerHTML = '';
      showView('room'); this.renderRoom();
      await new Promise(resolve => {
        this.ch.subscribe(async st => {
          if (st === 'SUBSCRIBED') { await this.ch.track({ ...this.me, joinedAt: this.joinedAt }); this.send('hello', {}); resolve(); }
          else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { toast('Mất kết nối, đang thử lại...'); resolve(); }
        });
      });
      this.addChat(null, this.opts.quick ? 'Đã ghép trận! Ván sẽ bắt đầu ngay khi mọi người vào.' : `Bạn đã vào phòng ${this.code}`);
      if (this.opts.quick) {
        clearTimeout(this.autoT);
        this.autoT = setTimeout(() => this.autoStartCheck(true), 6000);
      }
    }
    send(event, payload) { this.ch && this.ch.send({ type: 'broadcast', event, payload }); }

    leave(silent) {
      if (this.closed) return; this.closed = true;
      clearInterval(this.tick); clearTimeout(this.autoT);
      if (this.isHost) Net.announce(null);
      try { this.ch.untrack(); Auth.sb.removeChannel(this.ch); } catch { /* bỏ qua */ }
      Play.stopTimer(); Play.onTimeout = null;
      Room.current = null;
      history.replaceState(null, '', location.pathname + location.search);
      if (!silent) { setBusy(null); setMode(this.opts.quick ? 'quick' : 'friends'); }
    }

    onPresence() {
      const raw = this.ch.presenceState(), list = [];
      for (const k in raw) { const m = raw[k][0]; if (m) list.push(m); }
      list.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
      const before = new Set(this.members.map(m => m.id)), now = new Set(list.map(m => m.id));
      list.forEach(m => { if (this.members.length && !before.has(m.id) && m.id !== this.me.id) this.addChat(null, `${m.name} đã vào phòng`); });
      this.members.forEach(m => { if (!now.has(m.id)) this.addChat(null, `${m.name} đã rời phòng`); });
      this.members = list;
      if (list.findIndex(m => m.id === this.me.id) >= MAXP) { toast('Phòng đã đủ 4 người'); this.leave(); return; }
      const was = this.isHost;
      this.isHost = list.length > 0 && list[0].id === this.me.id;
      if (was && !this.isHost) Net.announce(null);
      if (this.isHost) this.hostSync(!was);
      if (this.view === 'room') this.renderRoom();
    }

    async hostSync(becameHost) {
      let s = this.state || E.createGame({ lang: App.lang, turnSeconds: CFG.defaultTurnSeconds || 20, players: [] });
      const ids = new Set(this.members.map(m => m.id));
      if (s.status === 'playing') {
        if (becameHost) { s = { ...s, deadline: Date.now() + s.turnMs }; await this.ensureDict(s.lang); this.startTick(); }
        for (const p of s.players) if (p.alive && !ids.has(p.id)) s = E.eliminate(s, p.id, Date.now(), 'left');
      } else if (s.status === 'waiting') {
        s = { ...s, players: this.members.slice(0, MAXP).map(m => ({ id: m.id, name: m.name, avatar: m.avatar, isBot: false, alive: true, score: 0 })) };
      }
      this.setState(s);
      this.autoStartCheck(false);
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
      if (this.isPublic && s && s.status === 'waiting' && this.members.length < MAXP) {
        Net.announce({ code: this.code, lang: s.lang, count: this.members.length, turn: s.turnMs / 1000, hostName: this.me.name, avatar: this.me.avatar });
      } else Net.announce(null);
    }

    hostSettings(p) {
      if (!this.state || this.state.status === 'playing') return;
      const s = { ...this.state };
      if (p.turnSeconds) s.turnMs = Math.min(60, Math.max(5, +p.turnSeconds)) * 1000;
      if (typeof p.isPublic === 'boolean') this.isPublic = p.isPublic;
      this.setState(s);
    }
    async hostStart() {
      if (this.members.length < 2) return toast('Cần ít nhất 2 người');
      $('#btnStartRoom').disabled = true;
      const base = this.state;
      try { await this.ensureDict(base.lang); } catch { $('#btnStartRoom').disabled = false; return toast('Không tải được từ điển'); }
      const players = this.members.slice(0, MAXP).map(m => ({ id: m.id, name: m.name, avatar: m.avatar }));
      let s = E.createGame({ lang: base.lang, turnSeconds: base.turnMs / 1000, players });
      s.players.forEach((p, i) => { p.avatar = players[i].avatar; });
      s = E.startGame(s, this.dict, Date.now());
      this.setState(s); this.startTick();
    }
    hostBackToRoom() {
      this.setState({ ...this.state, status: 'waiting', chain: [], used: [], currentWord: null, winner: null, log: [] });
      this.hostSync(false);
    }
    startTick() {
      clearInterval(this.tick);
      this.tick = setInterval(() => {
        if (!this.isHost || !this.state) return;
        const n = E.tick(this.state, Date.now()); if (n) this.setState(n);
      }, 200);
    }
    async hostSubmit(from, word) {
      if (!this.state || this.state.status !== 'playing') return;
      await this.ensureDict(this.state.lang);
      const r = E.validateMove(this.state, this.dict, from, word);
      if (!r.ok) {
        if (from === this.me.id) { Sfx.bad(); Play.msg(r.reason, 'err'); } else this.send('reject', { to: from, reason: r.reason });
        return;
      }
      this.setState(E.applyMove(this.state, from, r.word, Date.now()));
    }
    hostEliminate(id, why) { if (this.state && this.state.status === 'playing') this.setState(E.eliminate(this.state, id, Date.now(), why)); }

    setState(s) { this.state = s; this.broadcast(); this.onState({ state: s, remaining: s.deadline - Date.now() }, true); this.announce(); }
    broadcast() { if (this.state) this.send('state', { state: this.state, remaining: this.state.deadline - Date.now() }); }

    onState({ state, remaining }, fromSelf = false) {
      if (this.closed || (!fromSelf && this.isHost)) return;
      const prev = this.state; this.state = state;
      if (state.lang !== App.lang) setGame(GAMES.find(g => g.lang === state.lang).id, true);
      if (state.status === 'waiting') {
        if (this.view !== 'room') { this.view = 'room'; closeModal('#dlgResult'); showView('room'); Play.stopTimer(); }
        this.renderRoom(); return;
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

    renderPlay(prev, remaining) {
      const s = this.state, me = this.me.id, cur = E.currentPlayer(s);
      const meP = s.players.find(p => p.id === me);
      const myTurn = s.status === 'playing' && cur && cur.id === me && meP && meP.alive;
      Play.seats(s.players, s.turn, me, s.status);
      Play.stats(s.chain.length - 1, null);
      const last = s.chain[s.chain.length - 1];
      const byName = last && last.by ? (s.players.find(p => p.id === last.by) || {}).name : null;
      let label = s.status !== 'playing' ? 'Ván đã kết thúc'
        : myTurn ? 'Tới lượt bạn! Nối tiếp từ' : `Lượt của ${cur.name}`;
      if (s.status === 'playing' && meP && !meP.alive) label += ' · bạn đã bị loại';
      if (!meP) label += ' · bạn đang xem';
      Play.word(s.currentWord, s.lang, label, { sub: byName ? `${byName} vừa nối` : 'Từ mở đầu' });
      Play.history(s.chain.map(c => ({ word: c.word, mine: c.by === me, by: c.by ? (s.players.find(p => p.id === c.by) || {}).name : 'mở đầu' })));
      Play.timer(Math.max(0, s.status === 'playing' ? remaining : 0), s.turnMs, s.status === 'playing', myTurn);
      Play.onTimeout = null;  // chủ phòng xử lý hết giờ
      const chainChanged = !prev || !prev.chain || prev.chain.length !== s.chain.length;
      if (chainChanged) {
        Play.clearInput();
        if (last && last.by === me) { Sfx.ok(); Play.msg('✓ ' + last.word, 'ok'); } else if (prev && prev.status === 'playing') Play.msg('');
      }
      Play.input(!!myTurn, E.tailOf(s.lang, s.currentWord), chainChanged || (prev && E.currentPlayer(prev)?.id !== me));
      if (myTurn && prev && (E.currentPlayer(prev)?.id !== me || chainChanged)) Sfx.turn();
      $('#btnFlag').hidden = !(meP && meP.alive && s.status === 'playing');
      const ev = s.log && s.log[0];
      if (ev && ev.t === 'out' && prev && JSON.stringify(prev.log?.[0]) !== JSON.stringify(ev)) {
        const p = s.players.find(x => x.id === ev.by);
        const why = { timeout: 'hết giờ', quit: 'chịu thua', left: 'rời phòng' }[ev.why] || '';
        if (p) { toast(`${p.id === me ? 'Bạn' : p.name} bị loại (${why})`); if (p.id === me) Sfx.lose(); }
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
        art: won ? '🏆' : '💗', title: won ? 'Bạn thắng!' : (w ? `${w.name} thắng!` : 'Hết ván'),
        text: `Chuỗi dài ${s.chain.length - 1} từ.` + (meP ? ` Bạn nối được ${meP.score} từ.` : '') +
          (!quick && !this.isHost ? ' Chờ chủ phòng mở ván mới nhé.' : ''),
        again: quick ? () => { this.leave(true); setBusy(null); App.mode = 'quick'; setMode('quick'); Quick.find(); }
          : (this.isHost ? () => this.hostBackToRoom() : null),
        againLabel: quick ? 'Tìm trận mới' : 'Về phòng chờ',
        closeLabel: quick ? 'Về sảnh' : 'Đóng',
        onClose: quick ? () => this.leave() : null,
      });
    }

    async ensureDict(lang) { if (!this.dict || this.dict.lang !== lang) this.dict = await loadDict(lang); return this.dict; }

    submit(raw) {
      const s = this.state; if (!s || s.status !== 'playing') return;
      let word = Play.compose(s.lang, s.currentWord, raw);
      if (this.dict && this.dict.lang === s.lang) {
        const r = E.validateMove(s, this.dict, this.me.id, word);
        if (!r.ok) { Sfx.bad(); return Play.msg(r.reason, 'err'); }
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
      const cells = [];
      for (let i = 0; i < MAXP; i++) {
        const m = this.members[i];
        cells.push(m ? `<li><span class="av">${esc(m.avatar || '🐱')}</span><span class="nm">${esc(m.name)}${m.id === this.me.id ? ' (bạn)' : ''}</span>${m.id === hostId ? '<span class="tag">Chủ phòng</span>' : ''}</li>`
          : '<li class="empty"><span class="av">+</span><span class="nm">Đang chờ...</span></li>');
      }
      $('#roomSlots').innerHTML = cells.join('');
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
    chat(text) {
      text = text.trim().slice(0, 200); if (!text) return;
      this.send('chat', { name: this.me.name, text }); this.addChat(this.me.name, text);
    }
    addChat(name, text) {
      const html = name ? `<div><b>${esc(name)}</b>${esc(text)}</div>` : `<div class="sys">${esc(text)}</div>`;
      for (const id of ['#roomChatLog', '#matchChatLog']) {
        const log = $(id); log.insertAdjacentHTML('beforeend', html);
        while (log.children.length > 80) log.firstChild.remove();
        log.scrollTop = log.scrollHeight;
      }
    }
  }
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
      const val = r => kind === 'wins' ? r.wins : kind === 'vi' ? r.best_chain_vi : r.best_chain_en;
      const icon = kind === 'wins' ? '🏆' : '🔗';
      const top = [rows[1], rows[0], rows[2]];
      pod.innerHTML = rows.length ? top.map((r, i) => {
        const place = [2, 1, 3][i];
        if (!r) return '<div></div>';
        return `<div class="p p${place}"><span class="av">${esc(r.avatar || '🐱')}</span><span class="nm">${esc(r.display_name)}</span><span class="score">${icon} ${val(r)}</span><div class="block">${place}</div></div>`;
      }).join('') : '';
      list.innerHTML = rows.length > 3 ? rows.slice(3).map((r, i) => `<li><span class="r">${i + 4}</span><span class="av sm">${esc(r.avatar || '🐱')}</span><span>${esc(r.display_name)}</span><span>${icon} ${val(r)}</span></li>`).join('')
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
      ['Tỉ lệ thắng', s.games ? Math.round(s.wins / s.games * 100) + '%' : '–'],
    ].map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
  }

  function helpHtml() {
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

    // Ghép nhanh
    $('#btnFindMatch').onclick = () => Quick.find();
    $('#btnCancelMatch').onclick = () => Quick.cancel();

    // Bạn bè / phòng
    $('#btnCreateRoom').onclick = () => Room.join(Room.newCode());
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
      Net.stop(); await Auth.signOut(); refreshUserUI(); setMode('solo'); openModal('#dlgWelcome');
    };
    $('#btnSignOut').onclick = signOut; $('#btnSignOut2').onclick = signOut;

    window.addEventListener('hashchange', () => {
      const m = location.hash.match(/^#\/phong\/(\d{5})$/);
      if (m && Auth.user && (!Room.current || Room.current.code !== m[1])) Room.join(m[1]);
    });
    window.addEventListener('beforeunload', () => { if (Room.current) Room.current.leave(true); Quick.leaveQueue(); });
  }

  function afterLogin() {
    refreshUserUI();
    Net.start();
    const m = location.hash.match(/^#\/phong\/(\d{5})$/);
    if (m) Room.join(m[1]);
  }

  async function main() {
    Settings.apply();
    bind();
    setGame(App.game.id);
    setMode('solo');
    refreshUserUI();
    try { await Auth.init(); } catch (e) { console.error(e); toast('Không kết nối được Supabase, kiểm tra config.js', 6000); }
    refreshUserUI();
    if (Auth.user) afterLogin(); else openModal('#dlgWelcome');
  }

  window.__hp = { App, Auth, Solo, Room, Quick, Net, Play, loadDict, setGame, setMode };
  main();
})();
