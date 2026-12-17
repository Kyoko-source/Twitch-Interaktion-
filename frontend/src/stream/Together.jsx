// What brings the chat together: questions and polls when it is quiet (backend/app/twitch_bot_quiet.py)
// and a cake for birthdays (twitch_bot_birthday.py). All texts go in as plain text.
import React, { useEffect, useRef } from "react";

export function Talk({ talk, size }) {
  const { text, options, counts, left } = talk, all = counts.reduce((a, b) => a + b, 0), over = left <= 0, most = Math.max(...counts, 0);
  return (
    <div className="scTalk" style={{ zoom: size }}>
      <b>{options.length ? "📊" : "💬"} {text}</b>
      {options.map((option, i) => (
        <div key={option + i} className={`scVote${over && all ? (counts[i] === most ? " won" : " lost") : ""}`}>
          <i style={{ width: `${all ? (counts[i] / all) * 100 : 0}%` }} /><u>{i + 1}</u><b>{option}</b><span>{counts[i]}</span>
        </div>
      ))}
      <span>{!options.length ? "Schreibt es in den Chat!" : over ? "Die Abstimmung ist vorbei." : <>Schreib 1 oder 2 in den Chat · noch <em>{left}</em></>}</span>
    </div>
  );
}

const CANDLES = [[92, "#ff7ab8"], [121, "#8ee3ff"], [150, "#ffe25f"], [179, "#9df08a"], [208, "#c9a2ff"]];
const drips = (y, left, right, color) => {   // icing that runs down the edge
  let path = `M${left} ${y}`;
  const wide = (right - left) / 8;
  for (let i = 0; i < 8; i += 1) path += `v${[16, 26, 13, 22, 17, 28, 14, 20][i]}a${wide / 2} ${wide / 2} 0 0 0 ${wide} 0v-${[16, 26, 13, 22, 17, 28, 14, 20][i]}`;
  return <path d={`${path}z`} fill={color} />;
};

export function Cake({ name, onStart }) {
  const start = useRef(onStart);
  useEffect(() => { start.current(); }, []);
  return (
    <div className="scCake">
      <svg viewBox="0 0 300 250" aria-hidden="true">
        <ellipse cx="150" cy="232" rx="142" ry="14" fill="#e9e4f5" /><ellipse cx="150" cy="228" rx="142" ry="13" fill="#fff" />
        <rect x="35" y="150" width="230" height="76" rx="10" fill="#d98a4e" /><rect x="35" y="184" width="230" height="9" fill="#fff1d6" /><rect x="35" y="193" width="230" height="4" fill="#e0446f" />
        {drips(146, 35, 265, "#ff9ec7")}<rect x="35" y="140" width="230" height="16" rx="8" fill="#ffb3d3" />
        <rect x="70" y="92" width="160" height="52" rx="8" fill="#e39a5d" /><rect x="70" y="122" width="160" height="7" fill="#fff1d6" />
        {drips(86, 70, 230, "#fff")}<rect x="70" y="80" width="160" height="14" rx="7" fill="#fff" />
        {[48, 82, 116, 150, 184, 218, 252].map((x) => <g key={x}><circle cx={x} cy="141" r="8" fill="#e0334f" /><circle cx={x - 2.5} cy="138" r="2.2" fill="#ffc2cc" /></g>)}
        {[[60, 206, "#8ee3ff"], [92, 214, "#ffe25f"], [128, 205, "#9df08a"], [166, 213, "#ffe25f"], [201, 205, "#8ee3ff"], [238, 212, "#9df08a"]].map(([x, y, c]) => <rect key={x} x={x} y={y} width="10" height="4" rx="2" fill={c} transform={`rotate(${x % 60 - 30} ${x} ${y})`} />)}
        {CANDLES.map(([x, color], i) => (
          <g key={x}>
            <rect x={x - 5} y="42" width="10" height="40" rx="2" fill={color} /><path d={`M${x - 5} 54l10-6v6l-10 6zM${x - 5} 70l10-6v6l-10 6z`} fill="#fff" opacity="0.75" /><path d={`M${x} 42v-6`} stroke="#3a2a20" strokeWidth="2" />
            <circle cx={x} cy="26" r="17" fill="#ffd84a" opacity="0.22" />
            <g className="flame" style={{ animationDelay: `${i * -0.23}s` }}><path d={`M${x} 8c8 11 9 17 9 20a9 9 0 0 1-18 0c0-3 1-9 9-20z`} fill="#ff9a2e" /><path d={`M${x} 18c4 6 5 9 5 11a5 5 0 0 1-10 0c0-2 1-5 5-11z`} fill="#fff3b0" /></g>
          </g>
        ))}
      </svg>
      <p>🎉 Alles Gute zum Geburtstag! 🎉<b>{name}</b></p>
    </div>
  );
}
