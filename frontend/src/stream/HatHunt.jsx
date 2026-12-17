// A secret hat flies through the stream (backend/app/twitch_bot_hats.py). Until somebody has won it,
// it is only a black shape. If several people want it, they race to type the sentence shown here.
import React, { useEffect, useRef } from "react";

const picture = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export function HatHunt({ hunt, sound }) {
  const { phase, svg, left, claims, sentence, who, hat } = hunt, play = useRef(sound), first = useRef(true);
  play.current = sound;
  useEffect(() => {
    const loaded = first.current;
    first.current = false;
    if (loaded && phase !== "fly") return;   // the browser source was reloaded in the middle of it
    const name = { fly: "pop", ready: "honk", type: "pop", won: "cluck" }[phase];
    if (name) play.current(name);
  }, [phase]);
  const image = <img src={picture(svg)} alt="" />;
  if (phase === "fly") return (
    <div className="scHunt">
      <div className="scHatPath"><div className="scHatBob"><i />{image}<b>?</b></div></div>
      <p className={claims > 1 ? "race" : ""}>{claims > 1 ? <>Mehrere wollen den Hut! Noch <em>{left}</em></> : <>Ein geheimer Hut! Schreib <strong>!claim</strong> <em>{left}</em></>}</p>
    </div>
  );
  if (phase === "gone") return <div className="scHunt"><div className="scHatPath away"><div className="scHatBob">{image}</div></div></div>;
  if (phase === "won") return (
    <div className="scHunt"><div className="scHatCard won">
      <div className="scHatPrize"><i />{image}</div><span>{who} bekommt</span><h2>{hat}</h2>
    </div></div>
  );
  return (
    <div className="scHunt"><div className={`scHatCard ${phase}`} key={phase}>
      {phase === "ready"
        ? <p>Der nachfolgende Satz muss <strong>fehlerfrei</strong> in den Chat geschrieben werden. Wer es zuerst schafft, bekommt den Hut!</p>
        : <><span>Schreib genau das in den Chat:</span><h2>{sentence}</h2><em>{left}</em></>}
    </div></div>
  );
}
