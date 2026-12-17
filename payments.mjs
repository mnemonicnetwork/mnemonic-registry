import { payouts } from "./public/economy.js";
import bs58 from "bs58";
import { ed25519 } from "@noble/curves/ed25519";
export function validKey(addr) {
  try {
    return (
      typeof addr === "string" &&
      addr.length <= 44 &&
      ed25519.utils.isValidPublicKey(bs58.decode(addr))
    );
  } catch {
    return false;
  }
}
import { verify, createPublicKey } from "node:crypto";
export const memo = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const rpc = async (method, params = []) => {
  const r = await fetch(
    process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(12000),
    },
  );
  const json = await r.json();
  if (!r.ok || json.error) throw Error("RPC unavailable. Try again.");
  return json.result;
};
export function signed(addr, message, sig) {
  if (!validKey(addr)) throw Error("Invalid publisher key");
  const publicKey = createPublicKey({
    key: Buffer.concat([
      Buffer.from("302a300506032b6570032100", "hex"),
      Buffer.from(bs58.decode(addr)),
    ]),
    format: "der",
    type: "spki",
  });
  if (
    !verify(null, Buffer.from(message), publicKey, Buffer.from(sig, "base64"))
  )
    throw Error("Invalid signature");
}
export function matches(tx, invoice) {
  if (!tx?.meta || tx.meta.err !== null) return false;
  const m = tx.transaction.message,
    key = m.accountKeys[0];
  if (!key.signer || key.pubkey !== invoice.buyer) return false;
  const list = m.instructions.filter(
    (i) => i.programId !== "ComputeBudget111111111111111111111111111111",
  );
  const note = list.pop(),
    expected = payouts(invoice);
  return (
    note?.programId === memo &&
    note.parsed === invoice.note &&
    expected.length === list.length &&
    expected.every(([dest, value], n) => {
      const pay = list[n],
        info = pay.parsed?.info;
      return (
        pay.programId === "11111111111111111111111111111111" &&
        pay.parsed?.type === "transfer" &&
        info?.source === invoice.buyer &&
        info.destination === dest &&
        info.lamports === value
      );
    })
  );
}
