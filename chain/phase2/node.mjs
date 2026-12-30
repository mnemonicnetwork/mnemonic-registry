import { Wallet, encodeRlp } from "ethers";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
export const root = resolve("data/qbft");
export const read = (f) => JSON.parse(readFileSync(root + "/" + f));
export const save = (f, x) =>
  writeFileSync(root + "/" + f, JSON.stringify(x, null, 2) + "\n");
export const slots = [0, 1, 2, 3];
const action = process.argv[2];
if (action === "init") {
  mkdirSync(resolve("data"), { recursive: true });
  mkdirSync(root, { mode: 0o700 });
  const validators = slots.map((i) => {
    const w = Wallet.createRandom();
    mkdirSync(root + "/" + i);
    writeFileSync(root + "/" + i + "/key", w.privateKey.slice(2), {
      mode: 0o600,
    });
    return {
      address: w.address,
      enode:
        "enode://" +
        w.signingKey.publicKey.slice(4) +
        "@127.0.0.1:" +
        (32100 + i),
    };
  });
  const writer = Wallet.createRandom();
  writeFileSync(root + "/writer.key", writer.privateKey, { mode: 0o600 });
  save("nodes.json", validators);
  save("genesis.json", {
    config: {
      chainId: 771908,
      berlinBlock: 0,
      londonBlock: 0,
      zeroBaseFee: true,
      qbft: {
        blockperiodseconds: 2,
        epochlength: 30000,
        requesttimeoutseconds: 4,
      },
    },
    nonce: "0x0",
    timestamp: "0x0",
    gasLimit: "0x1c9c380",
    difficulty: "0x1",
    mixHash:
      "0x63746963616c2d627974652d6c656e6774682d6f662d626c6f636b2d68617368",
    alloc: { [writer.address]: { balance: "0x3635c9adc5dea00000" } },
    extraData: encodeRlp([
      "0x" + "00".repeat(32),
      validators.map((v) => v.address),
      [],
      "0x",
      [],
    ]),
  });
  slots.forEach((i) =>
    save(
      i + "/static-nodes.json",
      validators.filter((_, j) => j !== i).map((x) => x.enode),
    ),
  );
}
export function launch(i, stdio = "inherit") {
  if (!slots.includes(i) || !existsSync(root + "/" + i + "/key"))
    throw Error("Missing validator");
  return spawn(
    "besu",
    [
      "--data-path=" + root + "/" + i,
      "--genesis-file=" + root + "/genesis.json",
      "--p2p-host=127.0.0.1",
      "--p2p-interface=127.0.0.1",
      "--p2p-port=" + (32100 + i),
      "--discovery-enabled=false",
      "--nat-method=NONE",
      "--sync-mode=FULL",
      "--rpc-http-enabled",
      "--rpc-http-host=127.0.0.1",
      "--rpc-http-port=" + (18640 + i),
      "--rpc-http-api=ETH,NET,QBFT,WEB3",
      "--min-gas-price=0",
      "--logging=INFO",
    ],
    {
      stdio,
      env: {
        ...process.env,
        JAVA_OPTS: "-Xms128m -Xmx512m -XX:ActiveProcessorCount=2",
      },
    },
  );
}
if (action === "start") {
  const children = slots.map((i) => launch(i));
  for (const s of ["SIGTERM", "SIGINT"])
    process.on(s, () => children.forEach((p) => p.kill()));
}
