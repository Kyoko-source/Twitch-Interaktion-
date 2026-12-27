// Chaos on stream: draws one show of chaos-scene.js and plays its sounds. zero: when it began, on the clock of performance.now().
import React, { useEffect, useRef } from "react";
import { H, SCENES, W } from "./chaos-scene.js";

export function ChaosShow({ show, zero, audio }) {
  const canvas = useRef(null), running = useRef(null);
  useEffect(() => { running.current?.update?.(show); }, [show]);   // a game goes on with every poll
  useEffect(() => {
    const el = canvas.current, ctx = el.getContext("2d"), Scene = SCENES[show.kind];
    if (!Scene) return undefined;
    el.width = W; el.height = H;
    const scene = new Scene(show), cues = [...(scene.cues || Scene.cues || [])];
    let frame = 0;
    audio.ensure();
    running.current = scene;
    const stop = scene.begin?.(audio, Math.max(0, (performance.now() - zero) / 1000), show.id, zero);   // its own music and its own line to the server
    const play = (name) => { if (name === "glitch") { const stop = audio.start("glitch", 1); setTimeout(() => stop?.(), 550); } else audio.fx(name); };
    const draw = () => {
      const t = (performance.now() - zero) / 1000;
      while (cues.length && cues[0][0] <= t) { const [at, name] = cues.shift(); if (t - at < 0.6) play(name); }   // a reloaded overlay does not play all of them at once
      ctx.clearRect(0, 0, W, H);
      if (t >= 0 && t < scene.length) scene.draw(ctx, t);
      if (t < scene.length) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); stop?.(); running.current = null; };
  }, [show.id]);   // eslint-disable-line react-hooks/exhaustive-deps -- one run per show
  return <canvas ref={canvas} className="scRaid scChaos" data-kind={show.kind} aria-hidden="true" />;
}
