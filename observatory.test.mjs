import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { tree, verify } from "./public/tree.js";
import { hash, compute, spec, idOf } from "./engine.mjs";
import { snapshot, event } from "./observe.mjs";
test("32 deterministic randomized workloads agree with Python before and after reuse", () => {
  const lines = execFileSync("python3", ["scripts/properties.py"], {
    encoding: "utf8",
  })
    .trim()
    .split("\n");
  assert.equal(lines.length, 32);
  for (const line of lines) {
    const [seed, op, expected] = JSON.parse(line),
      s = spec({ seed, op, n: 64 });
    const { base, out } = compute(s);
    assert.equal(hash(out), expected);
    assert.deepEqual(compute(s, base).out, out);
  }
});
test("order-independent snapshots and tamper rejection for singleton, odd and even trees", async () => {
  const records = Array.from({ length: 9 }, (_, i) => {
    const s = spec({ seed: i + 1, n: 64, op: "product" }),
      d = hash(compute(s).out);
    return {
      s,
      id: idOf(s),
      digest: d,
      mid: d,
      size: 16384,
      price: 0,
      owner: null,
    };
  });
  assert.equal((await tree([])).root, null);
  for (let n = 1; n <= 9; n++) {
    const rows = records.slice(0, n),
      index = await tree(rows);
    assert.equal(index.root, (await tree(rows.reverse())).root);
    for (let j = 0; j < n; j++) {
      const p = index.proof(j);
      assert(await verify(p, index.root));
      assert(!(await verify(p, hash("fake"))));
      if (p.path.length) {
        const clone = structuredClone(p);
        clone.path[0][1] = hash("replacement");
        assert(!(await verify(clone, index.root)));
      }
      p.entry = [...p.entry];
      p.entry[8] = 1;
      assert(!(await verify(p, index.root)));
    }
  }
});
test("sample fails closed during outage and corruption", async () => {
  const s = spec({ seed: 1, n: 64, op: "relu" }),
    { base, out } = compute(s);
  const record = {
    id: idOf(s),
    s,
    mid: hash(base),
    digest: hash(out),
    size: out.length,
    price: 0,
    owner: null,
    ms: 12,
  };
  const r = await snapshot(
    [record],
    [event({ record, state: "Exact hit" })],
    [],
    (_, p) => {
      if (p) throw Error("offline");
      return base;
    },
  );
  assert.deepEqual(r.sample, [
    { digest: record.digest, primary: false, replica: false },
  ]);
  assert.equal(r.counts.saved, 12);
});
