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
    SystemProgram.transfer({
      fromPubkey: payer,
      toPubkey: new PublicKey(i.owner),
      lamports: i.price,
    }),
    new TransactionInstruction({
      programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
      keys: [],
      data: Buffer.from(i.note),
    }),
  );
}
