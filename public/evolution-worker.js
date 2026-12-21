import { step, digest } from "./plan.js";
const hash = (x) => digest(new TextEncoder().encode(JSON.stringify(x)));
export function recipe({ op, n, seed }) {
  if (
    !["product", "gram", "relu", "square"].includes(op) ||
    ![64, 128, 256, 512].includes(n) ||
    !Number.isInteger(seed) ||
    seed < 1 ||
    seed > 2147483647
  )
    throw Error("Invalid matrix recipe");
  return { version: 1, op, n, seed };
}
async function identify(s, parent, baseHash, output) {
  const id = await hash(s);
  return { id, revision: await hash({ parent, id, baseHash, output }) };
}
export async function evolve(params, prior, record) {
  const s = recipe(params),
    { op, n, seed } = s;
  const parent = prior?.revision || null;
  let base,
    source = "Computed",
    saved = 0;
  const cost = n * n * (2 * n - 1),
    full = cost + (op === "product" ? 0 : op === "relu" ? n * n : cost);
  if (prior) {
    if (prior.s.n === n && prior.s.seed === seed) {
      if (prior.s.op === op)
        throw Error("Change the operation, size or seed to fork.");
      if (
        prior.base.length !== n * n ||
        (await digest(prior.base)) !== prior.baseHash
      )
        throw Error("Parent matrix failed integrity check.");
      base = prior.base;
      source = "Verified parent product";
      saved = cost;
    }
    if (
      (await digest(prior.out)) !== prior.output ||
      (
        await identify(
          recipe(prior.s),
          prior.parent,
          prior.baseHash,
          prior.output,
        )
      ).revision !== parent
    )
      throw Error("Invalid parent revision.");
  }
  if (!base) base = step({ ...s, op: "product" });
  const out = op === "product" ? base : step(s, base);
  const baseHash = await digest(base),
    output = await digest(out);
  const ids = await identify(s, parent, baseHash, output);
  if (
    record &&
    (record.price !== 0 || record.id !== ids.id || record.digest !== output)
  )
    throw Error("Open record does not match the recomputed output.");
  let diff = null;
  if (prior && prior.s.n === n) {
    let changed = 0,
      max = 0,
      sum = 0;
    for (let i = 0; i < out.length; i++) {
      const d = Math.abs(out[i] - prior.out[i]);
      if (d) changed++;
      max = Math.max(max, d);
      sum += d;
    }
    diff = { changed, max, mean: sum / out.length };
  }
  return {
    ...ids,
    s,
    parent,
    baseHash,
    output,
    source,
    saved,
    full,
    diff,
    base,
    out,
    origin: record?.id || null,
  };
}
export async function audit(chain) {
  let parent = null;
  for (const r of chain) {
    const s = recipe(r.s),
      fresh = await evolve(s);
    if (
      r.parent !== parent ||
      fresh.output !== r.output ||
      fresh.baseHash !== r.baseHash ||
      fresh.id !== r.id ||
      (await identify(s, parent, fresh.baseHash, fresh.output)).revision !==
        r.revision ||
      (r.origin && r.origin !== r.id) ||
      (r.out && (await digest(r.out)) !== r.output) ||
      (r.base && (await digest(r.base)) !== r.baseHash)
    )
      throw Error("Revision mismatch. Verification stopped.");
    parent = r.revision;
  }
  if (!parent) throw Error("Empty history");
  return chain.length;
}
if (typeof self !== "undefined" && typeof document === "undefined")
  self.onmessage = async ({ data: d }) => {
    try {
      self.postMessage({
        value: d.chain
          ? await audit(d.chain)
          : await evolve(d.s, d.prior, d.record),
      });
    } catch (e) {
      self.postMessage({ error: e.message });
    }
  };
