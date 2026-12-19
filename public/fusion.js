import { sha } from "./tree.js";
export const operators = {
  sum: "Sum",
  mean: "Mean",
  hadamard: "Element-wise product",
  matmul: "Matrix multiplication",
};
const $ = (id) => document.getElementById(id);
const short = (id) => id.slice(0, 8) + "…" + id.slice(-5);
export function ancestry(root, records, names, download) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const seen = new Map();
  const view = document.createElement("div");
  view.className = "ancestry";
  function visit(id, depth) {
    const r = byId.get(id);
    const a = document.createElement("a");
    a.style.marginLeft = depth * 12 + "px";
    a.href = "#registry/" + id;
    a.textContent =
      (depth ? "└ " : "") +
      (r
        ? names[r.s.op] + (r.s.inputs ? "" : " · seed " + r.s.seed)
        : "Missing source") +
      " · " +
      short(id) +
      (seen.has(id) ? " · shared" : "");
    view.append(a);
    if (!r || seen.has(id)) return;
    seen.set(id, r);
    for (const child of r.s.inputs || []) visit(child, depth + 1);
  }
  visit(root.id, 0);
  const btn = document.createElement("button");
  btn.textContent = "Export dependency tree";
  btn.onclick = () =>
    download(
      JSON.stringify({ root: root.id, records: [...seen.values()] }, null, 2),
      root.id + "-tree.json",
    );
  view.append(btn);
  return view;
}
export function setupFusion({
  names,
  records,
  api,
  refresh,
  authorize,
  download,
}) {
  const form = $("fusionForm"),
    slots = $("fusionSlots"),
    status = $("fusionStatus");
  const choices = () =>
    records().filter((r) => r.price === 0 && (r.depth || 0) < 8);
  let selected = [],
    n,
    generation = 0;
  const label = (r) =>
    names[r.s.op] +
    " · " +
    (r.s.inputs ? "fusion" : "seed " + r.s.seed) +
    " · " +
    short(r.id);
  const recipe = () => ({
    version: 2,
    op: $("fusionOp").value,
    n,
    inputs: [...selected],
  });
  async function preview() {
    const tick = ++generation;
    status.replaceChildren();
    $("fusionSubmit").disabled = true;
    $("fusionId").textContent = "";
    const graph = $("fusionGraph");
    graph.replaceChildren();
    if (selected.length < 2) return;
    const id = await sha(JSON.stringify(recipe()));
    if (tick !== generation) return;
    $("fusionId").textContent = id;
    const h = selected.length * 46,
      y = h / 2;
    graph.setAttribute("viewBox", "0 0 430 " + h);
    graph.innerHTML =
      selected
        .map((key, i) => {
          const r = records().find((r) => r.id === key),
            cy = 23 + i * 46;
          return `<a href="#registry/${key}"><rect x="1" y="${cy - 18}" width="192" height="36" rx="5" fill="white" stroke="#b7b7b7"/><text x="12" y="${cy - 3}">${names[r.s.op]}</text><text x="12" y="${cy + 11}" fill="#666">${short(key)}</text></a><path d="M193 ${cy} C235 ${cy} 214 ${y} 255 ${y}" fill="none" stroke="#333"/>`;
        })
        .join("") +
      `<rect x="255" y="${y - 22}" width="174" height="44" fill="#9afcb8" stroke="#161616" rx="5"/><text x="267" y="${y - 2}">${operators[$("fusionOp").value]}</text><text x="267" y="${y + 13}">${n} × ${n} · Float32</text>`;
    const old = records().find((r) => r.id === id);
    $("fusionPrice").disabled = !!old;
    $("fusionSubmit").textContent = old
      ? "Open existing result"
      : "Fuse & publish";
    $("fusionSubmit").disabled = false;
    if (old)
      status.textContent =
        "Already published. Opening this record preserves its existing price.";
  }
  function draw() {
    const available = choices().filter((r) => r.s.n === n);
    slots.replaceChildren();
    selected.forEach((id, i) => {
      const group = document.createElement("label");
      group.textContent = "Source " + (i + 1);
      const input = document.createElement("select");
      for (const r of available) {
        const opt = new Option(label(r), r.id, false, r.id === id);
        opt.disabled = selected.includes(r.id) && r.id !== id;
        input.add(opt);
      }
      input.onchange = () => {
        selected[i] = input.value;
        draw();
      };
      group.append(input);
      slots.append(group);
    });
    $("moreSource").disabled = selected.length >= Math.min(4, available.length);
    $("lessSource").disabled = selected.length <= 2;
    preview();
  }
  function load(first) {
    const rows = choices();
    const sizes = [256, 128, 64, 512].filter(
      (size) => rows.filter((r) => r.s.n === size).length >= 2,
    );
    const src = rows.find((r) => r.id === first);
    n = sizes.includes(src?.s.n) ? src.s.n : sizes.includes(n) ? n : sizes[0];
    $("fusionN").replaceChildren(
      ...sizes.map(
        (size) => new Option(size + " × " + size, size, false, n === size),
      ),
    );
    selected = rows
      .filter((r) => r.s.n === n)
      .sort((a, b) => Number(b.id === first) - Number(a.id === first))
      .slice(0, 2)
      .map((r) => r.id);
    draw();
    if (!n)
      status.textContent =
        "Publish two open results with matching dimensions in Compute first.";
  }
  $("fusionN").onchange = () => {
    n = +$("fusionN").value;
    load();
  };
  $("moreSource").onclick = () => {
    selected.push(
      choices().find((r) => r.s.n === n && !selected.includes(r.id)).id,
    );
    draw();
  };
  $("lessSource").onclick = () => {
    selected.pop();
    draw();
  };
  $("fusionOp").onchange = preview;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const spec = recipe(),
      id = await sha(JSON.stringify(spec));
    if (records().some((r) => r.id === id)) {
      location.hash = "registry/" + id;
      return;
    }
    const price = Math.round(Number($("fusionPrice").value) * 1e9);
    $("fusionFields").disabled = true;
    try {
      status.textContent = price
        ? "Approve the listing terms in Phantom…"
        : "Checking source hashes…";
      const auth = price ? await authorize(id, price) : {};
      status.textContent = "Verifying inputs and publishing…";
      const d = await api("run", { ...spec, price, ...auth });
      if (d.record.id !== id) throw Error("Unexpected fingerprint");
      await refresh();
      $("fusionPrice").value = "0";
      await preview();
      status.innerHTML =
        "<h3>" +
        d.state +
        "</h3><small>Output SHA-256</small><code>" +
        d.record.digest +
        '</code><a class="primary" href="#registry/' +
        id +
        '">Inspect & verify</a>';
      status.append(ancestry(d.record, records(), names, download));
    } catch (err) {
      status.textContent = err.message;
    } finally {
      $("fusionFields").disabled = false;
    }
  };
  return load;
}
