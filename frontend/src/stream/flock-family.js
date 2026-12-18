// What goes on next to everything else, for as long as it takes: eggs and chicks of married chickens,
// and the karaoke stage for whoever wished for the song that is playing. No scenes, so they block nothing.
import { GROUND, W, clamp, hash, mix, rand, stepTo } from "./flock-base.js";

const CROWD = 40;   // seconds the others watch, then they go on with their own lives
const STAGE = 46;   // height of the stage

export class Families {
  constructor(flock) { this.flock = flock; this.list = []; this.nests = new Map(); this.kids = new Map(); }

  clear() { this.list = []; this.nests.clear(); this.kids.clear(); }

  /** Chicks that still have to get on the bus. */
  waiting() { return [...this.kids.values()].some((c) => !c.leaves && !c.inside); }

  alive() { return this.kids.size > 0 || this.nests.size > 0; }

  update(list, first) {
    const f = this.flock, eggs = new Set(), here = new Set();
    this.list = list;
    for (const family of list) {
      const parents = family.near.map((name) => f.birds.get(name)).filter(Boolean), x = parents.length ? parents.reduce((sum, b) => sum + b.x, 0) / parents.length : W / 2;
      if (family.egg) {
        const nest = this.nests.get(family.egg.id) || { x: clamp(x, 170, W - 170), at: first ? -9 : f.t, knock: -9, n: 0 };
        if (nest.at === f.t) f.sound("pop");
        if (family.egg.n > nest.n) nest.knock = f.t;
        this.nests.set(family.egg.id, Object.assign(nest, { n: family.egg.n, need: family.egg.need }));
        eggs.add(family.egg.id);
      }
      for (const [i, kid] of family.kids.entries()) {
        here.add(kid.id);
        let chick = this.kids.get(kid.id);
        if (!chick) {
          const nest = this.nests.get(kid.id);
          chick = { x: nest ? nest.x : clamp(x - 80, 40, W - 40), dir: 1, step: rand(0, 6), born: nest ? f.t : -99, side: -1 };
          this.kids.set(kid.id, chick);
          if (nest) { f.puff(nest.x, GROUND - 40 * f.scale, 30, ["#fffbe9", "#ffe25f", "#ff9ec4", "#8fe0ff"]); f.sound("chick"); }
        }
        const colors = family.parents.map((name) => f.colorOf(name));
        Object.assign(chick, { name: kid.name, grown: kid.grown, color: mix(...colors), near: family.near, place: i, leaves: false });
      }
    }
    for (const id of this.nests.keys()) if (!eggs.has(id)) this.nests.delete(id);
    for (const [id, chick] of this.kids) if (!here.has(id)) chick.leaves = true;
  }

  move(dt) {
    const f = this.flock, s = f.scale;
    for (const family of this.list) {   // with an egg they do not go far
      const nest = family.egg && this.nests.get(family.egg.id);
      if (nest) for (const name of family.near) { const bird = f.birds.get(name); if (bird && !bird.leaves && Math.abs(bird.target - nest.x) > 190) bird.target = nest.x + rand(-150, 150); }
    }
    for (const [id, c] of this.kids) {
      if (c.leaves) { if (stepTo(c, c.x < W / 2 ? -70 : W + 70, 190 * dt)) this.kids.delete(id); c.step += dt * 16; continue; }
      if (f.show?.door !== undefined) { if (!c.inside && stepTo(c, f.show.door, 330 * dt)) c.inside = true; c.sleeps = c.dances = false; c.step += dt * 18; continue; }   // "Gute Nacht"
      c.ducks = Boolean(f.show?.cover);
      if (c.ducks) { c.walking = c.sleeps = c.dances = false; continue; }   // a helicopter is shooting
      const parents = c.near.map((name) => f.birds.get(name)).filter((b) => b && !f.taken(b) && !b.leaves && !b.sings && !b.rides), age = f.t - c.born;
      c.sleeps = parents.length > 0 && parents.every((b) => b.sleeps) && !f.party; c.dances = f.party || parents.some((b) => b.danceUntil > f.t);
      c.walking = false;
      if (age < 2.5) continue;   // looks around first
      if (!parents.length) {   // nobody there: runs to and fro
        if (c.alone === undefined) c.alone = c.x;
        if (stepTo(c, clamp(c.alone + Math.sin(f.t * 1.3 + c.place) * 90, 30, W - 30), 120 * dt)) c.walking = true;
      } else {
        c.alone = undefined;
        const left = Math.min(...parents.map((b) => b.x)), right = Math.max(...parents.map((b) => b.x)), together = right - left < 160 * s, need = (62 + c.place * 44) * s;
        if (left - need < 30) c.side = 1; else if (left - need > 110) c.side = -1;
        const spot = together ? (c.side < 0 ? left - need : right + need) : parents[0].x + c.side * need, far = Math.abs(spot - c.x);
        if (far > (c.walking ? 4 : 14)) stepTo(c, spot, clamp(far * 1.8, 50, 280) * dt);
        else c.dir = Math.sign((left + right) / 2 - c.x) || 1;
      }
      if (c.walking) c.step += dt * 17;
    }
  }

  back(ctx) {
    const f = this.flock, s = f.scale;
    for (const nest of this.nests.values()) {
      const k = clamp((f.t - nest.at) * 3, 0, 1), done = nest.n / nest.need, shake = Math.max(0, 1 - (f.t - nest.knock) * 1.6) + (done > 0.8 ? 0.35 : 0);
      ctx.save(); ctx.translate(nest.x, GROUND + 2); ctx.scale(1.15 * s * k, 1.15 * s * k); ctx.lineJoin = ctx.lineCap = "round";
      ctx.fillStyle = "rgba(0,0,0,0.28)"; ctx.beginPath(); ctx.ellipse(0, 1, 52, 7, 0, 0, 7); ctx.fill();
      if (done > 0) { const r = 38 + done * 26, glow = ctx.createRadialGradient(0, -34, 8, 0, -34, r); glow.addColorStop(0, `rgba(255,190,80,${0.2 + done * 0.55})`); glow.addColorStop(1, "rgba(255,190,80,0)"); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -34, r, 0, 7); ctx.fill(); }
      ctx.save(); ctx.translate(0, -12); ctx.rotate(Math.sin(f.t * 34) * 0.16 * shake);
      ctx.fillStyle = "#fff8ea"; ctx.strokeStyle = "rgba(40,22,10,0.9)"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, -50); ctx.bezierCurveTo(17, -50, 25, -24, 23, -12); ctx.bezierCurveTo(21, 8, -21, 8, -23, -12); ctx.bezierCurveTo(-25, -24, -17, -50, 0, -50); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ff9ec4"; for (const [x, y, r] of [[-9, -33, 3.5], [8, -38, 2.5], [12, -22, 4], [-13, -17, 3]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
      const cracks = [[-21, -24], [-13, -29], [-8, -21], [0, -30], [5, -22], [12, -30], [17, -23], [22, -27]], n = Math.floor(done * 9);
      if (n > 1) { ctx.lineWidth = 2; ctx.beginPath(); cracks.slice(0, n).forEach(([x, y]) => ctx.lineTo(x, y)); ctx.stroke(); }
      ctx.restore();
      ctx.lineWidth = 5; for (let i = 0; i < 15; i++) { const x = -44 + i * 6.3; ctx.strokeStyle = ["#a8742f", "#c9963f", "#8a5a22"][i % 3]; ctx.beginPath(); ctx.moveTo(x - 9, -16 + Math.abs(x) * -0.06 + (i % 2) * 4); ctx.quadraticCurveTo(x, 2, x + 11, -14 + (i % 3) * 4); ctx.stroke(); }
      ctx.restore();
      if (k === 1) f.write(ctx, `🥚 ${nest.n}/${nest.need}`, nest.x, GROUND - 78 * s, 24 * s, "#3b2508", "#ffe9b8");
    }
  }

  front(ctx) {
    const f = this.flock, t = f.t;
    for (const c of this.kids.values()) {
      if (c.inside) continue;
      const size = 0.62 + c.grown * 0.28, s = f.scale * size, age = t - c.born, hop = c.dances ? Math.abs(Math.sin(t * 9 + c.step)) * 30 : age < 2.5 ? Math.abs(Math.sin(age * 7)) * 26 : c.walking ? Math.abs(Math.sin(c.step)) * 7 : 0, floor = GROUND + 1;
      ctx.fillStyle = "rgba(0,0,0,0.28)"; ctx.beginPath(); ctx.ellipse(c.x, floor, 20 * s, 4 * s, 0, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(c.x, floor - hop * f.scale); ctx.scale(s * c.dir, s); ctx.lineJoin = ctx.lineCap = "round";
      if (c.dances) ctx.rotate(Math.sin(t * 9 + c.place) * 0.2);
      const down = c.sleeps || c.ducks ? 8 : 0, swing = c.walking ? Math.sin(c.step) * 7 : 0;
      if (!down) { ctx.strokeStyle = "#e08a1e"; ctx.lineWidth = 3.5; for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(k * 6, -10); ctx.lineTo(k * 6 + swing * k, 0); ctx.lineTo(k * 6 + swing * k + 7, 0); ctx.stroke(); } }
      ctx.translate(0, down); ctx.fillStyle = c.color; ctx.strokeStyle = "rgba(40,22,10,0.9)"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-18, -34); ctx.lineTo(-31, -32); ctx.lineTo(-22, -21); ctx.closePath(); ctx.fill(); ctx.stroke();   // tail
      ctx.beginPath(); ctx.ellipse(-2, -24, 22, 17, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(9, -46, 17, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(1, -32, 14, 9, 0, 0, 7); ctx.fill();   // no line between head and body
      ctx.beginPath(); for (const x of [2, 8, 14]) { ctx.moveTo(8, -62); ctx.lineTo(x - 1, -71); } ctx.stroke();   // three hairs
      ctx.save(); ctx.translate(-5, -25); ctx.rotate(c.dances || age < 2.5 ? Math.sin(t * 24) * 0.6 : 0.15); ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.beginPath(); ctx.ellipse(-2, 0, 11, 7, 0, 0, 7); ctx.fill(); ctx.restore();
      const peeps = !c.sleeps && (t * 0.6 + hash(c.name) % 7) % 5 < 0.35;
      ctx.fillStyle = "#f5a623"; ctx.beginPath();
      if (peeps) { ctx.moveTo(23, -50); ctx.lineTo(36, -51); ctx.lineTo(25, -45); ctx.lineTo(34, -38); ctx.lineTo(22, -40); } else { ctx.moveTo(24, -49); ctx.lineTo(35, -44); ctx.lineTo(23, -40); }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,110,130,0.55)"; ctx.beginPath(); ctx.arc(8, -40, 4, 0, 7); ctx.fill();
      if (c.sleeps) { ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(15, -48, 4, 0.2, Math.PI - 0.2); ctx.stroke(); }
      else { ctx.fillStyle = "#1c1410"; ctx.beginPath(); ctx.arc(15, -48, 4.2, 0, 7); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(16.5, -49.5, 1.5, 0, 7); ctx.fill(); }
      if (c.grown < 0.12) {   // still wears a bit of the shell
        ctx.fillStyle = "#fff8ea"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-9, -55); ctx.quadraticCurveTo(-6, -72, 9, -73); ctx.quadraticCurveTo(23, -72, 26, -56); ctx.lineTo(20, -61); ctx.lineTo(15, -55); ctx.lineTo(9, -61); ctx.lineTo(3, -55); ctx.lineTo(-3, -60); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
      f.write(ctx, c.name, c.x, floor - (hop + 76 * size) * f.scale - (c.place % 2) * 15, 16 * Math.max(0.8, f.scale), "#ffe9b8");
    }
  }
}

export class Karaoke {
  constructor(flock) { this.flock = flock; this.want = null; this.clear(); }

  clear() { this.on = null; this.k = 0; this.crowd = []; this.bird = null; }

  update(singer, first) { this.want = singer || null; this.quiet = first; }

  /** Off the stage. */
  release() {
    if (this.bird) Object.assign(this.bird, { sings: false, lift: 0, tilt: 0 });
    this.bird = null;
  }

  move(dt) {
    const f = this.flock, want = this.want, s = f.scale;
    if (!this.on) {
      const bird = want && f.birds.get(want.name);
      if (!bird || bird.leaves || f.taken(bird)) return;
      const title = want.title.length > 40 ? `${want.title.slice(0, 39)}…` : want.title;
      this.on = { name: want.name, title: want.title, label: title, x: clamp(bird.x, 420, W - 420), at: f.t }; this.k = 0;
      const others = [...f.birds.values()].filter((b) => b !== bird && !f.taken(b) && !b.leaves && !b.sleeps && !b.lurks && !b.rides).sort((a, b) => Math.abs(a.x - this.on.x) - Math.abs(b.x - this.on.x)).slice(0, 8).sort((a, b) => a.x - b.x), half = Math.ceil(others.length / 2);
      this.crowd = others.map((b, i) => ({ bird: b, x: clamp(this.on.x + (i < half ? -(185 + (half - 1 - i) * 72) : 185 + (i - half) * 72) * s, 50, W - 50) }));
      if (!this.quiet) f.sound("applause");
    }
    const over = !want || want.name !== this.on.name || want.title !== this.on.title;
    this.k = clamp(this.k + (over ? -dt : dt) / 0.7, 0, 1);
    if (f.t - this.on.at > CROWD) this.crowd = [];
    const bird = f.birds.get(this.on.name);
    if (over || !bird || bird.leaves || f.taken(bird)) this.release();
    else { this.bird = bird; bird.sings = true; }
    if (over && !this.k) this.clear();
  }

  /** Where the singer and the crowd go; true if this chicken has something to do here. */
  walk(bird, dt) {
    const f = this.flock, on = this.on;
    if (!on) return false;
    if (bird === this.bird) {
      bird.sleeps = false; bird.danceUntil = 0;
      const far = Math.abs(bird.x - on.x), up = 112 * f.scale;
      if (stepTo(bird, on.x, Math.max(190, far) * dt)) { bird.dir = Math.sin(f.t * 0.9) > -0.2 ? 1 : -1; bird.tilt = Math.sin(f.t * 3.4) * 0.13; bird.hop = Math.abs(Math.sin(f.t * 3.4)) * 7; } else bird.tilt = 0;
      const lift = clamp((up - far) / 40, 0, 1) * STAGE * this.k;
      bird.lift = (bird.lift || 0) + clamp(lift - (bird.lift || 0), -260 * dt, 260 * dt);
      return true;
    }
    const seat = this.crowd.find((c) => c.bird === bird);
    if (!seat || f.party || bird.sleeps || bird.leaves || bird.lurks || bird.danceUntil > f.t) return false;
    if (stepTo(bird, seat.x, Math.max(170, Math.abs(seat.x - bird.x)) * dt)) { bird.dir = Math.sign(on.x - bird.x) || 1; bird.hop = Math.abs(Math.sin(f.t * 5 + bird.lane)) * 20; }
    return true;
  }

  /** How far the beak is open; null as long as it does not sing. */
  open(bird) {
    if (bird !== this.bird || !bird.lift || bird.walking) return null;
    const t = this.flock.t;
    return clamp(0.5 + Math.sin(t * 7.3) * 0.35 + Math.sin(t * 11.9) * 0.3, 0.05, 1) * (Math.sin(t * 0.8) > -0.85 ? 1 : 0.1);
  }

  /** Held by the wing, in the coordinates of the chicken. */
  drawMic(ctx) {
    ctx.save(); ctx.translate(47, -50); ctx.rotate(0.55); ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(40,22,10,0.9)"; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(-22, 40); ctx.lineTo(0, 20); ctx.stroke(); ctx.strokeStyle = this.bird.color; ctx.lineWidth = 8; ctx.stroke();
    ctx.fillStyle = "#23242c"; ctx.strokeStyle = "#000"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-5, 4); ctx.lineTo(5, 4); ctx.lineTo(3, 30); ctx.lineTo(-3, 30); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#c9ced9"; ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#7c8291"; ctx.lineWidth = 1; for (const i of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(-7, i); ctx.lineTo(7, i); ctx.moveTo(i, -7); ctx.lineTo(i, 7); ctx.stroke(); }
    ctx.restore();
  }

  back(ctx) {
    if (!this.on) return;
    const f = this.flock, t = f.t, s = f.scale, { x } = this.on, k = this.k, w = 128 * s, top = STAGE * s * k;
    ctx.save(); ctx.lineJoin = "round";
    if (this.bird?.lift) {   // coloured light from above
      for (const [i, color] of ["255,95,210", "95,227,255", "255,226,95"].entries()) {
        const from = x + (i - 1) * 130 * s, to = x + Math.sin(t * 1.4 + i * 2.1) * 70 * s, high = GROUND - 330 * s, light = ctx.createLinearGradient(0, high, 0, GROUND - top);
        light.addColorStop(0, `rgba(${color},0)`); light.addColorStop(0.25, `rgba(${color},0.2)`); light.addColorStop(1, `rgba(${color},0.4)`);
        ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(from - 5, high); ctx.lineTo(from + 5, high); ctx.lineTo(to + 46 * s, GROUND - top - 8 * s); ctx.lineTo(to - 46 * s, GROUND - top - 8 * s); ctx.closePath(); ctx.fill();
      }
    }
    ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(x, GROUND + 3, w * 1.06, 8 * s, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "#1a1024"; ctx.lineWidth = 3;
    ctx.fillStyle = "#b9793a"; ctx.beginPath(); ctx.moveTo(x - w * 0.88, GROUND - top - 24 * s * k); ctx.lineTo(x + w * 0.88, GROUND - top - 24 * s * k); ctx.lineTo(x + w, GROUND - top); ctx.lineTo(x - w, GROUND - top); ctx.closePath(); ctx.fill(); ctx.stroke();   // floor
    ctx.strokeStyle = "rgba(70,38,12,0.45)"; ctx.lineWidth = 2; for (let i = -4; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(x + i * w * 0.19, GROUND - top - 23 * s * k); ctx.lineTo(x + i * w * 0.215, GROUND - top); ctx.stroke(); }
    ctx.fillStyle = "#7d1f5c"; ctx.strokeStyle = "#1a1024"; ctx.lineWidth = 3; ctx.beginPath(); ctx.rect(x - w, GROUND - top, w * 2, top + 4); ctx.fill(); ctx.stroke();   // cloth in front
    ctx.fillStyle = "rgba(0,0,0,0.22)"; for (let i = 0; i < 10; i++) ctx.fillRect(x - w + (i * 2 + 1) * (w / 10) - w / 20, GROUND - top + 8 * s * k, w / 14, Math.max(0, top - 6 * s * k));
    for (let i = 0; i < 9; i++) {   // light bulbs, running
      const lit = (Math.floor(t * 6) + i) % 3 === 0;
      ctx.fillStyle = lit ? "#fff6c9" : "#c98a1f"; ctx.beginPath(); ctx.arc(x - w + 14 * s + i * (w * 2 - 28 * s) / 8, GROUND - top + 7 * s * k, (lit ? 6.5 : 5) * s * k, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  front(ctx) {
    if (!this.on || this.k < 1) return;
    const f = this.flock, t = f.t, s = f.scale, { x, label } = this.on;
    if (this.bird?.lift) for (let i = 0; i < 5; i++) {
      const k = (t * 0.35 + i / 5) % 1;
      ctx.globalAlpha = Math.sin(k * Math.PI); f.write(ctx, i % 2 ? "♪" : "♫", x + (i % 2 ? 1 : -1) * (60 + k * 90) * s + Math.sin(k * 8 + i) * 14, GROUND - (90 + k * 170) * s, 40 * s, ["#ff5fd2", "#5fe3ff", "#ffe25f", "#8dff6a"][i % 4]);
    }
    ctx.globalAlpha = 1;
    f.write(ctx, `🎤 ${label}`, x, GROUND - 212 * s, 30 * s, "#fff", "#7d1f5c");
  }
}
