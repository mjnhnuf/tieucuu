/* Máy chơi cờ tướng chạy nền (Web Worker) để giao diện không bị đứng khi máy đang tính */
importScripts('xiangqi.js');
try { importScripts('xqmate.js'); } catch (e) { /* không có WebAssembly thì dùng bản JS */ }
self.onmessage = e => {
  if (e.data.pz) {   // cờ thế
    const { id, pz, b, cap, reset } = e.data;
    try {
      const M = self.XQMATE;
      if (reset) { XQ.Mate.reset(); if (M) M.reset(); }
      const res = M ? (pz === 'hint' ? M.hint(b, cap) : M.step(b, cap)) : (pz === 'hint' ? XQ.pzHint(b, cap) : XQ.pzStep(b, cap));
      self.postMessage({ id, res });
    }
    catch (err) { self.postMessage({ id, error: String(err) }); }
    return;
  }
  const { id, pub, level, captured, keys, hint } = e.data;
  try {
    const g = XQ.fromPublic(pub);
    const mv = XQ.think(g.pos, hint ? 'hard' : level, { captured, pathHashes: keys });
    self.postMessage({ id, move: mv });
  } catch (err) { self.postMessage({ id, error: String(err) }); }
};
