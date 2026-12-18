export function initRecall(registry, refresh, download) {
  const $ = (id) => document.getElementById(id);
  const form = $("recallForm"),
    result = $("recallResult"),
    run = $("runRecall");
  for (const letter of ["A", "B"]) {
    $("inputs" + letter).innerHTML =
      "<label>Branch " +
      letter +
      '<select id="op' +
      letter +
      '"><option value="product">Product</option><option value="relu">ReLU</option><option value="gram">Gram matrix</option><option value="square">Square</option></select></label><label>Seed<input required type="number" id="seed' +
      letter +
      '" value="42" min="1" max="2147483647"></label>';
  }
  $("opA").value = "relu";
  $("opB").value = "square";
  const inputs = () =>
    ["A", "B"].map((l) => ({
      op: $("op" + l).value,
      seed: +$("seed" + l).value,
    }));
  const calculate = (data) =>
    new Promise((resolve, reject) => {
      const worker = new Worker("/recall-worker.js", { type: "module" });
      const finish = (value) => {
        worker.terminate();
        value.error ? reject(Error(value.error)) : resolve(value);
      };
      worker.onmessage = (e) => finish(e.data);
      worker.onerror = () =>
        finish({ error: "Worker unavailable. Refresh and retry." });
      worker.postMessage(data);
    });
  const fmt = (x) => x.toLocaleString("en-US");
  const row = (a, b) =>
    '<div class="row"><span>' + a + "</span><span>" + b + "</span></div>";
  form.oninput = () => (result.textContent = "Run to check the new selection.");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const params = {
      n: +$("recallN").value,
      inputs: inputs(),
      merge: $("merge").value,
    };
    const compare = $("compareFull").checked,
      rate = +$("recallRate").value;
    for (const el of form.elements) el.disabled = true;
    result.textContent = "Checking registry…";
    try {
      await refresh();
      const records = registry()
        .filter((r) => !r.price && r.s.n === params.n)
        .map(({ id, digest, price }) => ({ id, digest, price }));
      result.textContent = "Verifying and combining matrices…";
      const { out, ...report } = await calculate({ ...params, records });
      const saved = report.full - report.actual;
      let comparison = "";
      if (compare) {
        const full = await calculate({ ...params, records: [] });
        if (full.hash !== report.hash)
          throw Error("Output mismatch. Discarded the result.");
        report.fullMs = full.ms;
        const delta = full.ms - report.ms;
        comparison =
          row("Full run · SHA-256 match", full.ms.toFixed(2) + " ms") +
          row(
            delta >= 0 ? "Time saved" : "Extra time",
            Math.abs(delta).toFixed(2) + " ms",
          );
      }
      report.solPerBillion = rate;
      result.innerHTML =
        "<h3>" +
        ((100 * saved) / report.full).toFixed(1) +
        '% of operations skipped</h3><div class="recallMeter"><div style="width:' +
        (100 * saved) / report.full +
        '%"></div></div>' +
        row("Skipped / full", fmt(saved) + " / " + fmt(report.full)) +
        row("Recall incl. fetch", report.ms.toFixed(2) + " ms") +
        comparison +
        (rate
          ? row(
              "Estimated compute savings",
              ((rate * saved) / 1e9).toPrecision(4) + " SOL",
            )
          : "") +
        "<h3>Execution trace</h3>" +
        report.trace
          .map((t) =>
            row(
              t.id
                ? '<a href="#registry/' + t.id + '">' + t.key + " ↗</a>"
                : t.key,
              t.status,
            ),
          )
          .join("") +
        "<p>Output SHA-256</p><code>" +
        report.hash +
        '</code><p><button id="saveMatrix">Matrix .f32</button> <button id="saveTrace">Trace .json</button></p>';
      $("saveMatrix").onclick = () =>
        download(out.buffer, report.hash + ".f32");
      $("saveTrace").onclick = () =>
        download(JSON.stringify(report, null, 2), report.hash + ".json");
    } catch (e) {
      result.textContent = e.message || "Unable to read registry. Retry.";
    } finally {
      for (const el of form.elements) el.disabled = false;
    }
  };
}
