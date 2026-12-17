import { split } from "./public/economy.js";
export function report(records, receipts) {
  const entries = new Map(
    records.filter((r) => r.plan === 1).map((r) => [r.id, r]),
  );
  const totals = { publisher: 0, buyback: 0, storage: 0, treasury: 0 };
  const seen = new Set(),
    stats = new Map(),
    payments = [];
  for (const t of receipts) {
    const r = entries.get(t.id);
    if (
      !r ||
      !t.sig ||
      seen.has(t.sig) ||
      t.plan !== 1 ||
      r.owner !== t.owner ||
      r.price !== t.price ||
      t.buyer === t.owner
    )
      continue;
    seen.add(t.sig);
    const amounts = split(t.price);
    for (const k in totals) totals[k] += amounts[k];
    payments.push({ slot: t.slot, sig: t.sig, id: r.id, ...amounts });
    const p = stats.get(r.owner) || {
      owner: r.owner,
      unique: 0,
      reuses: 0,
      flops: 0,
      replicas: 0,
      earned: 0,
      buyers: new Set(),
      jobs: new Set(),
    };
    stats.set(r.owner, p);
    p.earned += amounts.publisher;
    if (!t.verified) continue;
    p.buyers.add(t.buyer);
    const key = t.buyer + ":" + r.id;
    if (p.jobs.has(key)) continue;
    p.jobs.add(key);
    p.replicas += t.replicated ? 2 : 1;
    const { n, op } = r.s;
    p.flops += 2 * n ** 3 * (["square", "gram"].includes(op) ? 2 : 1);
  }
  const rankings = Array.from(stats.values(), ({ buyers, jobs, ...p }) => {
    p.unique = buyers.size;
    p.reuses = jobs.size;
    p.availability = p.reuses ? p.replicas / (2 * p.reuses) : 0;
    p.score = +(
      Math.log2(1 + p.unique) * 4 +
      Math.log2(1 + p.reuses) * 2 +
      p.availability +
      Math.log2(1 + p.flops / 1e6)
    ).toFixed(3);
    return p;
  }).sort((a, b) => b.score - a.score || a.owner.localeCompare(b.owner));
  return { totals, rankings, payments };
}
import { mint, reserve } from "./public/economy.js";
import { rpc, memo } from "./payments.mjs";
const token = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const wsol = "So11111111111111111111111111111111111111112";
function requireValid(ok) {
  if (!ok) throw Error("Unverified buyback or burn");
}
async function finalized(sig) {
  requireValid(
    typeof sig === "string" && /^[1-9A-HJ-NP-Za-km-z]{85,88}$/.test(sig),
  );
  const tx = await rpc("getTransaction", [
    sig,
    {
      encoding: "jsonParsed",
      commitment: "finalized",
      maxSupportedTransactionVersion: 0,
    },
  ]);
  requireValid(
    tx?.meta?.err === null &&
      tx.transaction.signatures[0] === sig &&
      tx.transaction.message.accountKeys[0].pubkey === reserve,
  );
  return tx;
}
export function purchase(tx) {
  const {
    meta,
    transaction: { message: m },
  } = tx;
  requireValid(
    m.instructions.some(
      (i) => i.programId === "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
    ),
  );
  const inner = meta.innerInstructions.flatMap((g) => g.instructions);
  const inputs = inner.filter(
    (i) =>
      i.programId === token &&
      i.parsed?.type === "transferChecked" &&
      i.parsed.info.mint === wsol &&
      i.parsed.info.authority === reserve,
  );
  requireValid(inputs.length === 1);
  const spent = Number(inputs[0].parsed.info.tokenAmount.amount);
  requireValid(
    Number.isSafeInteger(spent) &&
      spent > 0 &&
      m.instructions.some(
        (i) =>
          i.programId === "11111111111111111111111111111111" &&
          i.parsed?.type === "transfer" &&
          i.parsed.info.source === reserve &&
          i.parsed.info.destination === inputs[0].parsed.info.source &&
          i.parsed.info.lamports === spent,
      ),
  );
  const dest = meta.postTokenBalances.find(
    (v) => v.mint === mint && v.owner === reserve && v.programId === token,
  );
  requireValid(dest);
  const prior = meta.preTokenBalances.find(
    (v) => v.accountIndex === dest.accountIndex,
  );
  const amount =
    BigInt(dest.uiTokenAmount.amount) -
    BigInt(prior?.uiTokenAmount.amount || 0);
  requireValid(amount > 0n);
  return {
    spent,
    amount: String(amount),
    decimals: dest.uiTokenAmount.decimals,
    source: m.accountKeys[dest.accountIndex].pubkey,
  };
}
export function verifyBurn(tx, q) {
  const ins = tx.transaction.message.instructions.filter(
    (i) => i.programId !== "ComputeBudget111111111111111111111111111111",
  );
  const info = ins[0]?.parsed?.info;
  requireValid(
    ins.length === 2 &&
      ins[0].programId === token &&
      ins[0].parsed?.type === "burnChecked" &&
      info.mint === mint &&
      info.account === q.source &&
      info.authority === reserve &&
      info.tokenAmount.amount === q.amount &&
      info.tokenAmount.decimals === q.decimals &&
      ins[1].programId === memo &&
      ins[1].parsed === "mnemo:" + q.swap,
  );
}
export function balance(summary, burns) {
  return {
    ...summary,
    burns,
    available: summary.totals.buyback - burns.reduce((a, b) => a + b.spent, 0),
  };
}
export async function processBurn({ swap, burn }, state, save) {
  requireValid(
    !state.truncated &&
      !state.burns.some((b) => b.swap === swap || b.burn === burn),
  );
  requireValid(
    (await rpc("getGenesisHash")) ===
      "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  );
  const tx = await finalized(swap);
  const q = { ...purchase(tx), swap, slot: tx.slot };
  // Require sufficient recorded SOL at each swap slot, including out-of-order submissions.
  const ordered = [...state.burns, q].sort((a, b) => a.slot - b.slot);
  let total = 0;
  for (const order of ordered) {
    total += order.spent;
    requireValid(
      total <=
        state.payments.reduce(
          (n, p) => n + (p.slot < order.slot ? p.buyback : 0),
          0,
        ),
    );
  }
  requireValid(q.spent <= state.available);
  if (!burn)
    return {
      ...q,
      blockhash: (
        await rpc("getLatestBlockhash", [{ commitment: "confirmed" }])
      ).value.blockhash,
    };
  const result = await finalized(burn);
  requireValid(result.slot >= tx.slot);
  verifyBurn(result, q);
  await save(state.burns.length, { ...q, burn });
  return { verified: true };
}
