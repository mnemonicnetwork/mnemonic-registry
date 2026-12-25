# Mnemonic Network
[Network Observatory](https://mnemonic-network.vercel.app/observatory.html) · [Metrics and proof format](OBSERVATORY.md) · [Benchmarks](evidence/)

Production uses two private Vercel Blob stores. SQLite is local only. Run `npm run coverage` with Node 24 and Python 3 for differential and recovery tests.


[![Verify](https://github.com/mnemonicnetwork/mnemonic-registry/actions/workflows/verify.yml/badge.svg)](https://github.com/mnemonicnetwork/mnemonic-registry/actions/workflows/verify.yml)
[Live application](https://mnemonic-network.vercel.app/) · [Registry](https://mnemonic-network.vercel.app/#registry) · [Protocol](https://mnemonic-network.vercel.app/#protocol) · [Mainnet health](https://mnemonic-network.vercel.app/api/health)

**Compute once. Reuse the result.** Mnemonic Network is a working registry for deterministic matrix jobs. It identifies a workload before running it, reuses matching outputs or intermediate products, and lets a browser verify the bytes it retrieves.

Select **Try a free lookup** on the homepage. It fetches a saved 256 × 256 matrix product and checks its SHA-256 digest in your browser. No wallet is required.

## Check the evidence

[Reproduce the benchmark](evidence/README.md) or run `python3 scripts/reference.py --live` without installing any npm dependencies. A separate Python implementation compares all 262,144 bytes of a public matrix product with a locally computed reference.

In a local 512 × 512 ReLU benchmark, median fresh computation took 227.84 ms. Reading and verifying the cached product before applying ReLU took 3.95 ms. Reading and verifying the final result took 0.45 ms. These figures exclude network and payment latency.

## What is running

The service supports seeded matrix multiplication, ReLU, Gram matrices and matrix squaring. Publishers can list a new computation for free or sign a price in SOL. Paid retrieval uses a direct Solana mainnet transfer and a unique invoice memo. Storage and execution are off-chain and operator-managed. There is no custom on-chain program.

## Run locally

Use Node.js 24 on a little-endian machine. No API keys are required for local free jobs.

```sh
git clone https://github.com/mnemonicnetwork/mnemonic-registry.git
cd mnemonic-network
npm ci
npm run build
npm test
npm start
```

Open [localhost](http://127.0.0.1:8941/). The server starts a second loopback process on port 8942 and seeds the local SQLite registry. The generated files and database stay outside Git.

## Reproduce a cache hit

Submit these jobs in order on a fresh local installation. The second job reuses the product from the first. The third returns the saved ReLU output.

```sh
for op in product relu relu; do
  curl -fsS http://127.0.0.1:8941/api/run \
    -H 'Content-Type: application/json' \
    -d "{\"op\":\"$op\",\"n\":128,\"seed\":7301}"
  echo
done
```

| Command | What it checks |
| --- | --- |
| `npm test` | Cache behavior, corrupted block recovery, malformed jobs, publisher signatures, invoice validation and unsigned wallet instructions |
| `npm run verify` | Recompute the reference product locally and check the expected input and output digests |
| `npm run verify -- --live` | Also fetch the public result and check the mainnet genesis hash. No signing or spending |

### Reference vector

```json
{"version":1,"op":"product","n":256,"seed":42}
```

| Field | Expected value |
| --- | --- |
| Fingerprint | `6187faab83516b558f2722e75d3cf93d55a8bace2d5addacfc8480f9f52d54cb` |
| Output SHA-256 | `71e6fddc06128ec2350b98c315e5fa7a8df2504dfd68a9fb117510c30b3cbe5c` |
| Encoding | 262,144 bytes of little-endian float32, row-major |

[Inspect the live record](https://mnemonic-network.vercel.app/#registry/6187faab83516b558f2722e75d3cf93d55a8bace2d5addacfc8480f9f52d54cb)

## Architecture

```mermaid
flowchart LR
  A[Job specification] --> B{Fingerprint lookup}
  B -->|Hit| C[Stored output]
  B -->|Miss| D{Available product?}
  D -->|No| E[Multiply A and B]
  D -->|Yes| F[Apply operator]
  E --> F
  F --> C
  C --> G{Access}
  G -->|Free| H[Browser hash check]
  G -->|Paid| I[Finalized transfer and signed access]
  I --> H
```

- [Engine](engine.mjs) normalizes operator, dimension and seed into ordered JSON. SHA-256 identifies the requested job separately from its output. Inputs use a 32-bit linear congruential generator. Each dot product accumulates in float64 and rounds to float32.
- [Local service](server.mjs) stores manifests in SQLite and data in hash-addressed files. The [peer](peer.mjs) provides a second copy. Two local processes share one machine and failure domain.
- [Cloud API](api/%5Baction%5D.js) and [storage](cloud.mjs) use two private Vercel Blob stores. Both keep tensor blocks. The primary holds the catalog and settlement records.
- [Wallet](wallet.js) prepares the transaction. [Payment checks](payments.mjs) validate signatures, buyer, recipient, amount and memo. Access is checked against a finalized transaction.
- [Web app](public/app.js) renders the registry and interactive views, and verifies retrieved files with Web Crypto.

## Deployment

Use the included Vercel configuration. Set production secrets in the hosting dashboard. Never commit their values.

| Variable | Use |
| --- | --- |
| BLOB_READ_WRITE_TOKEN | Primary private store |
| REPLICA_READ_WRITE_TOKEN | Second private store in a separate region |
| SOLANA_RPC | Optional Solana mainnet RPC override |
| PEER_URL and PEER_KEY | Optional local deployment with an authenticated replica over a trusted tunnel |

New cloud stores start empty. Publish a free job in Compute before trying the homepage lookup. A production health check uses GET /api/health. The local server exposes the registry, run, check, invoice and fetch endpoints.

## Limits and trust

Workloads are public and reproducible. Payment buys a stored result, not exclusive access to the mathematics. A digest detects changed bytes relative to a manifest. It cannot prove that an untrusted publisher computed the correct answer. Independently recompute when correctness matters.

The operator controls the catalog and payment records. No escrow or automatic refunds are provided. Keep your invoice and transaction signature. Avoid paying twice if a confirmation is delayed. The automated suite does not transfer funds or certify a live paid retrieval.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for changes and [SECURITY.md](SECURITY.md) for private reporting. Original code is under the [ISC license](LICENSE). The build copies Newsreader and IBM Plex Mono together with their SIL Open Font Licenses from Fontsource. Third-party dependencies retain their own licenses.

### Memory Mining and Recall-to-Burn

Open /#mining or GET /api/mining. Plan 1 listings sign the fee terms. Use multiples of 20 lamports for exact allocation. Older signed entries retain full publisher payout. A 0.01 SOL purchase sends 0.007 to the publisher and three transfers of 0.0015, 0.001 and 0.0005 SOL to the shared operator wallet DebXYMH8qdcLXpjAAx9Gna2pbTGDNAaEB9mg8UbxgnDy. The three amounts account for buybacks, storage and treasury respectively. The operator controls the wallet and manually distributes storage rewards. These amounts are accounting allocations without on-chain segregation.

Discovery uses 4 log2(1 + unique paying wallets) + 2 log2(1 + verified buyer–record pairs) + average fraction of available digest-checked replicas + log2(1 + estimated MFLOPs avoided). Each pair counts once. A verified reuse is a paid server retrieval with a matching SHA-256 digest. Actual downstream usage, identities and time saved cannot be inferred. Estimates assume full matrix recomputation, counting two operations per multiply-add. Wallet splitting can affect rankings. Ranking never increases payout or issues tokens.

Reserve operations require manual wallet approval. Reconcile outstanding swaps before spending. Only use SOL allocated to this project. The dashboard recognizes direct Jupiter V6 swaps with an explicit native SOL wrap and one checked wrapped SOL input transfer. Paste a finalized signature to prepare a checked burn for the exact increase in MNEMO (UTeNEHXhncRaZJ1kkrD92UZYAekEiTx1twSRKWiecpu). Verify again after finalization. Preserve both signatures and use one operator session. If interrupted, check the wallet before retrying. The two transactions are separate. Unregistered swaps do not reduce the displayed allocation. Cloud reporting stops at 500 receipts and disables reconciliation if truncated.

### Memory Lineage

[Explore the graph](https://mnemonicsol.network/#lineage) or open a registry entry and select Lineage. Select input A or B to see its generator seed and the first four Float32 samples. The center node represents P = A × B, even when the product exists only as an intermediate. Select a derived output to inspect its operation, SHA-256 digest and record. Filter the ranked list by seed, fingerprint or digest.

The graph groups versioned workloads by seed, dimension, base fingerprint and intermediate digest. A green path requires an Intermediate hit recorded at publication. Each such hit avoids one dense matrix multiplication, estimated at 2n³ FLOPs. Rankings count distinct workload fingerprints and break ties by avoided work. Counts exclude repeat downloads, exact cache hits and audits. Estimates describe algorithmic work, not measured energy or time.

### [Partial Recall](https://mnemonicsol.network/#recall)

Combine two workloads by addition, subtraction or matrix multiplication in a browser worker. For each branch the worker looks up the exact versioned fingerprint, then its product if needed. Only free registry results are fetched. The worker checks Float32 byte length and SHA-256 against the registry before reuse. A missing or invalid result falls back to local execution. Shared steps execute once per request. Combined results stay local and can be exported with a JSON trace.

The operation baseline counts each distinct step once, including the final merge. A matrix product counts n²(2n−1) arithmetic operations, and ReLU or elementwise addition/subtraction counts n². The optional full run independently computes the result from seeds and compares digests. Timing includes retrieval and verification but excludes worker startup and registry loading. The optional SOL estimate uses your own rate per billion skipped operations. No payment is made.

### Memory Fusion

[Open Memory Fusion](https://mnemonicsol.network/#fusion) or [try it locally](http://127.0.0.1:8941/#fusion) after running npm start.
Select two to four distinct, open Float32 records with matching dimensions.
Publishing creates a reusable record. Repeating an identical recipe opens the
existing record without changing ownership or price. A paid listing needs the
publisher's signature and cannot be used as a fusion input.

POST /api/run accepts a version 2 recipe with version, op, n and inputs (the
ordered array of source fingerprints). Operations are sum, mean, hadamard
(element-wise multiplication) and matmul (left to right with Float32 output
after each multiplication). Inputs are fetched by the server and checked for
expected dimensions, byte length and SHA-256. Nonfinite results are rejected.
The recipe fingerprint is SHA-256 of the compact JSON in the field order above.
The separate output digest identifies the raw Float32 bytes. Source order
matters even for commutative operations.

Use Registry to inspect, verify, download, export ancestry or start a new
fusion. The ancestry export includes all referenced records once, with shared
branches linked by ID. Verification recomputes the selected operation from
verified direct parents. Inspect each parent for its own verification. Fusion
depth is limited to eight. In Observatory v2 manifests, the ordered input IDs
occupy the original seed slot. Version 1 proofs retain their original encoding.

### Memory Delta

Open [Memory Delta](https://mnemonicsol.network/#delta) from a completed Memory Fork or supply two same-size Float32 matrices. Save the parent once and retain the child patch. Restore with the original parent and the .mdelta file. Compare against the child SHA-256 from an independent receipt when importing a patch. Embedded hashes alone do not establish who made a file.

MD01 stores a four-byte magic, a one-byte encoding and two 32-byte SHA-256 digests. Encoding 0 stores ascending little-endian uint32 cell indices paired with four raw replacement bytes. Encoding 1 stores a row-major bit mask (low bit first) followed by replacement words in cell order. The smaller encoding wins, with ties going to 0. Savings compare patch bytes including metadata with a full child, assuming the parent is already available. Files stay local and registry storage remains unchanged.

### Memory Time Machine

Open [the timeline](https://mnemonicsol.network/#timeline) and choose **Fork this revision**. Run a fork and return to the timeline. Scrub through revisions or compare siblings using the two selectors. Revision numbers reflect creation order in the session. The parent label identifies the actual dependency.

**Restore .f32** applies Memory Delta patches along the selected path and checks the input, output and revision hashes. **Verify full replay** independently recomputes the path from the registry source. A matching hash alone does not prove the calculation was correct.

Save history before leaving the page or changing sources. The JSON archive holds receipts and patches for up to 63 forks, excluding the root. To reopen it, load the same source first, supplying your retrieved matrix for paid records. Keep archives private. Local histories are not published or synced to other devices.
