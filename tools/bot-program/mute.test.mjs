// Windows only, with Streamlabs closed: node tools/bot-program/mute.test.mjs
// Runs AdMute.cs against a pretend Streamlabs (named pipe) and a pretend server.
// Also the volumes for the faders on the Streamdeck (Streamlabs.cs).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), dir = fs.mkdtempSync(path.join(os.tmpdir(), "mute-"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, what) { for (let i = 0; i < 80; i += 1) { if (check()) return; await wait(100); } assert.fail(what); }

fs.writeFileSync(path.join(dir, "Main.cs"), `using System; static class T { static void Main(string[] a) {
  Console.OutputEncoding = System.Text.Encoding.UTF8;
  AdMute m = new AdMute(a[0], a[1], new Giant(a[1])); string line;
  while ((line = Console.ReadLine()) != null) Console.WriteLine(Streamlabs.Answer(line) ?? m.Answer(line) ?? "null");
  m.Dispose(); } }`);
const net4 = `${process.env.WINDIR}\\Microsoft.NET\\Framework64\\v4.0.30319`, exe = path.join(dir, "t.exe");
execFileSync(`${net4}\\csc.exe`, ["/nologo", "/codepage:65001", `/out:${exe}`, "/r:System.dll", "/r:System.Core.dll", "/r:System.Web.Extensions.dll", path.join(here, "Streamlabs.cs"), path.join(here, "AdMute.cs"), path.join(here, "Giant.cs"), path.join(dir, "Main.cs")], { stdio: "inherit" });

let sources;
const fresh = (reroute = true) => { sources = {
  mic: { type: "wasapi_input_capture" }, desktop: { type: "wasapi_output_capture" }, off: { type: "wasapi_output_capture", muted: true }, spotify: { type: "wasapi_process_output_capture" },
  game: { type: "game_capture" }, alerts: { type: "browser_source", settings: { url: "https://streamlabs.com/alert-box" } },
  derby: { type: "browser_source", settings: { url: "https://my-aviary.de/stream/derby", reroute_audio: true } },
  overlay: { type: "browser_source", settings: { url: "https://62.238.49.219/stream/control", reroute_audio: reroute } },
  text: { type: "text_gdiplus", silent: true } }; };
const muted = () => Object.keys(sources).filter((id) => sources[id].muted).join(" ");
const asked = new Set();
const slobs = net.createServer((client) => {
  let text = "";
  client.on("error", () => {});
  client.on("data", (part) => {
    text += part;
    for (let end; (end = text.indexOf("\n")) >= 0; text = text.slice(end + 1)) {
      const { id, method, params: { resource, args } } = JSON.parse(text.slice(0, end));
      asked.add(`${resource.split("[")[0]}.${method}`);
      const one = sources[/\["(.*)"\]/.exec(resource)?.[1]], all = (kind, keep) => Object.entries(sources).filter(keep).map(([name, s]) => ({ _type: "HELPER", resourceId: `${kind}["${name}"]`, sourceId: name, name: `Quelle ä ${name}`, ...(kind === "Source" ? { type: s.type } : {}), muted: Boolean(s.muted), ...(kind === "AudioSource" && { fader: { db: -3.5, deflection: s.level ?? 1, mul: 0.5 } }) }));
      let result = null, error;
      if (resource === "SourcesService") result = all("Source", () => true);
      else if (resource === "AudioService") result = all("AudioSource", ([, s]) => !s.silent);
      else if (!one) error = { code: -32600, message: "resource not found" };
      else if (method === "getSettings") result = one.settings;
      else if (method === "setDeflection") one.level = args[0];
      else if (method === "setMuted") one.muted = args[0];
      client.write(`${JSON.stringify({ jsonrpc: "2.0", id, ...(error ? { error } : { result }) })}\n`);
    }
  });
});
let ad = null, broken = false;
const server = http.createServer((_, res) => { if (broken) return res.destroy(); res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ ad })); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const open = () => new Promise((r) => slobs.listen("\\\\.\\pipe\\slobs", r));

const data = path.join(dir, "Ördner"), saved = path.join(data, "stumm.json");
let program, said = "";
const start = () => { program = spawn(exe, [`http://127.0.0.1:${server.address().port}/ad`, data]); program.stdout.on("data", (d) => { said += d; }); };
const check = async () => { said = ""; program.stdin.write('{"deck":"mute"}\n'); await until(() => said.includes("\n"), "answer"); return JSON.parse(said).mute; };
const ask = async (what) => { said = ""; program.stdin.write(`${JSON.stringify(what)}\n`); await until(() => said.includes("\n"), "answer"); return JSON.parse(said); };
const ALL = "mic desktop off spotify game alerts derby";
try {
  fresh(); start();
  assert.equal(await check(), "closed");
  assert.equal(await ask({ deck: "sounds" }), null);
  assert.deepEqual(await ask({ deck: "level", id: "mic", level: 5 }), { deck: true, leveled: true });
  await open();
  assert.equal(await check(), "ready");
  const list = (await ask({ deck: "sounds" })).sounds;
  assert.deepEqual([list.length, list[0], list[2].muted], [8, { id: "mic", name: "Quelle ä mic", level: 100, muted: false }, true]);
  assert.deepEqual(await ask({ deck: "level", id: "spotify", level: 37 }), { deck: true, leveled: true });
  assert.equal(sources.spotify.level, 0.37);
  assert.deepEqual(await ask({ deck: "level", id: "weg", level: 900 }), { deck: true, leveled: true });
  assert.deepEqual((await ask({ deck: "silence", id: "spotify", on: true })).sounds[3], { id: "spotify", name: "Quelle ä spotify", level: 37, muted: true });
  await ask({ deck: "silence", id: "spotify", on: false });
  await wait(1500);
  assert.equal(muted(), "off");                      // nothing without an advert
  ad = { id: 5, label: "x", left: 60 };
  const t = Date.now();
  await until(() => muted() === ALL, "everything except the overlay");
  console.log(`stumm nach ${Date.now() - t} ms`);
  sources.mic.muted = false;                         // the streamer wants to speak: leave it alone
  delete sources.game;                               // a source disappears meanwhile
  await wait(2500);
  assert.equal(muted(), "desktop off spotify alerts derby");
  ad = null;
  await until(() => muted() === "off", "sound is back, but not what was muted before");
  await until(() => !fs.existsSync(saved), "nothing left to restore");

  ad = { id: 6, label: "x", left: 60 };              // crash during an advert
  await until(() => muted() === "mic desktop off spotify alerts derby", "second advert");
  program.kill(); await wait(500); ad = null; start();
  await until(() => muted() === "off", "sound is back after the restart");

  ad = { id: 7, label: "x", left: 5 };               // the connection breaks: only until the advert must be over
  await until(() => muted() !== "off", "third advert");
  broken = true; await wait(2500); assert.notEqual(muted(), "off");
  await until(() => muted() === "off", "sound is back without a connection");
  broken = false; ad = { id: 8, label: "x", left: 60 };
  await until(() => muted() !== "off", "fourth advert");
  program.stdin.end();                               // the window is closed
  await until(() => muted() === "off", "sound is back when the program closes");

  ad = null; start(); fresh(false);
  assert.equal(await check(), "desktop");
  ad = { id: 9, label: "x", left: 60 };              // the overlay plays over the speakers: keep the desktop sound
  await until(() => muted() === "mic off spotify game alerts derby", "all but the desktop");
  ad = null; await until(() => muted() === "off", "back");
  delete sources.overlay; assert.equal(await check(), "overlay");
  ad = { id: 10, label: "x", left: 60 }; await wait(2500); assert.equal(muted(), "off");   // the advert is not here
  // Scenes: a real program that is open on this PC finds our pipe as well
  assert.deepEqual([...asked].filter((x) => !x.startsWith("Scenes")).sort(), ["AudioService.getSources", "AudioSource.setDeflection", "AudioSource.setMuted", "Source.getSettings", "SourcesService.getSources"]);
  console.log("ok");
} catch (error) { console.error(error); process.exitCode = 1; } finally { program.kill(); server.close(); slobs.close(); await wait(300); fs.rmSync(dir, { recursive: true, force: true }); process.exit(process.exitCode); }
