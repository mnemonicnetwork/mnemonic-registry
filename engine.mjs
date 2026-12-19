import { matrix, multiply } from "./public/math.js";
import { createHash } from "node:crypto";
export const hash = (data) => createHash("sha256").update(data).digest("hex");
export function spec({ op, n, seed, inputs, version }) {
  if (version === 2) {
    if (
      !["sum", "mean", "hadamard", "matmul"].includes(op) ||
      ![64, 128, 256, 512].includes(n) ||
      !Array.isArray(inputs) ||
      inputs.length < 2 ||
      inputs.length > 4 ||
      inputs.some(
        (id) => typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id),
      ) ||
      new Set(inputs).size !== inputs.length
    )
      throw Error("Invalid fusion specification");
    return { version, op, n, inputs };
  }
  if (
    !["product", "relu", "gram", "square"].includes(op) ||
    ![64, 128, 256, 512].includes(n) ||
    !Number.isInteger(seed) ||
    seed < 1 ||
    seed > 2147483647
  )
    throw Error("Invalid workload");
  return { version: 1, op, n, seed };
}
export const idOf = (s) => hash(JSON.stringify(spec(s)));
export function compute({ op, n, seed }, cached) {
  const from = cached
    ? new Float32Array(Uint8Array.from(cached).buffer)
    : multiply(matrix(n, seed), matrix(n, seed ^ 0x5a5a5a5a), n);
  const out =
    op === "product"
      ? from
      : op === "relu"
        ? from.map((x) => Math.max(0, x))
        : multiply(from, from, n, op === "gram");
  return { base: Buffer.from(from.buffer), out: Buffer.from(out.buffer) };
}

export class FusionError extends Error {}
// Resolve only immediate parents. Each immutable record links to its own parents.
export async function fuse(body, lookup, read) {
  const { version, inputs, n, op } = spec(body);
  if (version !== 2) throw new FusionError("Expected a fusion");
  const parents = await Promise.all(
    inputs.map(async (id) => {
      const r = await lookup(id);
      if (!r || r.id !== id || idOf(r.s) !== id || r.price !== 0 || r.s.n !== n)
        throw new FusionError("Use open records of the same dimension.");
      return r;
    }),
  );
  const depth = 1 + Math.max(...parents.map((r) => r.depth ?? 0));
  if (depth > 8) throw new FusionError("Maximum fusion depth is eight.");
  const values = await Promise.all(
    parents.map(async (r) => {
      const data = await read(r.digest);
      if (data?.length !== n * n * 4 || hash(data) !== r.digest)
        throw new FusionError("Source tensor failed verification.");
      return new Float32Array(Uint8Array.from(data).buffer);
    }),
  );
  const start = performance.now();
  let result = values[0];
  if (op === "matmul") {
    for (const next of values.slice(1)) result = multiply(result, next, n);
  } else {
    for (let i = 0; i < result.length; i++) {
      let x = result[i];
      for (let k = 1; k < values.length; k++)
        x = op === "hadamard" ? x * values[k][i] : x + values[k][i];
      result[i] = op === "mean" ? x / values.length : x;
    }
  }
  if (!result.every(Number.isFinite))
    throw new FusionError("Float32 overflow. Try averaging instead.");
  const out = Buffer.from(result.buffer);
  return { out, base: out, depth, ms: performance.now() - start };
}
