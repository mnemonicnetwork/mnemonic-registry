import { matrix, multiply } from "./math.js";
export async function digest(bytes) {
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(h), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export function step({ op, n, seed }, base) {
  if (op === "product")
    return multiply(matrix(n, seed), matrix(n, seed ^ 0x5a5a5a5a), n);
  if (op === "relu") return base.map((x) => Math.max(0, x));
  return multiply(base, base, n, op === "gram");
}
export async function compile(n, requests, records, fetchBytes) {
  if (
    ![64, 128, 256, 512].includes(n) ||
    requests.length < 2 ||
    requests.length > 16
  )
    throw Error("Choose 2–16 requests and a supported size.");
  const nodes = new Map(),
    outputs = [],
    open = new Map(records.filter((r) => r.price === 0).map((r) => [r.id, r]));
  const cost = (op) => n * n * (op === "relu" ? 1 : 2 * n - 1);
  function add(op, seed) {
    const key = op + ":" + seed;
    if (!nodes.has(key)) {
      const parent = op === "product" ? null : add("product", seed);
      nodes.set(key, { key, parent, op, n, seed, cost: cost(op), requests: 0 });
    }
    const node = nodes.get(key);
    node.requests++;
    return key;
  }
  let original = 0;
  for (const { op, seed } of requests) {
    if (
      !["product", "relu", "square", "gram"].includes(op) ||
      !Number.isInteger(seed) ||
      seed < 1 ||
      seed > 2147483647
    )
      throw Error("Invalid operation or seed.");
    outputs.push(add(op, seed));
    original += cost(op) + (op === "product" ? 0 : cost("product"));
  }
  // Verify from outputs towards inputs so a cache hit prunes unused parents.
  const pending = new Map();
  function visit(key) {
    if (!pending.has(key)) pending.set(key, resolve(nodes.get(key)));
    return pending.get(key);
  }
  async function resolve(node) {
    const { op, seed, parent } = node;
    node.id = await digest(
      new TextEncoder().encode(JSON.stringify({ version: 1, op, n, seed })),
    );
    const r = open.get(node.id);
    if (r) {
      try {
        const bytes = await fetchBytes(node.id);
        if (
          bytes.byteLength !== 4 * n * n ||
          (await digest(bytes)) !== r.digest
        )
          throw Error();
        node.out = new Float32Array(bytes);
        node.hash = r.digest;
        node.wave = 0;
        return 0;
      } catch {
        node.fallback = true;
      }
    }
    node.wave = parent ? 1 + (await visit(parent)) : 1;
    return node.wave;
  }
  await Promise.all(outputs.map(visit));
  const tasks = [...nodes.values()]
    .filter((t) => pending.has(t.key))
    .sort((a, b) => a.wave - b.wave);
  const unique = [...nodes.values()].reduce((s, t) => s + t.cost, 0);
  const optimized = tasks.reduce((s, t) => s + (t.wave ? t.cost : 0), 0);
  return {
    original,
    optimized,
    duplicates: outputs.length - new Set(outputs).size,
    sharedSavings: original - unique,
    cacheSavings: unique - optimized,
    tasks,
    outputs,
  };
}
export async function executePlan(plan, run, limit = 4) {
  const lookup = new Map(plan.tasks.map((t) => [t.key, t]));
  const work = plan.tasks.filter((t) => t.wave);
  for (const wave of new Set(work.map((t) => t.wave))) {
    const queue = work.filter((t) => t.wave === wave);
    await Promise.all(
      Array.from({ length: Math.min(limit, queue.length) }, async (_, lane) => {
        while (queue.length) {
          const t = queue.shift();
          t.out = await run(
            { op: t.op, n: t.n, seed: t.seed },
            lookup.get(t.parent)?.out,
            lane,
          );
          t.hash = await digest(t.out);
        }
      }),
    );
  }
  return plan.outputs.map((k) => lookup.get(k));
}
