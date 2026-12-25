import { encode } from "./delta.js";
import { unpack } from "./history.js";
import { digest } from "./plan.js";
import { multiply } from "./math.js";
const hash = (x) => digest(new TextEncoder().encode(JSON.stringify(x)));
export async function root(record, bytes) {
  const { id, digest: output, s } = record,
    n = s.n;
  const spec =
    s.version === 2
      ? { version: 2, op: s.op, n, inputs: s.inputs }
      : { version: 1, op: s.op, n, seed: s.seed };
  if (
    ![64, 128, 256, 512].includes(n) ||
    (await hash(spec)) !== id ||
    bytes.byteLength !== 4 * n * n ||
    (await digest(bytes)) !== output
  )
    throw Error("The matrix or fingerprint does not match the registry.");
  const input = new Float32Array(bytes);
  if (!input.every(Number.isFinite)) throw Error("Invalid matrix.");
  const receipt = { version: 1, id, output, n };
  return {
    receipt: { ...receipt, revision: await hash(receipt) },
    input,
    out: input,
  };
}
export async function branch(parent, { index, value, op }, fresh = false) {
  const { receipt: p, input, out } = parent,
    { n } = p;
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= n * n ||
    !Number.isFinite(value) ||
    !Number.isFinite(Math.fround(value)) ||
    !["identity", "relu", "square", "gram"].includes(op)
  )
    throw Error("Invalid fork parameters.");
  const before = p.inputHash || p.output;
  if ((await digest(input)) !== before || (await digest(out)) !== p.output)
    throw Error("Parent matrix mismatch.");
  const next = input.slice();
  next[index] = value;
  const changed = !Object.is(next[index], input[index]),
    same = op === (p.op || "identity");
  if (!changed && same)
    throw Error("Edit an input or switch the operation first.");
  const partial = same && !fresh;
  const cost = op === "identity" ? 0 : op === "relu" ? 1 : 2 * n - 1;
  let result,
    count = 0;
  if (op === "identity") result = next;
  else if (!partial) {
    result =
      op === "relu"
        ? next.map((x) => Math.max(0, x))
        : multiply(next, next, n, op === "gram");
    count = n * n;
  } else {
    result = out.slice();
    if (op === "relu") {
      result[index] = Math.max(0, next[index]);
      count = 1;
    } else {
      // X[r,c] affects row r of X² and column c. For XXᵀ both indices use r.
      const r = Math.floor(index / n),
        col = op === "gram" ? r : index % n;
      function update(i, j) {
        let sum = 0;
        for (let k = 0; k < n; k++)
          sum += next[i * n + k] * next[op === "gram" ? j * n + k : k * n + j];
        result[i * n + j] = sum;
        count++;
      }
      for (let j = 0; j < n; j++) update(r, j);
      for (let i = 0; i < n; i++) if (i !== r) update(i, col);
    }
  }
  if (!result.every(Number.isFinite))
    throw Error("Float32 overflow. Use a smaller value.");
  const receipt = {
    parent: p.revision,
    n,
    op,
    index,
    value: next[index] === 0 ? 0 : next[index],
    inputHash: await digest(next),
    output: await digest(result),
  };
  if (Object.is(next[index], -0)) throw Error("Use positive zero.");
  return {
    receipt: { ...receipt, revision: await hash(receipt) },
    input: next,
    out: result,
    full: cost * n * n,
    actual: count * cost,
    count,
  };
}
export async function verify(start, chain) {
  if (!Array.isArray(chain) || !chain.length || chain.length > 64)
    throw Error("Invalid receipt length.");
  let node = start;
  for (let i = 0; i < chain.length; i++) {
    if (i) node = await branch(node, chain[i], true);
    const expected = node.receipt,
      received = chain[i];
    if (
      Object.keys(expected).length !== Object.keys(received).length ||
      Object.entries(expected).some(([k, v]) => received[k] !== v)
    )
      throw Error("Receipt mismatch at revision " + i);
  }
  return node.receipt.revision;
}
if (typeof self !== "undefined" && typeof document === "undefined") {
  let nodes = new Map(),
    start;
  self.onmessage = async ({ data: d }) => {
    try {
      if (d.imported) {
        const prior = Array.from(nodes.values()).slice(1);
        const all = await unpack(start, [...prior, ...d.imported]);
        const added = all.slice(nodes.size);
        for (const item of added) nodes.set(item.receipt.revision, item);
        self.postMessage({ added });
        return;
      }
      if (d.chain) {
        self.postMessage({ verified: await verify(start, d.chain) });
        return;
      }
      const item = d.record
        ? await root(d.record, d.bytes)
        : await branch(nodes.get(d.parent), d);
      if (d.record) {
        start = item;
        nodes.clear();
      } else
        item.patch = await encode(
          new Uint8Array(nodes.get(d.parent).out.buffer),
          new Uint8Array(item.out.buffer),
        );
      nodes.set(item.receipt.revision, item);
      self.postMessage({ item });
    } catch (e) {
      self.postMessage({ error: e.message });
    }
  };
}
