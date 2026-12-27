// What all pictures of the chaos on stream are drawn with (chaos-scene.js, chaos-pinball.js, chaos-clean.js, chaos-popups.js).
export const W = 1920, H = 1080;
export const FLOOR = 1066, TAU = Math.PI * 2;   // FLOOR and the height of the chickens as in twitch_bot_chaos.py
export const FONT = "Inter, 'Segoe UI', system-ui, sans-serif";
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const soft = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
export const part = (t, from, to) => soft((t - from) / (to - from));
export const mix = (a, b, k) => a + (b - a) * k;
export const dice = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };   // always the same "random" numbers

export function text(c, words, x, y, size, { color = "#fff", edge = "#1b1729", weight = 900, align = "center", font = FONT, most = 0 } = {}) {
  c.font = `${weight} ${size}px ${font}`;
  const wide = c.measureText(words).width;
  c.save(); c.translate(x, y); if (most && wide > most) c.scale(most / wide, most / wide);
  c.textAlign = align; c.textBaseline = "middle"; c.lineJoin = "round";
  if (edge) { c.lineWidth = size * 0.2; c.strokeStyle = edge; c.strokeText(words, 0, 0); }
  c.fillStyle = color; c.fillText(words, 0, 0); c.restore();
}

/** below: the bubble hangs under the point instead, for chickens at the upper edge. */
export function bubble(c, words, x, y, k = 1, below = false) {
  if (k <= 0) return;
  c.save(); c.translate(x, y); c.scale(k, k); c.font = `800 34px ${FONT}`;
  const w = c.measureText(words).width + 44;
  c.translate(clamp(x, w / 2 + 10, W - w / 2 - 10) - x, 0);
  c.fillStyle = "#fff"; c.strokeStyle = "#1b1729"; c.lineWidth = 5; c.lineJoin = "round";
  c.save(); if (below) c.scale(1, -1);
  c.beginPath(); c.moveTo(-12, -4); c.lineTo(0, 20); c.lineTo(16, -4); c.closePath(); c.stroke(); c.fill();
  c.beginPath(); c.roundRect ? c.roundRect(-w / 2, -58, w, 56, 20) : c.rect(-w / 2, -58, w, 56); c.stroke(); c.fill();
  c.fillStyle = "#fff"; c.fillRect(-9, -8, 20, 8); c.restore();
  c.fillStyle = "#1b1729"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(words, 0, below ? 29 : -29); c.restore();
}

/** The chicken of flock.js (drawBird), here on its own; its feet stand at (x, y). */
export function hen(c, x, y, { size = 1.5, dir = 1, color = "#fff6e5", step = null, flap = 0, tilt = 0, open = 0, look = 0, mask = false, helmet = false, sweat = 0, shades = false } = {}) {
  c.save(); c.translate(x, y); c.scale(size * dir, size); c.rotate(tilt);
  c.lineCap = c.lineJoin = "round"; c.lineWidth = 3.5; c.strokeStyle = "#e08a1e";
  const swing = step === null ? 0 : Math.sin(step);
  for (const side of [-1, 1]) { const foot = side * 6 + swing * side * 10; c.beginPath(); c.moveTo(side * 5, -16); c.lineTo(foot, 0); c.lineTo(foot + 8, 0); c.stroke(); }
  c.strokeStyle = "rgba(40,22,10,0.9)"; c.lineWidth = 2.5; c.fillStyle = color;
  c.beginPath(); c.moveTo(-18, -38); c.quadraticCurveTo(-42, -62, -38, -34); c.quadraticCurveTo(-34, -12, -4, -13); c.quadraticCurveTo(26, -13, 27, -38);
  c.lineTo(30, -60); c.arc(19, -60, 11, 0, Math.PI, true); c.quadraticCurveTo(6, -40, -18, -38); c.closePath(); c.fill(); c.stroke();
  c.save(); c.translate(-4, -32); c.rotate(flap ? -0.9 + Math.sin(flap) * 0.9 : 0.1);
  c.fillStyle = flap ? color : "rgba(0,0,0,0.15)"; c.beginPath(); c.ellipse(flap ? -14 : -3, 0, flap ? 26 : 15, 10, 0, 0, 7); c.fill(); if (flap) c.stroke(); c.restore();
  c.fillStyle = "#e23b3b";
  if (!helmet) { c.beginPath(); c.arc(13, -72, 4.5, 0, 7); c.arc(19, -74, 5, 0, 7); c.arc(25, -71, 4, 0, 7); c.fill(); }
  c.beginPath(); c.ellipse(30, -51, 3, 5, 0, 0, 7); c.fill();
  c.fillStyle = "#f5a623"; c.strokeStyle = "#8a5a00"; c.lineWidth = 1.2;
  for (const way of [-1, 1]) { c.save(); c.translate(28, -59.5); c.rotate(way * open * 0.6); c.beginPath(); c.moveTo(0, way * 5); c.lineTo(14, way * 0.4); c.lineTo(0, 0); c.closePath(); c.fill(); c.stroke(); c.restore(); }
  if (mask) { c.fillStyle = "#17171c"; c.beginPath(); c.ellipse(21, -62, 11, 5.5, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(11, -63); c.lineTo(-2, -70); c.lineTo(0, -60); c.closePath(); c.fill(); }
  c.fillStyle = "#fff"; c.beginPath(); c.arc(23, -62, 4.2, 0, 7); c.fill();
  c.fillStyle = "#1c1410"; c.beginPath(); c.arc(24 + look, -62, 2.4, 0, 7); c.fill();
  if (shades) { c.fillStyle = "#101018"; c.fillRect(6, -66, 26, 3); c.beginPath(); c.ellipse(25, -61.5, 8, 5.5, 0, 0, 7); c.fill(); c.fillStyle = "rgba(255,255,255,0.7)"; c.fillRect(21, -64.5, 4, 2); }
  if (helmet) { c.fillStyle = "#ffc62e"; c.strokeStyle = "#8a5a00"; c.lineWidth = 2; c.beginPath(); c.arc(19, -69, 12, Math.PI, 0); c.lineTo(37, -69); c.lineTo(37, -66); c.lineTo(7, -66); c.closePath(); c.fill(); c.stroke(); }
  if (sweat) { c.fillStyle = "#7cc8ff"; for (let i = 0; i < 3; i += 1) { const k = (sweat + i / 3) % 1; c.globalAlpha = 1 - k; c.beginPath(); c.arc(8 - k * 22, -72 - i * 5 - k * 8, 3, 0, 7); c.fill(); } }
  c.restore();
}
