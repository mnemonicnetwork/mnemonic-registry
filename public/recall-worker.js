import { matrix, multiply } from "./math.js";

async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function execute({ n, inputs, merge, records }, retrieve) {
  const start = performance.now();
  const ops = {
    product: n * n * (2 * n - 1),
    relu: n * n,
    square: n * n * (2 * n - 1),
    gram: n * n * (2 * n - 1),
  };
  const baseline = new Map(),
    memo = new Map(),
    trace = [];
  function count(op, seed) {
    baseline.set("product:" + seed, ops.product);
    baseline.set(op + ":" + seed, ops[op]);
  }
  function resolve(op, seed) {
    const key = op + ":" + seed;
    if (!memo.has(key)) memo.set(key, run(op, seed, key));
    return memo.get(key);
  }
  async function run(op, seed, key) {
    const id = await digest(
      new TextEncoder().encode(JSON.stringify({ version: 1, op, n, seed })),
    );
    const record = records.find((r) => r.id === id && r.price === 0);
    let reason = "Computed";
    if (record) {
      try {
        const bytes = await retrieve(id);
        if (
          bytes.byteLength !== n * n * 4 ||
          (await digest(bytes)) !== record.digest
        )
          throw Error();
        trace.push({
          key,
          id,
          digest: record.digest,
          status: "Verified reuse",
          ops: 0,
        });
        return new Float32Array(bytes);
      } catch {
        reason = "Fetch or hash failed · recomputed";
      }
    }
    let out;
    if (op === "product")
      out = multiply(matrix(n, seed), matrix(n, seed ^ 0x5a5a5a5a), n);
    else {
      const base = await resolve("product", seed);
      out =
        op === "relu"
          ? base.map((x) => Math.max(0, x))
          : multiply(base, base, n, op === "gram");
    }
    trace.push({ key, status: reason, ops: ops[op] });
    return out;
  }
  const [a, b] = await Promise.all(
    inputs.map(({ op, seed }) => {
      count(op, seed);
      return resolve(op, seed);
    }),
  );
  const out =
    merge === "multiply"
      ? multiply(a, b, n)
      : a.map((x, i) => (merge === "add" ? x + b[i] : x - b[i]));
  const cost = merge === "multiply" ? ops.product : n * n;
  trace.push({ key: merge, status: "Combined", ops: cost });
  const hash = await digest(out);
  return {
    n,
    inputs,
    merge,
    trace,
    hash,
    ms: performance.now() - start,
    full: [...baseline.values()].reduce((a, b) => a + b, cost),
    actual: trace.reduce((a, b) => a + b.ops, 0),
    out,
  };
}

if (typeof self !== "undefined" && typeof document === "undefined") {
  self.onmessage = async ({ data }) => {
    try {
      const result = await execute(data, async (id) => {
        const response = await fetch("/api/fetch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        });
        if (!response.ok) throw Error();
        return response.arrayBuffer();
      });
      self.postMessage(result, [result.out.buffer]);
    } catch (e) {
      self.postMessage({ error: e.message });
    }
  };
}
