import { put, get, list } from "@vercel/blob";
import { hash } from "./engine.mjs";
const auth = (peer = false) => {
  const token = peer
    ? process.env.REPLICA_READ_WRITE_TOKEN
    : process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw Error("Storage configuration missing");
  return { token, access: "private" };
};
export async function read(path, peer = false) {
  const r = await get(path, { ...auth(peer), useCache: false });
  if (!r) return null;
  if (r.statusCode !== 200) throw Error("Storage read error");
  return Buffer.from(await new Response(r.stream).arrayBuffer());
}
export const write = (path, data, peer = false, replace = false) =>
  put(path, data, {
    ...auth(peer),
    allowOverwrite: replace,
    addRandomSuffix: false,
    contentType: "application/octet-stream",
  });
export async function json(path) {
  const data = await read(path);
  return data ? JSON.parse(data) : null;
}
export async function copies(d, bytes) {
  const path = "blobs/" + d;
  const pair = await Promise.all(
    [false, true].map(async (p) => {
      try {
        const stored = await read(path, p);
        return stored && hash(stored) === d ? stored : null;
      } catch {
        return null;
      }
    }),
  );
  const source = pair[0] || pair[1] || bytes;
  if (!source || hash(source) !== d) throw Error("No verified copy");
  await Promise.all(
    pair.map(async (v, i) => {
      if (v) return;
      await write(path, source, !!i, true);
      const checked = await read(path, !!i);
      if (!checked || hash(checked) !== d)
        throw Error("Copy verification failed");
    }),
  );
  return { digest: d, primary: true, peer: true };
}
export async function download(d) {
  for (const peer of [false, true]) {
    try {
      const b = await read("blobs/" + d, peer);
      if (b && hash(b) === d) return b;
    } catch {}
  }
  throw Error("Storage unavailable");
}
const cache = new Map();
export async function registry() {
  let cursor,
    rows = [];
  do {
    const page = await list({
      prefix: "entries/",
      cursor,
      limit: 500,
      token: auth().token,
    });
    const paths = page.blobs.map((b) => b.pathname);
    for (let i = 0; i < paths.length; i += 16)
      await Promise.all(
        paths.slice(i, i + 16).map(async (p) => {
          const r = cache.get(p) || (await json(p));
          if (r) {
            cache.set(p, r);
            rows.push(r);
          }
        }),
      );
    cursor = page.cursor;
  } while (cursor);
  return rows.sort((a, b) => b.created - a.created);
}
export async function persist(r, base, out) {
  await Promise.all([
    copies(r.mid, base),
    ...(r.mid === r.digest ? [] : [copies(r.digest, out)]),
  ]);
  const path = "intermediate/" + r.base;
  await write(path, JSON.stringify({ digest: r.mid }), false, true);
  try {
    await write("entries/" + r.id, JSON.stringify(r));
  } catch (e) {
    const existing = await json("entries/" + r.id);
    if (existing) return existing;
    throw e;
  }
  return r;
}
