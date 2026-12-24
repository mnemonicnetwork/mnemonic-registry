import { digest } from "./plan.js";
// MD01, encoding, parent SHA-256, child SHA-256, then ordered word replacements.
const header = 69;
function words(bytes) {
  if (
    !(bytes instanceof Uint8Array) ||
    ![64, 128, 256, 512].includes(Math.sqrt(bytes.length / 4))
  )
    throw Error("Expected a 64, 128, 256 or 512 square Float32 matrix.");
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  for (let i = 0; i < bytes.length; i += 4)
    if (!Number.isFinite(v.getFloat32(i, true)))
      throw Error("Matrix contains non-finite values.");
  return v;
}
const binary = (hex) =>
  Uint8Array.from(hex.match(/../g), (x) => parseInt(x, 16));
const hex = (b) =>
  Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export async function encode(base, child) {
  const a = words(base),
    b = words(child);
  if (base.length !== child.length)
    throw Error("Matrices must have equal dimensions.");
  const indices = [];
  for (let i = 0; i < base.length; i += 4)
    if (a.getUint32(i) !== b.getUint32(i)) indices.push(i / 4);
  const mask = indices.length * 4 > base.length / 32;
  const patch = new Uint8Array(
    header + indices.length * (mask ? 4 : 8) + (mask ? base.length / 32 : 0),
  );
  patch.set([77, 68, 48, 49, +mask]);
  patch.set(binary(await digest(base)), 5);
  patch.set(binary(await digest(child)), 37);
  let pos = header + (mask ? base.length / 32 : 0);
  const view = new DataView(patch.buffer);
  for (const i of indices) {
    if (mask) patch[header + (i >> 3)] |= 1 << i % 8;
    else {
      view.setUint32(pos, i, true);
      pos += 4;
    }
    patch.set(child.subarray(i * 4, i * 4 + 4), pos);
    pos += 4;
  }
  return patch;
}
export async function restore(base, patch, expected) {
  const a = words(base);
  if (
    !(patch instanceof Uint8Array) ||
    patch.length < header ||
    patch.length > header + base.length + base.length / 32 ||
    hex(patch.slice(0, 4)) !== "4d443031" ||
    patch[4] > 1
  )
    throw Error("Invalid Memory Delta file.");
  if ((await digest(base)) !== hex(patch.slice(5, 37)))
    throw Error("Parent SHA-256 mismatch.");
  const child = base.slice(),
    mask = patch[4],
    indices = [],
    v = new DataView(patch.buffer, patch.byteOffset, patch.length);
  let pos = header + (mask ? base.length / 32 : 0);
  function apply(i) {
    if (
      pos + 4 > patch.length ||
      i >= base.length / 4 ||
      i <= indices.at(-1) ||
      v.getUint32(pos) === a.getUint32(i * 4)
    )
      throw Error("Invalid delta entry.");
    indices.push(i);
    child.set(patch.subarray(pos, pos + 4), i * 4);
    pos += 4;
  }
  if (mask) {
    for (let i = 0; i < base.length / 4; i++)
      if (patch[header + (i >> 3)] & (1 << i % 8)) apply(i);
  } else
    while (pos + 8 <= patch.length) {
      pos += 4;
      apply(v.getUint32(pos - 4, true));
    }
  if (
    pos !== patch.length ||
    Boolean(mask) !== indices.length * 4 > base.length / 32
  )
    throw Error("Malformed patch length or encoding.");
  words(child);
  const hash = await digest(child);
  if (hash !== hex(patch.slice(37, 69)) || (expected && hash !== expected))
    throw Error("Child SHA-256 mismatch.");
  return { child, indices, hash };
}
