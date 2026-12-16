// The adverts lie on the streaming PC before they are needed, so a weak connection cannot make them stutter.
// They are downloaded once (Cache Storage, on disk) and again only when the file on the server has changed.
const SHELF = "stream-films";
let loading = null;

/** Fetches what is missing, one after the other. Stops when stopLoading() is called; simply call it again later. */
export async function loadFilms(files) {
  if (loading || !window.caches) return;
  const mine = loading = new AbortController(), { signal } = mine;
  try {
    const shelf = await caches.open(SHELF);
    for (const old of await shelf.keys()) if (!files.includes(new URL(old.url).pathname)) await shelf.delete(old);
    for (const file of files) {
      const have = await shelf.match(file), there = await fetch(file, { method: "HEAD", cache: "no-store", signal });
      if (!there.ok || (have && have.headers.get("etag") === there.headers.get("etag"))) continue;
      const answer = await fetch(file, { cache: "no-store", signal });
      if (answer.status === 200) await shelf.put(file, answer);   // only kept once it is complete
    }
  } catch { /* stopped, offline or disk full: the advert then plays over the internet */ }
  if (loading === mine) loading = null;
}

export function stopLoading() { loading?.abort(); loading = null; }

/** An address on this PC, or "" if the film is not here yet. */
export async function filmHere(file) {
  try {
    const found = await (await caches.open(SHELF)).match(file);
    return found ? URL.createObjectURL(await found.blob()) : "";
  } catch { return ""; }
}
