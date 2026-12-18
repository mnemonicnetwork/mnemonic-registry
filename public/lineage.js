export function lineage(records) {
  const groups = new Map(),
    seen = new Set();
  let avoided = 0,
    hits = 0;
  for (const r of records) {
    if (seen.has(r.id) || !r.base || !r.mid) continue;
    seen.add(r.id);
    const key = [r.base, r.mid, r.s.n, r.s.seed, r.s.version].join("/");
    let g = groups.get(key);
    if (!g) {
      g = {
        base: r.base,
        mid: r.mid,
        n: r.s.n,
        seed: r.s.seed,
        records: [],
        hits: 0,
        avoided: 0,
      };
      groups.set(key, g);
    }
    g.records.push(r);
    if (r.state === "Intermediate hit") {
      g.hits++;
      hits++;
      const cost = 2 * r.s.n ** 3;
      g.avoided += cost;
      avoided += cost;
    }
  }
  const ranked = [...groups.values()].sort(
    (a, b) =>
      b.hits - a.hits ||
      b.avoided - a.avoided ||
      b.records.length - a.records.length ||
      a.seed - b.seed,
  );
  return { ranked, avoided, hits };
}
export function inputSeed(seed, side) {
  return side === "B" ? (seed ^ 0x5a5a5a5a) >>> 0 : seed;
}
const short = (s) => s.slice(0, 7) + "…" + s.slice(-5);
const labels = {
  relu: "ReLU",
  square: "Matrix square",
  gram: "Gram matrix",
  product: "Matrix product",
};
const $ = (id) => document.getElementById(id);
const fmt = (x) => x.toLocaleString("en-US");
const row = (a, b) =>
  '<div class="row"><span>' + a + "</span><span>" + b + "</span></div>";
export function renderLineage(records, id) {
  const { ranked, avoided, hits } = lineage(records);
  const main = $("lineageData");
  if (!ranked.length) {
    main.textContent =
      "No computations yet. Publish a result in Compute to start a lineage.";
    return;
  }
  const g = id
    ? ranked.find((x) => x.records.some((r) => r.id === id))
    : ranked[0];
  if (!g) {
    main.innerHTML =
      'Unknown record. <a href="#lineage">View the most reused product</a>';
    return;
  }
  const product = g.records.find((r) => r.s.op === "product"),
    outputs = g.records.filter((r) => r.s.op !== "product");
  const target = g.records.find((r) => r.id === id);
  main.innerHTML = `<div class="lStats">${[
    ["Products", ranked.length],
    ["Recorded reuses", hits],
    ["Est. FLOPs saved", fmt(avoided)],
  ]
    .map(([k, v]) => "<div><small>" + k + "</small><div>" + v + "</div></div>")
    .join("")}</div>
 <div class="lGrid"><section><div class="bar"><small>Seed ${g.seed}　/　${g.n} × ${g.n}</small><button id="lRefresh">Refresh</button></div>
 <div id="lGraph"></div><small>Choose a node to trace its inputs. Green paths show recorded reuse.</small></section>
 <section id="lInspect" aria-live="polite"></section></div>
 <div class="lGrid"><section><h3>Most reused products</h3><input id="lSearch" type="search" aria-label="Filter products" placeholder="Search by seed, fingerprint or digest"><div id="lRanks"></div></section>
 <section><h3>How we count savings</h3><p>Each recorded intermediate hit skips one square matrix multiplication. Counting a multiply and an addition per inner step gives 2 × n³ floating-point operations.</p>
 ${row("Selected product", g.hits + " × " + fmt(2 * g.n ** 3))}${row("Est. FLOPs saved", fmt(g.avoided))}<p>Totals cover first publications in the registry. They exclude exact lookups, downloads and verification runs.</p></section></div>`;
  const graph = $("lGraph");
  const nodes = [
    ["A", "Input A", "Seed " + g.seed],
    ["B", "Input B", "Seed " + inputSeed(g.seed, "B")],
    ["P", "A × B", short(g.mid), product],
    ...outputs.map((r, i) => [
      "R" + i,
      labels[r.s.op],
      r.state === "Intermediate hit" ? "Reused" : "Computed",
      r,
    ]),
  ];
  const coordinates = [
    [91, 84],
    [91, 212],
    [346, 148],
    ...outputs.map((r, i) => [601, 148 + (i - (outputs.length - 1) / 2) * 94]),
  ];
  function select(key) {
    const [, title, , record] = nodes.find((a) => a[0] === key);
    const input = key === "A" || key === "B";
    const paths = nodes
      .map(([k, , , r], i) => {
        if (i === 2) return "";
        const [x, y] = coordinates[i],
          left = i < 2;
        const active = left ? !input || key === k : key === k || key === "P";
        const reuse = !left && r.state === "Intermediate hit";
        return `<path d="M${left ? x + 83 : x - 83} ${y} C${left ? 229 : 463} ${y} ${left ? 208 : 484} 148 ${left ? 263 : 429} 148" fill="none" stroke="${!active ? "#ddd" : reuse ? "#19934a" : "#171717"}" stroke-width="${reuse ? 3 : 1.6}" />`;
      })
      .join("");
    if (!graph.firstChild) {
      graph.innerHTML = `<svg viewBox="0 0 692 296" aria-label="Matrix dependency graph"><g id="lPaths"></g>${nodes
        .map(([k, t, sub], i) => {
          const [x, y] = coordinates[i];
          return `<g transform="translate(${x} ${y})" data-key="${k}" role="button" aria-label="${t}" tabindex="0"><rect x="-83" y="-36" width="166" height="72" rx="6" stroke="#111"/><text y="-3">${t}</text><text y="18">${sub}</text></g>`;
        })
        .join(
          "",
        )}${!outputs.length ? '<text x="594" y="151" style="font:13px Mono">No derived results</text>' : ""}</svg>`;
      for (const btn of graph.querySelectorAll("[data-key]")) {
        btn.onclick = () => select(btn.dataset.key);
        btn.onkeydown = (e) => {
          if (["Enter", " "].includes(e.key)) {
            e.preventDefault();
            btn.onclick();
          }
        };
      }
    }
    $("lPaths").innerHTML = paths;
    for (const btn of graph.querySelectorAll("[data-key]"))
      btn.setAttribute("aria-pressed", String(btn.dataset.key === key));
    let info = "";
    if (input) {
      const seed = inputSeed(g.seed, key);
      let state = seed;
      const vals = Array.from({ length: 4 }, () => {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        return Math.fround(state / 2147483648 - 1).toFixed(6);
      });
      info =
        row("Seed", seed) +
        row("Shape", g.n + " × " + g.n + " · Float32") +
        "<p>First four values in row order</p><code>" +
        vals.join("  ") +
        "</code><p>Generated from the workload seed" +
        (key === "B" ? " XOR 0x5A5A5A5A" : "") +
        ". Both inputs feed A × B.</p>";
    } else if (key === "P") {
      info =
        row("Reuses", g.hits) +
        row("Derived results", outputs.length) +
        "<small>Intermediate SHA-256</small><code>" +
        g.mid +
        "</code>" +
        (product
          ? ""
          : "<p>Stored as an intermediate without a standalone publication.</p>");
    } else {
      info =
        row(
          "Operation",
          { relu: "max(0, P)", gram: "P × Pᵀ", square: "P × P" }[record.s.op],
        ) +
        row("Product P", short(g.mid)) +
        row("First run", record.state) +
        "<small>Output SHA-256</small><code>" +
        record.digest +
        "</code>";
    }
    $("lInspect").innerHTML =
      "<h3>" +
      title +
      "</h3>" +
      info +
      (record
        ? '<a class="primary" href="#registry/' +
          record.id +
          '">Inspect record</a> <a class="lLink" href="#lineage/' +
          record.id +
          '">Link to node</a>'
        : "");
  }
  select(target && target !== product ? "R" + outputs.indexOf(target) : "P");
  function list() {
    const q = $("lSearch").value.trim().toLowerCase();
    $("lRanks").innerHTML =
      ranked
        .filter((x) =>
          [x.seed, x.mid, x.base, ...x.records.flatMap((r) => [r.id, r.digest])]
            .join(" ")
            .includes(q),
        )
        .map(
          (x) =>
            `<a class="row" ${x === g ? 'aria-current="true"' : ""} href="#lineage/${(x.records.find((r) => r.s.op === "product") || x.records[0]).id}"><span>${short(x.mid)}<br>Seed ${x.seed} · ${x.n}²</span><span>${x.hits} reuse${x.hits === 1 ? "" : "s"}<br>${fmt(x.avoided)} FLOPs</span></a>`,
        )
        .join("") || "<p>No matching products.</p>";
  }
  $("lSearch").oninput = list;
  list();
}
