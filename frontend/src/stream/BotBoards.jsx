// What the chat bot keeps on stream: current song, the goal everybody fills together, the raffle.
// Data from /api/stream-control (backend/app/twitch_bot_show.py); all texts go in as plain text.
import React, { useEffect, useRef, useState } from "react";

const DRAW = 7000, SHOW = 14000, TOO_OLD = 15;   // ms, ms, seconds

import { PALETTES, TEMPO } from "./party-look.js";

/** Colours that flow over the whole picture. Slow on purpose: fast flashing can trigger seizures. */
export function PartyLight({ filter, seconds, parts, palette, tempo }) {
  const colors = Object.fromEntries((PALETTES[palette] || PALETTES.bunt).map((col, i) => [`--p${i}`, `rgb(${col})`]));
  return (
    <div className={`scParty ${filter}`} style={{ animationDuration: `${seconds}s`, ...colors }}>
      {filter !== "aus" && <i style={{ animationDuration: `${12 / (TEMPO[tempo] || 1)}s` }} />}
      {parts.includes("word") && <b>🪩 PARTY! 🪩</b>}
    </div>
  );
}

export function Song({ song, size }) {
  return (
    <div className="scSong" key={`${song.title}${song.artist}`} style={{ zoom: size }}>
      {song.cover ? <img src={song.cover} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} /> : <i>🎵</i>}
      <div>
        <b>{song.title}</b>
        <span>{song.artist}</span>
        {song.by && <em>💜 gewünscht von {song.by}</em>}
      </div>
    </div>
  );
}

/** The same emote from many people: grows with every message and ends with a bass drop. */
export function Combo({ combo, size, onEnd }) {
  const ended = useRef(combo.over), end = useRef(onEnd);
  const [broken, setBroken] = useState(false);
  end.current = onEnd;
  useEffect(() => {
    if (combo.over && !ended.current) { ended.current = true; end.current(); }
  }, [combo.over]);
  const { id, name } = combo.emote;
  return (
    <div className="scComboPlace"><div className={`scCombo${combo.over ? " over" : ""}`} style={{ zoom: size * Math.min(2, 0.9 + combo.n / 45) }}>
      <div className="scComboHit" key={combo.n}>
        {id && !broken ? <img src={`https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(id)}/default/dark/3.0`} alt="" onError={() => setBroken(true)} /> : <i className={id ? "word" : ""}>{name}</i>}
        <b>x{combo.n}</b>
      </div>
      <span>{combo.record && combo.over ? "NEUER REKORD!" : "KOMBO"}</span>
    </div></div>
  );
}

export function Goal({ goal, size }) {
  const rounds = useRef(goal.rounds);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (goal.rounds === rounds.current) return undefined;
    const reached = goal.rounds > rounds.current;
    rounds.current = goal.rounds;
    setDone(reached);
    return undefined;
  }, [goal.rounds]);
  useEffect(() => {
    if (!done) return undefined;
    const timer = setTimeout(() => setDone(false), 9000);
    return () => clearTimeout(timer);
  }, [done, goal.rounds]);
  return (
    <div className={`scGoal${done ? " done" : ""}`} style={{ zoom: size }}>
      <i style={{ width: `${done ? 100 : (goal.n / goal.target) * 100}%` }} />
      <b>{done ? "🎆 GESCHAFFT! 🎆" : `🎯 ${goal.label}`}</b>
      {!done && <span>{goal.n} / {goal.target}</span>}
    </div>
  );
}

export function RaffleCall({ raffle, size }) {
  return (
    <div className="scRaffle" style={{ zoom: size }}>
      <b>🎟️ Verlosung{raffle.prize && `: ${raffle.prize}`}</b>
      <span>Schreib <strong>!los</strong> in den Chat · <em key={raffle.count}>{raffle.count}</em> dabei</span>
    </div>
  );
}

/** The names that roll past; the last one is the winner. */
export function reel(names, winner, length = 36) {
  const others = names.filter((n) => n !== winner), pool = others.length ? others : [winner];
  return [...Array.from({ length: length - 1 }, (_, i) => pool[(i * 7 + (i % 3)) % pool.length]), winner];
}

export function RaffleDraw({ raffle, size, onWinner, onDone }) {
  const [list] = useState(() => reel(raffle.names, raffle.winner));
  const [won, setWon] = useState(false);
  const calls = useRef({});
  calls.current = { onWinner, onDone };
  useEffect(() => {
    const timers = [setTimeout(() => { setWon(true); calls.current.onWinner(); }, DRAW), setTimeout(() => calls.current.onDone(), DRAW + SHOW)];
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div className={`scDraw${won ? " won" : ""}`} style={{ zoom: size }}>
      <b>{won ? "🎉 Gewonnen hat 🎉" : "🎟️ Und es gewinnt …"}</b>
      <div className="scReel"><ol style={{ "--steps": list.length - 1 }}>{list.map((name, i) => <li key={i}>{name}</li>)}</ol></div>
      {raffle.prize && <span>{raffle.prize}</span>}
    </div>
  );
}

/** Shows each drawing once; not again when the browser source is reloaded later. */
export function useDrawing(raffle) {
  const seen = useRef("");
  const [drawing, setDrawing] = useState(null);
  useEffect(() => {
    if (!raffle?.winner || raffle.id === seen.current || raffle.age > TOO_OLD) return;
    seen.current = raffle.id;
    setDrawing(raffle);
  }, [raffle]);
  return [drawing, () => setDrawing(null)];
}
