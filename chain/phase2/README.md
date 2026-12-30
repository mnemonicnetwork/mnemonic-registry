# Phase 2 · Four-validator registry testnet

## Scope and framework

One host runs four independent Besu processes, each with its own key, peer identity, RPC and database. This exercises a process outage, not loss of a host or regional partition. No external RPC, public validator admission, staking, bridge or production payments. The registry has one trusted writer. Validators enforce the contract, not the numerical correctness of a matrix.

We compared the registry requirements against [Besu QBFT](https://docs.besu-eth.org/private-networks/tutorials/qbft) and [Cosmos SDK](https://github.com/cosmos/cosmos-sdk). Both support permissioned deployments with multiple validators. Besu runs Memory.sol and ethers event queries directly. A native Cosmos SDK application would require a custom registry module or an EVM integration. We chose Besu for compatibility. This was an architecture comparison, not a head-to-head performance test.

## Run your own test

Use Node 24, Java 25 and Besu 26.12.1 on PATH. Set JAVA_HOME to the Java 25 installation. From the repository root:

    npm ci
    cd chain
    npm ci
    npm run qbft:init
    npm run qbft:drill
    npm run qbft:start

After all four RPCs are ready, from another terminal in chain:

    npm run qbft:verify

Stop the foreground group with Ctrl+C. Run the drill only with these nodes stopped. Each drill deploys a new registry. Initialization refuses to overwrite an existing data/qbft directory. Preserve this directory securely between sessions. A new initialization creates different keys, a different genesis and different hashes. Never publish the data directory or fund the test identities. Use an isolated machine for each replica of this lab. Loopback RPC ports 18640–18643 and P2P ports 32100–32103 are reserved for this run. Discovery is off.

## Recovery procedure and evidence

The drill recomputes the ten open Phase 1 records from public/chain.json. It deploys the same contract targeting London, then times nine signed writes from first submission through the last observed receipt, including polling latency. This small sample is not a capacity estimate. It checks agreement, shuts down node four, copies its stopped database and submits the final fusion with three nodes. It checks catch-up after restart, stops node four again, replaces only its database with the older copy, and checks agreement at a later height and all result digests. Snapshot and pre-restore copies stay private in data/qbft. Allow disk space for both copies before rerunning.

The independent verifier reads each node's logs, compares block hashes, checks transaction IDs, ordered dependencies and contract state, and recomputes outputs with the shared math engine. The public genesis and drill report describe one run. They cannot prove consensus offline or recreate the original validators. Reproduction requires the local commands above. Public service requires separately provisioned persistent hosts, secured peer networking, monitoring and a restricted read-only gateway.

## Recorded run

[Genesis](../../public/qbft-genesis.json) · [Report and transaction hashes](../../public/qbft-report.json) · [Inputs](../../public/chain.json)

Run 771908 recorded nine results in 4.52 seconds, including client confirmation time. The tenth was included at block 19 with validator four offline. All nodes matched at height 21 after restart and height 23 after restoring the older database. A second process verified ten event histories and output digests per validator after a full cluster restart. The input file contains Phase 1 transaction IDs. Use the Phase 2 report for the new chain's transactions.
