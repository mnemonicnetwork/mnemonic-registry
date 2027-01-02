import { audit } from "./audit.js";
import { batch } from "./batch.js";

// Reviewed Phase 2 export. Update both pins together after a checkpoint review.
const expectedRoot =
  "27e5ff54c0ed80684860e8cf6285f394d75f597649f2488047bbd6288375b40c";
const expectedFile =
  "500cbdb9a002a16c08838d201f9d020ec05bb0c34f5e7b22fa4d33a5ff1b1d1f";
export const limit = 1048576;
export async function recover(bytes, report, inputs) {
  if (bytes.byteLength > limit) throw Error("Archive exceeds 1 MiB");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (sha256 !== expectedFile)
    throw Error(
      "Archive bytes differ from the pinned export. Use the original JSON file.",
    );
  const archive = JSON.parse(new TextDecoder().decode(bytes));
  const count = await audit(archive, report, inputs);
  const { root, header } = await batch(archive);
  if (root !== expectedRoot) throw Error("Checkpoint mismatch");
  return {
    chainId: header[0],
    height: header[3],
    blocks: archive.blocks.length,
    outputs: count,
    root,
    sha256,
  };
}
