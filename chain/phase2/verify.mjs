import { JsonRpcProvider, toQuantity } from "ethers";
import { read, slots } from "./node.mjs";
import { compile, replay } from "../core.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const report = read("report.json");
const rows = await replay(
  JSON.parse(readFileSync("../public/chain.json")).receipts,
);
assert.equal(rows.length, report.receipts.length);
assert.equal(new Set(report.validators).size, 4);
for (const i of slots) {
  const rpc = new JsonRpcProvider("http://127.0.0.1:" + (18640 + i), 771908, {
    staticNetwork: true,
    cacheTimeout: -1,
  });
  try {
    assert.equal(Number(await rpc.send("eth_chainId", [])), 771908);
    for (const { height, hash } of [
      { height: 0, hash: report.genesis },
      report.batch,
      report.restart,
      report.restore,
    ]) {
      const block = await rpc.send("eth_getBlockByNumber", [
        toQuantity(height),
        false,
      ]);
      assert.equal(block?.hash, hash);
    }
    const c = compile("london", rpc).attach(report.contract);
    const logs = await c.queryFilter(
      c.filters.Recorded(),
      report.receipts[0].block,
      report.restore.height,
    );
    assert.equal(logs.length, rows.length);
    for (const [j, row] of rows.entries()) {
      const log = logs[j],
        receipt = report.receipts[j];
      assert.equal(log.transactionHash, receipt.tx);
      assert.equal(log.blockHash, receipt.hash);
      assert.equal(log.blockNumber, receipt.block);
      assert.equal(log.args.fingerprint, "0x" + row.id);
      assert.equal(log.args.digest, "0x" + row.digest);
      assert.deepEqual(
        [...log.args.parents],
        (row.s.inputs || []).map((x) => "0x" + x),
      );
      assert.equal(await c.result(log.args.fingerprint), log.args.digest);
      assert.equal(receipt.id, row.id);
      assert.equal(receipt.digest, row.digest);
    }
    console.log(
      "Validator",
      i + 1,
      "verified",
      logs.length,
      "records and parent lists",
    );
  } finally {
    rpc.destroy();
  }
}
