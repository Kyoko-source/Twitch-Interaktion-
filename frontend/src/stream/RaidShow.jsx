// The raid show on stream: 40 seconds that belong to the raider (backend/app/twitch_bot_raid.py). The picture is drawn
// by raid-scene.js, the music is tools/stream-sounds/raid.py. raid.at is the server time it began, so a reloaded overlay joins
// in at the right moment; music only plays if it is still near the beginning, otherwise it would never fit the picture.
import React, { useEffect, useRef } from "react";
import { H, RAID_LENGTH, RaidScene, W } from "./raid-scene.js";

export function RaidShow({ raid, serverNow, audio, muted }) {
  const canvas = useRef(null);
  useEffect(() => {
    const el = canvas.current, ctx = el.getContext("2d");
    el.width = W; el.height = H;
    const scene = new RaidScene(raid), at = Math.max(0, serverNow() - raid.at);
    const stop = !muted && at < 4 ? audio.raidMusic({ at, volume: raid.volume }) : () => {};
    const zero = performance.now() - at * 1000;
    let frame = 0;
    const draw = () => {
      const t = (performance.now() - zero) / 1000;
      if (t >= RAID_LENGTH) { ctx.clearRect(0, 0, W, H); return; }
      scene.draw(ctx, t);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); stop(); };
  }, [raid.id]);   // eslint-disable-line react-hooks/exhaustive-deps -- one show per raid
  return <canvas ref={canvas} className="scRaid" aria-hidden="true" />;
}
