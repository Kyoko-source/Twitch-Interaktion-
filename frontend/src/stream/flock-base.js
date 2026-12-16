// What flock.js and flock-shows.js share: the size of the strip, one chicken, and a few helpers.
export const W = 1920, H = 460, GROUND = H - 16;
export const COLORS = ["#fff6e5", "#f2c14e", "#c9743a", "#8a5a3b", "#f7a8c4", "#9ad0f5", "#b6e3a1", "#c6a8f0", "#ff8a65", "#e8e8ee"];
export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);

/** The colour between two others; k: how much of the second one. */
export function mix(a, b, k = 0.5) {
  const part = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(part(a, i) * (1 - k) + part(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
}

export class Chicken {
  constructor(name, x, lane = hash(name) % 4) {
    this.name = name; this.x = x; this.lane = lane; this.color = COLORS[hash(name) % COLORS.length];
    this.dir = x < W / 2 ? 1 : -1; this.target = rand(120, W - 120); this.rest = 0; this.step = rand(0, 6);
    this.hats = []; this.cup = false; this.sleeps = false; this.jumpAt = -9; this.danceUntil = 0; this.acted = null; this.size = 1; this.speed = rand(45, 85);
  }
}

/** Walks a bit towards x; true once it is there. */
export function stepTo(bird, x, far) {
  const way = x - bird.x;
  bird.walking = Math.abs(way) > 2;
  if (bird.walking) { bird.dir = Math.sign(way); bird.x += bird.dir * Math.min(Math.abs(way), far); }
  return !bird.walking;
}
