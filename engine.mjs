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
function matrix(n, s) {
  const out = new Float32Array(n * n);
  for (let i = 0; i < out.length; i++) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    out[i] = s / 2147483648 - 1;
  }
  return out;
}
function multiply(a, b, n, transpose = false) {
  const c = new Float32Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      let sum = 0;
      for (let k = 0; k < n; k++)
        sum += a[i * n + k] * b[transpose ? j * n + k : k * n + j];
      c[i * n + j] = sum;
    }
  return c;
}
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
