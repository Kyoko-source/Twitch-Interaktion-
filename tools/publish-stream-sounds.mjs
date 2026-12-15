// Soundboard for Admin Stream Control. The sounds are not in Git (public repo); they live on the
// server next to the ad videos.
//
//   node tools/publish-stream-sounds.mjs "C:/Users/…/Desktop/sounds twitch"            only build
//   node tools/publish-stream-sounds.mjs "C:/Users/…/Desktop/sounds twitch" --upload   build + live
//
// Every file becomes one button. All are brought to the same loudness. An optional namen.json in
// the folder sets button names: { "tuturu_1.mp3": ["🎀", "Tuturu"] }.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TARGET = -16;   // LUFS
const source = process.argv[2];
if (!source || !fs.existsSync(source)) throw new Error("Ordner mit Sounds angeben.");
const out = fileURLToPath(new URL("../frontend/public/stream-media/sounds", import.meta.url));

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.error || r.status !== 0) throw new Error(`${cmd}: ${r.error?.message || r.stderr.slice(-600)}`);
  return r;
}

const namesFile = path.join(source, "namen.json");
const names = fs.existsSync(namesFile) ? JSON.parse(fs.readFileSync(namesFile, "utf8")) : {};
const pretty = (base) => base.replace(/_[A-Za-z0-9]{7}$/, "").replace(/[-_]+/g, " ").trim().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const seen = new Set(), ids = new Set(), list = [];
for (const file of fs.readdirSync(source).filter((f) => /\.(mp3|wav|ogg|m4a|flac)$/i.test(f)).sort((a, b) => a.length - b.length)) {
  const full = path.join(source, file);
  const hash = createHash("sha256").update(fs.readFileSync(full)).digest("hex");
  if (seen.has(hash)) { console.log(`doppelt, ausgelassen: ${file}`); continue; }
  seen.add(hash);
  const base = file.replace(/\.[^.]+$/, "");
  const [emoji, label] = names[file] || ["🔊", pretty(base)];
  const slug = label.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "sound";
  let id = slug;
  for (let n = 2; ids.has(id); n += 1) id = `${slug}-${n}`;
  ids.add(id);
  const target = path.join(out, `${id}.mp3`);
  const trim = "silenceremove=start_periods=1:start_threshold=-50dB";
  const measured = run("ffmpeg", ["-hide_banner", "-nostats", "-i", full, "-vn", "-af", `${trim},ebur128`, "-f", "null", "-"]).stderr;
  const loud = Number([...measured.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)[1]);
  const gain = Math.max(-30, Math.min(20, TARGET - loud));
  run("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-i", full, "-vn", "-map_metadata", "-1", "-af", `${trim},volume=${gain.toFixed(1)}dB,alimiter=limit=0.84:level=false`, "-ar", "44100", "-b:a", "160k", target]);
  const seconds = Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", target]).stdout);
  list.push({ id, label, emoji, dur: Math.round(seconds * 10) / 10 });
  console.log(`${emoji} ${label} (${seconds.toFixed(1)} s, ${gain > 0 ? "+" : ""}${gain.toFixed(1)} dB)`);
}
list.sort((a, b) => a.label.localeCompare(b.label, "de"));
fs.writeFileSync(path.join(out, "sounds.json"), JSON.stringify(list, null, 1));
console.log(`${list.length} Sounds fertig.`);

if (process.argv.includes("--upload")) {
  const key = path.join(os.homedir(), ".ssh", "hetzner_twitch_interaktion");
  const host = "root@62.238.49.219", dir = "/opt/twitch-interaktion/frontend/public/stream-media";
  run("ssh", ["-i", key, host, `rm -rf ${dir}/sounds.new && mkdir -p ${dir}/sounds.new`]);
  run("scp", ["-i", key, ...fs.readdirSync(out).map((f) => path.join(out, f)), `${host}:${dir}/sounds.new/`]);
  run("ssh", ["-i", key, host, `cd ${dir} && chmod -R a+rX sounds.new && rm -rf sounds.old && { [ ! -d sounds ] || mv sounds sounds.old; } && mv sounds.new sounds && rm -rf sounds.old`]);
  console.log("Hochgeladen.");
}
