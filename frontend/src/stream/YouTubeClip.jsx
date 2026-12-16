// Plays the first seconds of a YouTube video that a viewer shared (chat bot, "Video zeigen").
// Talks to YouTube's embedded player through its message interface, so no foreign script runs here.
import React, { useEffect, useRef, useState } from "react";

const HOSTS = ["https://www.youtube-nocookie.com", "https://www.youtube.com"];   // the second one if the first refuses
const TRY_MUTED = 2500, GIVE_UP = 8000;   // ms per host

export function parseClip(text) {
  const match = /^([A-Za-z0-9_-]{11}):(\d{1,6})$/.exec(text || "");
  return match && { id: match[1], start: Number(match[2]) };
}

export function YouTubeClip({ clip, seconds, volume, small, size = 1, onDone }) {
  const frame = useRef(null);
  const done = useRef(onDone);
  done.current = onDone;
  const [phase, setPhase] = useState("wait");   // wait -> play -> leave, or refused

  const [host, setHost] = useState(0);
  const story = useRef([]);

  useEffect(() => {
    const origin = HOSTS[host], timers = [];
    let started = false, over = false, muted = false;
    const later = (ms, fn) => timers.push(setTimeout(fn, ms));
    const send = (message) => frame.current?.contentWindow?.postMessage(JSON.stringify({ id: "clip", channel: "widget", ...message }), origin);
    const command = (func, ...args) => send({ event: "command", func, args });
    const finish = () => {
      if (over) return;
      over = true;
      command("pauseVideo");
      // Shows up in the server's access log, the only way to see what happens inside OBS/Streamlabs.
      fetch(`/api/stream-control?clip=${encodeURIComponent(story.current.join("."))}`).catch(() => {});
      setPhase(started ? "leave" : "refused");
      later(started ? 700 : 5000, () => done.current());
    };
    const next = () => { if (host + 1 < HOSTS.length) setHost(host + 1); else finish(); };
    const onState = (value) => {
      if (story.current[story.current.length - 1] !== `s${value}` && story.current.length < 30) story.current.push(`s${value}`);
      if (over) return;
      if (value === 1 && !started) {
        started = true;
        setPhase("play");
        fetch(`/api/stream-control?played=${clip.key}`).catch(() => {});   // only now are the channel points taken
        later(seconds * 1000, finish);
        if (muted) later(600, () => { command("setVolume", volume); command("unMute"); });
      } else if (value === 2 && started && muted) {
        story.current.push("stumm");   // this browser allows no sound without a click: better silent than nothing
        muted = false;
        command("mute");
        command("playVideo");
      }
      if (value === 0) finish();
    };
    const onMessage = (event) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== origin) return;
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      clearInterval(hello);
      if (data.event === "onReady") { command("setVolume", volume); command("unMute"); command("playVideo"); }
      if (data.event === "onStateChange") onState(data.info);
      if (data.event === "infoDelivery" && typeof data.info?.playerState === "number") onState(data.info.playerState);
      if (data.event === "onError") { story.current.push(`e${data.info}`); if (started) finish(); else if (!over) next(); }
    };
    story.current.push(`h${host}`);
    window.addEventListener("message", onMessage);
    // The player only answers once it has loaded, so keep saying hello until then.
    const hello = setInterval(() => send({ event: "listening" }), 300);
    later(TRY_MUTED, () => { if (!started && !over) { muted = true; story.current.push("m"); command("mute"); command("playVideo"); } });
    later(GIVE_UP, () => { if (!started && !over) next(); });
    return () => { window.removeEventListener("message", onMessage); clearInterval(hello); timers.forEach(clearTimeout); };
  }, [host]);   // eslint-disable-line react-hooks/exhaustive-deps -- one mount per clip

  if (phase === "refused") return <div className="scClipNote">🎬 YouTube gibt dieses Video hier nicht frei</div>;
  const query = new URLSearchParams({
    autoplay: 1, start: clip.start, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, enablejsapi: 1, origin: window.location.origin,
  });
  return (
    <div className={`scClip ${small ? "small" : "big"} ${phase}`} style={{ "--k": size }}>
      <iframe key={host} ref={frame} title="Video" src={`${HOSTS[host]}/embed/${clip.id}?${query}`} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  );
}
