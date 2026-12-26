// Windows only, with Streamlabs closed: node tools/bot-program/giant.test.mjs
// Runs Giant.cs against a pretend Streamlabs that behaves like the real one (1.21): order, folders, upright twins, turning around the corner.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), dir = fs.mkdtempSync(path.join(os.tmpdir(), "giant-"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, what) { for (let i = 0; i < 120; i += 1) { if (check()) return; await wait(100); } assert.fail(what); }
fs.writeFileSync(path.join(dir, "Main.cs"), `using System; static class T { static void Main(string[] a) {
  Console.OutputEncoding = System.Text.Encoding.UTF8;
  Giant g = new Giant(a[1]); AdMute m = new AdMute(a[0], a[1], g); string line;
  while ((line = Console.ReadLine()) != null) Console.WriteLine(Streamlabs.Answer(line) ?? m.Answer(line) ?? g.Answer(line) ?? "null");
  m.Dispose(); g.Dispose(); } }`);
const net4 = `${process.env.WINDIR}\\Microsoft.NET\\Framework64\\v4.0.30319`, exe = path.join(dir, "t.exe");
execFileSync(`${net4}\\csc.exe`, ["/nologo", "/codepage:65001", `/out:${exe}`, "/r:System.dll", "/r:System.Core.dll", "/r:System.Web.Extensions.dll", ...["Streamlabs.cs", "AdMute.cs", "Giant.cs"].map((f) => path.join(here, f)), path.join(dir, "Main.cs")], { stdio: "inherit" });

const t = (x, y, sx, sy, rotation = 0, crop = {}) => ({ position: { x, y }, scale: { x: sx, y: sy }, rotation, crop: { top: 0, bottom: 0, left: 0, right: 0, ...crop } });
let sources, scenes, dual, frames;
function fresh() {
  sources = { cam: { name: "Facecam", type: "dshow_input", width: 1280, height: 720 }, card: { name: "Capture Card", type: "dshow_input", width: 1920, height: 1080 },
    game: { name: "Spiel", type: "game_capture", width: 1920, height: 1080 }, overlay: { name: "admin control", type: "browser_source", width: 1920, height: 1080, url: "https://my-aviary.de/stream/control" } };
  const item = (id, sourceId, transform, more) => ({ id, sourceId, sceneNodeType: "item", parentId: "", visible: true, display: "horizontal", transform, ...more });
  scenes = { live: [item("o", "overlay", t(0, 0, 1, 1)), item("k", "card", t(0, 0, 0.1, 0.1)), { id: "f", sceneNodeType: "folder", parentId: "" }, item("r", "game", t(0, 0, 1, 1), { parentId: "f" }),
    item("c", "cam", t(1500, 60, -0.35, 0.35, 10, { left: 119, right: 119 }), { parentId: "f" }), item("cv", "cam", t(0, 0, 0.5, 0.5), { parentId: "f", display: "vertical" }), item("g", "game", t(0, 0, 1, 1))], pause: [item("p", "game", t(0, 0, 1, 1))] };
  dual = false; frames = [];
}
let active = "live";
const find = (id) => Object.values(scenes).flat().find((n) => n.id === id);
const res = (scene, n) => (n.sceneNodeType === "folder" ? `SceneItemFolder["${scene}", "${n.id}"]` : `SceneItem["${scene}", "${n.id}", "${n.sourceId}"]`);
function placeAfter(scene, id, dest) {   // as in Streamlabs
  const nodes = scenes[scene], node = find(id), to = dest && nodes.find((n) => n.id === dest);
  node.parentId = to ? (to.sceneNodeType === "item" || to.id !== node.parentId ? to.parentId : to.id) : "";
  nodes.splice(nodes.indexOf(node), 1);
  let at = 0;
  if (to) at = nodes.indexOf(to) + 1 + (to.sceneNodeType === "folder" && node.parentId !== to.id ? nodes.filter((n) => n.parentId === to.id).length : 0);
  nodes.splice(at, 0, node);
}
const slobs = net.createServer((client) => {
  let text = "";
  client.on("error", () => {});
  client.on("data", (part) => {
    text += part;
    for (let end; (end = text.indexOf("\n")) >= 0; text = text.slice(end + 1)) {
      const { id, method, params: { resource, args } } = JSON.parse(text.slice(0, end));
      const kind = resource.split("[")[0], key = resource.includes("[") ? JSON.parse(resource.slice(kind.length)) : [];
      let result = null, error;
      const refuse = () => { error = { code: -32600, message: "no" }; };
      if (kind === "SourcesService") result = Object.entries(sources).map(([sourceId, s]) => ({ sourceId, name: s.name, type: s.type, width: s.width, height: s.height }));
      else if (kind === "AudioService") result = [];
      else if (kind === "Source") result = { url: sources[key[0]].url };
      else if (kind === "ScenesService" && method === "activeSceneId") result = active;
      else if (kind === "VideoSettingsService") result = { horizontal: { baseWidth: 1920, baseHeight: 1080 }, vertical: { baseWidth: 720, baseHeight: 1280 } };
      else if (kind === "DualOutputService") result = { dualOutputMode: dual };
      else if (kind === "Scene" && method === "getNodes") result = scenes[key[0]].map((n) => ({ ...n, _type: "HELPER", resourceId: res(key[0], n) }));
      else if (kind === "SceneItem" && find(key[1])) {
        const n = find(key[1]);
        if (method === "setTransform") { const [p] = args; n.transform = { ...n.transform, ...p, rotation: ((p.rotation % 360) + 360) % 360 }; frames.push([key[1], Date.now(), structuredClone(n.transform), scenes[key[0]][0].id]); }
        else if (method === "placeAfter") placeAfter(key[0], key[1], args[0]);
        else if (method === "setParent") { n.parentId = args[0]; placeAfter(key[0], key[1], args[0]); }
        else refuse();
      } else refuse();
      client.write(`${JSON.stringify({ jsonrpc: "2.0", id, ...(error ? { error } : { result }) })}\n`);
    }
  });
});
let giant = null, camera = null;
const reports = [];
const server = http.createServer((q, r) => { if (q.url.includes("cam=")) reports.push(decodeURIComponent(q.url.split("cam=")[1])); r.end(JSON.stringify({ ad: null, giant, camera })); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const data = path.join(dir, "Ördner"), saved = path.join(data, "riesig.json");
fs.mkdirSync(data);
let program, said = "";
const start = () => { program = spawn(exe, [`http://127.0.0.1:${server.address().port}/ad`, data]); program.stdout.on("data", (d) => { said += d; }); };
const ask = async (what) => { said = ""; program.stdin.write(`${JSON.stringify(what)}\n`); await until(() => said.includes("\n"), "answer"); return JSON.parse(said); };
const middle = ({ position: p, scale: s, rotation, crop }, src) => {
  const a = (rotation * Math.PI) / 180, w = (src.width - crop.left - crop.right) * s.x, h = (src.height - crop.top - crop.bottom) * s.y;
  return [p.x + (w * Math.cos(a) - h * Math.sin(a)) / 2, p.y + (w * Math.sin(a) + h * Math.cos(a)) / 2, Math.abs(w), Math.abs(h)];
};
const press = async (id) => { frames = []; giant = id; await until(() => frames.length > 3, `show ${id}`); };
const back = async (before) => { await until(() => !fs.existsSync(saved) && JSON.stringify(scenes) === before, "everything as before"); };
try {
  fresh(); start();
  assert.equal((await ask({ deck: "cam" })).cam, "closed");
  await new Promise((r) => slobs.listen("\\\\.\\pipe\\slobs", r));
  const now = await ask({ deck: "cam" });
  assert.deepEqual([now.cam, now.chosen, now.cams.map((c) => c.name)], ["ready", "", ["Facecam", "Capture Card"]]);
  let before = JSON.stringify(scenes);
  await press("eins"); await back(before);
  assert.deepEqual([...new Set(frames.map((f) => f[0]))], ["c"]);                       // found by its name, without the upright twin
  assert.ok(frames.slice(0, -1).every((f) => f[3] === "c"), "in front of everything");
  const begin = frames[0][1], show = frames.slice(0, -1).map(([, at, tr]) => [at - begin, tr]);
  const full = show.filter(([at]) => at > 700 && at < 4200);
  for (const [, tr] of full) {
    const [x, y, w, h] = middle(tr, sources.cam);
    assert.ok(Math.abs(x - 960) < 0.01 && Math.abs(y - 540) < 0.01, `middle ${x} ${y}`);
    assert.ok(w > 1919.9 && h > 1079.9 && tr.scale.x < 0, "covers the picture, still mirrored");
  }
  let turned = 0;
  for (let i = 1; i < full.length; i += 1) { const d = (full[i][1].rotation - full[i - 1][1].rotation + 540) % 360 - 180; assert.ok(d > -0.01, "one direction"); turned += d; }
  assert.ok(Math.abs(turned - 720) < 1, `turned ${turned}`);
  console.log(`${frames.length} Bilder in ${frames.at(-1)[1] - begin} ms, ${Math.round(turned)} Grad`);
  await wait(1500); assert.equal(frames.at(-1)[1] < Date.now() - 1200, true, "one press, one show");

  await ask({ deck: "cam", choose: "card" });                                             // chosen by hand
  await press("zwei"); assert.deepEqual([...new Set(frames.map((f) => f[0]))], ["k"]); await back(before);
  await ask({ deck: "cam", choose: "" });

  dual = true; await press("drei");                                                       // dual output, and the program crashes in the middle
  assert.deepEqual([...new Set(frames.map((f) => f[0]))].sort(), ["c", "cv"]);
  await wait(1200); program.kill(); await wait(300); giant = null;
  assert.notEqual(JSON.stringify(scenes), before); start(); await back(before);
  giant = null; frames = []; await wait(1300);
  await press("vier"); program.stdin.end(); await back(before);                           // the window is closed in the middle
  giant = null; await wait(500); start();

  // The server moves the camera: first it asks where it is, then it sends the way
  await until(() => program.exitCode === null, "started"); dual = true; frames = []; before = JSON.stringify(scenes);
  camera = { id: "abcd1234" }; await until(() => reports.length > 1, "says where the camera is");
  const home = middle(find("c").transform, sources.cam), said1 = reports[0].split(",");
  assert.equal(said1[0], "abcd1234");
  [home[0] / 1920, home[1] / 1080, home[2] / 1920, home[3] / 1080].forEach((v, i) => assert.ok(Math.abs(v - said1[i + 1]) < 0.0001, `report ${reports[0]}`));
  assert.equal(frames.length, 0);
  const line = Array.from({ length: 41 }, (_, i) => [0.2 + i * 0.015, 0.5, i, 1 - i * 0.01]);   // two seconds from left to right
  const starts = Date.now() + 1500; camera = { id: "abcd1234", in: 1.5, rate: 20, way: line };
  const inOne = setInterval(() => { if (camera?.way) camera.in = (starts - Date.now()) / 1000; }, 50);
  await until(() => frames.length > 10, "follows");
  assert.equal(scenes.live[1].id, "c", "behind the overlay, in front of the rest");
  await back(before); clearInterval(inOne);
  assert.deepEqual([...new Set(frames.map((f) => f[0]))], ["c"], "only the camera of the normal picture");
  let off = 0;
  for (const [, at, tr] of frames.slice(0, -1)) {
    const n = (at - starts) / 50, [x, y, w] = middle(tr, sources.cam);
    assert.ok(Math.abs(y - 540) < 0.01); off = Math.max(off, Math.abs(x - (0.2 + n * 0.015) * 1920)); assert.ok(Math.abs(w / home[2] - (1 - (x / 1920 - 0.2) / 0.015 * 0.01)) < 0.001, "its size");
  }
  assert.ok(off < 1920 * 0.015 * 3, `never more than 0.15 s late: ${off}`);
  assert.ok(frames.length > 60, `${frames.length} pictures in 2 s`); console.log(`Weg: ${frames.length} Bilder, höchstens ${Math.round(off)} px daneben`);
  camera = { id: "abcd9999", in: 0, rate: 20, way: Array.from({ length: 200 }, () => [0.5, 0.5, 0, 1]) }; frames = [];
  await until(() => frames.length > 10, "the next one"); camera = null; await back(before);   // !stopp

  active = "pause"; assert.equal((await ask({ deck: "cam" })).cam, "hidden"); active = "live";
  delete sources.overlay; frames = []; assert.equal((await ask({ deck: "cam" })).cam, "overlay");
  giant = "fuenf"; await wait(2500); assert.equal(frames.length, 0);                      // a moderator's PC
  console.log("ok");
} catch (error) { console.error(error); process.exitCode = 1; } finally { program.kill(); server.close(); slobs.close(); await wait(300); fs.rmSync(dir, { recursive: true, force: true }); process.exit(process.exitCode); }
