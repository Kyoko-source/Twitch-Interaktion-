// Admin Stream Control overlay (OBS/Streamlabs browser source, 1920 × 1080, transparent).
//   /stream/control           live: plays every effect an admin fires
//   /stream/control?muted=1   silent copy for the preview in the admin area
//   /stream/control?sample=1  silent, with examples: the preview for the sizes in the bot program
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StreamAudio } from "./audio.js";
import { BY_ID, VIDEOS, soundFile } from "./effects.js";
import { StreamFx, setEffectSize } from "./engine.js";
import { YouTubeClip, parseClip } from "./YouTubeClip.jsx";
import { Combo, Goal, PartyLight, RaffleCall, RaffleDraw, Song, useDrawing } from "./BotBoards.jsx";
import { ChaosShow } from "./ChaosShow.jsx";
import { EscalationMeter, EscalationShow } from "./EscalationShow.jsx";
import { Cinema, Clock, Credits } from "./Breaks.jsx";
import { filmHere, loadFilms, stopLoading } from "./films.js";
import { Flock } from "./flock.js";
import { HatHunt } from "./HatHunt.jsx";
import { RaidShow } from "./RaidShow.jsx";
import { Cake, Talk } from "./Together.jsx";
import { GameVote, Trip } from "./Trip.jsx";
import "./stream-control.css";

const HOME = "https://my-aviary.de";
const OLD_HOST = "62.238.49.219";   // Twitch and YouTube refuse to play on a page without a name
const AD_LEAD = 1300;   // ms between the announcement of an advert and its start, so that Streamlabs can be muted first
const PARTY = { filter: "mittel", palette: "bunt", tempo: "normal", parts: ["ball", "beams", "sparkles", "word", "chickens", "music"] };   // as long as nothing is set
const STALE = 15;   // seconds; older events are not replayed

const SAMPLE = {
  counters: [{ name: "a", label: "Tode", emoji: "💀", value: 7 }],
  song: { title: "Beispiel-Lied", artist: "Künstler", cover: "", by: "Mia", corner: "unten-links" },
  goal: { n: 180, target: 300, label: "Gemeinsames Ziel", place: "oben", rounds: 0 },
  raffle: { id: "a", prize: "Steam-Key", count: 12 },
};
const SAMPLE_CLOCK = { id: "a", mode: "down", label: "Pause", place: "oben-rechts", zero: null, value: 300 };
const SAMPLE_FLOCK = { birds: [["Mia", ["brille"]], ["Ben", ["schal"]], ["Kyoko", ["krone"]], ["Lena", [], true], ["Tom", [], false, true]]
  .map(([name, hats, sleeps = false, cup = false]) => ({ name, hats, sleeps, cup, act: "", acted: 0 })) };
const SAMPLE_METER = { level: 4, part: 0.6, missing: 120, side: "links" };
const SAMPLE_COMBO = { id: "a", n: 25, emote: { id: "", name: "😂" }, record: false, over: false };
const SAMPLE_DRAW = { prize: "Steam-Key", winner: "Mia", names: ["Mia", "Ben", "Kyoko", "Lena", "Tom"] };

const TEXT = {
  hype: { big: "HYPE!!!", tone: "fire" },
  gg: { big: "GG", sub: "GUT GESPIELT!", tone: "gold" },
  respect: { big: "F", sub: "RESPEKT GEZOLLT", tone: "key" },
  clutch: { big: "CLUTCH!", tone: "electric" },
  fail: { big: "FAIL!", tone: "stamp" },
  wow: { big: "WOW!", tone: "gold" },
  laugh: { big: "LOL", tone: "fun" },
  rip: { big: "R.I.P.", sub: "🪦", tone: "grave" },
};
const TINT = {
  "noir-rain": "scNoir", thunderstorm: "scStorm", sandstorm: "scSand", underwater: "scWater", fire: "scFireGlow", frost: "scFrost",
  sunset: "scSunset", "night-vision": "scNV", vhs: "scScan", "old-film": "scSepia", horror: "scHorror", rip: "scGray", matrix: "scDim", hype: "scFireGlow",
};

function Layer({ fx, size }) {
  const text = TEXT[fx.id];
  return (
    <div className={`scEffect${fx.leaving ? " leaving" : ""}`} data-effect={fx.id}>
      {TINT[fx.id] && <div className={`scTint ${TINT[fx.id]}`} />}
      {fx.id === "night-vision" && <div className="scHud nv"><span>NV ◉ 4.0×</span><span>{new Date().toLocaleTimeString("de-DE")}</span></div>}
      {text && <div className={`scText tone-${text.tone}`} style={{ zoom: size }}><b>{text.big}</b>{text.sub && <small>{text.sub}</small>}</div>}
      {fx.id === "sunglasses" && (
        <div className="scGlasses" style={{ zoom: size }}>
          <svg viewBox="0 0 26 6" shapeRendering="crispEdges" aria-hidden="true">
            <path d="M0 0h26v1H0zM1 1h10v1H1zM15 1h10v1H15zM1 2h9v1H1zM16 2h9v1H16zM2 3h7v1H2zM17 3h7v1H17zM3 4h5v1H3zM18 4h5v1H18zM11 1h4v1h-4z" fill="#000" />
            <path d="M2 1h2v1H2zM3 2h2v1H3zM17 1h2v1h-2zM18 2h2v1h-2z" fill="#fff" />
          </svg>
          <b>DEAL WITH IT</b>
        </div>
      )}
      {fx.id === "countdown" && <div className="scCount" style={{ zoom: size }}>{["3", "2", "1", "LOS!"].map((n, i) => <b key={n} style={{ animationDelay: `${i}s` }}>{n}</b>)}</div>}
    </div>
  );
}

/** One advert: loads while everything else goes silent, then plays full screen. onEnd runs once, also if it cannot play. */
function Ad({ ad, muted, onEnd }) {
  const video = useRef(null);
  const end = useRef(onEnd);
  end.current = onEnd;
  const [waiting, setWaiting] = useState(true);
  const [src, setSrc] = useState("");
  useEffect(() => {   // from this PC if it is already here, otherwise over the internet
    let alive = true, here = "";
    stopLoading();   // the advert gets the whole connection
    const take = (url) => { if (alive) { alive = false; setSrc(url); } };
    const late = setTimeout(() => take(ad.src), 1500);
    filmHere(ad.src).then((url) => { here = url; take(url || ad.src); });
    return () => { alive = false; clearTimeout(late); if (here) URL.revokeObjectURL(here); };
  }, [ad.src]);
  useEffect(() => {
    if (!src) return undefined;
    let last = -1, stuck = 0, start = 0, begun = false;
    const began = Date.now();
    const ahead = () => { const el = video.current; for (let i = 0; i < (el?.buffered.length || 0); i += 1) if (el.buffered.start(i) <= el.currentTime + 0.1 && el.buffered.end(i) > el.currentTime) return el.buffered.end(i) - el.currentTime; return 0; };
    const begin = () => {   // over the internet only with some seconds in reserve
      if (!src.startsWith("blob:") && ahead() < 10 && Date.now() - began < 8000) { start = setTimeout(begin, 200); return; }
      begun = true; setWaiting(false); video.current?.play()?.catch(() => end.current());
    };
    start = setTimeout(begin, AD_LEAD);
    const watch = setInterval(() => {   // the connection broke: never stay on a frozen picture
      const at = video.current?.currentTime ?? 0;
      stuck = begun && at === last ? stuck + 1 : 0; last = at;
      const el = video.current;
      if (!el || el.ended || stuck < 2) return;
      if (stuck >= 15) { end.current(); return; }
      // Streamlabs' player can get stuck although everything is loaded: wake it up, then jump over the place, then load again.
      if (el.paused || stuck === 2) el.play()?.catch(() => {});
      else if (stuck === 4 && ahead() > 1) el.currentTime = at + 0.4;
      else if (stuck === 8) { el.load(); el.currentTime = at + 0.5; el.play()?.catch(() => {}); }
    }, 1000);
    return () => { clearTimeout(start); clearInterval(watch); };
  }, [src]);
  return (
    <div className={`scAd${waiting ? " waiting" : ""}${ad.leaving ? " leaving" : ""}`}>
      <video ref={video} src={src || undefined} data-film={ad.src} preload="auto" playsInline muted={muted} onEnded={() => end.current()} onError={() => end.current()} />
      <span className="scAdTag">WERBUNG · {ad.label}</span>
    </div>
  );
}

/** "!snipe": who paid whom, with blood on the lens. */
const odd = (n) => Math.abs(Math.sin(n * 127.1) * 43758.5453) % 1;   // always the same "random" number
const SPLATS = Array.from({ length: 18 }, (_, i) => {
  let blob = "";   // a ragged blot: many corners, some of them far out
  const drops = [], corners = 22, r = (n) => (odd(i * 50 + n) < 0.3 ? 30 + odd(i * 31 + n) * 16 : 15 + odd(i * 17 + n) * 8);
  for (let n = 0; n < corners; n += 1) {
    const a = (n / corners) * Math.PI * 2, next = ((n + 0.5) / corners) * Math.PI * 2, far = r(n), x = 50 + Math.cos(a) * far, y = 50 + Math.sin(a) * far;
    blob += `${n ? "" : "M"}${x.toFixed(1)} ${y.toFixed(1)}Q${(50 + Math.cos(next) * 13).toFixed(1)} ${(50 + Math.sin(next) * 13).toFixed(1)} `;
    if (far > 36) drops.push([50 + Math.cos(a) * (far + 7), 50 + Math.sin(a) * (far + 7), 1 + odd(i + n) * 2.6]);
  }
  blob += `${(50 + r(0)).toFixed(1)} 50Z`;
  const runs = [0, 1, 2].map((n) => [36 + n * 12 + odd(i * 3 + n) * 8, 26 + odd(i * 7 + n) * 44, 1.6 + odd(i + n * 9) * 2]);   // runs down the glass
  return { blob, drops, runs, style: { left: `${odd(i + 1) * 100}%`, top: `${odd(i + 40) * 82}%`, width: `${7 + odd(i + 80) * 17}vw`, animationDelay: `${(i % 6) * 0.07}s` } };
});
/** How far the beak is open while a text is read aloud: 0 to 1, after the real voice; null when it is over. */
function mouth(el, on, audio) {
  let loud = null;
  const context = audio.ensure();
  if (context) fetch(el.src).then((r) => r.arrayBuffer()).then((b) => context.decodeAudioData(b)).then((sound) => {
    const data = sound.getChannelData(0), part = Math.round(sound.sampleRate / 25), found = [];
    for (let i = 0; i < data.length; i += part) { let sum = 0; for (let j = i; j < Math.min(data.length, i + part); j++) sum += data[j] * data[j]; found.push(Math.sqrt(sum / part)); }
    const most = Math.max(...found) || 1;
    loud = found.map((x) => Math.min(1, (x / most) * 1.7));
  }).catch(() => {});
  return () => (!on() ? null : el.paused || !el.currentTime ? 0 : loud ? loud[Math.floor(el.currentTime * 25)] || 0 : Math.abs(Math.sin(el.currentTime * 13)));
}

function News({ kind, a, b, c, name, text }) {
  if (kind === "affair") return <div className="scBounty"><p><b>{a}</b> geht mit <b>{c}</b> fremd! 💔<br /><i>{b}, schreib !rache</i></p></div>;
  if (kind === "over") return <div className="scBounty"><p>Die Ehe von <b>{a}</b> und <b>{b}</b><br />ist <em>gescheitert</em> 💔</p></div>;
  if (kind === "wedding") return <div className="scBounty"><p><b>{a}</b> &amp; <b>{b}</b><br />haben geheiratet! 💍</p></div>;
  if (kind === "bits") return <div className="scBounty"><p>💎 <b>{name}</b> 💎<br />{text}</p></div>;
  if (kind === "nuke") return <div className="scBounty"><p>☢️ <em>NUKLEAR-ALARM</em> ☢️<br /><b>{name}</b> wird gleich explodieren!</p></div>;
  if (kind === "nuked") return <div className="scBounty"><p>💥 <b>{name}</b> 💥<br />ist nicht mehr ganz da.</p></div>;
  if (kind === "zilla") return <div className="scBounty"><p>🦖 <em>HUHNZILLA!</em> 🦖<br /><b>{name}</b> hat ein verstrahltes Korn gefressen!</p></div>;
  if (kind === "zilla-down") return <div className="scBounty"><p>🎉 <em>HUHNZILLA</em> ist besiegt! 🎉{name && <><br />Am schnellsten war <b>{name}</b></>}</p></div>;
  if (kind === "zilla-won") return <div className="scBounty"><p>🦖 <b>{name}</b> 🦖<br /><em>HUHNZILLA hat alle gefressen!</em></p></div>;
  if (kind === "swat") return <div className="scBounty"><p>🚨 <em>SEK-EINSATZ</em> 🚨<br /><b>{a}</b> zielt auf das Küken <b>{b}</b>!</p></div>;
  if (kind === "busted") return <div className="scBounty"><p><b>{name}</b> ist <em>festgenommen</em>! 🚔<br /><i>Hände weg von den Küken.</i></p></div>;
  if (kind === "night") return <div className="scBounty"><p>🌙 <b>Gute Nacht!</b> 🌙<br />Danke, dass ihr da wart! 💜</p></div>;
  return <div className="scBounty"><p>⭐ <b>{name}</b> ⭐<br />{text}</p></div>;
}

function Bounty({ by, name, shield, broken }) {
  if (shield) return <div className="scBounty"><p><b>{by}</b> wollte <b>{name}</b> snipen.<br /><i>Keine gute Idee.</i></p></div>;
  return (
    <div className="scBounty">
      {SPLATS.map(({ blob, drops, runs, style }, i) => (
        <svg key={i} viewBox="0 0 100 130" style={style} aria-hidden="true">
          <path d={blob} /><circle cx="50" cy="50" r="17" />
          {drops.map(([x, y, r], n) => <circle key={n} cx={x} cy={y} r={r} />)}
          {runs.map(([x, length, wide], n) => <line key={n} x1={x} y1="52" x2={x} y2={52 + length} strokeWidth={wide} pathLength="1" />)}
        </svg>
      ))}
      <p><b>{by}</b> hat einen <em>Kopfgeldjäger</em> auf <b>{name}</b> gesetzt.{broken && <><br /><i>Der Schild hat versagt!</i></>}</p>
    </div>
  );
}

/** The ion beam of the mods: from the very top of the picture down to the chicken. x: 0 to 1. */
const Beam = ({ x, fire }) => <div className={`scBeam${fire ? " fire" : ""}`} style={{ left: `${x * 100}vw` }} aria-hidden="true"><i /><i /><i /><u /></div>;

export function StreamControlOverlay() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const sample = params.get("sample") === "1";
  const muted = params.get("muted") === "1" || sample;
  const [layers, setLayers] = useState([]);
  const [ad, setAd] = useState(null);
  const [clips, setClips] = useState([]);   // shared YouTube videos, the first one is playing
  const [board, setBoard] = useState({ counters: [], corner: "", clip: {} });   // counters of the chat bot
  const canvas = useRef(null);
  const engine = useRef(null);
  const ground = useRef(null), flock = useRef(null), flockSize = useRef(1);   // the chickens
  const stops = useRef(new Map());
  const timers = useRef([]);
  const sounds = useRef(new Map());   // sound id -> playing <audio>
  const adOn = useRef(null);   // id of the advert while everything else has to be silent
  const voice = useRef({ queue: [], playing: null, now: "", volume: 0.8 });   // texts read aloud, one after the other
  const [credits, setCredits] = useState(null);
  const [bounty, setBounty] = useState(null);
  const [news, setNews] = useState(null);
  const [beam, setBeam] = useState(null);
  const [big, setBig] = useState(null);   // a chicken scene that fills the whole picture: "nuke", "night", "train", "swat" or "zilla"
  const offset = useRef(0);   // how much this computer's clock is ahead of the server, in seconds
  const chaosZero = useRef({ id: "", zero: 0 }), stageZero = useRef({ id: "", zero: 0, card: null }), monster = useRef(null);
  const serverNow = useCallback(() => Date.now() / 1000 - offset.current, []);
  const cinemaOn = useRef("");   // id of the clip cinema on stream
  const lastId = useRef(null);
  const partyLook = useRef({ ...PARTY });
  const audio = useMemo(() => new StreamAudio(), []);

  useEffect(() => {
    document.documentElement.classList.add("streamOverlay");
    if (muted) { audio.setSfx(false); audio.setMusic(false); }
    engine.current = new StreamFx(canvas.current, (name) => audio.fx(name));
    flock.current = new Flock(ground.current, (name, options) => audio.fx(name, options));
    let wipe = 0, wipeNews = 0;
    flock.current.onBounty = (news) => { clearTimeout(wipe); setBounty({ ...news, key: Date.now() }); wipe = setTimeout(() => setBounty(null), 6500); };
    flock.current.onNews = (what) => { clearTimeout(wipeNews); setNews({ ...what, key: Date.now() }); wipeNews = setTimeout(() => setNews(null), 6500); };
    flock.current.onBeam = setBeam;
    flock.current.onBig = setBig;
    return () => {
      clearTimeout(wipe); clearTimeout(wipeNews);
      flock.current.dispose();
      document.documentElement.classList.remove("streamOverlay");
      engine.current?.dispose(); timers.current.forEach(clearTimeout);
      for (const stop of stops.current.values()) stop?.();
      for (const s of sounds.current.values()) s.pause();
      voice.current.queue = []; voice.current.playing?.pause();
      audio.music(null); audio.dispose?.();
    };
  }, [audio, muted]);

  const later = (ms, fn) => { const t = setTimeout(fn, ms); timers.current.push(t); };

  const stopSounds = useCallback(() => {
    for (const s of sounds.current.values()) s.pause();
    sounds.current.clear();
    setClips([]);
    const v = voice.current, speaking = v.playing;
    v.queue = []; v.playing = null;
    speaking?.pause();
  }, []);

  const speak = useCallback((id, who = "") => {
    if (muted || (id && !/^[0-9a-f]{32}$/.test(id))) return;
    const v = voice.current;
    if (id) v.queue.push({ id, who });
    const next = () => {
      if (v.playing || adOn.current || !v.queue.length) return;
      v.now = v.queue.shift();
      const el = v.playing = new Audio(`/api/stream-control/tts/${v.now.id}`);
      if (flock.current && v.now.who) flock.current.speaker = { name: v.now.who, open: mouth(el, () => v.playing === el, audio) };
      const done = () => { if (v.playing === el) { v.playing = null; next(); } };
      el.volume = v.volume;
      el.onended = done; el.onerror = done;
      el.play()?.catch(done);
    };
    next();
  }, [audio, muted]);

  // Different sounds may overlap; firing the same one again restarts it.
  const playSound = useCallback((id) => {
    if (muted || adOn.current || !/^[a-z0-9-]+$/.test(id || "")) return;
    sounds.current.get(id)?.pause();
    const el = new Audio(soundFile(id));
    const done = () => { if (sounds.current.get(id) === el) sounds.current.delete(id); };
    el.onended = done; el.onerror = done;
    sounds.current.set(id, el);
    el.play()?.catch(done);
  }, [muted]);

  // An advert has the stream for itself: running sounds end, texts and shared videos wait until it is over,
  // and effects go on without sound.
  const startAd = useCallback((id, video) => {
    adOn.current = id;
    audio.setSfx(false); audio.setMusic(false);
    for (const s of sounds.current.values()) s.pause();
    sounds.current.clear();
    const v = voice.current, speaking = v.playing;
    if (speaking) { v.playing = null; v.queue.unshift(v.now); speaking.pause(); }
    setAd({ key: id, src: video.file, label: video.label });
  }, [audio]);

  const endAd = useCallback(() => {
    const id = adOn.current;
    if (id === null) return;
    adOn.current = null;
    if (!muted) {
      audio.setSfx(true); audio.setMusic(true);
      fetch(`/api/stream-control?ad_over=${id}`, { cache: "no-store" }).catch(() => {});   // Streamlabs gets its sound back
    }
    setAd((a) => (a ? { ...a, leaving: true } : a));
    later(900, () => setAd((a) => (a?.key === id ? null : a)));
    speak();
  }, [audio, muted, speak]);

  const endCredits = useCallback(() => {
    setCredits((c) => (c ? { ...c, leaving: true } : c));
    later(800, () => setCredits((c) => (c?.leaving ? null : c)));
  }, []);

  const stopAll = useCallback(() => {
    endCredits();
    stopSounds();
    endAd();
    engine.current?.stop();
    for (const stop of stops.current.values()) stop?.();
    stops.current.clear();
    setLayers((all) => all.map((l) => ({ ...l, leaving: true })));
    later(900, () => setLayers([]));
  }, [endAd, endCredits, stopSounds]);

  const play = useCallback((event) => {
    const meta = BY_ID[event.effect];
    if (event.effect === "stop") { stopAll(); return; }
    if (event.effect === "ad-stop") { endAd(); return; }
    if (event.effect === "credits-stop") { endCredits(); return; }
    if (event.effect === "credits") {
      fetch("/api/stream-control/credits", { cache: "no-store" }).then((r) => r.json()).then(({ credits: data }) => { if (data) setCredits({ key: event.id, data }); }).catch(() => {});
      return;
    }
    if (event.effect === "sound-stop") { stopSounds(); return; }
    if (event.effect === "sound") { playSound(event.sound); return; }
    if (event.effect === "youtube") {
      const clip = parseClip(event.video);
      if (clip && !muted) setClips((all) => [...all, { ...clip, key: event.id, seconds: event.duration }]);
      return;
    }
    if (event.effect === "tts") { if (event.sound) speak(event.sound, event.video); return; }
    if (!meta) return;
    audio.ensure();
    if (event.effect === "ad") {
      const video = VIDEOS.find((v) => v.id === event.video);
      if (video) startAd(event.id, video);
      return;
    }
    const dur = event.duration || meta.dur;
    const key = event.id;
    engine.current?.add(event.effect, dur, key);
    const stop = audio.start(event.effect, dur);
    if (stop) stops.current.set(key, stop);
    setLayers((all) => [...all, { key, id: event.effect, dur }]);
    later(dur * 1000, () => { stops.current.get(key)?.(); stops.current.delete(key); setLayers((all) => all.map((l) => (l.key === key ? { ...l, leaving: true } : l))); });
    later(dur * 1000 + 900, () => setLayers((all) => all.filter((l) => l.key !== key)));
  }, [audio, endAd, endCredits, muted, playSound, speak, startAd, stopAll, stopSounds]);

  useEffect(() => {
    let timer = 0, alive = true;
    const poll = async () => {
      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const abort = setTimeout(() => ctrl?.abort(), 4000);
      try {
        const report = new URLSearchParams();   // what has the stream for itself, so that Streamlabs stays muted
        if (!muted && adOn.current !== null) report.set("ad", adOn.current);
        const film = adOn.current !== null && document.querySelector(".scAd video");   // only for the server log, to find out why one got stuck
        if (!muted && film) report.set("film", [film.currentTime.toFixed(1), film.readyState, film.networkState, Number(film.paused), film.getVideoPlaybackQuality?.().droppedVideoFrames, film.src.startsWith("blob:") ? "pc" : "netz"].join("-"));
        if (!muted && cinemaOn.current) { report.set("cinema", cinemaOn.current); if (window.location.hostname === OLD_HOST) report.set("old", "1"); }
        const response = await fetch(`/api/stream-control${String(report) && `?${report}`}`, { cache: "no-store", signal: ctrl?.signal });
        if (response.ok) {
          const data = await response.json();
          const next = { counters: data.counters || [], corner: data.corner || "oben-links", clip: data.clip || {}, song: data.song, goal: data.goal, raffle: data.raffle, talk: data.talk, cake: data.cake, trip: data.trip, vote: data.vote, combo: data.combo, raid: data.raid && { id: data.raid.id, name: data.raid.name, people: data.raid.people, picture: data.raid.picture, volume: data.raid.volume, at: Math.round((data.server_time - data.raid.age) * 10) / 10 }, hunt: data.hunt && { ...data.hunt, left: Math.ceil(data.hunt.left) }, clock: data.clock, cinema: data.cinema, party: data.party && { ...PARTY, ...data.party, left: data.party.left }, sizes: data.sizes || {} };
          if (data.chaos) {   // the camera moves with it, so it needs the exact time, not serverNow()
            const { age, ...show } = data.chaos;
            if (chaosZero.current.id !== show.id) chaosZero.current = { id: show.id, zero: performance.now() - age * 1000 };
            next.chaos = show;
          }
          const zilla = data.flock?.zilla;
          monster.current = zilla && !zilla.end ? { hp: zilla.hp, what: zilla.call?.what, until: performance.now() + (zilla.call?.left || 0) * 1000, long: zilla.call?.long } : null;
          if (data.escalation) {
            next.meter = data.escalation.meter;
            if (data.escalation.show) {
              const { age, card, ...show } = data.escalation.show, z = stageZero.current;
              if (z.id !== show.id) stageZero.current = { id: show.id, zero: performance.now() - age * 1000, card: null };
              if (card !== null && stageZero.current.card === null) stageZero.current.card = performance.now() - card * 1000;
              next.stage = { ...show, over: card !== null };
            }
          }
          const ahead = Date.now() / 1000 - data.server_time;
          if (Math.abs(ahead - offset.current) > 0.7) offset.current = ahead;
          cinemaOn.current = data.cinema?.id || "";
          if (flock.current) flock.current.party = Boolean(next.party?.parts.includes("chickens") || next.cake) && !sample;
          if (next.party) Object.assign(partyLook.current, next.party);   // changes show at once, even in the middle of a party
          flock.current?.update(sample ? SAMPLE_FLOCK : data.flock, flockSize.current);
          if (typeof data.voice === "number") voice.current.volume = Math.min(1, Math.max(0, data.voice));
          setBoard((old) => {
            if (next.party && old.party?.id === next.party.id) next.party.left = old.party.left;   // "left" counts down, that is not news
            return JSON.stringify(old) === JSON.stringify(next) ? old : next;
          });
          if (lastId.current === null) lastId.current = data.last_id;   // nothing old on (re)load
          for (const event of sample ? [] : data.events || []) {
            if (event.id <= lastId.current) continue;
            lastId.current = event.id;
            if (data.server_time - event.created < STALE) play(event);
          }
        }
      } catch { /* keep polling */ }
      clearTimeout(abort);
      if (alive) timer = setTimeout(poll, 1000);
    };
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [muted, play, sample]);

  // YouTube refuses most music videos on a page without a real name (error 150), so a browser source
  // that was set up with the server's number moves to the domain by itself.
  useEffect(() => {
    if (window.location.hostname !== OLD_HOST || window.top !== window) return;
    fetch(`${HOME}/api/health`, { mode: "no-cors" }).then(() => window.location.replace(`${HOME}${window.location.pathname}${window.location.search}`)).catch(() => {});
  }, []);

  // OBS keeps a browser source open for weeks: load the new version after a website update, but
  // never while something is playing.
  const busy = useRef(false);
  // Party mode: lasts as long as the server says, so it also survives a reload of the browser source.
  const [party, setParty] = useState(null);
  const partyId = board.party?.id || "";
  useEffect(() => {
    if (!partyId || sample) return undefined;
    const { left, beat } = board.party, key = `party-${partyId}`;
    audio.ensure();
    engine.current?.add("party", left, key, partyLook.current);
    const stop = beat ? audio.start("disco", left) : null;
    setParty({ id: partyId, seconds: left });
    return () => { stop?.(); engine.current?.end(key); setParty(null); };
  }, [partyId]);   // eslint-disable-line react-hooks/exhaustive-deps -- one start per party

  const [drawing, endDrawing] = useDrawing(board.raffle);
  // The bot program shows this page as a preview and says which slider is being moved.
  const [moved, setMoved] = useState({ sizes: null, part: "", n: 0 });
  useEffect(() => {
    if (!sample) return undefined;
    const onMessage = (e) => { if (e.origin === window.location.origin && e.data?.sizes) setMoved((old) => ({ sizes: e.data.sizes, part: e.data.part, n: old.n + (e.data.part !== old.part || e.data.done ? 1 : 0) })); };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [sample]);
  const size = (part) => ((moved.sizes || board.sizes)?.[part] || 100) / 100;
  flockSize.current = size("flock");
  useEffect(() => { if (sample) flock.current?.update(SAMPLE_FLOCK, flockSize.current); }, [sample, moved]);
  useEffect(() => { setEffectSize(size("effects") * 100, sample ? window.innerWidth / 1920 : 1); });
  useEffect(() => {
    const effect = { effects: "hearts", words: "gg" }[moved.part];
    if (!moved.n || !effect) return;
    engine.current?.stop();
    setLayers([]);
    play({ id: `sample-${moved.n}`, effect, duration: 5 });
  }, [moved.n]);   // eslint-disable-line react-hooks/exhaustive-deps -- only when a slider starts or stops
  busy.current = layers.length > 0 || Boolean(ad) || clips.length > 0 || Boolean(drawing) || Boolean(party) || Boolean(credits) || Boolean(board.cinema) || Boolean(board.raid) || Boolean(board.chaos) || Boolean(board.stage);
  useEffect(() => {
    const bundle = (html) => html.match(/assets\/index-[\w-]+\.js/)?.[0];
    const mine = bundle(document.documentElement.outerHTML);
    if (!mine) return undefined;
    const timer = setInterval(async () => {
      try {
        const response = await fetch(window.location.href, { cache: "no-store" });
        const latest = response.ok && bundle(await response.text());
        if (latest && latest !== mine && !busy.current && !sounds.current.size && !voice.current.playing) window.location.reload();
      } catch { /* server restarting */ }
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // The adverts are fetched in advance, and again only if one was replaced.
  useEffect(() => {
    if (muted) return undefined;
    const load = () => { if (adOn.current === null) loadFilms(VIDEOS.map((v) => v.file)); };
    const first = setTimeout(load, 5000), again = setInterval(load, 120000);
    const raid = setTimeout(() => ["raid", "zombies"].forEach((name) => fetch(`/audio/stream/${name}.mp3`).catch(() => {})), 20000);   // so the music of the big shows is there at once
    return () => { clearTimeout(first); clearInterval(again); clearTimeout(raid); stopLoading(); };
  }, [muted]);

  const counters = sample && !board.counters.length ? SAMPLE.counters : board.counters;
  const song = board.song || (sample && SAMPLE.song), goal = board.goal || (sample && SAMPLE.goal);
  const raffle = board.raffle && !board.raffle.winner ? board.raffle : sample && SAMPLE.raffle;
  // During the clip cinema only the timer and the raffle are shown, below the screen.
  const cinema = !sample && window.location.hostname !== OLD_HOST && board.cinema;
  const talk = !sample && board.talk;
  const clock = board.clock || (sample && SAMPLE_CLOCK), clockAt = clock && clock.place;
  const songAt = song && song.corner, counterAt = counters.length > 0 && (board.corner || "oben-links"), place = goal?.place || "oben";
  const meter = board.meter || (sample && SAMPLE_METER);
  return (
    <div className={`scRoot${board.chaos?.kind === "quake" && !cinema && !ad ? " quake" : ""}`}>
      {bounty && !cinema && !ad && <Bounty key={bounty.key} by={bounty.by} name={bounty.name} shield={bounty.shield} broken={bounty.broken} />}
      {news && !cinema && !ad && <News {...news} key={news.key} />}
      {beam && !cinema && !ad && <Beam {...beam} />}
      {cinema && (
        <Cinema cinema={cinema} serverNow={serverNow} muted={muted} quiet={Boolean(ad || clips.length || drawing || credits)}>
          {clock && <Clock clock={clock} serverNow={serverNow} size={1} />}
          {raffle && <RaffleCall raffle={raffle} size={0.8} />}
        </Cinema>
      )}
      {party && board.party && <PartyLight key={party.id} {...board.party} seconds={party.seconds} />}
      {layers.map((fx) => <Layer key={fx.key} fx={fx} size={size("words")} />)}
      {big && !cinema && !ad && <canvas ref={(el) => { if (flock.current) flock.current.big = el; }} className={`scBig ${big}`} aria-hidden="true" />}
      <canvas ref={ground} className="scFlock" aria-hidden="true" />
      <canvas ref={canvas} className="scCanvas" aria-hidden="true" />
      {board.hunt && !sample && !cinema && !ad && <HatHunt key={board.hunt.id} hunt={board.hunt} sound={(name) => audio.fx(name)} />}
      {board.raid && !sample && !cinema && !ad && <RaidShow key={board.raid.id} raid={board.raid} serverNow={serverNow} audio={audio} muted={muted} />}
      {board.chaos && !board.raid && !sample && !cinema && !ad && <ChaosShow key={board.chaos.id} show={board.chaos} zero={chaosZero.current.zero} audio={audio} />}
      {board.stage && !board.raid && !sample && !cinema && !ad && <EscalationShow key={board.stage.id} show={board.stage} zero={stageZero.current.zero} cardZero={stageZero.current.card} monster={monster} audio={audio} />}
      {meter && !cinema && !ad && !board.raid && <EscalationMeter meter={meter} size={size("escalation")} />}
      {board.cake && !sample && !cinema && !ad && <Cake key={board.cake.id} name={board.cake.name} onStart={() => { audio.ensure(); audio.fx("birthday"); play({ id: `cake-${board.cake.id}`, effect: "confetti-cannon" }); }} />}
      {board.trip && !sample && !cinema && !ad && <Trip key={board.trip.id} trip={board.trip} onStart={() => { audio.ensure(); audio.fx("cluck"); }} onFind={() => audio.fx("pop")} />}
      {board.vote && !sample && !cinema && !ad && <GameVote key={board.vote.id} vote={board.vote} onStart={() => { audio.ensure(); play({ id: `vote-${board.vote.id}`, effect: "confetti-cannon" }); }} />}
      {board.combo && <Combo key={board.combo.id} combo={board.combo} size={size("combo")} onEnd={() => play({ id: `combo-${board.combo.id}`, effect: "shockwave" })} />}
      {sample && moved.part === "combo" && <Combo combo={SAMPLE_COMBO} size={size("combo")} onEnd={() => {}} />}
      {!cinema && ["oben-links", "oben-rechts", "unten-links", "unten-rechts"].filter((c) => c === songAt || c === counterAt || c === clockAt).map((corner) => (
        <div className={`scCorner at-${corner}`} key={corner}>
          {corner === clockAt && <Clock clock={clock} serverNow={serverNow} size={size("clock")} />}
          {corner === counterAt && (
            <div className="scBoard" style={{ zoom: size("counters") }}>
              {counters.map((c) => <div key={c.name}><span>{c.emoji}</span> {c.label} <b key={c.value}>{c.value}</b></div>)}
            </div>
          )}
          {corner === songAt && <Song song={song} size={size("song")} />}
        </div>
      ))}
      {!cinema && clockAt === "mitte" && <div className="scClockMid"><Clock clock={clock} serverNow={serverNow} size={Math.min(1.5, size("clock"))} /></div>}
      {!cinema && (goal || raffle || talk) && (
        <div className={`scMiddle at-${place}`}>
          {goal && <Goal goal={goal} size={size("goal")} />}
          {raffle && <RaffleCall raffle={raffle} size={size("raffle")} />}
          {talk && <Talk key={talk.id} talk={talk} size={size("raffle")} />}
        </div>
      )}
      {drawing && <RaffleDraw key={drawing.id} raffle={drawing} size={size("draw")} onDone={endDrawing}
        onWinner={() => { play({ id: `${drawing.id}-a`, effect: "confetti-cannon" }); play({ id: `${drawing.id}-b`, effect: "applause" }); }} />}
      {sample && moved.part === "draw" && <RaffleDraw raffle={SAMPLE_DRAW} size={size("draw")} onWinner={() => {}} onDone={() => {}} />}
      {sample && moved.part === "video" && <div className={`scClip sample play ${board.clip.small ? "small" : "big"}`} style={{ "--k": size("video") }}>🎬 Video</div>}
      {clips[0] && !ad && (
        <YouTubeClip key={clips[0].key} clip={clips[0]} seconds={clips[0].seconds} volume={board.clip.volume ?? 50} small={board.clip.small} size={size("video")}
          onDone={() => setClips((all) => all.filter((c) => c.key !== clips[0].key))} />
      )}
      {credits && <Credits key={credits.key} data={credits.data} leaving={credits.leaving} onDone={endCredits} />}
      {ad && <Ad key={ad.key} ad={ad} muted={muted} onEnd={() => { if (adOn.current === ad.key) endAd(); }} />}
    </div>
  );
}
