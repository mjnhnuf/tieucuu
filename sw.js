/* Tieu Cuu – service worker: cho phép cài app và chơi đơn khi mất mạng.
 * Mỗi lần cập nhật web, tăng số VERSION để điện thoại tải bản mới. */
const VERSION = 'tieucuu-v14';
const CORE = [
  './', 'index.html', 'style.css', 'config.js', 'engine.js', 'games.js', 'quiz.js', 'xiangqi.js', 'xq-ai.js', 'pitch3d.js', 'three.min.js', 'ludo.js', 'typhu.js', 'guesswho.js', 'shop.js', 'app.js',
  'vi.txt', 'vi-bot.txt', 'en.json', 'en-bot.txt', 'en-extra.txt', 'quiz.json',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Có mạng: lấy bản mới nhất rồi lưu lại. Mất mạng: dùng bản đã lưu.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const supabaseLib = url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('supabase-js');
  const fonts = url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com');
  if (!sameOrigin && !supabaseLib && !fonts) return;   // dữ liệu online (Supabase) luôn đi thẳng mạng
  e.respondWith(
    fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : undefined)))
  );
});
