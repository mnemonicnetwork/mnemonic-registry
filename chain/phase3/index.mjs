import { JsonRpcProvider, Contract, toQuantity } from "ethers";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import assert from "node:assert/strict";
import { audit } from "../../public/audit.js";
const load = (name) => JSON.parse(readFileSync("../public/" + name + ".json"));
const report = load("qbft-report"),
  inputs = load("chain").receipts;
const { chainId, contract } = report;
const end = report.restore.height;
async function collect(i) {
  const rpc = new JsonRpcProvider("http://127.0.0.1:" + (18640 + i), chainId, {
    staticNetwork: true,
    cacheTimeout: -1,
  });
  try {
    assert.equal(Number(await rpc.send("eth_chainId", [])), chainId);
    const block = (h) =>
      rpc.send("eth_getBlockByNumber", [toQuantity(h), false]);
    assert.equal(
      (await block(end))?.hash,
      report.restore.hash,
      "Missing or stale checkpoint",
    );
    const blocks = await Promise.all(
      Array.from({ length: end + 1 }, async (_, number) => {
        const { hash, parentHash, transactions, timestamp } =
          await block(number);
        return {
          number,
          hash,
          parent: parentHash,
          transactions,
          time: Number(timestamp),
        };
      }),
    );
    const registry = new Contract(
      contract,
      [
        "event Recorded(bytes32 indexed fingerprint,bytes32 digest,bytes32[] parents)",
        "function result(bytes32) view returns(bytes32)",
      ],
      rpc,
    );
    const logs = await registry.queryFilter(
      registry.filters.Recorded(),
      0,
      end,
    );
    const records = await Promise.all(
      logs.map(async (log) => {
        const { fingerprint, digest, parents } = log.args;
        const receipt = await rpc.getTransactionReceipt(log.transactionHash);
        assert.equal(receipt.status, 1);
        assert.equal(receipt.blockHash, log.blockHash);
        assert.equal(await registry.result(fingerprint), digest);
        const id = fingerprint.slice(2);
        return {
          id,
          block: log.blockNumber,
          hash: log.blockHash,
          tx: log.transactionHash,
          digest: digest.slice(2),
          parents: parents.map((p) => p.slice(2)),
          s: inputs.find((x) => x.id === id)?.s,
        };
      }),
    );
    assert.equal((await block(end)).hash, report.restore.hash);
    return { chainId, contract, blocks, records };
  } finally {
    rpc.destroy();
  }
}
const [canonical, ...others] = await Promise.all([0, 1, 2, 3].map(collect));
for (const peer of others) assert.deepEqual(peer, canonical);
const count = await audit(canonical, report, inputs);
const path = "../public/block-history.json";
writeFileSync(path + ".tmp", JSON.stringify(canonical, null, 2) + "\n");
renameSync(path + ".tmp", path);
console.log(
  "Four validators agree:",
  end + 1,
  "blocks,",
  count,
  "verified records",
);
