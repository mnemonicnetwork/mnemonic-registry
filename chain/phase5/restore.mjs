import { readFile, stat, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { recover, limit } from "../../public/recovery.js";
const load = async (name) =>
  JSON.parse(
    await readFile(new URL("../../public/" + name + ".json", import.meta.url)),
  );
export async function restore(input, output) {
  const info = await stat(input);
  if (!info.isFile() || info.size > limit)
    throw Error("Expected an archive file up to 1 MiB");
  const bytes = await readFile(input);
  const result = await recover(
    bytes,
    await load("qbft-report"),
    (await load("chain")).receipts,
  );
  if (output) await writeFile(output, bytes, { flag: "wx", mode: 0o600 });
  return result;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    if (![3, 4].includes(process.argv.length))
      throw Error(
        "Usage: node chain/phase5/restore.mjs archive.json [new-copy.json]",
      );
    console.log(
      JSON.stringify(await restore(...process.argv.slice(2)), null, 2),
    );
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
