async function hash(...parts) {
  const bytes = new TextEncoder().encode(
    JSON.stringify(["mnemo/v1", ...parts]),
  );
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
function leaf(h, i, r) {
  return hash("leaf", h, i, r.block, r.hash, r.tx, r.id, r.digest, r.parents);
}
export async function batch({ chainId, contract, blocks, records }) {
  if (!records.length) throw Error("Empty batch");
  const end = blocks.at(-1);
  const header = [
    chainId,
    contract,
    blocks[0].hash,
    end.number,
    end.hash,
    records.length,
  ];
  const levels = [await Promise.all(records.map((r, i) => leaf(header, i, r)))];
  while (levels.at(-1).length > 1) {
    const row = levels.at(-1),
      next = [];
    for (let i = 0; i < row.length; i += 2)
      next.push(hash("branch", row[i], row[i + 1] ?? row[i]));
    levels.push(await Promise.all(next));
  }
  return {
    root: levels.at(-1)[0],
    header,
    proofs: records.map((_, index) => ({
      index,
      path: levels.slice(0, -1).map((row, k) => {
        const i = index >> k;
        return row[i ^ 1] ?? row[i];
      }),
    })),
  };
}
export async function verify(root, header, r, { index, path }) {
  let n = header[5],
    i = index;
  if (
    !Number.isSafeInteger(n) ||
    n < 1 ||
    !Number.isInteger(i) ||
    i < 0 ||
    i >= n ||
    path.length !== Math.ceil(Math.log2(n))
  )
    return false;
  let v = await leaf(header, i, r);
  for (const sibling of path) {
    if (i === n - 1 && n % 2 && sibling !== v) return false;
    v =
      i % 2
        ? await hash("branch", sibling, v)
        : await hash("branch", v, sibling);
    i = Math.floor(i / 2);
    n = Math.ceil(n / 2);
  }
  return v === root;
}
