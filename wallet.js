import { payouts } from "./public/economy.js";
import {
  Transaction,
  SystemProgram,
  TransactionInstruction,
  PublicKey,
} from "@solana/web3.js";
import { Buffer } from "buffer";
window.Buffer = Buffer;
export function transfer(i) {
  const payer = new PublicKey(i.buyer);
  return new Transaction({ feePayer: payer, recentBlockhash: i.blockhash }).add(
    ...payouts(i).map(([dest, amount]) =>
      SystemProgram.transfer({
        fromPubkey: payer,
        toPubkey: new PublicKey(dest),
        lamports: amount,
      }),
    ),
    new TransactionInstruction({
      programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
      keys: [],
      data: Buffer.from(i.note),
    }),
  );
}
import { mint, reserve } from "./public/economy.js";
export function burnTx({ amount, decimals, source, blockhash, swap }) {
  const owner = new PublicKey(reserve),
    data = Buffer.alloc(10);
  data[0] = 15;
  data.writeBigUInt64LE(BigInt(amount), 1);
  data[9] = decimals;
  return new Transaction({ feePayer: owner, recentBlockhash: blockhash }).add(
    new TransactionInstruction({
      programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
      keys: [
        { pubkey: new PublicKey(source), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(mint), isSigner: false, isWritable: true },
        { pubkey: owner, isSigner: true, isWritable: false },
      ],
      data,
    }),
    new TransactionInstruction({
      programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
      keys: [],
      data: Buffer.from("mnemo:" + swap),
    }),
  );
}
