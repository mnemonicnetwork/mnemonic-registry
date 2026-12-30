import { root, slots, read, save, launch } from "./node.mjs";
import { readFileSync, cpSync, renameSync, openSync, closeSync } from "node:fs";
import { Wallet, JsonRpcProvider, toQuantity } from "ethers";
import { compile, replay } from "../core.mjs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { once } from "node:events";
const rpc = slots.map(
  (i) =>
    new JsonRpcProvider("http://127.0.0.1:" + (18640 + i), 771908, {
      staticNetwork: true,
      cacheTimeout: -1,
    }),
);
const ps = [],
  log = openSync(root + "/drill.log", "a");
const start = (i) => (ps[i] = launch(i, ["ignore", log, log]));
async function stop(i) {
  const p = ps[i];
  if (!p || p.exitCode !== null || p.signalCode) return;
  const exit = once(p, "exit");
  p.kill("SIGTERM");
  await exit;
}
const height = async (i) => Number(await rpc[i].send("eth_blockNumber", []));
async function until(fn) {
  const deadline = Date.now() + 95000;
  let last;
  while (Date.now() < deadline) {
    try {
      if (await fn()) return;
    } catch (e) {
      last = e;
    }
    await delay(500);
  }
  throw last || Error("Consensus timeout");
}
async function agree(h) {
  const blocks = await Promise.all(
    rpc.map((r) => r.send("eth_getBlockByNumber", [toQuantity(h), false])),
  );
  assert.ok(blocks.every((b) => b && b.hash === blocks[0].hash));
  return blocks[0].hash;
}
const rows = await replay(
  JSON.parse(readFileSync("../public/chain.json")).receipts,
);
assert.ok(rows.length >= 2);
const db = root + "/3/database",
  snapshot = root + "/snapshot-" + Date.now();
const gas = { gasPrice: 0n, type: 0 };
try {
  for (const r of rpc)
    assert.equal(
      await r.send("eth_chainId", []).then(
        () => true,
        () => false,
      ),
      false,
      "Stop running nodes first",
    );
  slots.forEach(start);
  await until(async () =>
    (await Promise.all(rpc.map((r) => r.send("net_peerCount", [])))).every(
      (x) => Number(x) === 3,
    ),
  );
  for (const r of rpc)
    assert.equal(Number(await r.send("eth_chainId", [])), 771908);
  const vals = await rpc[0].send("qbft_getValidatorsByBlockNumber", ["latest"]);
  assert.deepEqual(
    vals.map((x) => x.toLowerCase()).sort(),
    read("nodes.json")
      .map((x) => x.address.toLowerCase())
      .sort(),
  );
  console.log("Peered", vals.length);
  const writer = new Wallet(readFileSync(root + "/writer.key", "utf8"), rpc[0]);
  const c = await compile("london", writer).deploy({
    ...gas,
    gasLimit: 2000000,
  });
  const deployment = await c.deploymentTransaction().wait(1, 65000);
  const submit = (r) =>
    c.record(
      "0x" + r.id,
      "0x" + r.digest,
      (r.s.inputs || []).map((x) => "0x" + x),
      { ...gas, gasLimit: 300000 },
    );
  const receipts = [];
  const before = performance.now();
  for (const r of rows.slice(0, -1)) receipts.push(await submit(r));
  const mined = await Promise.all(receipts.map((t) => t.wait(1, 65000)));
  const seconds = (performance.now() - before) / 1000;
  const base = mined.at(-1).blockNumber;
  await until(async () => (await height(3)) >= base);
  const common = await agree(base);
  console.log("Committed", mined.length, base);
  await stop(3);
  cpSync(db, snapshot, { recursive: true });
  const outageStart = await height(0);
  const last = await (await submit(rows.at(-1))).wait(1, 65000);
  assert.ok(last.blockNumber > outageStart);
  console.log("Offline commit", last.blockNumber);
  async function recover() {
    start(3);
    const target = (await height(0)) + 2;
    await until(
      async () =>
        (await height(3)) >= target &&
        Number(await rpc[3].send("net_peerCount", [])) === 3,
    );
    await until(
      async () => Math.min(...(await Promise.all(slots.map(height)))) >= target,
    );
    return { height: target, hash: await agree(target) };
  }
  const restart = await recover();
  console.log("Restart", restart);
  await stop(3);
  cpSync(snapshot, db + ".restore", {
    recursive: true,
    errorOnExist: true,
    force: false,
  });
  renameSync(db, snapshot + "-before-restore");
  renameSync(db + ".restore", db);
  const restore = await recover();
  for (const r of rpc) {
    const view = c.connect(r);
    for (const row of rows)
      assert.equal(await view.result("0x" + row.id), "0x" + row.digest);
  }
  const report = {
    scope: "Local four-process testnet",
    chainId: 771908,
    client: await rpc[0].send("web3_clientVersion", []),
    genesis: await agree(0),
    validators: vals,
    contract: c.target,
    deployment: deployment.hash,
    batch: {
      count: mined.length,
      seconds,
      observedPerSecond: mined.length / seconds,
      height: base,
      hash: common,
    },
    outageStart,
    outageCommit: last.blockNumber,
    restart,
    restore,
    receipts: [...mined, last].map((t, i) => ({
      id: rows[i].id,
      digest: rows[i].digest,
      tx: t.hash,
      block: t.blockNumber,
      hash: t.blockHash,
    })),
  };
  save("report.json", report);
  console.log("Verified", report.batch, restore);
} finally {
  await Promise.all(slots.map(stop));
  rpc.forEach((r) => r.destroy());
  closeSync(log);
}
