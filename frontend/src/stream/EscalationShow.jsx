// Escalation level on stream: the meter at the edge, and the show of a new stage (escalation-scene.js, backend/app/twitch_bot_escalation.py).
import React, { useEffect, useRef } from "react";
import { H, W } from "./chaos-base.js";
import { COLORS, EscalationScene, HELLO } from "./escalation-scene.js";

export function EscalationMeter({ meter, size }) {
  const { level, part, missing, side } = meter;
  return (
    <div className={`scMeter at-${side === "rechts" ? "rechts" : "links"}${level >= 7 ? " hot" : ""}`} style={{ zoom: size }}>
      <b key={level} style={{ background: COLORS[level] }}>{level}</b>
      <div>
        {Array.from({ length: 10 }, (_, i) => 10 - i).map((n) => (
          <i key={n}><u style={{ height: `${n <= level ? 100 : n === level + 1 ? part * 100 : 0}%`, background: COLORS[n] }} /></i>
        ))}
      </div>
      <span>{level < 10 ? <>noch <em key={missing}>{missing}</em></> : "🔥🔥🔥"}</span>
    </div>
  );
}

/** zero and cardZero: when the show and its last card began, on the clock of performance.now(). monster: Huhnzilla during stage 10, a ref. */
export function EscalationShow({ show, zero, cardZero, monster, audio }) {
  const canvas = useRef(null), card = useRef(null);
  card.current = cardZero;
  useEffect(() => {
    const el = canvas.current, ctx = el.getContext("2d"), scene = new EscalationScene(show), cues = scene.cues();
    el.width = W; el.height = H;
    let frame = 0, ended = false;
    audio.ensure(); audio.fx("zilla-ready");
    const draw = () => {
      const now = performance.now(), t = (now - zero) / 1000;
      while (cues.length && cues[0][0] <= t) { const [at, name, options] = cues.shift(); if (t - at < 0.6 && card.current === null) audio.fx(name, options); }
      if (card.current !== null && !ended) { ended = true; if (now - card.current < 1500) audio.fx("winmusic"); }
      scene.draw(ctx, t, card.current === null ? null : (now - card.current) / 1000, monster.current);
      if (show.level >= 10 || t < HELLO + 0.2) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [show.id]);   // eslint-disable-line react-hooks/exhaustive-deps -- one run per show
  return <canvas ref={canvas} className="scRaid scEscalation" data-level={show.level} aria-hidden="true" />;
}
