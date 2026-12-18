// What a chicken does while its person says nothing: it sits on a swing, makes coffee, plays Minecraft, fishes, reads,
// lifts weights, waters a flower, looks at its phone, or now and then it takes a nap. The server only says who is quiet
// (`sleeps` in backend/app/twitch_bot_flock.py), everything else is made up here. "!lurk" still means a blanket.
import { GROUND, W, clamp, rand, stepTo } from "./flock-base.js";

const HOBBIES = ["schaukel", "kaffee", "minecraft", "angeln", "lesen", "hanteln", "blume", "handy", "schlafen"];
const STAYS = [50, 110];     // seconds with one hobby
const EDGE = 170;            // so far from the edge of the picture everything can be seen
const ROPE = 92;             // the swing
const LINE = "rgba(40,22,10,0.9)";
const turn = (t, long) => ((t % long) + long) % long;

export class Idle {
  constructor(flock) { this.flock = flock; }

  /** Has time for it: nothing else wants this chicken. */
  free(bird) {
    const f = this.flock;
    return Boolean(bird.bored) && !f.party && !bird.leaves && !bird.sings && !bird.busyGrill && !bird.rides && !bird.fallen && !f.taken(bird);
  }

  move() {
    const f = this.flock;
    for (const bird of f.birds.values()) {
      const on = bird.idle;
      if (on && (!this.free(bird) || f.t > on.until)) this.stop(bird);
      if (!bird.idle && this.free(bird)) this.start(bird, !on && f.t < 3);
    }
  }

  /** The hobby the fewest have just now, and a place with room. */
  start(bird, there) {
    const f = this.flock, busy = [...f.birds.values()].filter((b) => b.idle), count = (what) => busy.filter((b) => b.idle.what === what).length + (bird.lastIdle === what ? 1.5 : 0) + (what === "schlafen" ? 0.6 : 0);
    const what = HOBBIES.map((h) => [count(h) + Math.random() * 0.5, h]).sort((a, b) => a[0] - b[0])[0][1];
    const middles = [...busy.map((b) => b.idle.middle), ...[...f.birds.values()].filter((b) => b.lurks && b.sleeps).map((b) => b.x)];   // its things stand in front of it
    let spot = 0, dir = 1, middle = 0, room = -Infinity;
    for (let i = 0; i < 40; i++) {
      const x = rand(EDGE, W - EDGE), way = x > W - 330 ? -1 : x < 330 ? 1 : i % 2 ? -1 : 1, m = x + (["schaukel", "schlafen", "hanteln"].includes(what) ? 0 : way * 45 * f.scale);
      const gap = Math.min(400, ...middles.map((other) => Math.abs(other - m))) - Math.abs(x - bird.x) * 0.06;
      if (gap > room) { room = gap; spot = x; dir = way; middle = m; }
    }
    bird.idle = { what, spot, at: f.t, until: f.t + rand(...STAYS), there: false, dir, middle, seed: rand(0, 20) };
    if (there) bird.x = spot;
  }

  stop(bird) {
    bird.lastIdle = bird.idle.what; bird.idle = null;
    Object.assign(bird, { dx: 0, lift: 0, tilt: 0 });
    if (!bird.lurks) bird.sleeps = false;
  }

  /** True if this chicken is busy with itself. */
  walk(bird, dt) {
    const on = bird.idle;
    if (!on) return false;
    if (!on.there) {
      if (!stepTo(bird, on.spot, Math.max(90, bird.speed * 1.3) * dt)) return true;
      on.there = true; on.at = this.flock.t; bird.walking = false;
    }
    const t = this.flock.t - on.at;
    bird.dir = on.dir;
    if (on.what === "schlafen") bird.sleeps = true;
    else if (on.what === "schaukel") {
      const a = Math.sin(t * 2.1) * Math.min(0.5, t * 0.12);
      Object.assign(bird, { dx: Math.sin(a) * ROPE, lift: 24 + ROPE * (1 - Math.cos(a)), tilt: -a * on.dir });
    } else if (on.what === "hanteln") bird.hop = -3 * this.press(t);
    else if (on.what === "minecraft") { const k = turn(t, 26); bird.lift = 16; bird.hop = k > 21 && k < 21.7 ? Math.sin(((k - 21) / 0.7) * Math.PI) * 46 : 0; }   // boom, what a fright
    else if (on.what === "kaffee") bird.tilt = this.sip(t) * -0.16;
    else if (on.what === "angeln") { const k = turn(t, 17); bird.tilt = k > 11 && k < 13 ? -0.14 - Math.sin(k * 22) * 0.04 : 0; }
    return true;
  }

  press(t) { return 0.5 - 0.5 * Math.cos(t * 2.6); }
  /** 0 to 1: the cup is at its beak. */
  sip(t) { const k = turn(t, 16); return k < 7.5 ? 0 : Math.max(0, Math.sin((k - 7.5) * 1.5)); }

  /** Draws on the ground where the chicken stands, as large as the chicken and the way it looks. */
  at(ctx, bird, draw) {
    const f = this.flock, s = f.scale * bird.size, floor = GROUND - 18 + bird.lane * 6;
    ctx.save(); ctx.translate(bird.x, floor); ctx.scale(s * bird.dir, s); ctx.lineCap = ctx.lineJoin = "round"; ctx.lineWidth = 2.5; ctx.strokeStyle = LINE;
    const k = clamp((f.t - bird.idle.at) * 3.5, 0, 1); ctx.scale(k, k);   // pops up
    draw({ box: (color, x, y, w, h, line = true) => { ctx.fillStyle = color; ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); if (line) ctx.stroke(); },
      stroke: (color, wide, ...dots) => { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.beginPath(); for (let i = 0; i < dots.length; i += 2) ctx.lineTo(dots[i], dots[i + 1]); ctx.stroke(); ctx.restore(); },
      dot: (color, x, y, rx, ry = rx, line = true) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill(); if (line) ctx.stroke(); } });
    ctx.restore();
  }

  say(ctx, bird, text) { const f = this.flock; f.write(ctx, text, clamp(bird.x + bird.dir * 40 * f.scale, 120, W - 120), GROUND - (148 + bird.lane * 9) * f.scale, 23, "#ffe25f"); }

  back(ctx, bird) {
    const on = bird.idle;
    if (!on?.there) return;
    const t = this.flock.t - on.at;
    if (on.what === "schaukel") this.at(ctx, bird, (d) => {
      const high = -(ROPE + 64), a = bird.tilt, x = -Math.sin(a) * (ROPE + 40), y = high + Math.cos(a) * (ROPE + 40) + 4;   // bird.tilt is already the way it looks
      for (const side of [-1, 1]) { d.stroke(LINE, 11, side * 74, 0, side * 46, high); d.stroke("#a8743d", 7, side * 74, 0, side * 46, high); }
      d.stroke(LINE, 12, -54, high, 54, high); d.stroke("#c18a4b", 8, -54, high, 54, high);
      d.stroke("#e9dcc0", 2.5, -14, high, x - 18 * Math.cos(a), y - 18 * Math.sin(a));
    });
    else if (on.what === "minecraft") this.at(ctx, bird, (d) => { d.box("#7a3fd0", -30, -50, 9, 36); d.box("#8d52e6", -30, -18, 46, 8); d.stroke("#333", 5, -6, -10, -6, 0); d.stroke("#333", 5, -22, 0, 10, 0); });
    else if (on.what === "angeln") this.at(ctx, bird, (d) => { d.dot("#3d8fd6", 112, 0, 46, 9); d.dot("#8fd0ff", 104, -2, 20, 3, false); });
    else if (on.what === "kaffee") this.at(ctx, bird, (d) => {
      const k = turn(t, 16), brews = k > 1 && k < 6.5;
      d.box("#a8743d", 50, -34, 78, 7); d.stroke(LINE, 5, 57, -26, 57, 0); d.stroke(LINE, 5, 121, -26, 121, 0);
      d.box("#c9342f", 84, -78, 36, 44); d.box("#2a2a30", 78, -78, 42, 12); d.box("#2a2a30", 78, -39, 42, 5); d.dot(brews ? "#7dff6a" : "#ff6a5f", 113, -58, 3);
      if (brews) { d.stroke("#5b3415", 3, 88, -65, 88, -44); this.steam(ctx, t, 88, -82); }
      if (!this.sip(t)) this.cup(d, 88, -39);
    });
  }

  cup(d, x, y) { d.dot("#fff", x - 8, y - 7, 4, 4); d.box("#fff", x - 7, y - 13, 14, 13); d.box("#5b3415", x - 5, y - 12, 10, 3, false); }

  steam(ctx, t, x, y) {
    ctx.save(); ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 2.5;
    for (const i of [-1, 0, 1]) { const k = turn(t * 0.7 + i * 0.3, 1); ctx.globalAlpha = Math.sin(k * Math.PI) * 0.8; ctx.beginPath(); ctx.moveTo(x + i * 6, y - k * 20); ctx.quadraticCurveTo(x + i * 6 + 5, y - 7 - k * 20, x + i * 6, y - 13 - k * 20); ctx.stroke(); }
    ctx.restore();
  }

  front(ctx, bird) {
    const on = bird.idle;
    if (!on?.there) return;
    const f = this.flock, t = f.t - on.at;
    if (on.what === "schaukel") this.at(ctx, bird, (d) => {
      const high = -(ROPE + 64), a = bird.tilt, x = -Math.sin(a) * (ROPE + 40), y = high + Math.cos(a) * (ROPE + 40) + 4, c = Math.cos(a) * 24, e = Math.sin(a) * 24;
      d.stroke(LINE, 9, x - c, y - e, x + c, y + e); d.stroke("#e0574c", 6, x - c, y - e, x + c, y + e); d.stroke("#e9dcc0", 2.5, 14, high, x + c * 0.8, y + e * 0.8);
    });
    else if (on.what === "kaffee") {
      const up = this.sip(t), k = turn(t, 16);
      if (up) this.at(ctx, bird, (d) => { ctx.translate(45 - up * 2, -44 - up * 16); ctx.rotate(-up * 0.75); this.cup(d, 4, 6); });
      if (up) this.at(ctx, bird, () => this.steam(ctx, t, 54, -74));
      if (k > 13.6 && k < 15.6) this.say(ctx, bird, ["Aaah … Kaffee!", "Schon besser.", "Noch einen!"][Math.floor(t / 16) % 3]);
    } else if (on.what === "minecraft") this.play(ctx, bird, t);
    else if (on.what === "angeln") this.fish(ctx, bird, t);
    else if (on.what === "lesen") {
      this.at(ctx, bird, (d) => {
        const k = turn(t, 6), flips = k > 5.4 ? (k - 5.4) / 0.6 : 0;
        ctx.translate(48, -34); ctx.rotate(-0.15);
        for (const side of [-1, 1]) { ctx.fillStyle = "#b0302b"; ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(side * 25, -2); ctx.lineTo(side * 25, -30); ctx.lineTo(0, -23); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#fff8e6"; ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(side * 22, -4); ctx.lineTo(side * 22, -27); ctx.lineTo(0, -20); ctx.closePath(); ctx.fill(); for (let i = 0; i < 3; i++) d.stroke("#a59c88", 1.5, side * 4, -14 + i * 5, side * 18, -18 + i * 5); }
        if (flips) { ctx.fillStyle = "#fffdf4"; ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(22 - flips * 44, -4 - Math.sin(flips * Math.PI) * 9); ctx.lineTo(22 - flips * 44, -27 - Math.sin(flips * Math.PI) * 9); ctx.lineTo(0, -20); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      });
      this.at(ctx, bird, (d) => { ctx.save(); ctx.strokeStyle = "#20242e"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(24, -62, 6, 0, 7); ctx.stroke(); d.stroke("#20242e", 2, 18, -62, 10, -64); ctx.restore(); });   // glasses
      if (turn(t + on.seed, 23) < 2) this.say(ctx, bird, ["Spannend!", "Der Gärtner war's!", "Hihi!"][Math.floor(on.seed) % 3]);
    } else if (on.what === "hanteln") {
      const up = this.press(t), n = Math.floor(t / (Math.PI * 2 / 2.6)) + 1;
      this.at(ctx, bird, (d) => {
        const y = -38 - up * 58;
        d.stroke(bird.color, 8, -2, -32, 8, y); d.stroke("#c9ced6", 5, -36, y, 52, y);
        for (const x of [-40, 48]) { d.box("#2b2e36", x - 4, y - 17, 11, 34); d.box("#e0453a", x + (x < 0 ? -10 : 7), y - 11, 6, 22); }
        if (up > 0.6) for (const i of [0, 1]) d.dot("#8fd8ff", 2 - i * 8, -86 - i * 7 - up * 8, 2.4, 3.6, false);
      });
      if (n % 10 > 7) this.say(ctx, bird, n % 10 === 8 ? "98 …" : "99 …"); else if (n > 9 && n % 10 === 0) this.say(ctx, bird, "100!");
    } else if (on.what === "blume") {
      const k = turn(t, 24), big = clamp(k / 15, 0.08, 1), wilts = clamp((k - 21) / 3, 0, 1), waters = k < 14 && turn(k, 3.5) < 2.4;
      this.at(ctx, bird, (d) => {
        const high = big * 58 * (1 - wilts), top = -18 - high;
        d.box("#c8693a", 76, -18, 28, 18); d.box("#d97a48", 73, -22, 34, 7);
        if (high > 3) { d.stroke("#3f9a3a", 4, 90, -20, 90, top); d.dot("#58b84e", 99, top + high * 0.55, 8 * big, 4 * big, false); d.dot("#58b84e", 81, top + high * 0.7, 8 * big, 4 * big, false); for (let i = 0; i < 7; i++) d.dot("#ff77b8", 90 + Math.cos(i * 0.9) * 10 * big, top + Math.sin(i * 0.9) * 10 * big, 6 * big, 6 * big, false); d.dot("#ffd84a", 90, top, 6 * big); }
        if (k < 14) { ctx.save(); ctx.translate(46, -46); ctx.rotate(waters ? 0.45 : 0); d.box("#4a90d9", -11, -11, 22, 20); d.stroke("#4a90d9", 5, 11, 3, 25, -9); d.stroke(LINE, 3, -11, -8, -18, 0, -11, 6); ctx.restore(); }
        if (waters) for (let i = 0; i < 5; i++) { const q = turn(t * 1.7 + i / 5, 1); d.dot("#8fd8ff", 72 + q * 10 + (i % 2) * 5, -45 + q * 26, 2, 3.4, false); }
      });
      if (k > 16 && k < 19) this.say(ctx, bird, "Ist die schön!");
    } else if (on.what === "handy") {
      this.at(ctx, bird, (d) => {
        ctx.translate(47, -42); ctx.rotate(-0.2); d.box("#20242e", -9, -17, 18, 32); d.box("#bfe6ff", -6, -13, 12, 23, false);
        for (let i = 0; i < 3; i++) { const y = turn(i * 9 - t * 6, 23) - 13; if (y < 5) d.box(["#ff77b8", "#5fc3ff", "#ffd84a"][i], -5, y, 10, 5, false); }
      });
      if (turn(t + on.seed, 19) < 2.2) this.say(ctx, bird, ["LOL", "Haha!", "Süüüß!", "Nur noch ein Video …"][Math.floor((t + on.seed) / 19) % 4]);
    }
  }

  fish(ctx, bird, t) {
    const k = turn(t, 17), bites = k > 10 && k < 13, out = clamp((k - 13) / 0.5, 0, 1), prize = ["🐟", "👢", "🐠", "🥫"][Math.floor(t / 17) % 4];
    const tip = [104 + (bites ? Math.sin(k * 24) * 3 : 0), -104 + (bites ? 16 : 0)], end = out ? [112 - out * 34, -8 - out * 44] : [112, -3 + (bites ? Math.sin(k * 20) * 3 : Math.sin(t * 2))];
    this.at(ctx, bird, (d) => {
      d.stroke(LINE, 6, 18, -30, ...tip); d.stroke("#b98345", 3.5, 18, -30, ...tip); d.dot("#8a94a6", 30, -42, 5);
      d.stroke("rgba(255,255,255,0.85)", 1.5, ...tip, ...end);
      if (!out) d.dot("#ff4b3e", end[0], end[1], 4.5);
      else { ctx.save(); ctx.translate(end[0], end[1] + 10); ctx.rotate(Math.sin(t * 8) * 0.25); this.flock.emoji(ctx, prize, 0, 0, 30); ctx.restore(); }
    });
    if (bites) this.say(ctx, bird, "Da beißt was an!"); else if (out && k < 16) this.say(ctx, bird, { "👢": "Ein Stiefel …", "🥫": "Schon wieder Müll." }[prize] || "Was für ein Brocken!");
  }

  /** At the computer: digs in a world of blocks until something green sneaks up from behind. */
  play(ctx, bird, t) {
    const k = turn(t, 26), bang = k > 21 && k < 22.5;
    this.at(ctx, bird, (d) => {
      d.box("#8b5e34", 38, -32, 92, 7); d.stroke(LINE, 5, 45, -24, 45, 0); d.stroke(LINE, 5, 123, -24, 123, 0); d.box("#2c2f38", 104, -24, 14, 22);
      d.box("#20242e", 42, -37, 24, 4); d.box("#20242e", 92, -42, 10, 10); d.box("#20242e", 64, -98, 66, 57);
      ctx.save(); ctx.beginPath(); ctx.rect(67, -95, 60, 50); ctx.clip(); ctx.translate(67, -95);
      const px = (color, x, y, w = 1, h = 1) => { ctx.fillStyle = color; ctx.fillRect(x * 5, y * 5, w * 5 + 0.4, h * 5 + 0.4); };
      const dug = Math.min(5, Math.floor(k / 3.4));
      px("#7db8ff", 0, 0, 12, 10); px("#fff2a8", 9, 1, 2, 2); px("#fff", 1 + turn(t * 0.3, 12), 1, 3, 1);
      for (let x = 0; x < 12; x++) for (let y = 5; y < 10; y++) if (!(x >= 6 && x < 6 + dug && (y === 5 || y === 6))) px(y === 5 ? (x % 3 ? "#5fae3c" : "#6fc047") : y < 8 ? ((x + y) % 3 ? "#8a5f3c" : "#7b5433") : (x * 3 + y) % 7 ? "#8b8f96" : "#5ff0e6", x, y);   // grass, earth, stone and a few diamonds
      const me = 5 + dug * 0.9, swing = Math.sin(t * 13) > 0 ? 1 : 0;
      px(bird.color, me, dug ? 5 : 3, 1, 2); px("#f5a623", me + 1, dug ? 5 : 3, 0.5, 0.6); px("#c9ced6", me + 1, (dug ? 5.8 : 3.8) - swing, 1, 0.5);
      if (k > 17.5 && !bang) { const x = Math.min(3.6, (k - 17.5) * 1.5); px("#4cae3a", x, 2, 1.6, 1.4); px("#3d9230", x + 0.3, 3.4, 1, 1.6); px("#123", x + 0.2, 2.4, 0.4, 0.4); px("#123", x + 1, 2.4, 0.4, 0.4); }
      if (bang) { const r = (k - 21) * 34; for (const [c, q] of [["#ffb02e", 1], ["#fff3b0", 0.6]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(27, 24, Math.min(30, r * q), 0, 7); ctx.fill(); } }
      if (k > 22.5) { px("#7a1414", 0, 0, 12, 10); ctx.fillStyle = "#fff"; ctx.font = "900 11px Inter, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; if (bird.dir < 0) { ctx.translate(60, 0); ctx.scale(-1, 1); } ctx.fillText("TOT", 30, 25); }
      ctx.restore();
    });
    this.at(ctx, bird, (d) => {   // headset
      ctx.translate(0, -bird.lift - bird.hop * 1); ctx.save(); ctx.strokeStyle = "#20242e"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(18, -62, 14, Math.PI * 1.02, Math.PI * 1.75); ctx.stroke(); ctx.restore(); d.dot("#39e07d", 12, -59, 5.5, 7); d.stroke("#20242e", 2.5, 13, -53, 28, -47);
    });
    if (bang) this.say(ctx, bird, "AAAH!"); else if (k > 22.5 && k < 25.5) this.say(ctx, bird, "Meine Diamanten …"); else if (k > 9 && k < 11.5) this.say(ctx, bird, "Diamanten!"); else if (k > 18.4 && k < 21) this.say(ctx, bird, "Tssss …");
  }
}
