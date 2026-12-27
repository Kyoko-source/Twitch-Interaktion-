// Escalation level on stream: the meter at the edge, and the show of a new stage (escalation-scene.js, backend/app/twitch_bot_escalation.py).
import React, { useEffect, useRef } from "react";
import { H, W } from "./chaos-base.js";
import { COLORS, EscalationScene } from "./escalation-scene.js";

const ICONS = { bits: "💎", sub: "⭐", gift: "🎁", euro: "💶" };

export function EscalationMeter({ meter, gift, size }) {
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
      {gift && <p key={gift.id}><strong>{gift.name}</strong> +{gift.what} {ICONS[gift.kind]}</p>}
    </div>
  );
}

/** zero: when the show began, on the clock of performance.now(). */
export function EscalationShow({ show, zero, audio, muted }) {
  const canvas = useRef(null);
  useEffect(() => {
    const el = canvas.current, ctx = el.getContext("2d"), scene = new EscalationScene(show), now = () => (performance.now() - zero) / 1000;
    el.width = W; el.height = H;
    const stop = muted ? () => {} : audio.showMusic(`escalation-${scene.level}`, { at: Math.max(0, now()), volume: show.volume ?? 80 });
    let frame = 0, count = 0, since = performance.now();
    const draw = () => {
      const t = now(), passed = performance.now() - since; scene.draw(ctx, t); count += 1;
      if (passed > 1500) { if (count / passed * 1000 < 27) scene.few = Math.max(0.35, scene.few * 0.7); count = 0; since = performance.now(); }
      if (t < scene.length) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); stop(); };
  }, [show.id]);   // eslint-disable-line react-hooks/exhaustive-deps -- one run per show
  return <canvas ref={canvas} className="scRaid scEscalation" data-level={show.level} aria-hidden="true" />;
}
