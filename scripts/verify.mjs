import assert from "node:assert/strict";
import { idOf, hash, compute } from "../engine.mjs";
const spec = { op: "product", seed: 42, n: 256 };
const id = idOf(spec),
  digest = hash(compute(spec).out);
assert.equal(
  id,
  "6187faab83516b558f2722e75d3cf93d55a8bace2d5addacfc8480f9f52d54cb",
);
assert.equal(
  digest,
  "71e6fddc06128ec2350b98c315e5fa7a8df2504dfd68a9fb117510c30b3cbe5c",
);
if (process.argv.includes("--live")) {
  const base = "https://mnemonic-network.vercel.app/api/";
  const status = await (await fetch(base + "health")).json();
  assert.equal(status.genesis, "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d");
  const r = await fetch(base + "fetch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  assert.equal(r.status, 200);
  assert.equal(hash(Buffer.from(await r.arrayBuffer())), digest);
  console.log("Matched production bytes. Mainnet slot:", status.slot);
}
console.log({ id, digest });
