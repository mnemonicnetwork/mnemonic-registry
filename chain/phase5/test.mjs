import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { restore } from "./restore.mjs";
test("recover the archive to an empty directory and refuse overwrite", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "mnemo-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const src = new URL("../../public/block-history.json", import.meta.url);
  const dst = join(dir, "copy.json"),
    bad = join(dir, "bad.json");
  const r = await restore(src, dst);
  assert.deepEqual([r.height, r.blocks, r.outputs], [23, 24, 10]);
  assert.deepEqual(await restore(dst), r);
  await assert.rejects(restore(src, dst), { code: "EEXIST" });
  const bytes = await readFile(src);
  bytes[90] ^= 1;
  await writeFile(bad, bytes);
  await assert.rejects(restore(bad, join(dir, "unused")), /differ/);
  await assert.rejects(readFile(join(dir, "unused")), { code: "ENOENT" });
  await writeFile(bad, bytes.subarray(0, 500));
  await assert.rejects(restore(bad), /differ/);
  await writeFile(bad, Buffer.alloc(1048577));
  await assert.rejects(restore(bad), /1 MiB/);
});
