export async function sha(text) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export function manifest({ id, s, mid, digest, size, price, owner }) {
  return [
    id,
    s.version,
    s.op,
    s.n,
    s.inputs ?? s.seed,
    mid,
    digest,
    size,
    price,
    owner,
  ];
}
const leaf = (m) => sha("leaf:" + JSON.stringify(m));
const parent = (a, b) => sha("node:" + a + b);
export async function tree(records) {
  const rows = records
    .map(manifest)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const layers = [await Promise.all(rows.map(leaf))];
  while (layers.at(-1).length > 1) {
    const xs = layers.at(-1);
    layers.push(
      await Promise.all(
        xs
          .filter((_, i) => i % 2 === 0)
          .map((a, i) => parent(a, xs[2 * i + 1] ?? a)),
      ),
    );
  }
  const root = layers.at(-1)[0] ?? null;
  return {
    root,
    rows,
    proof(index) {
      if (!Number.isInteger(index) || !rows[index])
        throw Error("Unknown manifest");
      const entry = rows[index];
      const path = layers.slice(0, -1).map((xs) => {
        const step = [index % 2, xs[index ^ 1] ?? xs[index]];
        index = Math.floor(index / 2);
        return step;
      });
      return { root, entry, path };
    },
  };
}
export async function verify({ entry, path, root }, trusted) {
  if (root !== trusted || !Array.isArray(entry) || entry.length !== 10)
    return false;
  const [id, version, op, n, seed] = entry;
  const spec =
    version === 2 ? { version, op, n, inputs: seed } : { version, op, n, seed };
  if ((await sha(JSON.stringify(spec))) !== id) return false;
  let h = await leaf(entry);
  for (const [right, x] of path) {
    if (![0, 1].includes(right) || !/^[a-f0-9]{64}$/.test(x)) return false;
    h = await (right ? parent(x, h) : parent(h, x));
  }
  return h === trusted;
}
