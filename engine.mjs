import { matrix, multiply } from "./public/math.js";
import { createHash } from "node:crypto";
export const hash = (data) => createHash("sha256").update(data).digest("hex");
export function spec({ op, n, seed }) {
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
