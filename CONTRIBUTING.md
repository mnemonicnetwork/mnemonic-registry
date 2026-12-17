# Contributing

Use Node 24. Run `npm ci`, `npm run build`, `npm test` and `npm run verify` before opening a pull request. Include a reproduction case for bug fixes. Tests use temporary data on loopback ports 18941 and 18942.

Keep changes to the numerical kernel deterministic. Changes to generator constants, rounding, serialization or input order can invalidate existing fingerprints. Introduce an explicit new workload version when semantics change and retain a regression vector for version 1.

For payment changes, include negative tests for mismatched amounts, accounts and memos. Use temporary keys and unsigned transactions. Never include production credentials or buyer data. Report security issues privately.

## Independent review

Reviewers can reproduce the Python reference, mutate a downloaded proof, interrupt a replica upload and check payment matching using the test suite. Report the commit, environment, exact command and observed behavior in a pull request review. Follow SECURITY.md for sensitive findings. Automated checks do not constitute an external audit.
