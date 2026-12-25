import { differences, unpack } from "./history.js";
function serialize(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192)
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
function deserialize(text) {
  if (typeof text !== "string" || text.length > 1441884)
    throw Error("Invalid patch.");
  return Uint8Array.fromBase64
    ? Uint8Array.fromBase64(text)
    : Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
const $ = (id) => document.getElementById("tm" + id);
function plot(canvas, out, n) {
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext("2d"),
    img = ctx.createImageData(n, n);
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  out.forEach((v, i) => {
    const k = Math.sqrt(Math.abs(v) / (peak || 1));
    img.data.set(
      [
        250 - 240 * k,
        250 - (v < 0 ? 235 : 77) * k,
        250 - (v < 0 ? 235 : 170) * k,
        255,
      ],
      4 * i,
    );
  });
  ctx.putImageData(img, 0, 0);
}
export function timeline({ items, select, send, task, download, audit }) {
  const at = () => items()[+$("To").value];
  function render() {
    const nodes = items(),
      i = +$("To").value,
      a = nodes[+$("From").value],
      b = nodes[i];
    if (!a || !b) return;
    const n = b.receipt.n;
    $("Seek").value = i;
    $("Step").textContent = "Revision " + i + " / " + (nodes.length - 1);
    $("Back").disabled = i === 0;
    $("Next").disabled = i === nodes.length - 1;
    const { count, index } = differences(a.out, b.out);
    $("Diff").textContent =
      count.toLocaleString() +
      " changed cells · " +
      (count
        ? "Largest change at [" +
          (1 + Math.floor(index / n)) +
          ", " +
          ((index % n) + 1) +
          "] · " +
          a.out[index].toPrecision(5) +
          " → " +
          b.out[index].toPrecision(5)
        : "Identical outputs");
    plot($("A"), a.out, n);
    plot($("B"), b.out, n);
    plot(
      $("D"),
      Float64Array.from(b.out, (v, j) => v - a.out[j]),
      n,
    );
    $("Hash").textContent = b.receipt.output;
    $("Info").textContent = b.patch
      ? "Parent R" +
        nodes.findIndex((x) => x.receipt.revision === b.receipt.parent) +
        " · " +
        b.patch.length.toLocaleString() +
        " B patch"
      : "Published matrix";
    $("Status").textContent =
      nodes.length === 1
        ? "Create a fork or open a saved history to begin."
        : "";
    $("Export").disabled = nodes.length === 1;
  }
  function refresh(selected) {
    const nodes = items();
    $("Desk").hidden = !nodes.length;
    if (!nodes.length) return;
    for (const id of ["From", "To"])
      $(id).replaceChildren(
        ...nodes.map(
          ({ receipt: r }, i) =>
            new Option(
              "R" +
                i +
                " · " +
                (i
                  ? r.op +
                    " [" +
                    (Math.floor(r.index / r.n) + 1) +
                    "," +
                    (1 + (r.index % r.n)) +
                    "]"
                  : "Published") +
                " · " +
                r.revision.slice(0, 7),
              i,
            ),
        ),
      );
    $("To").value = nodes.indexOf(selected);
    $("From").value = Math.max(
      0,
      nodes.findIndex((x) => x.receipt.revision === selected.receipt.parent),
    );
    $("Seek").max = nodes.length - 1;
    $("Source").textContent = nodes[0].receipt.id;
    $("Registry").href = "#registry/" + nodes[0].receipt.id;
    render();
  }
  $("From").onchange = $("To").onchange = render;
  $("Seek").oninput = () => {
    $("To").value = $("Seek").value;
    render();
  };
  for (const [name, d] of [
    ["Back", -1],
    ["Next", 1],
  ])
    $(name).onclick = () => {
      $("To").value = +$("To").value + d;
      render();
    };
  function action(fn) {
    return task(async () => {
      try {
        await fn();
      } catch (e) {
        $("Status").textContent = e.message;
      }
    });
  }
  $("Restore").onclick = () =>
    action(async () => {
      const nodes = items(),
        path = [];
      let node = at();
      while (node.receipt.parent) {
        path.unshift(node);
        node = nodes.find((x) => x.receipt.revision === node.receipt.parent);
      }
      const restored = path.length ? (await unpack(node, path)).at(-1) : node;
      download(restored.out.buffer, restored.receipt.revision + ".f32");
      $("Status").textContent =
        "Restored from the verified source and " +
        path.length +
        " patches · SHA-256 matched.";
    });
  $("Branch").onclick = () => {
    select(at());
    location.hash = "forks";
  };
  $("Audit").onclick = () =>
    action(async () => {
      const nodes = items(),
        path = [];
      for (
        let x = at();
        x;
        x = nodes.find((y) => y.receipt.revision === x.receipt.parent)
      )
        path.unshift(x.receipt);
      $("Status").textContent = "Recomputing selected path…";
      await audit(path);
      $("Status").textContent =
        "Full replay verified · " + path.length + " receipts.";
    });
  $("Export").onclick = () => {
    const [root, ...rest] = items();
    const entries = rest.map(({ receipt, patch }) => ({
      receipt,
      patch: serialize(patch),
    }));
    download(
      JSON.stringify({ version: 1, id: root.receipt.id, entries }),
      "history-" + root.receipt.id + ".json",
    );
  };
  $("File").onchange = () =>
    action(async () => {
      const f = $("File").files[0];
      $("File").value = "";
      if (!f) return;
      if (f.size > 92000000) throw Error("History too large.");
      const { id, version, entries } = JSON.parse(await f.text());
      if (id !== items()[0].receipt.id || version !== 1)
        throw Error(
          "Choose the matching published source in Memory Forks first.",
        );
      if (!Array.isArray(entries) || entries.length > 63)
        throw Error("Invalid history.");
      const known = new Set(items().map((x) => x.receipt.revision));
      const extra = entries
        .filter((x) => !known.has(x.receipt.revision))
        .map(({ receipt, patch }) => ({ receipt, patch: deserialize(patch) }));
      if (!extra.length) throw Error("No new revisions.");
      const { added } = await send({ imported: extra });
      items().push(...added);
      select(added.at(-1));
      $("Status").textContent =
        "Restored " +
        added.length +
        " revisions. Hashes checked. Run full replay to verify the calculations.";
    });
  return refresh;
}
