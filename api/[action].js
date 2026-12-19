async function mining() {
  const { names, truncated } = await paths("settled/", 500);
  const rows = [];
  for (let i = 0; i < names.length; i += 12)
    rows.push(
      ...(await Promise.all(
        names.slice(i, i + 12).map((id) => json("settled/" + id)),
      )),
    );
  const burns = [];
  for (;;) {
    const item = await json("burns/" + burns.length);
    if (!item) break;
    burns.push(item);
  }
  return balance(
    { ...report(await registry(), rows.filter(Boolean)), truncated },
    burns,
  );
}
import { terms } from "../public/economy.js";
import { report, balance, processBurn } from "../mining.mjs";
import { randomUUID } from "node:crypto";
import { validKey } from "../payments.mjs";
import { fuse, FusionError, hash, idOf, spec, compute } from "../engine.mjs";
import { signed, matches, rpc } from "../payments.mjs";
import {
  observe,
  paths,
  read,
  measure,
  json,
  write,
  registry,
  download,
  persist,
  copies,
} from "../cloud.mjs";
const genesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const assert = (ok, message) => {
  if (!ok) throw new InputError(message);
};
class InputError extends Error {}
async function mainnet() {
  const [chain, head] = await Promise.all([
    rpc("getGenesisHash"),
    rpc("getLatestBlockhash", [{ commitment: "confirmed" }]),
  ]);
  assert(chain === genesis, "Mainnet verification failed");
  return head;
}
const rates = new Map();
async function run(b) {
  let s;
  try {
    s = spec(b);
  } catch {
    throw new InputError("Invalid workload");
  }
  const id = idOf(s),
    start = performance.now(),
    old = await json("entries/" + id);
  if (old) {
    await download(old.digest);
    return {
      record: old,
      state: "Exact hit",
      elapsed: performance.now() - start,
    };
  }
  const { price = 0, owner = "", signature = "" } = b;
  assert(
    Number.isSafeInteger(price) && price >= 0 && price <= 1e9,
    "Invalid price",
  );
  if (price) signed(owner, terms(id, price, owner), signature);
  if (s.version === 2) {
    const { out, depth, ms } = await fuse(
      s,
      (key) => json("entries/" + key),
      download,
    );
    const digest = hash(out);
    const record = await persist(
      {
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
      },
      out,
      out,
    );
    return { record, state: record.state, elapsed: performance.now() - start };
  }
  const base = idOf({ ...s, op: "product" }),
    prior = await json("intermediate/" + base);
  const cached = prior ? await download(prior.digest) : null;
  const t = performance.now(),
    { base: bytes, out } = compute(s, cached);
  const ms = performance.now() - t;
  const record = await persist(
    {
      id,
      s,
      base,
      mid: hash(bytes),
      digest: hash(out),
      size: out.length,
      ms,
      created: Date.now(),
      price,
      ...(price ? { plan: 1 } : {}),
      owner: price ? owner : null,
      signature: price ? signature : null,
      state: cached ? "Intermediate hit" : "Computed",
    },
    bytes,
    out,
  );
  return { record, state: record.state, elapsed: performance.now() - start };
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const send = (d) => res.status(200).json(d);
  try {
    const action = req.url.split("?")[0].split("/").pop();
    if (action === "observatory" && req.method === "GET") {
      const report = await observe();
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=60, stale-while-revalidate=120",
      );
      return send(report);
    }
    if (action === "mining" && req.method === "GET") {
      res.setHeader("Cache-Control", "public, s-maxage=60");
      return send(await mining());
    }
    if (action === "health") {
      const head = await mainnet();
      return send({
        network: "solana-mainnet-beta",
        genesis,
        slot: head.context.slot,
        records: (await registry()).length,
      });
    }
    if (action === "registry")
      return send({ records: await registry(), local: false });
    assert(
      req.method === "POST" &&
        req.headers["content-type"] === "application/json",
      "JSON POST required",
    );
    assert(
      !req.headers.origin ||
        req.headers.origin === "https://" + req.headers.host,
      "Invalid origin",
    );
    const b = req.body;
    assert(
      b && typeof b === "object" && JSON.stringify(b).length <= 4096,
      "Invalid input",
    );
    if (["run", "check", "invoice", "burn"].includes(action)) {
      const ip =
          req.headers["x-real-ip"] ||
          req.headers["x-forwarded-for"] ||
          "unknown",
        now = Date.now();
      for (const [k, v] of rates) if (now > v.until) rates.delete(k);
      const bucket = rates.get(ip) || { until: now + 60000, n: 0 };
      rates.set(ip, bucket);
      if (++bucket.n > 25)
        return res
          .status(429)
          .json({ error: "Too many requests. Try in a minute." });
    }
    if (action === "burn")
      return send(
        await processBurn(b, await mining(), (n, data) =>
          write("burns/" + n, JSON.stringify(data)),
        ),
      );
    if (action === "run") {
      const result = await run(b);
      await measure(result);
      return send(result);
    }
    assert(
      typeof b.id === "string" && /^[a-f0-9]{64}$/.test(b.id),
      "Invalid fingerprint",
    );
    const r = await json("entries/" + b.id);
    assert(r, "Unknown fingerprint");
    if (action === "check") {
      const { base, out } =
        r.s.version === 2
          ? await fuse(r.s, (key) => json("entries/" + key), download)
          : compute(r.s);
      const checks = await Promise.all([
        copies(r.digest, out),
        ...(r.digest === r.mid ? [] : [copies(r.mid, base)]),
      ]);
      return send({
        copies: checks,
        match: hash(out) === r.digest && hash(base) === r.mid,
      });
    }
    if (action === "invoice") {
      assert(r.price && r.owner !== b.buyer, "No purchase required");
      assert(typeof b.buyer === "string" && validKey(b.buyer), "Invalid buyer");
      const [head] = await Promise.all([mainnet(), download(r.digest)]);
      const ticket = randomUUID(),
        data = {
          buyer: b.buyer,
          id: r.id,
          owner: r.owner,
          price: r.price,
          plan: r.plan,
          note: "memory:" + ticket + ":" + r.id,
        };
      await write("tickets/" + ticket, JSON.stringify(data));
      return send({ ...data, ticket, ...head.value });
    }
    if (action === "fetch") {
      if (r.price) {
        if (b.ownerProof) {
          signed(r.owner, "Mnemonic Network\nRetrieve " + r.id, b.ownerProof);
        } else {
          assert(
            typeof b.ticket === "string" && /^[0-9a-f-]{36}$/.test(b.ticket),
            "Purchase required",
          );
          const invoice = await json("tickets/" + b.ticket);
          assert(
            invoice?.id === r.id &&
              invoice.price === r.price &&
              invoice.owner === r.owner,
            "Invalid invoice",
          );
          signed(
            invoice.buyer,
            "Mnemonic Network\nAccess " + invoice.note,
            b.proof,
          );
          if (!(await json("settled/" + b.ticket))) {
            assert(
              typeof b.sig === "string" &&
                /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(b.sig),
              "Invalid transaction signature",
            );
            const tx = await rpc("getTransaction", [
              b.sig,
              {
                commitment: "finalized",
                encoding: "jsonParsed",
                maxSupportedTransactionVersion: 0,
              },
            ]);
            assert(
              matches(tx, invoice),
              "Payment pending or mismatched. Retry retrieval without paying again.",
            );
            const pair = await Promise.all(
              [false, true].map(async (peer) => {
                const bytes = await read("blobs/" + r.digest, peer).catch(
                  () => null,
                );
                return !!bytes && hash(bytes) === r.digest;
              }),
            );
            assert(
              pair.some(Boolean),
              "Storage unavailable. Retry with the same payment.",
            );
            await write(
              "settled/" + b.ticket,
              JSON.stringify({
                ...invoice,
                sig: b.sig,
                slot: tx.slot,
                verified: true,
                replicated: pair.every(Boolean),
              }),
              false,
              true,
            );
          }
        }
      }
      const bytes = await download(r.digest);
      res.setHeader("Content-Type", "application/octet-stream");
      return res.status(200).send(bytes);
    }
    res.status(404).json({ error: "Unknown action" });
  } catch (e) {
    if (e instanceof InputError || e instanceof FusionError)
      return res.status(400).json({ error: e.message });
    console.error("Mnemonic API request failed");
    return res
      .status(503)
      .json({ error: "Request failed. Check the signature or retry shortly." });
  }
}
