import { encode, restore } from "./delta.js";
const el = (id) => document.getElementById("md" + id);
export function deltaUI(download) {
  let run = 0;
  async function show(get) {
    const seq = ++run;
    el("Report").hidden = true;
    el("Status").textContent = "Checking matrix bytes…";
    try {
      const { base, target, patch: uploaded, expected, label } = await get();
      const patch = uploaded || (await encode(base, target));
      const { child, indices, hash } = await restore(base, patch, expected);
      if (seq !== run) return;
      const n = Math.sqrt(base.length / 4),
        diff = base.length - patch.length;
      el("Status").textContent =
        label +
        " · SHA-256 matched " +
        (expected
          ? "the expected child digest."
          : "the file’s embedded digest.");
      el("Sizes").textContent =
        base.length.toLocaleString() +
        " B full / " +
        patch.length.toLocaleString() +
        " B patch";
      el("Savings").textContent =
        diff > 0
          ? ((100 * diff) / base.length).toFixed(2) + "% fewer bytes"
          : "Full matrix recommended";
      el("Detail").textContent =
        indices.length.toLocaleString() +
        " of " +
        (n * n).toLocaleString() +
        " cells changed · " +
        (patch[4] ? "bitmap" : "index list") +
        " · " +
        Math.abs(diff).toLocaleString() +
        " bytes " +
        (diff >= 0 ? "saved" : "extra") +
        " per copy or transfer with the parent available.";
      el("Hash").textContent = hash;
      const c = el("Map"),
        ctx = c.getContext("2d");
      c.width = c.height = n;
      ctx.fillStyle = "#eee";
      ctx.fillRect(0, 0, n, n);
      ctx.fillStyle = "#007844";
      for (const i of indices) ctx.fillRect(i % n, Math.floor(i / n), 1, 1);
      el("Patch").onclick = () => download(patch, hash + ".mdelta");
      el("Base").onclick = () => download(base, "parent-" + hash + ".f32");
      el("Result").onclick = () => download(child, hash + ".f32");
      el("Report").hidden = false;
    } catch (e) {
      if (seq === run) el("Status").textContent = e.message;
    }
  }
  el("Form").onsubmit = (e) => {
    e.preventDefault();
    show(async () => {
      const a = el("Parent").files[0],
        b = el("Child").files[0];
      if (a.size > 1048576 || b.size > 1081413)
        throw Error("File exceeds the 512 × 512 matrix limit.");
      const key = b.name.toLowerCase().endsWith(".mdelta") ? "patch" : "target";
      const expected = el("Expected").value.trim().toLowerCase();
      return {
        base: new Uint8Array(await a.arrayBuffer()),
        [key]: new Uint8Array(await b.arrayBuffer()),
        expected,
        label: expected
          ? "Local comparison · supplied digest"
          : "Local comparison",
      };
    });
  };
  return (parent, item) => {
    el("Form").reset();
    location.hash = "delta";
    show(() => ({
      base: new Uint8Array(parent.out.buffer),
      target: new Uint8Array(item.out.buffer),
      expected: item.receipt.output,
      label: "Fork " + item.receipt.revision.slice(0, 10),
    }));
  };
}
