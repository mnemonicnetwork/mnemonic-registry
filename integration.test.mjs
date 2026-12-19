import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdtemp,
  copyFile,
  symlink,
  rm,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hash, idOf } from "./engine.mjs";
const base = "http://127.0.0.1:18941/api/";
const post = (name, body) =>
  fetch(base + name, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
test(
  "persistent registry, cache reuse and replica repair",
  { timeout: 25000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "mnemonic-"));
    let child;
    t.after(async () => {
      if (child?.exitCode === null) {
        const exit = once(child, "exit");
        child.kill();
        await exit;
      }
      await rm(dir, { recursive: true, force: true });
    });
    for (const file of [
      "mining.mjs",
      "engine.mjs",
      "payments.mjs",
      "server.mjs",
      "peer.mjs",
    ])
      await copyFile(file, join(dir, file));
    for (const sub of ["node_modules", "public"])
      await symlink(join(process.cwd(), sub), join(dir, sub), "dir");
    await copyFile("observe.mjs", join(dir, "observe.mjs"));
    child = spawn(process.execPath, ["server.mjs"], {
      cwd: dir,
      env: { PORT: "18941", PEER_PORT: "18942" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    await once(child.stdout, "data", { signal: AbortSignal.timeout(10000) });
    assert.equal((await fetch(new URL("/server.mjs", base))).status, 404);
    assert.equal((await fetch(new URL("/observatory.html", base))).status, 200);
    const s = { op: "product", seed: 345, n: 64 };
    const first = await (await post("run", s)).json();
    assert.equal(first.state, "Computed");
    assert.equal(first.record.id, idOf(s));
    assert.equal((await (await post("run", s)).json()).state, "Exact hit");
    const derived = await (await post("run", { ...s, op: "relu" })).json();
    assert.equal(derived.state, "Intermediate hit");
    assert.equal(derived.record.mid, first.record.digest);
    const { id, digest } = derived.record;
    const primary = join(dir, "data", "blocks", digest);
    await writeFile(primary, "corrupted");
    const response = await post("fetch", { id });
    assert.equal(hash(Buffer.from(await response.arrayBuffer())), digest);
    assert.equal(hash(await readFile(primary)), digest);
    const peerFile = join(dir, "data", "replica", digest);
    await writeFile(peerFile, "damaged");
    const report = await (await fetch(base + "observatory")).json();
    assert.equal(report.counts.exact, 1);
    assert.equal(report.counts.partial, 1);
    assert.equal(report.sample.find((r) => r.digest === digest).replica, false);
    const audit = await (await post("check", { id })).json();
    assert(audit.match && audit.copies.every((c) => c.primary && c.peer));
    const job = {
      version: 2,
      n: 64,
      op: "mean",
      inputs: [first.record.id, id],
    };
    const a = await (await post("run", job)).json();
    assert.equal(a.state, "Fused");
    assert.equal(a.record.id, idOf(job));
    assert.equal((await (await post("run", job)).json()).state, "Exact hit");
    const b = await (
      await post("run", { ...job, op: "sum", inputs: [id, a.record.id] })
    ).json();
    assert.equal(b.record.depth, 2);
    const request = { id: b.record.id };
    assert.equal(
      hash(Buffer.from(await (await post("fetch", request)).arrayBuffer())),
      b.record.digest,
    );
    assert.equal((await (await post("check", request)).json()).match, true);
    assert.equal((await post("run", { ...job, inputs: [id, id] })).status, 400);
    assert.equal((await post("run", { ...s, n: -1 })).status, 400);
    assert.equal(
      (await post("run", { ...s, seed: 346, owner: "bad", price: 100 })).status,
      400,
    );
  },
);

test(
  "replica enforces credentials, aggregate upload size and an absolute deadline",
  { timeout: 12000 },
  async (t) => {
    const { randomUUID } = await import("node:crypto");
    const { fork } = await import("node:child_process");
    const { request } = await import("node:http");
    const key = randomUUID(),
      dir = await mkdtemp(join(tmpdir(), "peer-check-"));
    const child = fork("./peer.mjs", {
      silent: true,
      env: {
        PEER_DIR: dir,
        PEER_KEY: key,
        PEER_PORT: "18943",
        PEER_TIMEOUT_MS: "600",
      },
    });
    let logs = "";
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (b) => (logs += b));
    t.after(async () => {
      if (child.exitCode === null) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
      await rm(dir, { recursive: true, force: true });
      assert(!logs.includes(key));
    });
    await once(child, "message", { signal: AbortSignal.timeout(4000) });
    const blob = Buffer.alloc(1048576, 17),
      url = "http://127.0.0.1:18943/" + hash(blob),
      headers = { authorization: "Bearer " + key };
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers, method: "DELETE" })).status, 405);
    assert.equal(
      (await fetch(url, { headers, method: "PUT", body: "wrong" })).status,
      422,
    );
    assert.equal(
      (
        await fetch(url, {
          headers,
          method: "PUT",
          body: Buffer.alloc(blob.length + 1),
        })
      ).status,
      413,
    );
    function stream(slow) {
      return new Promise((resolve, reject) => {
        const req = request(url, { method: "PUT", headers }, (res) => {
          res.resume();
          resolve(res.statusCode);
        });
        req.on("error", reject);
        if (slow) {
          req.write("a");
          const interval = setInterval(() => req.write("b"), 60);
          req.on("close", () => clearInterval(interval));
        } else {
          req.write(blob.subarray(0, 700000));
          req.end(blob.subarray(600000));
        }
      });
    }
    const interrupted = request(url, { method: "PUT", headers });
    interrupted.on("error", () => {});
    interrupted.write("partial");
    await new Promise((resolve) => setTimeout(resolve, 40));
    interrupted.destroy();
    assert.equal(await stream(false), 413);
    assert.equal(await stream(true), 408);
    assert.equal((await fetch(url, { headers })).status, 404);
    assert.equal(
      (await fetch(url, { headers, method: "PUT", body: blob })).status,
      200,
    );
    assert.deepEqual(
      Buffer.from(await (await fetch(url, { headers })).arrayBuffer()),
      blob,
    );
  },
);
