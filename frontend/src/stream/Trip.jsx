// Two things that began on Discord: the story a chicken brought home from its trip (backend/app/twitch_bot_trips.py)
// and what the vote "Was spielen wir heute?" has decided (twitch_bot_vote.py). All names go in as plain text.
import React, { useEffect, useRef } from "react";
import { bird, SCENERY } from "./scenes.mjs";

const inner = (svg) => ({ dangerouslySetInnerHTML: { __html: svg } });   // only our own drawings

export function Trip({ trip, onStart, onFind }) {
  const { name, place, where, prop, text, hat } = trip, act = useRef();
  act.current = { onStart, onFind };
  useEffect(() => {
    act.current.onStart();
    const later = setTimeout(() => act.current.onFind(), 4300);
    return () => clearTimeout(later);
  }, []);
  return (
    <div className="scTrip">
      <div className="scTripView">
        <svg viewBox="0 0 400 220" aria-hidden="true" {...inner(SCENERY[place] || SCENERY.wiese)} />
        <svg className="scTripBird" viewBox="-60 -115 120 125" aria-hidden="true" {...inner(bird(hat, true))} />
        <i>{prop}</i><b>🎒 Neues von der Reise</b>
      </div>
      <p><b>Das Huhn von {name} war {where}!</b>{text}</p>
    </div>
  );
}

export function GameVote({ vote, onStart }) {
  const start = useRef(onStart), { games, won } = vote, most = Math.max(...games.map((g) => g.n), 1);
  useEffect(() => { start.current(); }, []);
  return (
    <div className="scGames">
      <span>Ihr habt auf Discord gewählt:</span>
      <h2>🎮 {won.join(" und ")}</h2>
      {games.map((g) => <div key={g.name} className={won.includes(g.name) ? "won" : ""}><i style={{ width: `${(g.n / most) * 100}%` }} /><b>{g.name}</b><u>{g.n}</u></div>)}
    </div>
  );
}
