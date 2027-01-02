# Mnemonic Chain

## Phase 1 · Local registry
Anvil, local chain ID 771907. This disposable EVM experiment tests the data model. It does not determine the production VM. No mainnet funds or Solana changes. Never expose the RPC or fund default accounts.

Use Node 24. Install dependencies in the parent and run npm ci here. Run npm start in this directory. In another terminal here run npm test, then npm run sync against an existing local ../data/registry.db. Stop cleanly to persist the chain. Keep data/state.json and data/deployment.json together. Tests deploy an isolated contract on the same devnet.

Sync reads open entries in insertion order, recomputes matrices and fusions, checks fingerprints and SHA-256 digests, then writes missing commitments. Parents must precede children. Inspect data/receipts.json for transaction hashes and blocks. Rerun after interruptions. The local writer is trusted. The contract checks uniqueness and parent existence, not numerical correctness. Test accounts are publicly known. No tensor bytes or paid records are submitted.

## Phase 2 · Local multi-validator testnet

[Reproduce the four-validator run and inspect the genesis and report](phase2/README.md). Public hosting is pending.

## Phase 3 · Read-only explorer

[Search the archive, export receipts and independently verify results](phase3/README.md). The explorer uses the Phase 2 testnet as its event source.

## Roadmap and exit criteria

2. Multi-node testnet. Compare maintained chain frameworks against the registry workload before choosing a VM. Run four separately keyed validators, measure throughput, test one outage, restart and restore from snapshot. Publish genesis and node instructions.
3. Independent verification. Add a read-only explorer, receipt export, and a second process that reconstructs dependencies from logs and recomputes results independently. Detect stale forks, altered results and missing data.
4. Solana integration. Anchor finalized batch roots on devnet. Verify inclusion and reject duplicate settlement. Keep the existing MNEMO mint and SOL payments on Solana. Decide separately whether any new gas asset is needed.
5. Public network. Require independent operators, security review, measured hosting costs, upgrade governance, recovery drills and explicit mainnet approval before accepting value.

## Phase 4 · Solana devnet checkpoint pilot

From the repository root run `node --test chain/phase4/test.mjs`. Open /explorer.html and expand a record to verify its path or download the proof. The computed root must be compared with a trusted signed memo to establish publication. A local path alone proves no finality.

Use a dedicated disposable key at ~/.config/solana/mnemo-devnet.json. Run `node chain/phase4/anchor.mjs` to audit the archive and inspect rent, then append `--publish` to anchor on devnet. Keep the resulting receipt.json. If confirmation is interrupted, inspect the printed marker's transaction history before retrying.

The signed memo commits the source chain, registry, genesis, checkpoint height and hash, count and Merkle root. The same transaction creates a zero-byte Memo-owned marker seeded by signer, chain and height. A second creation fails atomically. This is a single-publisher pilot. A different signer can create another marker, and prefunding the address can block publication. Verify the expected signer, successful marker creation and memo together. No funds are settled, no validator signatures checked and no mainnet operations supported.

## Phase 5 · Testnet archive recovery

Open /explorer.html to verify the published archive or choose an original block-history.json backup. Local files stay in the browser. The downloadable JSON report contains the checkpoint root and file digest, not a signed attestation.

From the repository root with Node 24, run:

```sh
node --test chain/phase5/test.mjs
node chain/phase5/restore.mjs public/block-history.json recovered.json
node chain/phase5/restore.mjs recovered.json
```

Use a trusted checkout. The source file must match the exact bytes of the reviewed export, including whitespace. The verifier checks the file pin, replays computations using the bundled inputs and report, and compares the rebuilt batch root with the Phase 4 pin. The optional destination must be new. Keep the original backup until the new copy passes verification.

This restores the explorer archive only. It does not recover a Besu database or signing keys, verify public consensus, or prove independent operator participation. Operator onboarding, multi-host recovery, governance, hosting costs, security review and mainnet approval remain open.
