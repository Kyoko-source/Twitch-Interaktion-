// Clip cinema, timer and credits of the chat bot (backend/app/twitch_bot_cinema.py, _clock.py, _credits.py).
// All texts go in as plain text.
import React, { useEffect, useRef, useState } from "react";

/** 75 -> "1:15", 3675 -> "1:01:15" */
export function clockText(seconds) {
  const s = Math.max(0, Math.floor(seconds)), two = (n) => String(n).padStart(2, "0");
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** What a timer shows. now: the server's time, because the clocks of two computers are never the same. */
export function clockValue(clock, now) {
  if (clock.zero === null) return clock.value;
  return clock.mode === "down" ? Math.max(0, clock.zero - now) : now - clock.zero;
}

function useTicking(on = true) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const timer = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, [on]);
}

export function Clock({ clock, serverNow, size }) {
  useTicking(clock.zero !== null);
  const left = clockValue(clock, serverNow()), down = clock.mode === "down", done = down && left <= 0;
  // Rounded up while counting down, so that 10 minutes start with 10:00 and 0:00 really is the end.
  return (
    <div className={`scClock${done ? " done" : down && left <= 10 ? " soon" : ""}${clock.zero === null ? " paused" : ""}`} style={{ zoom: size }}>
      {clock.label && <span>{clock.label}</span>}
      <b>{clock.zero === null && "⏸ "}{clockText(down ? Math.ceil(left) : left)}</b>
    </div>
  );
}

/** Twitch's own clip player on a screen of its own, everything else in the row below. Twitch only starts a clip if the
    player is completely visible: nothing may lie above it, not even something transparent, and it must not be faded in.
    quiet: something else has the stream for a moment. children: what else has to be seen during a break. */
export function Cinema({ cinema, serverNow, quiet, muted, children }) {
  useTicking(cinema.until > 0);
  const { clip, until } = cinema, left = until - serverNow();
  return (
    <>
      <div className="scCinema">
        <div className="scCinemaWait"><i>🍿</i><b>CLIP-KINO</b></div>
        <div className="scCinemaRow">
          <div className="scCinemaTitle">{clip && <div key={clip.key}><b>🎬 {clip.title}</b>{clip.by && <span>Clip von {clip.by}</span>}</div>}</div>
          <div className="scCinemaMore">{children}</div>
          <div className="scCinemaEnd">{until > 0 && (left > 0 ? <>Weiter geht es in <b>{clockText(Math.ceil(left))}</b></> : "Gleich geht es weiter")}</div>
        </div>
      </div>
      {clip && !quiet && (
        <iframe className="scCinemaScreen" key={clip.key} title="Clip" allow="autoplay; encrypted-media" style={{ animationDelay: `${clip.seconds + 0.8}s` }}
          src={`https://clips.twitch.tv/embed?${new URLSearchParams({ clip: clip.id, parent: window.location.hostname, autoplay: "true", muted: String(muted), preload: "auto" })}`} />
      )}
    </>
  );
}

const SPEED = { langsam: 0.07, normal: 0.11, schnell: 0.17 };   // screens per second
const STAY = 15000;   // ms the last words stay

export function Credits({ data, leaving, onDone }) {
  const roll = useRef(null), done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const el = roll.current, screen = window.innerHeight, way = el.offsetHeight;   // ends with the last words in the middle
    const ms = (way / screen / (SPEED[data.speed] || SPEED.normal)) * 1000;
    const show = (y) => { el.style.transform = `translateY(${y}px)`; };
    let frame = 0, start = 0;
    const step = (now) => {
      start = start || now;
      const k = Math.min(1, (now - start) / ms);
      show(screen - way * k);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    show(screen);
    frame = requestAnimationFrame(step);
    const timer = setTimeout(() => done.current(), ms + STAY);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [data]);
  return (
    <div className={`scCredits${leaving ? " leaving" : ""}`}>
      <div className="scRoll" ref={roll}>
        <header><h1>{data.channel}</h1>{data.title && <p>{data.title}</p>}<small>{[data.game, data.date].filter(Boolean).join(" · ")}</small></header>
        {data.sections.map((s) => (
          <section key={s.title}><h2>{s.title}</h2><ul className={s.names.length > 12 ? "many" : ""}>{s.names.map((name, i) => <li key={i}>{name}</li>)}</ul></section>
        ))}
        {data.numbers.length > 0 && <div className="scNumbers">{data.numbers.map((x) => <div key={x.label}><b>{x.n.toLocaleString("de-DE")}</b><span>{x.label}</span></div>)}</div>}
        <footer>{data.ending}</footer>
      </div>
    </div>
  );
}
