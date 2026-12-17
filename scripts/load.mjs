import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { compute, hash } from "../engine.mjs";
import { once } from "node:events";
import { availableParallelism } from "node:os";
if (!isMainThread) {
  parentPort.on("message", (seed) =>
    parentPort.postMessage(hash(compute({ op: "gram", seed, n: 128 }).out)),
  );
  parentPort.postMessage("ready");
} else {
  const samples = [],
    expected = [];
  for (const concurrency of [1, 2, 4, 8]) {
    const pool = Array.from(
      { length: concurrency },
      () => new Worker(new URL(import.meta.url)),
    );
    await Promise.all(pool.map((w) => once(w, "message")));
    const run = async (w, seed) => {
      const result = once(w, "message");
      w.postMessage(seed);
      return (await result)[0];
    };
    await Promise.all(pool.map((w) => run(w, 999)));
    const times = [];
    let peak = process.memoryUsage.rss(),
      next = 1;
    const start = performance.now();
    await Promise.all(
      pool.map(async (w) => {
        while (next <= 64) {
          const seed = next++,
            t = performance.now(),
            result = await run(w, seed);
          times.push(performance.now() - t);
          if (concurrency === 1) expected[seed] = result;
          if (expected[seed] !== result) throw Error("Output mismatch");
          peak = Math.max(peak, process.memoryUsage.rss());
        }
      }),
    );
    const elapsed = performance.now() - start;
    times.sort((a, b) => a - b);
    samples.push({
      concurrency,
      jobsPerSecond: 64000 / elapsed,
      p50Ms: times[31],
      p95Ms: times[60],
      peakSampledRSS: peak,
      latenciesMs: times,
    });
    await Promise.all(pool.map((w) => w.terminate()));
  }
  console.log(
    JSON.stringify(
      {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        parallelism: availableParallelism(),
        samples,
      },
      null,
      2,
    ),
  );
}
