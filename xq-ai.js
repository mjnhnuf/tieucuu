/* Máy chơi cờ tướng chạy nền (Web Worker) để giao diện không bị đứng khi máy đang tính */
importScripts('xiangqi.js');
self.onmessage = e => {
  const { id, pub, level, captured, keys, hint } = e.data;
  try {
    const g = XQ.fromPublic(pub);
    const mv = XQ.think(g.pos, hint ? 'hard' : level, { captured, pathHashes: keys });
    self.postMessage({ id, move: mv });
  } catch (err) { self.postMessage({ id, error: String(err) }); }
};
