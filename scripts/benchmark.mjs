import { compute, hash } from "../engine.mjs";
import { strict as assert } from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const dir = mkdtempSync(join(tmpdir(), "mnemonic-bench-"));
const runs = 15;
const timings = [];
try {
  for (const n of [64, 128, 256, 512]) {
    const spec = { op: "relu", n, seed: 42 };
    const { base, out } = compute(spec);
    const expected = hash(out);
    for (const data of [base, out]) writeFileSync(join(dir, hash(data)), data);
    const mid = hash(base);
    function verified(d) {
      const data = readFileSync(join(dir, d));
      assert.equal(hash(data), d);
      return data;
    }
    const cases = {
      fresh: () => hash(compute(spec).out),
      intermediate: () => hash(compute(spec, verified(mid)).out),
      exact: () => {
        verified(expected);
        return expected;
      },
    };
    const results = { n, expected };
    for (const [name, fn] of Object.entries(cases)) {
      const times = [];
      for (let i = -3; i < runs; i++) {
        const start = performance.now();
        const digest = fn();
        const elapsed = performance.now() - start;
        assert.equal(digest, expected);
        if (i >= 0) times.push(elapsed);
      }
      times.sort((a, b) => a - b);
      results[name] = {
        median_ms: times[Math.floor(runs / 2)],
        samples_ms: times,
      };
    }
    timings.push(results);
  }
  console.log(
    JSON.stringify(
      {
        platform: process.platform,
        arch: process.arch,
        node: process.version,
        runs,
        timings,
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
