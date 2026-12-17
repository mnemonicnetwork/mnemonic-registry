import { tree, verify } from "./tree.js";
const $ = (id) => document.getElementById(id);
const day = (t) => new Date(t).toISOString().slice(0, 10);
async function load() {
  const response = await fetch("/api/observatory");
  if (!response.ok) throw Error();
  const {
    records,
    at,
    root,
    counts: c,
    settlements,
    sample,
    limited,
    paidLimited,
    development,
  } = await response.json();
  const index = await tree(records);
  if (index.root !== root) throw Error("Root mismatch");
  $("stamp").textContent =
    (development ? "Local" : "Production") +
    " snapshot · " +
    new Date(at).toUTCString();
  const reuse = c.partial + c.exact,
    total = c.fresh + reuse;
  for (const [label, value] of [
    ["Unique results", records.length],
    ["Run requests", total],
    ["Cache hits", reuse],
    ["Hit rate", total ? ((100 * reuse) / total).toFixed(1) + "%" : "—"],
    ["Est. CPU avoided", c.saved.toFixed(2) + " ms"],
  ]) {
    const cell = document.createElement("div");
    for (const [tag, text] of [
      ["small", label],
      ["b", value],
    ]) {
      const el = document.createElement(tag);
      el.textContent = text;
      cell.append(el);
    }
    $("stats").append(cell);
  }
  $("note").textContent =
    (development
      ? "This session"
      : limited
        ? "First 5,000 recorded runs"
        : "Recorded runs since telemetry began") +
    " · " +
    c.exact +
    " exact hits / " +
    c.partial +
    " intermediate hits. Avoided time sums original compute durations for exact hits only.";
  for (let i = 13; i >= 0; i--) {
    const d = day(at - i * 86400000),
      rows = records.filter((r) => day(r.created) === d);
    const bar = document.createElement("i");
    bar.title = d + " · " + rows.length;
    bar.dataset.count = rows.length;
    $("chart").append(bar);
    if (i === 13) $("first").textContent = d;
    if (!i) $("last").textContent = d;
    if (rows.length) {
      const row = document.createElement("div");
      row.textContent =
        d +
        "　" +
        rows.length +
        " published　·　" +
        (rows.reduce((v, r) => v + r.ms, 0) / rows.length).toFixed(2) +
        " ms mean compute";
      $("activity").prepend(row);
    }
  }
  const bars = [...$("chart").children],
    peak = Math.max(1, ...bars.map((b) => +b.dataset.count));
  bars.forEach((b) => (b.style.height = (100 * b.dataset.count) / peak + "%"));
  const bytes = new Map(
    records.flatMap((r) => [
      [r.mid, r.size],
      [r.digest, r.size],
    ]),
  );
  $("health").textContent = ["primary", "replica"]
    .map(
      (k) =>
        sample.filter((r) => r[k]).length +
        " / " +
        sample.length +
        " " +
        k +
        " hashes matched",
    )
    .join("　·　");
  $("storage").textContent =
    "Sample of latest outputs, up to four. Registry references " +
    bytes.size +
    " distinct blocks (" +
    ([...bytes.values()].reduce((a, b) => a + b, 0) / 1048576).toFixed(2) +
    " MiB before replication).";
  $("root").textContent = root || "Empty registry";
  const pick = $("pick");
  index.rows.forEach(([id, , op, n, seed], i) =>
    pick.add(
      new Option(
        op + " · " + n + "² · seed " + seed + " · " + id.slice(0, 14),
        i,
      ),
    ),
  );
  if (!records.length) pick.parentElement.hidden = true;
  else {
    let url;
    pick.onchange = () => {
      const proof = index.proof(+pick.value);
      $("entry").href = "/#registry/" + proof.entry[0];
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(
        new Blob([JSON.stringify(proof, null, 2)], {
          type: "application/json",
        }),
      );
      $("save").href = url;
      $("result").textContent = "";
      $("proof").onclick = async () => {
        const ok = await verify(proof, root);
        if (pick.value === String(index.rows.indexOf(proof.entry)))
          $("result").textContent = ok
            ? "Verified · " + proof.path.length + " steps · " + proof.entry[0]
            : "Verification failed";
      };
    };
    pick.onchange();
  }
  const amount = settlements.reduce((sum, r) => sum + r.lamports, 0);
  $("paid").textContent =
    (paidLimited
      ? "First 100 settlements"
      : settlements.length + " finalized retrieval payments") +
    " · " +
    amount / 1e9 +
    " SOL";
  for (const r of settlements) {
    const link = document.createElement("a");
    link.href = "https://explorer.solana.com/tx/" + r.sig;
    link.textContent = r.sig.slice(0, 16) + "… · " + r.lamports + " lamports";
    $("links").append(link, document.createElement("br"));
  }
  document.querySelector("main").hidden = false;
}
load().catch(
  (e) =>
    ($("stamp").textContent =
      e.message === "Root mismatch"
        ? "Manifest root mismatch. Snapshot withheld."
        : "Snapshot unavailable. Please refresh shortly."),
);
