import test from "node:test";
import assert from "node:assert/strict";
import { load, prepare, plan } from "./anchor.mjs";
import { verify } from "../../public/batch.js";
import { Keypair } from "@solana/web3.js";
const b = await prepare();
const records = load("block-history").records;
test("all ten paths, changed outputs, wrong indices and damaged paths", async () => {
  assert.equal(records.length, 10);
  for (const [i, r] of records.entries()) {
    const p = b.proofs[i];
    assert(await verify(b.root, b.header, r, p));
    assert(!(await verify(b.root, b.header, { ...r, digest: "bad" }, p)));
    assert(!(await verify(b.root, b.header, r, { ...p, index: i + 1 })));
    assert(
      !(await verify(b.root, b.header, r, { ...p, path: p.path.slice(1) })),
    );
  }
});
test("conflicting roots use same checkpoint marker", async () => {
  const k = Keypair.generate().publicKey;
  const a = await plan(k, b, 329600),
    c = await plan(k, { ...b, root: "0".repeat(64) }, 329600);
  assert(a.marker.equals(c.marker));
  assert.notEqual(a.message, c.message);
});
