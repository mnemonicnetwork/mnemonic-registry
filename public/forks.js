import { timeline } from "./timeline.js";
const $ = (k) => document.getElementById("fk" + k);
export function forks(api, download, compare) {
  let worker,
    nodes = [],
    current,
    records = [],
    record,
    busy = false;
  const refresh = timeline({
    items: () => nodes,
    select,
    send,
    task,
    download,
    audit,
  });
  const status = (t) => {
    $("Status").textContent = t;
    if (!current)
      document.getElementById("tmStatus").textContent =
        t + " Open Memory Forks to select a source.";
  };
  async function task(fn) {
    if (busy) return;
    busy = true;
    document.getElementById("tmDesk").inert = true;
    $("Source").disabled = true;
    $("Fields").disabled = true;
    $("Details").inert = $("Tree").inert = $("Bytes").disabled = true;
    try {
      await fn();
    } catch (e) {
      status(e.message);
    } finally {
      busy = false;
      document.getElementById("tmDesk").inert = false;
      $("Source").disabled = false;
      $("Fields").disabled = !current;
      $("Details").inert = $("Tree").inert = $("Bytes").disabled = false;
    }
  }
  function send(data) {
    return new Promise((resolve, reject) => {
      worker.onerror = () => reject(Error("Worker failed. Reload the source."));
      worker.onmessage = ({ data: d }) =>
        d.error ? reject(Error(d.error)) : resolve(d);
      worker.postMessage(data);
    });
  }
  const find = (id) => nodes.find((x) => x.receipt.revision === id);
  function chain() {
    const path = [];
    for (let item = current; item; item = find(item.receipt.parent))
      path.unshift(item.receipt);
    return path;
  }
  const index = () =>
    (+$("Row").value - 1) * record.s.n + (+$("Col").value - 1);
  function cell() {
    if (!current) return;
    const v = current.input[index()];
    $("Original").textContent = "Selected input · " + (v ?? "—");
    $("Value").value = v === undefined ? "" : Math.fround(v + 1);
  }
  $("Row").oninput = $("Col").oninput = cell;
  function select(item) {
    current = item;
    refresh(item);
    const { receipt: r, out, full, actual } = item,
      parent = find(r.parent);
    $("Op").value = r.op || "square";
    $("Row").value = Math.floor((r.index || 0) / r.n) + 1;
    $("Col").value = ((r.index || 0) % r.n) + 1;
    cell();
    $("Details").hidden = false;
    $("Figure").hidden = !parent;
    $("Delta").hidden = !parent;
    $("Stats").textContent = "Verified published output · " + r.n + " × " + r.n;
    if (parent) {
      $("Delta").onclick = () => compare(parent, item);
      const delta = out.map((x, i) => x - parent.out[i]);
      const ctx = $("Canvas").getContext("2d");
      let scale = 0,
        changes = 0;
      for (let i = 0; i < out.length; i++) {
        scale = Math.max(
          scale,
          Math.abs(out[i]),
          Math.abs(parent.out[i]),
          Math.abs(delta[i]),
        );
        if (delta[i]) changes++;
      }
      ctx.imageSmoothingEnabled = false;
      [parent.out, out, delta].forEach((array, i) => {
        const tmp = document.createElement("canvas");
        tmp.width = tmp.height = r.n;
        const c = tmp.getContext("2d"),
          image = c.createImageData(r.n, r.n);
        array.forEach((v, j) => {
          const t = Math.sqrt(Math.abs(v) / (scale || 1));
          image.data.set(
            [
              255 - 245 * t,
              255 - (v < 0 ? 245 : 81) * t,
              255 - (v < 0 ? 245 : 177) * t,
              255,
            ],
            4 * j,
          );
        });
        c.putImageData(image, 0, 0);
        ctx.drawImage(tmp, i * 305, 0, 290, 290);
      });
      $("Stats").textContent =
        changes.toLocaleString() +
        " output cells changed. " +
        (item.patch && full === undefined
          ? "Restored from history."
          : full
            ? (((full - actual) * 100) / full).toFixed(2) +
              "% of transform operations saved · " +
              actual.toLocaleString() +
              " executed / " +
              full.toLocaleString() +
              " full."
            : "Direct input edit · no transform.") +
        " Source computation excluded.";
    }
    $("Hashes").replaceChildren();
    for (const [label, value] of [
      ["Parent", r.parent || record.id],
      ["Revision", r.revision],
      ["Output SHA-256", r.output],
    ]) {
      const code = document.createElement("code");
      code.textContent = value;
      $("Hashes").append(label, code);
    }
    $("Tree").replaceChildren();
    const tree = new Map();
    for (const node of nodes) {
      const x = node.receipt,
        div = document.createElement("div"),
        b = document.createElement("button");
      b.textContent =
        (x.op
          ? x.op +
            " [" +
            (1 + Math.floor(x.index / x.n)) +
            "," +
            (1 + (x.index % x.n)) +
            "] = " +
            Number(x.value.toPrecision(5))
          : "Published") +
        " · " +
        x.revision.slice(0, 8);
      b.className = node === item ? "chosen" : "";
      b.onclick = () => {
        select(node);
        status("Branch from the selected revision.");
      };
      div.append(b);
      (tree.get(x.parent) || $("Tree")).append(div);
      tree.set(x.revision, div);
    }
  }
  async function start(bytes) {
    const { item } = await send({ record, bytes });
    nodes = [item];
    select(item);
    status("Registry fingerprint and output verified.");
  }
  async function load(id) {
    worker?.terminate();
    worker = new Worker("/fork-worker.js", { type: "module" });
    current = null;
    $("Delta").hidden = true;
    nodes = [];
    refresh();
    $("Tree").replaceChildren();
    $("Stats").textContent = "";
    $("Figure").hidden = $("Details").hidden = $("Paid").hidden = true;
    record = records.find((r) => r.id === id);
    if (!record) throw Error("Select an available registry record.");
    $("Source").value = id;
    $("Row").max = $("Col").max = record.s.n;
    if (record.price) {
      $("Paid").hidden = false;
      $("Buy").href = "#registry/" + id;
      status("Choose your retrieved matrix to continue.");
      return;
    }
    status("Checking the published matrix…");
    await start(await api("fetch", { id }));
  }
  $("Source").onchange = () => task(() => load($("Source").value));
  $("Bytes").onchange = (e) =>
    task(async () => {
      const f = e.target.files[0];
      e.target.value = "";
      if (!f || f.size !== record.s.n ** 2 * 4)
        throw Error("Incorrect file size.");
      await start(await f.arrayBuffer());
    });
  $("Form").onsubmit = (e) => {
    e.preventDefault();
    task(async () => {
      if (nodes.length >= 64)
        throw Error(
          "Session limit reached. Export the receipts before starting again.",
        );
      status("Computing changed cells…");
      const { item } = await send({
        parent: current.receipt.revision,
        op: $("Op").value,
        index: index(),
        value: +$("Value").value,
      });
      const existing = find(item.receipt.revision);
      if (!existing) nodes.push(item);
      select(existing || item);
      status(
        existing
          ? "Existing fork selected."
          : "Fork complete. Change another cell or select an earlier branch.",
      );
    });
  };
  $("Save").onclick = () =>
    download(
      JSON.stringify(chain(), null, 2),
      "fork-" + current.receipt.revision + ".json",
    );
  $("Out").onclick = () =>
    download(current.out.buffer, current.receipt.revision + ".f32");
  async function audit(path) {
    status("Checking source and recomputing the complete path…");
    const live = (await api("registry")).records.find(
      (x) => x.id === record.id,
    );
    if (!live || live.digest !== record.digest)
      throw Error("Registry source unavailable or changed.");
    const { verified } = await send({ chain: path });
    status("Verified " + path.length + " receipts · " + verified.slice(0, 16));
  }
  $("Verify").onclick = () => task(() => audit(chain()));
  $("File").onchange = (e) =>
    task(async () => {
      const f = e.target.files[0];
      e.target.value = "";
      if (!f || f.size > 100000) throw Error("Choose a receipt under 100 KB.");
      await audit(JSON.parse(await f.text()));
    });
  return (id) =>
    task(async () => {
      if (current && (!id || record.id === id)) return;
      status("Loading registry…");
      records = (await api("registry")).records;
      $("Source").replaceChildren(
        ...records.map(
          (r) =>
            new Option(
              r.s.op +
                " · " +
                r.s.n +
                "² · " +
                r.id.slice(0, 10) +
                (r.price ? " · paid" : ""),
              r.id,
            ),
        ),
      );
      await load(id || records.find((r) => !r.price)?.id || records[0]?.id);
    });
}
