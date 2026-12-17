# Network Observatory

[Dashboard](https://mnemonic-network.vercel.app/observatory.html) · [Public JSON](https://mnemonic-network.vercel.app/api/observatory)

Production uses two private Vercel Blob stores. The primary owns the registry, invoices, settlement records and telemetry. A second store replicates tensor blocks. SQLite only runs in the local server. A primary catalog outage can prevent reads even when the replica is healthy.

## Reading the counters

- Unique results and the 14-day UTC history come from published manifests. Mean times cover computation, excluding network and persistence.
- Each successful production run attempts to write one anonymous event. Direct downloads do not count. Telemetry is best effort, includes tests, and was not backfilled. The first recorded exact hit was a deployment smoke test. The local server keeps up to 5,000 events in memory.
- Cache hit rate divides exact plus intermediate hits by recorded runs. Time avoided sums original kernel durations for exact hits, excluding intermediate hits. This is a proxy, not measured user latency.
- Storage totals deduplicate intermediate and output hashes. Up to four newest output digests are read from each store and SHA-256 checked without repair. A failed read counts as a mismatch. Use Storage to explicitly check and repair a record.
- Settlements use the finalized payment records created during paid retrieval and original invoice prices. Only signature and lamports are returned. This excludes transfers never submitted for redemption.
- The production readout uses up to 5,000 run entries and 100 settlement entries in storage listing order. The API flags truncated sets. The write log continues growing. Responses can be cached for 60 seconds plus 120 seconds of stale revalidation. The registry is read separately from the event list. This is not an atomic ledger.

## Reproduce a proof

Download a JSON proof and save the displayed root separately. For the checked-in snapshot use

```sh
node scripts/check-proof.mjs evidence/manifest.json 6b501fd0c152af380512f198457330781d24c7c4c265d74c0a1bda62be18ce4f
```

Sort by hexadecimal workload fingerprint. Each leaf is SHA-256 of UTF-8 `leaf:` followed by compact JSON of [id, version, op, n, seed, intermediate digest, output digest, byte size, lamports, owner]. Each parent hashes UTF-8 `node:` followed by the two lowercase hex digests, duplicating an odd final node. A path bit of 1 puts the sibling on the left. The empty root is null.

The root is computed from registry contents and can change on publication. It is **not** anchored on Solana. A proof authenticates membership relative to a trusted snapshot, not computational correctness, author identity or availability. Recompute the output to test correctness.
