// Sound for Admin Stream Control: the casino sample pack (jingles, voices, coins) plus synthesized
// weather loops (rain, wind, fire, hum) and one-shots (thunder, boom, glass, claps, clucks, horn).
import { DerbyAudio } from "../horses/audio.js";

const rand = (a, b) => a + Math.random() * (b - a);

const LOUD = ["shot", "charge", "ion", "shield", "cannon", "nuke"];
const FIGHT = ["roar", "blast", "stomp", "zap", "warn", "flyby", "gatling", "shot", "ion", "nuke", "victory", "defeat"];   // against Huhnzilla (tools/stream-sounds/battle.py)
const BATTLE = { from: 9, to: 57 };   // seconds of battle.mp3 that go round; everything before is the beginning

export class StreamAudio extends DerbyAudio {
  constructor() {
    super();
    this.loops = new Map();   // effect key -> stop()
  }

  // Crowd swell that dies away completely (the derby keeps a murmur, the stream must not).
  roar(seconds = 2.2) {
    this.ensure();
    if (!this.crowdGain) return;
    const t = this.ctx.currentTime, g = this.crowdGain.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.6, t + 0.25); g.setTargetAtTime(0, t + seconds * 0.6, 0.5);
  }

  // Filtered noise bed; returns a stop function with a soft release.
  noiseLoop({ type = "bandpass", freq = 1000, q = 0.7, gain = 0.2, rate = 1, lfo = 0 }) {
    const c = this.ensure();
    if (!c || !this.noise) return () => {};
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true; src.playbackRate.value = rate;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(this.sfx);
    src.start();
    g.gain.setTargetAtTime(gain, c.currentTime, 0.4);
    let osc;
    if (lfo) { osc = c.createOscillator(); const lg = c.createGain(); osc.frequency.value = lfo; lg.gain.value = gain * 0.6; osc.connect(lg).connect(g.gain); osc.start(); }
    return () => { const t = c.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.35); setTimeout(() => { try { src.stop(); osc?.stop(); } catch { /* already stopped */ } src.disconnect(); f.disconnect(); g.disconnect(); }, 2000); };
  }

  burst({ freq = 800, type = "bandpass", q = 1, gain = 0.4, dur = 0.12, delay = 0, rate = 1 }) {
    const c = this.ctx;
    if (!c || !this.noise || c.state !== "running") return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource(); src.buffer = this.noise; src.playbackRate.value = rate;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t, Math.random(), dur + 0.05);
    src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); };
  }

  sweep(from, to, dur, { type = "sine", gain = 0.4, delay = 0 } = {}) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dur + 0.05);
    o.onended = () => { o.disconnect(); g.disconnect(); };
  }

  // Real recordings and big sounds (tools/stream-sounds/make.py). They go past the limiter that keeps everything else tame.
  loadLoud(name) {
    const key = `loud/${name}`;
    if (!this.buffers.has(key)) {
      this.buffers.set(key, fetch(`/audio/stream/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? this.ctx.decodeAudioData(b) : null))
        .catch(() => null).then((found) => { if (!found) this.buffers.delete(key); return found; }));
    }
    return this.buffers.get(key);
  }

  async loud(name) {
    const buffer = await this.loadLoud(name);
    if (!buffer || !this.sfxOn) return;
    if (!this.loudOut) { this.loudOut = this.ctx.createGain(); this.loudOut.connect(this.ctx.destination); }
    this.loudOut.gain.value = 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer; src.connect(this.loudOut); src.start();
    src.onended = () => src.disconnect();
  }

  setSfx(on) { super.setSfx(on); for (const out of [this.loudOut, this.fightOut]) if (out) out.gain.value = on ? 1 : 0; }

  // The big fight: many loud sounds and the music at once. A compressor keeps them from distorting each other.
  fightBus() {
    if (!this.fightOut) {
      const c = this.ctx, press = c.createDynamicsCompressor();
      press.threshold.value = -14; press.ratio.value = 6; press.attack.value = 0.004; press.release.value = 0.18;
      this.fightIn = c.createGain(); this.fightOut = c.createGain(); this.fightOut.gain.value = this.sfxOn ? 1 : 0;
      this.fightIn.connect(press).connect(this.fightOut).connect(c.destination);
    }
    return this.fightIn;
  }

  async fight(name, { gain = 0.8, rate = 1 } = {}) {
    const buffer = await this.loadLoud(name);
    if (!buffer || !this.sfxOn) return;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = buffer; src.playbackRate.value = rate; g.gain.value = gain;
    src.connect(g).connect(this.fightBus()); src.start();
    src.onended = () => { src.disconnect(); g.disconnect(); };
  }

  /** at: how many seconds of it are over already, for an overlay that was loaded in the middle. volume: 0 to 100. */
  async battle({ at = 0, volume = 60 } = {}) {
    this.battleEnd();
    const mine = this.battleId = {}, asked = performance.now(), buffer = await this.loadLoud("battle");
    if (!buffer || this.battleId !== mine) return;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain(), { from, to } = BATTLE;
    let start = at + (performance.now() - asked) / 1000;
    if (start > from) start = from + ((start - from) % (to - from));
    src.buffer = buffer; src.loop = true; src.loopStart = from; src.loopEnd = to; g.gain.value = volume / 100;
    src.connect(g).connect(this.fightBus()); src.start(0, start);
    src.onended = () => { src.disconnect(); g.disconnect(); };
    this.battleNow = { src, g };
  }

  /** The raid show (RaidShow.jsx, tools/stream-sounds/raid.py): plays once from "at" seconds. Returns stop(). */
  raidMusic(how) { return this.showMusic("raid", how); }

  /** Music that fits a show exactly: plays once from "at" seconds. Returns stop(). */
  showMusic(name, { at = 0, volume = 80 } = {}) {
    let now = null, stopped = false;
    if (!this.sfxOn || !this.ensure()) return () => {};
    const asked = performance.now();
    this.loadLoud(name).then((buffer) => {
      if (!buffer || stopped) return;
      const c = this.ctx, src = c.createBufferSource(), g = c.createGain(), start = at + (performance.now() - asked) / 1000;
      if (start >= buffer.duration - 0.5) return;
      src.buffer = buffer; g.gain.value = volume / 100;
      src.connect(g).connect(this.fightBus()); src.start(0, Math.max(0, start));
      src.onended = () => { src.disconnect(); g.disconnect(); };
      now = { src, g };
    });
    return () => {
      stopped = true;
      if (now) { now.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15); now.src.stop(this.ctx.currentTime + 0.9); now = null; }
    };
  }

  battleVolume(volume) { this.battleNow?.g.gain.setTargetAtTime(volume / 100, this.ctx.currentTime, 0.1); }

  battleEnd(fade = 0.12) {
    const now = this.battleNow;
    this.battleId = this.battleNow = null;
    if (now) { now.g.gain.setTargetAtTime(0, this.ctx.currentTime, fade); now.src.stop(this.ctx.currentTime + fade * 6); }
  }

  // One-shots requested by the canvas engine.
  fx(name, options) {
    if (name === "battle-end") { this.battleEnd(options); return; }   // also while an advert keeps everything quiet
    if (!this.sfxOn || !this.ensure()) return;   // the first sound after loading the page has to start the audio itself
    switch (name) {
      case "cannon": this.play("kickback", { gain: 0.9, gap: 0 }); this.burst({ freq: 140, type: "lowpass", gain: 0.9, dur: 0.5 }); this.burst({ freq: 3000, type: "highpass", gain: 0.3, dur: 0.25 }); break;
      case "key": this.burst({ freq: 2600 + Math.random() * 900, q: 1.5, gain: 0.5, dur: 0.025 }); this.sweep(260, 140, 0.03, { type: "triangle", gain: 0.12 }); break;   // of a keyboard
      case "firework": this.burst({ freq: 200, type: "lowpass", gain: 0.6, dur: 0.6 }); for (let i = 0; i < 8; i++) this.burst({ freq: 4000, type: "highpass", gain: 0.08, dur: 0.04, delay: 0.25 + i * rand(0.04, 0.09) }); break;
      case "coin": this.play(`coin-${1 + Math.floor(Math.random() * 5)}`, { gain: 0.3, rate: rand(0.9, 1.3), gap: 0.05 }); break;
      case "thunder": this.burst({ freq: 3000, type: "lowpass", gain: 0.5, dur: 0.15 }); this.burst({ freq: 110, type: "lowpass", gain: 1, dur: 3.2, rate: 0.5, delay: 0.05 }); break;
      case "thunder-far": this.burst({ freq: 90, type: "lowpass", gain: 0.8, dur: 3.5, rate: 0.4, delay: 0.6 }); break;
      case "boom": this.sweep(120, 35, 0.7, { gain: 0.9 }); this.burst({ freq: 150, type: "lowpass", gain: 0.6, dur: 0.4 }); break;
      case "glass": this.burst({ freq: 5000, type: "highpass", gain: 0.6, dur: 0.6 }); for (let i = 0; i < 10; i++) this.sweep(rand(2500, 6000), rand(1800, 4000), 0.15, { type: "triangle", gain: 0.06, delay: rand(0, 0.4) }); this.burst({ freq: 300, type: "lowpass", gain: 0.5, dur: 0.2 }); break;
      case "cluck": { const f = rand(500, 750); this.sweep(f, f * 1.6, 0.06, { type: "square", gain: 0.05 }); this.sweep(f * 1.2, f * 0.8, 0.09, { type: "square", gain: 0.05, delay: 0.08 }); break; }
      case "splat": this.burst({ freq: 600, type: "bandpass", q: 0.8, gain: 0.35, dur: 0.18 }); break;
      case "pop": this.sweep(rand(500, 900), rand(200, 300), 0.06, { type: "sine", gain: 0.25 }); this.burst({ freq: 2000, gain: 0.15, dur: 0.03 }); break;
      case "honk": for (const [at, f] of [[0, 330], [0, 415], [0.28, 330], [0.28, 415]]) this.sweep(f, f, 0.2, { type: "square", gain: 0.07, delay: at }); break;
      case "fox": for (const [at, f] of [[0, 196], [0.35, 185], [0.7, 174], [1.05, 165]]) this.sweep(f, f * 0.96, 0.3, { type: "triangle", gain: 0.22, delay: at }); break;
      case "siren": for (let i = 0; i < 6; i++) this.sweep(i % 2 ? 587 : 440, i % 2 ? 587 : 440, 0.42, { type: "square", gain: 0.05, delay: i * 0.4 }); break;
      case "hunter": LOUD.forEach((one) => this.loadLoud(one)); break;   // on his way: have them ready
      case "cock": this.burst({ freq: 2600, gain: 1, dur: 0.05 }); this.burst({ freq: 1500, gain: 1.2, dur: 0.08, delay: 0.16 }); break;
      case "shot": this.loud("shot"); break;
      case "shield": this.loud("shield"); break;
      case "dial": for (const [i, f] of [697, 852, 770, 941].entries()) { this.sweep(f, f, 0.11, { gain: 0.14, delay: i * 0.16 }); this.sweep(f * 1.7, f * 1.7, 0.11, { gain: 0.1, delay: i * 0.16 }); } break;
      case "charge": this.loud("charge"); break;
      case "ion": this.loud("ion"); break;
      case "wedding": this.march(); break;
      case "bells": for (let i = 0; i < 9; i++) for (const [k, g] of [[1, 0.16], [2.02, 0.09], [2.98, 0.06], [5.4, 0.03]]) { const f = (i % 2 ? 392 : 523) * k; this.sweep(f, f * 0.999, 1.6, { gain: g, delay: i * 0.42 }); } this.roar(3.5); break;
      case "star": this.play("super-jackpot", { gain: 0.9 }); this.roar(6); break;
      case "cheer": this.play("jackpot", { gain: 0.7 }); this.roar(3); this.clapLoop(2.5); break;
      case "ufo": { const t = this.ctx.currentTime; this.tone(620, t, 3, { gain: 0.13, vibrato: 130 }); this.tone(311, t, 3, { type: "triangle", gain: 0.1, vibrato: 60 }); break; }
      case "beam": { const t = this.ctx.currentTime; this.sweep(180, 1500, 3.3, { type: "triangle", gain: 0.35 }); this.tone(880, t, 3.2, { gain: 0.08, vibrato: 260 }); this.tone(110, t, 3.2, { type: "sawtooth", gain: 0.1, cutoff: 500, vibrato: 12 }); break; }
      case "alien": for (let i = 0; i < 18; i++) this.sweep(rand(500, 2600), rand(400, 3000), 0.1, { type: "square", gain: 0.05, delay: i * 0.13 }); break;
      case "swell": this.sweep(90, 620, 1.9, { type: "triangle", gain: 0.4 }); this.sweep(140, 900, 1.9, { gain: 0.14 }); break;
      case "burst": this.sweep(240, 45, 0.28, { type: "triangle", gain: 0.6 }); this.burst({ freq: 420, q: 0.7, gain: 0.9, dur: 0.2 }); this.burst({ freq: 1500, q: 0.8, gain: 0.45, dur: 0.3, delay: 0.05 }); break;
      case "heaven": { const t = this.ctx.currentTime; for (const [i, f] of [523, 659, 784, 1047, 1319, 1568].entries()) this.tone(f, t + i * 0.16, 3.2 - i * 0.2, { gain: 0.1, vibrato: 4 }); for (const f of [262, 330, 392]) this.tone(f, t, 3.8, { type: "triangle", gain: 0.07 }); break; }
      case "beep": this.loadLoud("nuke"); this.tone(1480, this.ctx.currentTime, 0.1, { type: "square", gain: 0.2 }); break;
      case "beep-long": this.tone(1480, this.ctx.currentTime, 1.9, { type: "square", gain: 0.22 }); this.sweep(60, 340, 1.9, { type: "sawtooth", gain: 0.2 }); break;
      case "nuke": this.loud("nuke"); break;
      case "sizzle": for (let i = 0; i < 14; i++) this.burst({ freq: rand(3000, 6000), type: "highpass", gain: 0.08, dur: 0.25, delay: i * 0.12 }); break;
      case "flame": this.burst({ freq: 400, type: "lowpass", gain: 0.8, dur: 1.4, rate: 0.6 }); this.sweep(90, 40, 1, { type: "triangle", gain: 0.4 }); break;
      case "water": for (let i = 0; i < 20; i++) this.burst({ freq: rand(1500, 3500), type: "bandpass", q: 0.6, gain: 0.3, dur: 0.4, delay: i * 0.3 }); break;
      case "gulp": this.sweep(320, 140, 0.12, { type: "sine", gain: 0.3 }); this.sweep(280, 120, 0.12, { type: "sine", gain: 0.25, delay: 0.2 }); break;
      case "horn": for (const f of [311, 370, 466]) this.sweep(f, f * 0.97, 1.3, { type: "sawtooth", gain: 0.06 }); break;
      case "train": for (const f of [311, 370, 466]) this.sweep(f * 1.06, f * 0.8, 1.5, { type: "sawtooth", gain: 0.05 }); this.burst({ freq: 160, type: "lowpass", gain: 0.9, dur: 1.8, rate: 0.5 }); break;
      case "birthday": {   // "Happy Birthday" like a music box: [pitch, beats]
        let t = this.ctx.currentTime + 0.1;
        for (const [f, beats] of [[392, 0.75], [392, 0.25], [440, 1], [392, 1], [523, 1], [494, 2], [392, 0.75], [392, 0.25], [440, 1], [392, 1], [587, 1], [523, 2],
          [392, 0.75], [392, 0.25], [784, 1], [659, 1], [523, 1], [494, 1], [440, 1.5], [698, 0.75], [698, 0.25], [659, 1], [523, 1], [587, 1], [523, 2.5]]) {
          this.tone(f * 2, t, beats * 0.44 + 0.35, { gain: 0.13 }); this.tone(f, t, beats * 0.44 + 0.2, { type: "triangle", gain: 0.12 });
          t += beats * 0.44;
        }
        break;
      }
      case "lullaby": {   // Brahms, like a music box
        const t = this.ctx.currentTime + 0.3;
        let at = 0;
        for (const [f, beats] of [[330, 0.5], [330, 0.5], [392, 2], [330, 0.5], [330, 0.5], [392, 2], [330, 0.5], [392, 0.5], [523, 1], [494, 1], [440, 1], [440, 1], [392, 1], [294, 0.5], [330, 0.5], [349, 1], [294, 1], [294, 0.5], [330, 0.5], [349, 2], [294, 0.5], [349, 0.5], [494, 0.5], [440, 0.5], [392, 1], [494, 1], [523, 3]]) {
          for (const [k, g] of [[2, 0.2], [4, 0.07], [8, 0.02]]) this.sweep(f * k, f * k * 0.999, 1.5, { gain: g, delay: 0.3 + at });
          this.tone(f / 2, t + at, 0.5, { type: "triangle", gain: 0.06 }); at += beats * 0.62;
        }
        break;
      }
      case "applause": this.roar(2.5); this.clapLoop(3); break;
      case "chick": for (let i = 0; i < 9; i++) this.sweep(rand(2300, 2900), rand(3300, 4200), 0.09, { gain: 0.16, delay: 0.15 + i * 0.19 + rand(0, 0.06) }); break;
      case "throw": this.sweep(1500, 220, 0.7, { gain: 0.3 }); break;
      case "boing": this.sweep(140, 420, 0.12, { type: "triangle", gain: 0.45 }); this.sweep(420, 150, 0.3, { type: "triangle", gain: 0.35, delay: 0.12 }); break;
      case "affair": { const t = this.ctx.currentTime; for (const [i, f] of [233, 262, 294, 349, 392, 349, 466].entries()) this.tone(f, t + i * 0.22, i === 6 ? 1.3 : 0.2, { type: "sawtooth", gain: 0.13, cutoff: 1500, vibrato: i === 6 ? 8 : 0 }); break; }
      case "tank": {   // engine and tracks, until it stands
        this.loadLoud("cannon");
        const t = this.ctx.currentTime;
        for (const f of [41, 55, 82.5]) this.tone(f, t, 5, { type: "sawtooth", gain: 0.22, cutoff: 380, vibrato: 3 });
        for (let i = 0; i < 44; i++) this.burst({ freq: rand(900, 1700), q: 4, gain: 0.35, dur: 0.05, delay: i * 0.11 });
        break;
      }
      case "zilla-ready": for (const one of ["battle", ...FIGHT]) this.loadLoud(one); break;
      case "battle": this.battle(options); break;
      case "battle-volume": this.battleVolume(options); break;
      case "fight": this.fight(options.name, options); break;
      case "swell-short": this.sweep(70, 260, 0.5, { type: "sawtooth", gain: 0.25 }); this.burst({ freq: 130, type: "lowpass", gain: 0.8, dur: 0.5 }); break;
      case "jump": this.sweep(90, 300, 0.5, { type: "triangle", gain: 0.5 }); break;
      case "sek-ready": this.loadLoud("heli"); this.loadLoud("sek"); break;
      case "sek-heli": this.loud("heli"); break;   // with its machine gun
      case "sek-shout": this.loud("sek"); break;
      case "cannon-shot": this.loud("cannon"); break;
      case "hock": this.burst({ freq: 420, q: 3, gain: 0.9, dur: 0.75, rate: 0.5 }); for (let i = 0; i < 16; i++) this.burst({ freq: rand(250, 700), q: 5, gain: 0.8, dur: 0.04, delay: 0.1 + i * 0.042 }); break;
      case "spit": this.burst({ freq: 3200, q: 0.8, gain: 0.9, dur: 0.09 }); this.sweep(520, 160, 0.08, { gain: 0.3 }); this.burst({ freq: 700, gain: 0.7, dur: 0.12, delay: 0.4 }); break;
      case "sad": this.sadTrombone(); break;
      case "funeral": this.funeral(); break;
      case "creak": for (let i = 0; i < 12; i++) this.sweep(180 + i * 16, 210 + i * 18, 0.045, { type: "sawtooth", gain: 0.12, delay: i * 0.038 }); break;
      case "feast": this.play("jackpot", { gain: 0.7 }); this.roar(3); for (let i = 0; i < 70; i++) this.burst({ freq: rand(2500, 6000), q: 3, gain: rand(0.05, 0.16), dur: 0.03, delay: 0.9 + rand(0, 6.2) }); break;
      case "peck": if (this.ctx.currentTime > (this.pecked || 0)) { this.pecked = this.ctx.currentTime + 0.05; this.burst({ freq: rand(1600, 2600), q: 4, gain: 0.5, dur: 0.03 }); } break;
      case "burp": { const t = this.ctx.currentTime; for (const [f, at, d] of [[92, 0, 0.75], [128, 0.3, 0.4], [74, 0.62, 0.55]]) this.tone(f, t + at, d, { type: "sawtooth", gain: 0.3, cutoff: 750, vibrato: 14 }); this.burst({ freq: 300, q: 1.5, gain: 0.5, dur: 0.6, rate: 0.5 }); break; }
      case "bumper": { const f = [660, 784, 988][Math.floor(Math.random() * 3)]; this.sweep(f, f * 1.5, 0.16, { type: "square", gain: 0.07 }); this.sweep(f * 2, f * 2, 0.3, { gain: 0.12 }); this.burst({ freq: 1800, gain: 0.3, dur: 0.03 }); break; }
      case "ding": this.sweep(523, 523, 0.35, { type: "triangle", gain: 0.2 }); this.sweep(784, 784, 0.45, { type: "triangle", gain: 0.14, delay: 0.02 }); break;
      // the zombie attack (chaos-zombies.js)
      case "laser": this.sweep(2400, 180, 0.2, { type: "sawtooth", gain: 0.2 }); this.sweep(3200, 400, 0.12, { type: "square", gain: 0.07 }); this.burst({ freq: 3000, gain: 0.3, dur: 0.04 }); break;
      case "laser2": for (const delay of [0, 0.06]) { this.sweep(2900, 260, 0.17, { type: "sawtooth", gain: 0.17, delay }); this.sweep(1450, 130, 0.17, { type: "square", gain: 0.07, delay }); } this.burst({ freq: 3600, gain: 0.3, dur: 0.04 }); break;
      case "plasma": this.sweep(900, 60, 0.42, { type: "sawtooth", gain: 0.26 }); this.sweep(140, 34, 0.4, { gain: 0.5 }); this.burst({ freq: 900, q: 0.6, gain: 0.5, dur: 0.22 }); break;
      case "bolt": this.fight("zap", { gain: 0.55, rate: rand(0.95, 1.15) }); this.sweep(180, 32, 0.4, { gain: 0.5 }); break;
      case "empty": this.burst({ freq: 2600, q: 3, gain: 0.35, dur: 0.03 }); this.sweep(240, 130, 0.12, { type: "square", gain: 0.1, delay: 0.05 }); break;
      case "reload": this.burst({ freq: 1500, q: 2, gain: 0.5, dur: 0.05 }); this.sweep(300, 900, 0.35, { type: "triangle", gain: 0.12, delay: 0.2 }); this.sweep(420, 420, 0.05, { type: "square", gain: 0.14, delay: 0.62 }); this.sweep(640, 640, 0.07, { type: "square", gain: 0.14, delay: 0.7 }); break;
      case "charge2": [440, 660, 880, 1320].forEach((f, i) => this.sweep(f, f * 1.02, 0.16, { type: "square", gain: 0.1, delay: i * 0.07 })); this.sweep(200, 2400, 0.35, { type: "sawtooth", gain: 0.1 }); break;
      case "groan": { const f = rand(75, 125); this.sweep(f, f * 1.35, 0.35, { type: "sawtooth", gain: 0.16 }); this.sweep(f * 1.35, f * 0.6, 0.8, { type: "sawtooth", gain: 0.15, delay: 0.33 }); this.burst({ freq: 420, q: 1, gain: 0.12, dur: 0.8, rate: 0.6 }); break; }
      case "bossroar": this.fight("roar", { gain: 0.8 }); break;
      case "hurt": this.sweep(170, 40, 0.35, { gain: 0.7 }); this.burst({ freq: 700, q: 0.7, gain: 0.8, dur: 0.18 }); this.sweep(420, 180, 0.25, { type: "sawtooth", gain: 0.16 }); break;
      case "alarm": this.sweep(880, 880, 0.16, { type: "square", gain: 0.13 }); this.sweep(660, 660, 0.2, { type: "square", gain: 0.13, delay: 0.2 }); this.sweep(70, 40, 0.2, { gain: 0.6 }); break;
      case "airstrike": this.fight("flyby", { gain: 0.8 }); this.fight("blast", { gain: 0.8 }); break;
      case "winmusic": this.fight("victory", { gain: 0.7 }); break;
      case "losemusic": this.fight("defeat", { gain: 0.7 }); break;
      case "flipper": this.burst({ freq: 260, type: "lowpass", gain: 0.9, dur: 0.07 }); this.burst({ freq: 2200, gain: 0.3, dur: 0.02 }); break;
      case "wipe": this.sweep(1150, 1750, 0.16, { gain: 0.09 }); this.sweep(1750, 1300, 0.12, { gain: 0.07, delay: 0.16 }); this.burst({ freq: 1400, q: 0.6, gain: 0.12, dur: 0.25 }); break;
      case "breath": this.burst({ freq: 700, q: 0.5, gain: 0.7, dur: 1.1, rate: 0.5 }); break;
      case "squeak": for (let i = 0; i < 9; i++) this.sweep(rand(1500, 1900) - i * 60, rand(1100, 1400) - i * 60, 0.2, { type: "triangle", gain: 0.16, delay: i * 0.21 }); break;
      case "boo": this.sweep(260, 520, 0.35, { type: "sawtooth", gain: 0.1 }); this.burst({ freq: 900, gain: 0.4, dur: 0.5 }); break;
      default: break;
    }
  }

  /** Chopin's funeral march, and then a beat drops. The second half (timing: flock-events.js) is our own tune. */
  funeral() {
    const start = this.ctx.currentTime + 0.1, slow = 0.78, beat = 0.476, drop = start + 5.5;
    let at = 0;
    for (const [freq, long] of [[233, 1], [233, 0.75], [233, 0.25], [233, 1], [277, 0.75], [262, 0.25], [262, 0.75], [233, 0.25], [233, 0.75], [220, 0.25], [233, 1]]) {
      for (const [k, g] of [[1, 0.2], [0.5, 0.16], [2, 0.05]]) this.tone(freq * k, start + at * slow, long * slow * 0.95, { type: "triangle", gain: g, cutoff: 1800 });
      at += long;
    }
    for (let i = 0; i < 10; i++) {
      const from = drop - this.ctx.currentTime + i * beat;
      this.sweep(150, 42, 0.22, { gain: 0.85, delay: from });
      if (i % 2) this.burst({ freq: 1900, q: 0.7, gain: 0.6, dur: 0.13, delay: from });
      this.burst({ freq: 7500, type: "highpass", gain: 0.25, dur: 0.04, delay: from + beat / 2 });
      for (const off of [0.25, 0.5, 0.75]) this.tone([58.3, 58.3, 46.2, 51.9][Math.floor(i / 2) % 4], drop + (i + off) * beat, beat * 0.22, { type: "sawtooth", gain: 0.3, cutoff: 420 });
    }
    for (const [i, freq] of [466, 0, 554, 698, 0, 554, 622, 0, 466, 370, 466, 0, 554, 0, 466, 415, 0, 523, 622, 466].entries()) if (freq) this.tone(freq, drop + i * beat / 2, beat * 0.42, { type: "square", gain: 0.09, cutoff: 2600 });
  }

  /** The bridal chorus on a small organ. */
  march() {
    const beat = 0.46, start = this.ctx.currentTime + 0.05;
    const organ = (freq, at, long, gain) => { for (const [k, g] of [[1, 1], [2, 0.45], [3, 0.2]]) this.tone(freq * k, start + at * beat, long * beat, { type: k === 1 ? "triangle" : "sine", gain: gain * g }); };
    for (const [freq, at, long] of [[392, 0, 1.9], [523.3, 2, 1.4], [523.3, 3.5, 0.45], [523.3, 4, 3.6], [392, 8, 1.9], [587.3, 10, 1.4], [493.9, 11.5, 0.45], [523.3, 12, 3.6]]) organ(freq, at, long, 0.24);
    for (const [at, notes] of [[0, [196, 261.6, 329.6]], [4, [130.8, 261.6, 329.6]], [8, [196, 246.9, 349.2]], [12, [130.8, 261.6, 329.6]]]) for (const freq of notes) organ(freq, at, 3.7, 0.07);
  }

  clapLoop(seconds) {
    const c = this.ensure(); if (!c) return () => {};
    let alive = true;
    const tick = () => {
      if (!alive) return;
      for (let i = 0; i < 6; i++) this.burst({ freq: rand(900, 2200), q: 1.2, gain: rand(0.12, 0.3), dur: 0.07, delay: rand(0, 0.12) });
      setTimeout(tick, 90);
    };
    tick();
    const t = setTimeout(() => { alive = false; }, seconds * 1000);
    return () => { alive = false; clearTimeout(t); };
  }

  pulse(ms, fn) { let alive = true; const run = () => { if (!alive) return; fn(); setTimeout(run, typeof ms === "function" ? ms() : ms); }; run(); return () => { alive = false; }; }

  sadTrombone() {
    const c = this.ensure(); if (!c) return;
    const t = c.currentTime;
    [[392, 0.35], [370, 0.35], [349, 0.35], [330, 1.1]].reduce((at, [f, d]) => { this.tone(f, t + at, d, { type: "sawtooth", gain: 0.14, cutoff: 1400, vibrato: d > 1 ? 9 : 2 }); return at + d + 0.05; }, 0);
  }

  // Start the sound for an effect; returns a stop function (or nothing for one-shots).
  start(id, dur) {
    this.ensure();
    switch (id) {
      case "confetti-rain": this.play("bonus-step", { gain: 0.6 }); this.roar(2); break;
      case "fireworks": this.roar(2); break;
      case "balloons": this.play("lane", { gain: 0.6 }); break;
      case "money-rain": this.play("jackpot", { gain: 0.6 }); return this.pulse(160, () => this.fx("coin"));
      case "stars": this.play("vip-lit", { gain: 0.7 }); break;
      case "hearts": this.play("mission-complete", { gain: 0.6 }); break;
      case "applause": this.roar(dur); return this.clapLoop(dur);
      case "disco": this.music("multiball"); return () => this.music(null);
      case "rainbow": this.play("extra-ball-lit", { gain: 0.8 }); break;
      case "hype": this.play("super-jackpot", { gain: 0.9 }); this.voiceFree = 0; this.voice("vo-fight", 0.3); this.roar(4); break;
      case "noir-rain": return this.noiseLoop({ type: "highpass", freq: 900, gain: 0.35 });
      case "thunderstorm": return this.noiseLoop({ type: "highpass", freq: 600, gain: 0.5 });
      case "snow": return this.noiseLoop({ type: "bandpass", freq: 400, q: 0.5, gain: 0.08, lfo: 0.15 });
      case "fog": return this.noiseLoop({ type: "lowpass", freq: 300, gain: 0.12, lfo: 0.1 });
      case "sandstorm": return this.noiseLoop({ type: "bandpass", freq: 900, q: 0.4, gain: 0.4, lfo: 0.35 });
      case "autumn": case "sakura": case "feathers": return this.noiseLoop({ type: "bandpass", freq: 600, q: 0.5, gain: 0.1, lfo: 0.2 });
      case "underwater": { const stop = this.noiseLoop({ type: "lowpass", freq: 260, gain: 0.35 }); const blub = this.pulse(() => rand(150, 500), () => this.sweep(rand(300, 600), rand(900, 1400), 0.08, { gain: 0.08 })); return () => { stop(); blub(); }; }
      case "fire": { const stop = this.noiseLoop({ type: "lowpass", freq: 500, gain: 0.3 }); const crack = this.pulse(() => rand(30, 140), () => this.burst({ freq: rand(1500, 4000), q: 2, gain: rand(0.05, 0.2), dur: 0.02 })); return () => { stop(); crack(); }; }
      case "frost": for (let i = 0; i < 12; i++) this.sweep(rand(1800, 4200), rand(2400, 5200), 0.4, { type: "sine", gain: 0.04, delay: i * 0.12 }); return this.noiseLoop({ type: "bandpass", freq: 2500, q: 0.5, gain: 0.05, lfo: 0.2 });
      case "sunset": { const c = this.ctx; const t = c?.currentTime || 0; [220, 277, 330, 415].forEach((f) => this.tone(f, t, 4, { type: "sine", gain: 0.05 })); break; }
      case "night-vision": this.sweep(1800, 1800, 0.12, { type: "square", gain: 0.05 }); return this.noiseLoop({ type: "highpass", freq: 3000, gain: 0.05 });
      case "vhs": this.play("game-start", { gain: 0.5, rate: 0.7 }); return this.noiseLoop({ type: "highpass", freq: 5000, gain: 0.07 });
      case "glitch": return this.pulse(() => rand(40, 200), () => this.burst({ freq: rand(400, 6000), q: 3, gain: 0.25, dur: rand(0.02, 0.12) }));
      case "matrix": return this.pulse(() => rand(60, 220), () => this.sweep(rand(800, 2400), rand(800, 2400), 0.04, { type: "square", gain: 0.03 }));
      case "old-film": { const tick = this.pulse(55, () => this.burst({ freq: 1500, q: 2, gain: 0.05, dur: 0.015 })); const hiss = this.noiseLoop({ type: "highpass", freq: 4000, gain: 0.05 }); return () => { tick(); hiss(); }; }
      case "crt-off": this.sweep(4000, 60, 0.45, { type: "sawtooth", gain: 0.12 }); this.burst({ freq: 3000, type: "highpass", gain: 0.2, dur: 0.3 }); setTimeout(() => this.sweep(60, 3000, 0.4, { type: "sawtooth", gain: 0.08 }), Math.max(0, (dur - 0.6) * 1000)); break;
      case "spotlight": this.play("mission-lit", { gain: 0.8 }); this.burst({ freq: 120, type: "lowpass", gain: 0.6, dur: 0.4 }); break;
      case "dizzy": return this.pulse(260, () => this.sweep(rand(1800, 2600), rand(2600, 3400), 0.08, { type: "sine", gain: 0.06 }));
      case "hypno": { const c = this.ctx; if (c) this.tone(440, c.currentTime, Math.max(1, dur), { type: "sine", gain: 0.06, vibrato: 30 }); break; }
      case "laugh": this.play("combo", { gain: 0.7 }); this.roar(2); break;
      case "pizza": this.play("drop", { gain: 0.6 }); break;
      case "horror": { const beat = this.pulse(900, () => { this.sweep(70, 45, 0.18, { gain: 0.8 }); this.sweep(65, 40, 0.18, { gain: 0.6, delay: 0.24 }); }); const drone = this.noiseLoop({ type: "lowpass", freq: 120, gain: 0.25 }); return () => { beat(); drone(); }; }
      case "sunglasses": this.play("drop", { gain: 0.8 }); this.voiceFree = 0; this.voice("vo-flawless", 1.1); break;
      case "gg": this.play("super-jackpot", { gain: 0.8 }); this.voiceFree = 0; this.voice("vo-winner", 0.4); this.roar(3); break;
      case "rip": this.play("game-over", { gain: 0.8 }); break;
      case "respect": this.play("mission-complete", { gain: 0.7 }); break;
      case "clutch": this.play("skill-shot", { gain: 0.9 }); this.voiceFree = 0; this.voice("vo-combo-breaker", 0.4); this.roar(3); return this.pulse(() => rand(350, 800), () => this.fx("thunder"));
      case "fail": this.sadTrombone(); break;
      case "wow": this.play("jackpot", { gain: 0.8 }); this.roar(2); break;
      case "countdown": { this.voiceFree = 0; this.voice("vo-num-3"); [["vo-num-2", 1000]].forEach(([v, ms]) => setTimeout(() => { this.voiceFree = 0; this.voice(v); }, ms)); [0, 1000, 2000].forEach((ms) => setTimeout(() => this.play("ball-click", { gain: 0.8, gap: 0 }), ms)); setTimeout(() => this.play("mission-lit", { gain: 0.8 }), 2000); setTimeout(() => { this.voiceFree = 0; this.voice("vo-f-go"); this.play("kickback", { gain: 0.8 }); }, 3000); break; }
      default: break;
    }
    return null;
  }
}
