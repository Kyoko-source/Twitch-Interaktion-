// Plays the first seconds of a YouTube video that a viewer shared (chat bot, "Video zeigen").
// Talks to YouTube's embedded player through its message interface, so no foreign script runs here.
import React, { useEffect, useRef, useState } from "react";

const HOST = "https://www.youtube-nocookie.com";
const GIVE_UP = 15000;   // ms: blocked, deleted or age-restricted videos never start

export function parseClip(text) {
  const match = /^([A-Za-z0-9_-]{11}):(\d{1,6})$/.exec(text || "");
  return match && { id: match[1], start: Number(match[2]) };
}

export function YouTubeClip({ clip, seconds, volume, small, onDone }) {
  const frame = useRef(null);
  const done = useRef(onDone);
  done.current = onDone;
  const [phase, setPhase] = useState("wait");   // wait -> play -> leave

  useEffect(() => {
    let started = false, over = false;
    const timers = [];
    const send = (message) => frame.current?.contentWindow?.postMessage(JSON.stringify({ id: "clip", channel: "widget", ...message }), HOST);
    const command = (func, ...args) => send({ event: "command", func, args });
    const finish = () => {
      if (over) return;
      over = true;
      command("pauseVideo");
      setPhase((p) => (p === "play" ? "leave" : p));
      timers.push(setTimeout(() => done.current(), started ? 700 : 0));
    };
    const onState = (value) => {
      if (value === 1 && !started && !over) {
        started = true;
        setPhase("play");
        timers.push(setTimeout(finish, seconds * 1000));
      }
      if (value === 0) finish();
    };
    const onMessage = (event) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== HOST) return;
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      clearInterval(hello);
      if (data.event === "onReady" || data.event === "initialDelivery") { command("setVolume", volume); command("unMute"); command("playVideo"); }
      if (data.event === "onStateChange") onState(data.info);
      if (data.event === "infoDelivery" && typeof data.info?.playerState === "number") onState(data.info.playerState);
      if (data.event === "onError") finish();
    };
    window.addEventListener("message", onMessage);
    // The player only answers once it has loaded, so keep saying hello until then.
    const hello = setInterval(() => send({ event: "listening" }), 300);
    timers.push(setTimeout(() => { if (!started) finish(); }, GIVE_UP));
    return () => { window.removeEventListener("message", onMessage); clearInterval(hello); timers.forEach(clearTimeout); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- one mount per clip

  const query = new URLSearchParams({
    autoplay: 1, start: clip.start, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, enablejsapi: 1, origin: window.location.origin,
  });
  return (
    <div className={`scClip ${small ? "small" : "big"} ${phase}`}>
      <iframe ref={frame} title="Video" src={`${HOST}/embed/${clip.id}?${query}`} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  );
}
