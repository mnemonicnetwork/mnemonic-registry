import { terms } from "./public/economy.js";
import { report, balance, processBurn } from "./mining.mjs";
import fs from "node:fs";
import http from "node:http";
import { fork } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { fuse, compute, hash, idOf, spec } from "./engine.mjs";
import { matches, rpc, signed } from "./payments.mjs";
const assets = new Map(
  [
    "index.html",
    "observatory.html",
    "chain.html","chain.json","chain-worker.js","explorer.html","explorer.js","batch.js","recovery.js","recovery-ui.js","audit.js","audit-worker.js","block-history.json","qbft-report.json","qbft-genesis.json",
    "app.js",
    "evolution.js",
    "history.js","timeline.js","delta.js","delta-ui.js","forks.js","fork-worker.js",
    "evolution-worker.js",
    "fusion.js",
    "compiler.js",
    "compiler-worker.js",
    "plan.js",
    "lineage.js",
    "math.js",
    "recall.js",
    "recall-worker.js",
    "economy.js",
    "sol.js",
    "tree.js",
    "observatory.js",
    "style.css",
    "m.woff2",
    "n.woff2",
    "m-license.txt",
    "n-license.txt",
    "sol.js.LEGAL.txt",
    "memory.svg",
  ].map((name) => ["/" + name, name]),
);
assets.set("/", "index.html");
const local = !process.env.PEER_URL,
  peerURL =
    process.env.PEER_URL || `http://127.0.0.1:${process.env.PEER_PORT || 8942}`,
  key = process.env.PEER_KEY || randomUUID();
if (local) {
  const child = fork("./peer.mjs", {
    env: {
      PEER_KEY: key,
      PEER_PORT: process.env.PEER_PORT,
      PEER_DIR: process.env.PEER_DIR,
      PEER_TIMEOUT_MS: process.env.PEER_TIMEOUT_MS,
    },
  });
  process.on("exit", () => child.kill());
  await new Promise((resolve, reject) => {
    child.once("message", resolve);
    child.once("exit", () => reject(Error("Replica unavailable")));
  });
} else if (!process.env.PEER_KEY) throw Error("Missing peer credential");
fs.mkdirSync("data/blocks", { recursive: true });
const events = [];
const db = new DatabaseSync("data/registry.db");
db.exec(
  "CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY, record TEXT); CREATE TABLE IF NOT EXISTS blocks(id TEXT PRIMARY KEY,digest TEXT);CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, data TEXT, sig TEXT UNIQUE)",
);
const get = (id) =>
  JSON.parse(
    db.prepare("SELECT record FROM entries WHERE id=?").get(id)?.record ||
      "null",
  );
const all = () =>
  db
    .prepare("SELECT record FROM entries ORDER BY rowid DESC")
    .all()
    .map((r) => JSON.parse(r.record));
const block = (id) =>
  db.prepare("SELECT digest FROM blocks WHERE id=?").get(id)?.digest;
async function replica(digest, body) {
  try {
    const r = await fetch(peerURL + "/" + digest, {
      headers: { Authorization: "Bearer " + key },
      method: body ? "PUT" : "GET",
      body,
      signal: AbortSignal.timeout(3000),
      redirect: "error",
    });
    if (!r.ok) return null;
    if (body) return true;
    const b = Buffer.from(await r.arrayBuffer());
    return hash(b) === digest ? b : null;
  } catch {
    return null;
  }
}
db.exec("CREATE TABLE IF NOT EXISTS burns(seq INTEGER PRIMARY KEY,data TEXT)");
function mining() {
  return balance(
    report(
      all(),
      db
        .prepare(
          "SELECT sig,data FROM tickets WHERE sig IS NOT NULL ORDER BY rowid",
        )
        .all()
        .map((t) => ({ ...JSON.parse(t.data), sig: t.sig })),
    ),
    db
      .prepare("SELECT data FROM burns ORDER BY seq")
      .all()
      .map((r) => JSON.parse(r.data)),
  );
}
function primary(digest) {
  try {
    const b = fs.readFileSync("data/blocks/" + digest);
    return hash(b) === digest ? b : null;
  } catch {
    return null;
  }
}
async function read(digest) {
  const a = primary(digest);
  if (a) return a;
  const b = await replica(digest);
  if (!b) throw Error("No verified copy available");
  fs.writeFileSync("data/blocks/" + digest, b);
  return b;
}
function store(id, b) {
  const d = hash(b);
  fs.writeFileSync("data/blocks/" + d, b);
  db.prepare("INSERT OR REPLACE INTO blocks VALUES(?,?)").run(id, d);
  return d;
}
const locks = new Set();
async function execute(body) {
  const s = spec(body),
    id = idOf(s),
    start = performance.now(),
    old = get(id);
  if (old) {
    await read(old.digest);
    return {
      record: old,
      state: "Exact hit",
      elapsed: performance.now() - start,
    };
  }
  if (locks.has(id)) throw Error("Already running. Refresh registry shortly.");
  const { price = 0, owner = "", signature = "" } = body;
  if (!Number.isSafeInteger(price) || price < 0 || price > 1e9)
    throw Error("Invalid price");
  if (price) signed(owner, terms(id, price, owner), signature);
  locks.add(id);
  try {
    if (s.version === 2) {
      const { out, depth, ms } = await fuse(s, get, read);
      const digest = store(id, out);
      if (!(await replica(digest, out)))
        throw Error("Replica unavailable. Retry publication.");
      const record = {
        id,
        s,
        digest,
        mid: digest,
        depth,
        ms,
        size: out.length,
        price,
        ...(price ? { plan: 1 } : {}),
        owner: price ? owner : null,
        signature: price ? signature : null,
        state: "Fused",
        created: Date.now(),
      };
      db.prepare("INSERT INTO entries VALUES(?,?)").run(
        id,
        JSON.stringify(record),
      );
      return {
        record,
        state: record.state,
        elapsed: performance.now() - start,
      };
    }
    const base = idOf({ ...s, op: "product" }),
      prior = block(base);
    const cached = prior ? await read(prior) : null;
    const t = performance.now(),
      { out, base: bytes } = compute(s, cached);
    const ms = performance.now() - t;
    const mid = store(base, bytes),
      digest = store(id, out);
    await Promise.all(
      [...new Set([mid, digest])].map((d) => replica(d, primary(d))),
    );
    const record = {
      id,
      s,
      digest,
      mid,
      base,
      ms,
      size: out.length,
      price,
      ...(price ? { plan: 1 } : {}),
      owner: price ? owner : null,
      signature: price ? signature : null,
      created: Date.now(),
      state: cached ? "Intermediate hit" : "Computed",
    };
    db.prepare("INSERT INTO entries VALUES(?,?)").run(
      id,
      JSON.stringify(record),
    );
    return { record, state: record.state, elapsed: performance.now() - start };
  } finally {
    locks.delete(id);
  }
}
if (!all().length)
  for (const [op, n, seed] of [
    ["product", 256, 42],
    ["relu", 256, 42],
    ["gram", 128, 81],
    ["square", 256, 37],
    ["product", 128, 71],
    ["gram", 256, 42],
  ])
    await execute({ op, n, seed });
const port = Number(process.env.PORT || 8941);
http
  .createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    const send = (d, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(d));
    };
    try {
      const path = req.url.split("?")[0];
      if (!path.startsWith("/api/")) {
        const file = assets.get(path);
        if (!file || !fs.existsSync("public/" + file)) return send({}, 404);
        res.setHeader(
          "Content-Type",
          {
            css: "text/css",
            js: "text/javascript",
            json: "application/json",
            html: "text/html",
            woff2: "font/woff2",
            txt: "text/plain",
            svg: "image/svg+xml",
          }[file.split(".").at(-1)],
        );
        return res.end(fs.readFileSync("public/" + file));
      }
      if (path === "/api/mining") return send(mining());
      if (path === "/api/observatory") {
        const { snapshot } = await import("./observe.mjs");
        const paid = db
          .prepare("SELECT sig,data FROM tickets WHERE sig IS NOT NULL")
          .all()
          .map((r) => ({ sig: r.sig, lamports: JSON.parse(r.data).price }));
        return send({
          ...(await snapshot(all(), events, paid, (d, p) =>
            p ? replica(d) : primary(d),
          )),
          development: true,
        });
      }
      if (path === "/api/registry") return send({ records: all(), local });
      if (
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json" ||
        (req.headers.origin &&
          ![`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(
            req.headers.origin,
          ))
      )
        return send({}, 403);
      let str = "";
      for await (const part of req) {
        str += part;
        if (str.length > 4096) throw Error("Payload too large");
      }
      const b = JSON.parse(str);
      if (path === "/api/burn")
        return send(
          await processBurn(b, mining(), (n, data) =>
            db
              .prepare("INSERT INTO burns VALUES(?,?)")
              .run(n, JSON.stringify(data)),
          ),
        );
      if (path === "/api/run") {
        const result = await execute(b);
        events.push([
          result.state === "Exact hit"
            ? "exact"
            : result.state === "Intermediate hit"
              ? "partial"
              : "fresh",
          result.record.ms,
        ]);
        if (events.length > 5000) events.shift();
        return send(result);
      }
      const r = get(b.id);
      if (!r) throw Error("Unknown fingerprint");
      if (path === "/api/check") {
        const { out } =
          r.s.version === 2 ? await fuse(r.s, get, read) : compute(r.s);
        const copies = await Promise.all(
          [...new Set([r.digest, r.mid])].map(async (d) => {
            let a = primary(d),
              p = await replica(d);
            if (!a && !p && hash(out) === d) {
              fs.writeFileSync("data/blocks/" + d, out);
              a = out;
            }
            if (!a && p) {
              fs.writeFileSync("data/blocks/" + d, p);
              a = p;
            }
            if (!p && a && (await replica(d, a))) p = await replica(d);
            return { digest: d, primary: !!a, peer: !!p };
          }),
        );
        return send({ copies, match: hash(out) === r.digest });
      }
      if (path === "/api/invoice") {
        if (!r.price || r.owner === b.buyer)
          throw Error("No purchase required");
        await read(r.digest);
        const ticket = randomUUID(),
          data = {
            buyer: b.buyer,
            id: r.id,
            owner: r.owner,
            price: r.price,
            plan: r.plan,
            note: "memory:" + ticket + ":" + r.id,
          };
        if (
          (await rpc("getGenesisHash")) !==
          "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"
        )
          throw Error("Mainnet required");
        const { value } = await rpc("getLatestBlockhash", [
          { commitment: "confirmed" },
        ]);
        db.prepare("INSERT INTO tickets(id,data) VALUES(?,?)").run(
          ticket,
          JSON.stringify(data),
        );
        return send({ ...data, ticket, ...value });
      }
      if (path === "/api/fetch") {
        if (r.price) {
          if (typeof b.ticket !== "string") throw Error("Purchase required");
          const t = db
            .prepare("SELECT * FROM tickets WHERE id=?")
            .get(b.ticket);
          if (!t || JSON.parse(t.data).id !== b.id)
            throw Error("Purchase required");
          const invoice = JSON.parse(t.data);
          signed(
            invoice.buyer,
            "Mnemonic Network\nAccess " + invoice.note,
            b.proof,
          );
          if (!t.sig) {
            const tx = await rpc("getTransaction", [
              b.sig,
              {
                commitment: "finalized",
                encoding: "jsonParsed",
                maxSupportedTransactionVersion: 0,
              },
            ]);
            if (!matches(tx, invoice))
              throw Error(
                "Payment unconfirmed or mismatched. Retry verification without paying again.",
              );
            await read(r.digest);
            invoice.slot = tx.slot;
            invoice.verified = true;
            invoice.replicated = !!(
              primary(r.digest) && (await replica(r.digest))
            );
            db.prepare(
              "UPDATE tickets SET sig=?,data=? WHERE id=? AND sig IS NULL",
            ).run(b.sig, JSON.stringify(invoice), b.ticket);
          }
        }
        const bytes = await read(r.digest);
        res.setHeader("Content-Type", "application/octet-stream");
        return res.end(bytes);
      }
      send({}, 404);
    } catch (e) {
      send({ error: e.message }, 400);
    }
  })
  .listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
