import { audit } from "../../public/audit.js";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const load = (f) =>
  JSON.parse(
    readFileSync(new URL("../../public/" + f + ".json", import.meta.url)),
  );
const run = (change) => {
  const a = load("block-history"),
    r = load("qbft-report"),
    s = load("chain").receipts;
  change?.(a, r, s);
  return audit(a, r, s);
};
test("reconstructs outputs", async () => assert.equal(await run(), 10));
for (const [name, change, reason] of [
  ["truncated history", (a) => a.blocks.pop(), /incomplete/],
  ["stale fork", (a) => (a.blocks.at(-1).hash = "0x" + "0".repeat(64)), /Fork/],
  ["broken link", (a) => (a.blocks[2].parent = "wrong"), /Broken/],
  ["missing event", (a) => a.records.pop(), /Incomplete/],
  ["absent input", (a, r, s) => (s.length = 0), /Missing/],
  ["wrong parent order", (a) => a.records.at(-1).parents.reverse(), /Parent/],
  [
    "false digest even with edited report",
    (a, r) => (a.records[0].digest = r.receipts[0].digest = "0".repeat(64)),
    /Computed/,
  ],
  [
    "missing transaction",
    (a) => (a.blocks[a.records[0].block].transactions = []),
    /Transaction/,
  ],
  ["altered seed", (a) => a.records[0].s.seed++, /Fingerprint/],
])
  test(name, async () => assert.rejects(run(change), reason));
