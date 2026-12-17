# Security policy

Report vulnerabilities privately through [GitHub security advisories](https://github.com/mnemonicnetwork/mnemonic-registry/security/advisories/new). Include the revision, affected component, impact and a minimal local reproduction. Redact credentials, wallet signatures and invoice access proofs.

Use the current main branch for testing. Do not exercise payment issues with live funds. Never post private keys, storage tokens, sensitive RPC URLs, database files or personal wallet data in issues or pull requests.

Keep the local server and peer bound to loopback. Use private Blob stores and restrict production secrets to the deployment environment. Application rate limits are per instance. Operators should configure edge limits and billing alerts before accepting untrusted workloads at scale.

The local replica uses a 1 MiB aggregate request limit and a fixed 10-second body deadline. PEER_TIMEOUT_MS accepts 100 to 30000 milliseconds. The child receives only the peer settings. Do not log authorization headers. Run the integration tests to exercise unauthorized access, chunked upload limits, stalled clients, invalid digests and recovery.
