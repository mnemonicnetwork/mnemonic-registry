import { recoveryPanel } from "./recovery-ui.js";
import { batch, verify } from "./batch.js";
const get = (id) => document.getElementById(id);
const run = get("run"),
  search = get("search"),
  out = get("results"),
  status = get("report");
function add(parent, tag, label, href) {
  const e = document.createElement(tag);
  e.textContent = label;
  if (href) e.href = href;
  parent.append(e);
  return e;
}
try {
  const [data, report, source] = await Promise.all(
    ["block-history", "qbft-report", "chain"].map(async (f) => {
      const response = await fetch("/" + f + ".json");
      if (!response.ok) throw Error("Missing " + f);
      return response.json();
    }),
  );
  const { blocks, records } = data;
  const tree = await batch(data);
  const panel = document.createElement("section");
  status.after(panel);
  recoveryPanel(panel, report, source.receipts);
  add(panel, "h3", "Phase 4 · Solana devnet");
  add(panel, "p", "Local batch root · No devnet confirmation attached");
  add(panel, "pre", tree.root).style.overflowWrap = "anywhere";
  add(panel, "p", "Open a computation to check its inclusion in this batch.");
  status.textContent =
    "Four local nodes agreed at export. Verify this copy in your browser.";
  run.disabled = false;
  run.onclick = () => {
    run.disabled = true;
    status.textContent = "Checking block links and computing matrices…";
    const w = new Worker("/audit-worker.js", { type: "module" });
    const end = (msg) => {
      status.textContent = msg;
      w.terminate();
      run.disabled = false;
    };
    w.onerror = () => end("Verification interrupted");
    w.onmessage = ({ data: d }) =>
      end(
        d.error
          ? "Failed · " + d.error
          : d.count +
              " outputs verified · " +
              blocks.length +
              " linked blocks checked",
      );
    w.postMessage([data, report, source.receipts]);
  };
  const links = blocks.map((b) => {
    const a = add(get("strip"), "a", String(b.number), "#block-" + b.number);
    if (records.some((r) => r.block === b.number)) a.className = "written";
    a.onclick = () => {
      search.value = "";
      render(a.hash);
    };
    return a;
  });
  function render(hash) {
    const q = search.value.trim().toLowerCase();
    const chosen = hash.startsWith("#record-")
      ? records.find((r) => r.id === hash.slice(8))
      : null;
    const index =
      chosen?.block ??
      (hash.startsWith("#block-") ? Number(hash.slice(7)) : null);
    links.forEach((a, i) => a.toggleAttribute("aria-current", i === index));
    out.replaceChildren();
    if (hash && !chosen && index === null) {
      out.textContent = "Unknown record";
      return;
    }
    if (hash || q)
      add(out, "a", "Show all computations", "#").onclick = () => {
        search.value = "";
        render("");
      };
    const match = (v) => v.toLowerCase().includes(q);
    for (const b of [...blocks].reverse()) {
      const rs = records.filter((r) => r.block === b.number);
      if (index !== null && index !== b.number) continue;
      const hit =
        q &&
        (String(b.number) === q ||
          (!/^\d+$/.test(q) && (match(b.hash) || b.transactions.some(match))));
      const visible = rs.filter((r) =>
        chosen
          ? r.id === chosen.id
          : !q ||
            hit ||
            (!/^\d+$/.test(q) && [r.id, r.digest, r.s.op].some(match)),
      );
      if (!visible.length && !hit && index === null) continue;
      const section = add(out, "article", "");
      add(section, "a", "Block " + b.number, "#block-" + b.number);
      add(section, "pre", b.hash);
      if (index !== null || !rs.length) {
        add(section, "pre", "Previous block hash · " + b.parent);
        for (const tx of b.transactions)
          add(section, "pre", "Transaction · " + tx);
        if (!rs.length) add(section, "p", "No registry events in this block.");
      }
      for (const r of visible) {
        const details = add(section, "details", "");
        details.open = !!chosen || !!q;
        add(
          details,
          "summary",
          r.s.op +
            "　 /　" +
            r.s.n +
            " × " +
            r.s.n +
            "　 /　" +
            r.id.slice(0, 14),
        );
        add(
          details,
          "pre",
          "Fingerprint · " +
            r.id +
            "\nOutput · " +
            r.digest +
            "\nTransaction · " +
            r.tx,
        );
        if (r.s.seed) add(details, "pre", "Seed · " + r.s.seed);
        for (const [label, list] of [
          ["Parent", r.parents],
          [
            "Used by",
            records.filter((x) => x.parents.includes(r.id)).map((x) => x.id),
          ],
        ]) {
          for (const id of list) {
            add(details, "a", label + " · " + id.slice(0, 18), "#record-" + id);
            details.append("　");
          }
        }
        details.append(document.createElement("br"));
        const a = add(
          details,
          "a",
          "Export receipt",
          "data:application/json;charset=utf-8," +
            encodeURIComponent(
              JSON.stringify(
                { chainId: data.chainId, contract: data.contract, ...r },
                null,
                2,
              ),
            ),
        );
        a.download = r.id + ".json";
        const proof = tree.proofs[records.indexOf(r)];
        details.append("　");
        const check = add(details, "button", "Verify inclusion");
        const result = add(details, "p", "");
        result.setAttribute("role", "status");
        check.onclick = async () => {
          result.textContent = (await verify(tree.root, tree.header, r, proof))
            ? "Included in local root · " +
              proof.path.length +
              " sibling hashes checked"
            : "Inclusion failed";
        };
        add(
          details,
          "a",
          "Download proof",
          "data:application/json;charset=utf-8," +
            encodeURIComponent(
              JSON.stringify(
                {
                  version: "mnemo/v1",
                  root: tree.root,
                  header: tree.header,
                  record: r,
                  proof,
                },
                null,
                2,
              ),
            ),
        ).download = r.id + ".proof.json";
      }
    }
    if (!out.querySelector("article"))
      add(out, "p", "No matching blocks or computations.");
  }
  search.oninput = () => {
    history.replaceState(null, "", location.pathname);
    render("");
  };
  window.onhashchange = () => {
    search.value = "";
    render(location.hash);
    out.scrollIntoView({ block: "nearest" });
  };
  render(location.hash);
} catch (e) {
  status.textContent = "Snapshot unavailable · " + e.message;
  run.disabled = true;
}
