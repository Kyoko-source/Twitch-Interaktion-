// Admin Stream Control overlay (OBS/Streamlabs browser source, 1920 × 1080, transparent).
//   /stream/control           live: plays every effect an admin fires
//   /stream/control?muted=1   silent copy for the preview in the admin area
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StreamAudio } from "./audio.js";
import { BY_ID, VIDEOS, soundFile } from "./effects.js";
import { StreamFx } from "./engine.js";
import { YouTubeClip, parseClip } from "./YouTubeClip.jsx";
import { Goal, RaffleCall, RaffleDraw, Song, useDrawing } from "./BotBoards.jsx";
import "./stream-control.css";

const HOME = "https://my-aviary.de";
const STALE = 15;   // seconds; older events are not replayed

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

function Layer({ fx }) {
  const text = TEXT[fx.id];
  return (
    <div className={`scEffect${fx.leaving ? " leaving" : ""}`} data-effect={fx.id}>
      {TINT[fx.id] && <div className={`scTint ${TINT[fx.id]}`} />}
      {fx.id === "night-vision" && <div className="scHud nv"><span>NV ◉ 4.0×</span><span>{new Date().toLocaleTimeString("de-DE")}</span></div>}
      {text && <div className={`scText tone-${text.tone}`}><b>{text.big}</b>{text.sub && <small>{text.sub}</small>}</div>}
      {fx.id === "sunglasses" && (
        <div className="scGlasses">
          <svg viewBox="0 0 26 6" shapeRendering="crispEdges" aria-hidden="true">
            <path d="M0 0h26v1H0zM1 1h10v1H1zM15 1h10v1H15zM1 2h9v1H1zM16 2h9v1H16zM2 3h7v1H2zM17 3h7v1H17zM3 4h5v1H3zM18 4h5v1H18zM11 1h4v1h-4z" fill="#000" />
            <path d="M2 1h2v1H2zM3 2h2v1H3zM17 1h2v1h-2zM18 2h2v1h-2z" fill="#fff" />
          </svg>
          <b>DEAL WITH IT</b>
        </div>
      )}
      {fx.id === "countdown" && <div className="scCount">{["3", "2", "1", "LOS!"].map((n, i) => <b key={n} style={{ animationDelay: `${i}s` }}>{n}</b>)}</div>}
    </div>
  );
}

export function StreamControlOverlay() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const muted = params.get("muted") === "1";
  const [layers, setLayers] = useState([]);
  const [ad, setAd] = useState(null);
  const [clips, setClips] = useState([]);   // shared YouTube videos, the first one is playing
  const [board, setBoard] = useState({ counters: [], corner: "", clip: {} });   // counters of the chat bot
  const canvas = useRef(null);
  const engine = useRef(null);
  const stops = useRef(new Map());
  const timers = useRef([]);
  const sounds = useRef(new Map());   // sound id -> playing <audio>
  const voice = useRef({ queue: [], playing: null, volume: 0.8 });   // texts read aloud, one after the other
  const lastId = useRef(null);
  const audio = useMemo(() => new StreamAudio(), []);

  useEffect(() => {
    document.documentElement.classList.add("streamOverlay");
    if (muted) { audio.setSfx(false); audio.setMusic(false); }
    engine.current = new StreamFx(canvas.current, (name) => audio.fx(name));
    return () => {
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

  const speak = useCallback((id) => {
    if (muted || !/^[0-9a-f]{32}$/.test(id || "")) return;
    const v = voice.current;
    v.queue.push(id);
    const next = () => {
      if (v.playing || !v.queue.length) return;
      const el = v.playing = new Audio(`/api/stream-control/tts/${v.queue.shift()}`);
      const done = () => { if (v.playing === el) { v.playing = null; next(); } };
      el.volume = v.volume;
      el.onended = done; el.onerror = done;
      el.play()?.catch(done);
    };
    next();
  }, [muted]);

  // Different sounds may overlap; firing the same one again restarts it.
  const playSound = useCallback((id) => {
    if (muted || !/^[a-z0-9-]+$/.test(id || "")) return;
    sounds.current.get(id)?.pause();
    const el = new Audio(soundFile(id));
    const done = () => { if (sounds.current.get(id) === el) sounds.current.delete(id); };
    el.onended = done; el.onerror = done;
    sounds.current.set(id, el);
    el.play()?.catch(done);
  }, [muted]);

  const stopAll = useCallback(() => {
    stopSounds();
    engine.current?.stop();
    for (const stop of stops.current.values()) stop?.();
    stops.current.clear();
    setLayers((all) => all.map((l) => ({ ...l, leaving: true })));
    later(900, () => setLayers([]));
    setAd((a) => (a ? { ...a, leaving: true } : a));
    later(900, () => setAd(null));
  }, [stopSounds]);

  const play = useCallback((event) => {
    const meta = BY_ID[event.effect];
    if (event.effect === "stop") { stopAll(); return; }
    if (event.effect === "sound-stop") { stopSounds(); return; }
    if (event.effect === "sound") { playSound(event.sound); return; }
    if (event.effect === "youtube") {
      const clip = parseClip(event.video);
      if (clip && !muted) setClips((all) => [...all, { ...clip, key: event.id, seconds: event.duration }]);
      return;
    }
    if (event.effect === "tts") { speak(event.sound); return; }
    if (!meta) return;
    audio.ensure();
    if (event.effect === "ad") {
      const video = VIDEOS.find((v) => v.id === event.video);
      if (video) setAd({ key: event.id, src: video.file, label: video.label });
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
  }, [audio, muted, playSound, speak, stopAll, stopSounds]);

  useEffect(() => {
    let timer = 0, alive = true;
    const poll = async () => {
      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const abort = setTimeout(() => ctrl?.abort(), 4000);
      try {
        const response = await fetch("/api/stream-control", { cache: "no-store", signal: ctrl?.signal });
        if (response.ok) {
          const data = await response.json();
          const next = { counters: data.counters || [], corner: data.corner || "oben-links", clip: data.clip || {}, song: data.song, goal: data.goal, raffle: data.raffle };
          if (typeof data.voice === "number") voice.current.volume = Math.min(1, Math.max(0, data.voice));
          setBoard((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
          if (lastId.current === null) lastId.current = data.last_id;   // nothing old on (re)load
          for (const event of data.events || []) {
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
  }, [play]);

  // YouTube refuses most music videos on a page without a real name (error 150), so a browser source
  // that was set up with the server's number moves to the domain by itself.
  useEffect(() => {
    if (window.location.hostname !== "62.238.49.219" || window.top !== window) return;
    fetch(`${HOME}/api/health`, { mode: "no-cors" }).then(() => window.location.replace(`${HOME}${window.location.pathname}${window.location.search}`)).catch(() => {});
  }, []);

  // OBS keeps a browser source open for weeks: load the new version after a website update, but
  // never while something is playing.
  const busy = useRef(false);
  const [drawing, endDrawing] = useDrawing(board.raffle);
  busy.current = layers.length > 0 || Boolean(ad) || clips.length > 0 || Boolean(drawing);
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

  const songAt = board.song?.corner, counterAt = board.counters.length > 0 && board.corner;
  const calling = board.raffle && !board.raffle.winner, place = board.goal?.place || "oben";
  return (
    <div className="scRoot">
      {layers.map((fx) => <Layer key={fx.key} fx={fx} />)}
      <canvas ref={canvas} className="scCanvas" aria-hidden="true" />
      {["oben-links", "oben-rechts", "unten-links", "unten-rechts"].filter((c) => c === songAt || c === counterAt).map((corner) => (
        <div className={`scCorner at-${corner}`} key={corner}>
          {corner === counterAt && (
            <div className="scBoard">
              {board.counters.map((c) => <div key={c.name}><span>{c.emoji}</span> {c.label} <b key={c.value}>{c.value}</b></div>)}
            </div>
          )}
          {corner === songAt && <Song song={board.song} />}
        </div>
      ))}
      {(board.goal || calling) && (
        <div className={`scMiddle at-${place}`}>
          {board.goal && <Goal goal={board.goal} />}
          {calling && <RaffleCall raffle={board.raffle} />}
        </div>
      )}
      {drawing && <RaffleDraw key={drawing.id} raffle={drawing} onDone={endDrawing}
        onWinner={() => { play({ id: `${drawing.id}-a`, effect: "confetti-cannon" }); play({ id: `${drawing.id}-b`, effect: "applause" }); }} />}
      {clips[0] && (
        <YouTubeClip key={clips[0].key} clip={clips[0]} seconds={clips[0].seconds} volume={board.clip.volume ?? 50} small={board.clip.small}
          onDone={() => setClips((all) => all.filter((c) => c.key !== clips[0].key))} />
      )}
      {ad && (
        <div className={`scAd${ad.leaving ? " leaving" : ""}`} key={ad.key}>
          <video src={ad.src} autoPlay playsInline muted={muted} onEnded={() => { setAd((a) => (a ? { ...a, leaving: true } : a)); later(900, () => setAd(null)); }} onError={() => setAd(null)} />
          <span className="scAdTag">WERBUNG · {ad.label}</span>
        </div>
      )}
    </div>
  );
}
