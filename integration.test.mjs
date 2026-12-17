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
    for (const file of ["engine.mjs", "payments.mjs", "server.mjs", "peer.mjs"])
      await copyFile(file, join(dir, file));
    for (const sub of ["node_modules", "public"])
      await symlink(join(process.cwd(), sub), join(dir, sub), "dir");
    child = spawn(process.execPath, ["server.mjs"], {
      cwd: dir,
      env: { PORT: "18941", PEER_PORT: "18942" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    await once(child.stdout, "data", { signal: AbortSignal.timeout(10000) });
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
    const audit = await (await post("check", { id })).json();
    assert(audit.match && audit.copies.every((c) => c.primary && c.peer));
    assert.equal((await post("run", { ...s, n: -1 })).status, 400);
    assert.equal(
      (await post("run", { ...s, seed: 346, owner: "bad", price: 100 })).status,
      400,
    );
  },
);
