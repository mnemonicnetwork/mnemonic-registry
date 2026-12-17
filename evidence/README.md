# Verification evidence

## Independent implementation

Run `python3 scripts/reference.py --live` from the repository root. It generates both input matrices from seed 42, multiplies them in Python and compares every output byte to the free public result. It uses only the Python standard library. Removing `--live` makes the check fully offline.

The [captured response](reference.json) records the mainnet slot reported by the health endpoint at the time of the comparison. The tensor itself is off-chain. The test neither submits a payment nor independently attests to the operator or the RPC provider. The [CI workflow](../.github/workflows/verify.yml) repeats this comparison on pushes and manual runs.

## Local cache benchmark

Run `node scripts/benchmark.mjs` on Node 24. These are milliseconds, lower is better. Values are medians of 15 measured runs per case after three warm-ups. See the [raw samples and runtime](cache.json). This run used macOS arm64 and Node v24.19.0.

| ReLU input side | Fresh execution | Verified intermediate | Verified exact read |
| ---: | ---: | ---: | ---: |
| 64 | 0.628 | 0.081 | 0.019 |
| 128 | 3.434 | 0.223 | 0.051 |
| 256 | 25.636 | 0.921 | 0.118 |
| 512 | 227.839 | 3.954 | 0.446 |

The fresh path generates two matrices, multiplies them, applies ReLU and hashes the result. The intermediate path reads and verifies the saved matrix product before applying ReLU and hashing the result. The exact path reads the final bytes and checks their hash. The script fails if any result differs.

This measures the local kernel and warm filesystem reads. It excludes initial persistence, catalog queries, network transfers, queueing and payment confirmation. It cannot establish production latency or demand. For small jobs, transferring a stored result may take longer than computing it.

## Concurrent execution

Run `npm run --silent benchmark > /tmp/load.json` to reproduce [load.json](load.json).
Each pool warms up before processing the same 64 seeded Gram products (128 × 128). Workers return output digests, which must agree with the single-worker baseline. Timings include message dispatch and hashing. RSS samples cover the process including all workers after each result. This measures a local CPU workload, excluding storage, client traffic and network latency.
