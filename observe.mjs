import { tree } from "./public/tree.js";
import { hash } from "./engine.mjs";
export async function snapshot(records, events, settlements, read) {
  const samples = [...new Set(records.slice(0, 4).map((r) => r.digest))];
  const checks = await Promise.all(
    samples.map(async (d) =>
      Promise.all(
        [false, true].map(async (peer) => {
          try {
            const data = await read(d, peer);
            return !!data && hash(data) === d;
          } catch {
            return false;
          }
        }),
      ),
    ),
  );
  const counts = events.reduce(
    (a, [kind, ms]) => {
      a[kind]++;
      if (kind === "exact") a.saved += ms;
      return a;
    },
    { exact: 0, partial: 0, fresh: 0, saved: 0 },
  );
  const data = await tree(records);
  return {
    at: Date.now(),
    root: data.root,
    records,
    counts,
    settlements,
    sample: samples.map((digest, i) => ({
      digest,
      primary: checks[i][0],
      replica: checks[i][1],
    })),
  };
}
export function event({ record, state }) {
  return [
    state === "Exact hit"
      ? "exact"
      : state === "Intermediate hit"
        ? "partial"
        : "fresh",
    Math.round(record.ms * 1000) / 1000,
  ];
}
