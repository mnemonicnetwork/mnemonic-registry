// Independent Float32 reference implementation. No imports from the registry.
const sha = async (bytes) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
function input(n, seed) {
  const a = new Float32Array(n * n);
  for (let i = 0; i < a.length; i++) {
    seed = (1664525 * (seed >>> 0) + 1013904223) >>> 0;
    a[i] = seed / 2 ** 31 - 1;
  }
  return a;
}
function product(a, b, n, gram = false) {
  const result = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < n; k++) {
      const v = a[i * n + k];
      for (let j = 0; j < n; j++)
        result[i * n + j] += v * b[gram ? j * n + k : k * n + j];
    }
  return new Float32Array(result);
}
export async function audit(bundle, report, inputs) {
  const { blocks, records } = bundle;
  if (
    bundle.chainId !== report.chainId ||
    bundle.contract !== report.contract ||
    blocks.length !== report.restore.height + 1
  )
    throw Error("Wrong chain or incomplete block range");
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (
      b.number !== i ||
      !/^0x[a-f0-9]{64}$/.test(b.hash) ||
      (i ? b.parent !== blocks[i - 1].hash : b.hash !== report.genesis)
    )
      throw Error("Broken block link at " + i);
  }
  for (const cp of [report.batch, report.restart, report.restore])
    if (blocks[cp.height].hash !== cp.hash)
      throw Error("Fork at checkpoint " + cp.height);
  if (records.length !== report.receipts.length || !records.length)
    throw Error("Incomplete log history");
  const specs = new Map(inputs.map((r) => [r.id, r.s])),
    results = new Map();
  for (const [i, r] of records.entries()) {
    const { id, block, parents, s } = r;
    if (results.has(id) || !specs.has(id))
      throw Error("Missing or duplicate workload");
    for (const key of ["id", "block", "hash", "tx", "digest"])
      if (r[key] !== report.receipts[i][key])
        throw Error("Receipt mismatch: " + key);
    if (
      blocks[block]?.hash !== r.hash ||
      !blocks[block].transactions.includes(r.tx)
    )
      throw Error("Transaction missing at block " + block);
    if (
      JSON.stringify(s) !== JSON.stringify(specs.get(id)) ||
      (await sha(new TextEncoder().encode(JSON.stringify(s)))) !== id
    )
      throw Error("Fingerprint mismatch");
    if (JSON.stringify(s.inputs ?? []) !== JSON.stringify(parents))
      throw Error("Parent list mismatch");
    const { op, n, seed } = s;
    if (![64, 128, 256, 512].includes(n)) throw Error("Invalid size");
    let out;
    if (
      s.version === 1 &&
      ["product", "relu", "gram", "square"].includes(op) &&
      Number.isInteger(seed) &&
      seed > 0 &&
      seed <= 2147483647
    ) {
      const base = product(input(n, seed), input(n, seed ^ 0x5a5a5a5a), n);
      out =
        op === "product"
          ? base
          : op === "relu"
            ? base.map((x) => Math.max(0, x))
            : product(base, base, n, op === "gram");
    } else if (
      s.version === 2 &&
      ["sum", "mean", "hadamard", "matmul"].includes(op)
    ) {
      const a = parents.map((p) => results.get(p));
      if (
        a.length < 2 ||
        a.length > 4 ||
        new Set(parents).size !== a.length ||
        a.some((v) => v?.length !== n * n)
      )
        throw Error("Missing dependency");
      out =
        op === "matmul"
          ? a.reduce((x, y) => product(x, y, n))
          : a[0].map((v, j) => {
              for (let k = 1; k < a.length; k++)
                v = op === "hadamard" ? v * a[k][j] : v + a[k][j];
              return op === "mean" ? v / a.length : v;
            });
    } else throw Error("Unsupported operation");
    if ((await sha(out)) !== r.digest)
      throw Error("Computed output differs at block " + block);
    results.set(id, out);
  }
  return results.size;
}
