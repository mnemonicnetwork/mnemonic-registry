import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { audit } from "../../public/audit.js";
import { batch, verify } from "../../public/batch.js";
const memo = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export async function plan(payer, { root, header }, rent) {
  const seed = "mnemo:v1:" + header[0] + ":" + header[3];
  const marker = await PublicKey.createWithSeed(payer, seed, memo);
  const message = "mnemo/v1:" + JSON.stringify([header, root]);
  const tx = new Transaction().add(
    SystemProgram.createAccountWithSeed({
      basePubkey: payer,
      fromPubkey: payer,
      newAccountPubkey: marker,
      seed,
      lamports: rent,
      space: 0,
      programId: memo,
    }),
    new TransactionInstruction({
      programId: memo,
      keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
      data: Buffer.from(message),
    }),
  );
  return { tx, marker, message };
}
export const load = (name) =>
  JSON.parse(
    readFileSync(new URL("../../public/" + name + ".json", import.meta.url)),
  );
export async function prepare() {
  const a = load("block-history");
  await audit(a, load("qbft-report"), load("chain").receipts);
  const b = await batch(a);
  for (const [i, r] of a.records.entries())
    if (!(await verify(b.root, b.header, r, b.proofs[i])))
      throw Error("Invalid proof");
  return b;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const b = await prepare();
  const rpc = new Connection("https://api.devnet.solana.com", "finalized");
  if (
    (await rpc.getGenesisHash()) !==
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG"
  )
    throw Error("Wrong cluster");
  const signer = Keypair.fromSecretKey(
    Uint8Array.from(
      JSON.parse(readFileSync(homedir() + "/.config/solana/mnemo-devnet.json")),
    ),
  );
  const rent = await rpc.getMinimumBalanceForRentExemption(0);
  const { tx, marker } = await plan(signer.publicKey, b, rent);
  const balance = await rpc.getBalance(signer.publicKey);
  console.log({ root: b.root, marker: marker.toBase58(), balance, rent });
  if (process.argv.includes("--publish")) {
    if (await rpc.getAccountInfo(marker))
      throw Error("Checkpoint already occupied");
    if (balance < rent + 5000) throw Error("Insufficient devnet funds");
    const signature = await sendAndConfirmTransaction(rpc, tx, [signer], {
      commitment: "finalized",
    });
    console.log(signature);
    const record = await rpc.getTransaction(signature, {
      commitment: "finalized",
      maxSupportedTransactionVersion: 0,
    });
    if (
      record?.meta?.err !== null ||
      !Buffer.from(record.transaction.message.serialize()).equals(
        tx.serializeMessage(),
      )
    )
      throw Error("Finalized message mismatch");
    writeFileSync(
      new URL("./receipt.json", import.meta.url),
      JSON.stringify(
        {
          signature,
          slot: record.slot,
          marker: marker.toBase58(),
          payer: signer.publicKey.toBase58(),
          ...b,
        },
        null,
        2,
      ),
    );
  }
}
