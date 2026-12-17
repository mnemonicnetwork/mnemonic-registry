import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { compute, hash, idOf } from "./engine.mjs";
import { signed, matches, memo } from "./payments.mjs";
test("cached derived outputs match fresh computation", () => {
  for (const op of ["product", "relu", "square", "gram"]) {
    const s = { op, n: 64, seed: 43 };
    const { base, out } = compute(s);
    assert.deepEqual(compute(s, base).out, out);
    assert.notEqual(idOf(s), idOf({ ...s, seed: 45 }));
    out[0] ^= 1;
    assert.notEqual(hash(out), hash(compute(s).out));
  }
});
test("publisher signature binds price", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const address = new PublicKey(
    publicKey.export({ format: "der", type: "spki" }).subarray(-32),
  ).toBase58();
  const sig = sign(null, Buffer.from("price 100"), privateKey).toString(
    "base64",
  );
  signed(address, "price 100", sig);
  assert.throws(() => signed(address, "price 500", sig));
});
test("reject changed payments and failed transactions", () => {
  const invoice = { buyer: "a", owner: "b", price: 50, note: "id" };
  const tx = {
    meta: { err: null },
    transaction: {
      message: {
        accountKeys: [{ pubkey: "a", signer: true }],
        instructions: [
          {
            programId: "11111111111111111111111111111111",
            parsed: {
              type: "transfer",
              info: { source: "a", destination: "b", lamports: 50 },
            },
          },
          { programId: memo, parsed: "id" },
        ],
      },
    },
  };
  assert(matches(tx, invoice));
  for (const change of [
    { buyer: "x" },
    { owner: "x" },
    { price: 10 },
    { note: "other" },
  ])
    assert(!matches(tx, { ...invoice, ...change }));
  tx.meta.err = {};
  assert(!matches(tx, invoice));
});
test("unsigned retrieval uses exactly the invoice amount, recipient and memo", async () => {
  globalThis.window = {};
  const { transfer } = await import("./wallet.js");
  const buyer = PublicKey.unique().toString(),
    owner = PublicKey.unique().toString();
  const tx = transfer({
    buyer,
    owner,
    price: 12345,
    note: "memory:receipt",
    blockhash: PublicKey.unique().toString(),
  });
  assert.equal(tx.instructions.length, 2);
  const [pay, note] = tx.instructions;
  assert.equal(tx.feePayer.toString(), buyer);
  assert.equal(pay.keys[1].pubkey.toString(), owner);
  assert.equal(pay.data.readBigUInt64LE(4), 12345n);
  assert.equal(note.programId.toString(), memo);
  assert.equal(note.data.toString(), "memory:receipt");
  assert(tx.serializeMessage().length > 0);
});
