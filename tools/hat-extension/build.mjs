// Packs the panel for the Twitch developer console: node tools/hat-extension/build.mjs  ->  game-releases/twitch-bot/hut-laden.zip
// A zip without compression is enough for a few small files and needs no extra tool.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { crc32 } from "node:zlib";

const here = new URL(".", import.meta.url), out = new URL("../../game-releases/twitch-bot/", here);
const local = [], central = [];
let offset = 0;
for (const name of ["panel.html", "config.html", "panel.css", "panel.js"]) {
  const data = readFileSync(new URL(name, here)), file = Buffer.from(name), fields = Buffer.alloc(26);
  fields.writeUInt16LE(20, 0); fields.writeUInt16LE(0x5c21, 8);   // version needed; a fixed date (2026-01-01), so the same files give the same zip
  fields.writeUInt32LE(crc32(data), 10); fields.writeUInt32LE(data.length, 14); fields.writeUInt32LE(data.length, 18); fields.writeUInt16LE(file.length, 22);
  const entry = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), fields, file, data]), tail = Buffer.alloc(14);
  tail.writeUInt32LE(offset, 10);
  central.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), fields, tail, file]));
  local.push(entry); offset += entry.length;
}
const list = Buffer.concat(central), end = Buffer.alloc(18);
end.writeUInt16LE(central.length, 4); end.writeUInt16LE(central.length, 6); end.writeUInt32LE(list.length, 8); end.writeUInt32LE(offset, 12);
mkdirSync(out, { recursive: true });
writeFileSync(new URL("hut-laden.zip", out), Buffer.concat([...local, list, Buffer.from("PK\x05\x06", "latin1"), end]));
console.log("game-releases/twitch-bot/hut-laden.zip");
