const $ = (id) => document.getElementById(id);
const names = {
  product: "Product",
  gram: "Gram matrix",
  square: "Square",
  relu: "ReLU",
};
const fmt = (n) => n.toLocaleString("en-US");
const status = (t) => ($("evStatus").textContent = t);
const compact = ({ base, out, ...rest }) => rest;
function compute(data) {
  return new Promise((resolve, reject) => {
    const w = new Worker("/evolution-worker.js", { type: "module" });
    w.onmessage = ({ data }) => {
      w.terminate();
      data.error ? reject(Error(data.error)) : resolve(data.value);
    };
    w.onerror = () => {
      w.terminate();
      reject(Error("Computation worker failed."));
    };
    w.postMessage(data);
  });
}
function db() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("mnemonic-evolution", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("runs", { keyPath: "revision" });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}
async function storage(item) {
  const d = await db();
  try {
    return await new Promise((resolve, reject) => {
      const tx = d.transaction("runs", item ? "readwrite" : "readonly"),
        store = tx.objectStore("runs"),
        req = item ? store.put(item) : store.getAll();
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    d.close();
  }
}
export function evolution(api, download) {
  let runs = [],
    selected = null,
    busy = false;
  function path() {
    const chain = [];
    let r = selected;
    while (r) {
      if (chain.includes(r)) throw Error("Circular history");
      chain.unshift(r);
      if (!r.parent) break;
      r = runs.find((x) => x.revision === r.parent);
      if (!r) throw Error("Missing ancestor");
    }
    return chain;
  }
  async function task(fn) {
    if (busy) return;
    busy = true;
    $("evFields").disabled = true;
    $("evHistory").inert = true;
    try {
      await fn();
    } catch (e) {
      status(e.message);
    } finally {
      busy = false;
      $("evFields").disabled = false;
      $("evHistory").inert = false;
    }
  }
  function maps(r) {
    const parent = runs.find((x) => x.revision === r?.parent);
    $("evMaps").hidden = !parent;
    if (!parent) return;
    const ctx = $("evCanvas").getContext("2d");
    const panels = [parent, r];
    if (parent.s.n === r.s.n)
      panels.push({ s: r.s, out: r.out.map((x, i) => x - parent.out[i]) });
    $("evCanvas").width = panels.length * 310 - 20;
    $("evLabel").textContent =
      panels.length === 3
        ? "Parent / Revision / Change"
        : "Parent / Revision · Different sizes";
    let max = 0;
    for (const item of panels)
      for (const v of item.out) max = Math.max(max, Math.abs(v));
    ctx.clearRect(0, 0, 600, 290);
    ctx.imageSmoothingEnabled = false;
    for (const [i, item] of panels.entries()) {
      const tmp = document.createElement("canvas");
      tmp.width = tmp.height = item.s.n;
      const c = tmp.getContext("2d"),
        img = c.createImageData(tmp.width, tmp.height);
      item.out.forEach((v, j) => {
        const w = Math.sqrt(Math.abs(v) / (max || 1));
        const end = v < 0 ? [12, 12, 12] : [0, 174, 73];
        for (let k = 0; k < 3; k++)
          img.data[j * 4 + k] = 255 - w * (255 - end[k]);
        img.data[j * 4 + 3] = 255;
      });
      c.putImageData(img, 0, 0);
      ctx.drawImage(tmp, i * 310, 0, 290, 290);
    }
  }
  $("evFile").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.disabled = true;
    const check = $("evCheck");
    try {
      if (file.size > 2000000) throw Error("File exceeds 2 MB.");
      const { version, chain } = JSON.parse(await file.text());
      if (
        version !== 1 ||
        !Array.isArray(chain) ||
        !chain.length ||
        chain.length > 128
      )
        throw Error("Choose a version 1 history with 1–128 revisions.");
      check.textContent = "Recomputing…";
      const n = await compute({ chain });
      check.textContent =
        "Verified " +
        n +
        " revisions. Final output SHA-256 · " +
        chain.at(-1).output;
    } catch (err) {
      check.textContent = "Verification failed. " + err.message;
    } finally {
      e.target.disabled = false;
      e.target.value = "";
    }
  };
  function select(r) {
    maps(r);
    selected = r;
    $("evRun").textContent = r ? "Run fork" : "Create root";
    $("evNew").hidden = !r;
    $("evActions").hidden = !r;
    $("evReport").replaceChildren();
    if (r) {
      const { s, diff } = r;
      $("evN").value = s.n;
      $("evSeed").value = s.seed;
      $("evOp").value = s.op === "product" ? "relu" : "product";
      const line = (k, v) => {
        const div = document.createElement("div");
        div.className = "row";
        for (const text of [k, v]) {
          const el = document.createElement("span");
          el.textContent = text;
          div.append(el);
        }
        $("evReport").append(div);
      };
      line("Selected", names[s.op] + " · " + s.n + "² · seed " + s.seed);
      line("Product", r.source);
      line("Operations skipped", fmt(r.saved) + " / " + fmt(r.full));
      if (r.parent) {
        if (diff) {
          line("Changed elements", fmt(diff.changed) + " / " + fmt(s.n * s.n));
          line("Mean absolute change", diff.mean.toPrecision(5));
          line("Largest change", diff.max.toPrecision(5));
        } else line("Comparison", "Dimensions differ");
      }
      for (const [k, v] of [
        ["Fingerprint", r.id],
        ["Output SHA-256", r.output],
        ["Revision", r.revision],
      ]) {
        const code = document.createElement("code");
        code.textContent = v;
        $("evReport").append(k, code);
      }
      const root = path()[0];
      if (root.origin) {
        const a = document.createElement("a");
        a.href = "#registry/" + root.origin;
        a.textContent = "Inspect original registry record";
        $("evReport").append(a);
      }
    }
    const area = $("evHistory");
    area.replaceChildren();
    const ancestors = new Set(path());
    function branch(parent, container) {
      for (const node of runs.filter((x) => x.parent === parent)) {
        const entry = document.createElement("div"),
          button = document.createElement("button");
        entry.className = "evNode";
        button.type = "button";
        button.className =
          selected === node ? "chosen" : ancestors.has(node) ? "ancestor" : "";
        button.textContent =
          names[node.s.op] +
          " · " +
          node.s.n +
          "² · " +
          node.s.seed +
          " / " +
          node.revision.slice(0, 8);
        button.onclick = () => {
          select(node);
          status("Selected revision. Edit a parameter to branch here.");
        };
        entry.append(button);
        container.append(entry);
        branch(node.revision, entry);
      }
    }
    branch(null, area);
    if (!runs.length) area.textContent = "Create a root to start your tree.";
    status(
      r
        ? "Change a parameter to create a branch."
        : "Choose your starting matrix.",
    );
  }
  async function save(s, record) {
    const r = await compute({ s, prior: selected, record });
    const old = runs.find((x) => x.revision === r.revision);
    if (old) {
      if (record && !old.origin) {
        old.origin = record.id;
        await storage(old);
      }
      select(old);
      status("Existing revision selected.");
      return;
    }
    r.created = Date.now();
    await storage(r);
    runs.push(r);
    select(r);
    status(
      record
        ? "Registry digest matched. Root saved."
        : "Revision saved in this browser.",
    );
  }
  $("evForm").onsubmit = (e) => {
    e.preventDefault();
    task(async () => {
      status("Computing…");
      await save({
        op: $("evOp").value,
        n: +$("evN").value,
        seed: +$("evSeed").value,
      });
    });
  };
  $("evNew").onclick = () => select(null);
  $("evVerify").onclick = () =>
    task(async () => {
      status("Recomputing without cache…");
      const n = await compute({ chain: path() });
      status("Verified " + n + " of " + n + " revisions by fresh computation.");
    });
  $("evExport").onclick = () =>
    download(
      JSON.stringify({ version: 1, chain: path().map(compact) }, null, 2),
      "mnemonic-" + selected.revision + ".json",
    );
  $("evMatrix").onclick = () =>
    download(selected.out.buffer, selected.id + ".f32");
  return (id) =>
    task(async () => {
      status("Loading revisions…");
      runs = (await storage()).sort((a, b) => a.created - b.created);
      select(id ? null : runs.at(-1) || null);
      if (id) {
        status("Checking open registry record…");
        const r = (await api("registry")).records.find((x) => x.id === id);
        if (!r || r.price !== 0 || r.s.inputs)
          throw Error("Select an open, single-recipe record.");
        await save(r.s, r);
      }
    });
}
