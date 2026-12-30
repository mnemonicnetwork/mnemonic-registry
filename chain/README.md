# Mnemonic Chain

## Phase 1 · Local registry
Anvil, local chain ID 771907. This disposable EVM experiment tests the data model. It does not determine the production VM. No mainnet funds or Solana changes. Never expose the RPC or fund default accounts.

Use Node 24. Install dependencies in the parent and run npm ci here. Run npm start in this directory. In another terminal here run npm test, then npm run sync against an existing local ../data/registry.db. Stop cleanly to persist the chain. Keep data/state.json and data/deployment.json together. Tests deploy an isolated contract on the same devnet.

Sync reads open entries in insertion order, recomputes matrices and fusions, checks fingerprints and SHA-256 digests, then writes missing commitments. Parents must precede children. Inspect data/receipts.json for transaction hashes and blocks. Rerun after interruptions. The local writer is trusted. The contract checks uniqueness and parent existence, not numerical correctness. Test accounts are publicly known. No tensor bytes or paid records are submitted.

## Phase 2 · Read-only explorer

[Search the archive, export receipts and verify the recorded workload](phase2/README.md). The explorer uses the Phase 3 testnet as its event source.

## Phase 3 · Local multi-validator testnet

[Reproduce the four-validator run and inspect the genesis and report](phase3/README.md). Public hosting is pending.

## Roadmap and exit criteria

2. Independent verification. Add a read-only explorer, receipt export, and a second process that reconstructs dependencies from logs and recomputes results independently. Detect stale forks, altered results and missing data.
3. Multi-node testnet. Compare maintained chain frameworks against the registry workload before choosing a VM. Run four separately keyed validators, measure throughput, test one outage, restart and restore from snapshot. Publish genesis and node instructions.
4. Solana integration. Anchor finalized batch roots on devnet. Verify inclusion and reject duplicate settlement. Keep the existing MNEMO mint and SOL payments on Solana. Decide separately whether any new gas asset is needed.
5. Public network. Require independent operators, security review, measured hosting costs, upgrade governance, recovery drills and explicit mainnet approval before accepting value.
