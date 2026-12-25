import { digest } from "./plan.js";
import { restore } from "./delta.js";
const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
export async function rewind(parent, { receipt: r, patch }) {
  const { revision, ...body } = r;
  const { n, index, value, op } = r;
  if (
    r.parent !== parent.receipt.revision ||
    n !== parent.receipt.n ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= n * n ||
    !Number.isFinite(value) ||
    Math.fround(value) !== value ||
    !["identity", "square", "relu", "gram"].includes(op) ||
    Object.keys(body).length !== 7 ||
    !r.output ||
    (await digest(new TextEncoder().encode(JSON.stringify(body)))) !== revision
  )
    throw Error("Invalid revision or parent link.");
  const input = parent.input.slice();
  input[index] = value;
  if ((await digest(input)) !== r.inputHash)
    throw Error("Restored input mismatch.");
  const { child } = await restore(bytes(parent.out), patch, r.output);
  return { receipt: r, patch, input, out: new Float32Array(child.buffer) };
}
export async function unpack(root, entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 63)
    throw Error("Invalid history length.");
  const items = new Map([[root.receipt.revision, root]]);
  for (const entry of entries) {
    const parent = items.get(entry.receipt.parent);
    if (!parent || items.has(entry.receipt.revision))
      throw Error("Missing parent or duplicate revision.");
    const item = await rewind(parent, entry);
    items.set(entry.receipt.revision, item);
  }
  return Array.from(items.values());
}
export function differences(a, b) {
  if (a.length !== b.length) throw Error("Unequal matrix sizes.");
  let count = 0,
    max = 0,
    index = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) {
      const distance = Math.abs(a[i] - b[i]);
      if (!count || distance > max) {
        max = distance;
        index = i;
      }
      count++;
    }
  }
  return { count, max, index };
}
