import { compile, executePlan } from "./plan.js";

const workerLabel = (n) => n + (n === 1 ? " worker" : " workers");
const names = {
  product: "Product",
  gram: "Gram",
  square: "Square",
  relu: "ReLU",
};
const fmt = (x) => x.toLocaleString("en-US");
const row = (a, b) =>
  '<div class="row"><span>' + a + "</span><span>" + b + "</span></div>";
const label = (t) => names[t.op] + " · " + t.seed;

export function initCompiler(api, download) {
  const $ = (id) => document.getElementById(id);
  const rows = $("batchRows"),
    fields = $("batchFields"),
    panel = $("batchPlan"),
    run = $("batchRun"),
    results = $("batchResults"),
    status = $("batchStatus");
  let plan;
  function reset() {
    plan = null;
    run.hidden = true;
    panel.replaceChildren();
    results.replaceChildren();
    status.textContent =
      "Compile to compare arithmetic costs before running the batch.";
  }
  function controls() {
    $("batchAdd").disabled = rows.children.length >= 16;
    Array.from(rows.children).forEach((r, i) => {
      const b = r.querySelector("button");
      b.disabled = rows.children.length <= 2;
      b.setAttribute("aria-label", "Remove request " + (i + 1));
      r.querySelector("label span").textContent = "Request " + (i + 1);
    });
    reset();
  }
  function add(op, seed) {
    const el = document.createElement("div");
    el.className = "bar";
    el.innerHTML =
      "<label><span></span><select>" +
      Object.entries(names)
        .map(([v, n]) => '<option value="' + v + '">' + n + "</option>")
        .join("") +
      '</select></label><label>Seed<input type="number" required min="1" max="2147483647"></label><button type="button">×</button>';
    el.querySelector("select").value = op;
    el.querySelector("input").value = seed;
    el.querySelector("button").onclick = () => {
      el.remove();
      controls();
    };
    rows.append(el);
    controls();
  }
  add("gram", 42);
  add("square", 17389);
  add("relu", 17389);
  add("square", 17389);
  add("gram", 17390);
  $("batchAdd").onclick = () => add("product", 42 + rows.children.length);
  fields.oninput = reset;
  $("batchForm").onsubmit = async (e) => {
    e.preventDefault();
    reset();
    const start = performance.now();
    fields.disabled = true;
    status.textContent = "Checking open records and verifying SHA-256 digests…";
    try {
      const requests = Array.from(rows.children, (r) => ({
        op: r.querySelector("select").value,
        seed: r.querySelector("input").valueAsNumber,
      }));
      const { records } = await api("registry");
      plan = await compile(+$("batchSize").value, requests, records, (id) =>
        api("fetch", { id }),
      );
      plan.compileMs = performance.now() - start;
      const {
        original,
        optimized,
        tasks,
        duplicates,
        cacheSavings,
        sharedSavings,
      } = plan;
      const saved = (100 * (original - optimized)) / original;
      panel.innerHTML =
        row("Original operations", fmt(original)) +
        row("Planned operations", fmt(optimized)) +
        row("Duplicate requests", duplicates) +
        row("Saved by sharing", fmt(sharedSavings)) +
        row("Saved by recall", fmt(cacheSavings)) +
        '<div class="recallMeter"><div style="width:' +
        saved +
        '%"></div></div><p>Arithmetic estimates count each add, multiply or ReLU comparison once. They exclude data transfer, hashing and scheduling.</p>';
      for (const wave of new Set(tasks.map((t) => t.wave))) {
        const group = tasks.filter((t) => t.wave === wave);
        panel.innerHTML +=
          "<h4>" +
          (wave
            ? "Wave " +
              wave +
              " · " +
              workerLabel(Math.min(group.length, +$("batchLimit").value))
            : "Verified reuse") +
          "</h4>" +
          group
            .map((t) =>
              row(
                label(t),
                wave
                  ? t.fallback
                    ? "Fetch or integrity check failed · recompute"
                    : t.parent
                      ? "Uses product · " + t.seed
                      : "Generate from seed"
                  : '<a href="#registry/' + t.id + '">View record</a>',
              ),
            )
            .join("");
      }
      status.textContent =
        saved.toLocaleString("en-US", { maximumFractionDigits: 3 }) +
        "% fewer arithmetic operations · " +
        tasks.filter((t) => !t.wave).length +
        " verified hits";
      run.hidden = false;
      if (status.getBoundingClientRect().top > innerHeight * 0.65)
        status.scrollIntoView({ block: "center" });
    } catch (err) {
      status.textContent = "Could not compile. " + err.message;
    } finally {
      fields.disabled = false;
    }
  };
  run.onclick = async () => {
    const workers = [];
    fields.disabled = run.disabled = true;
    results.replaceChildren();
    status.textContent = "Executing independent steps…";
    try {
      const start = performance.now();
      const outputs = await executePlan(
        plan,
        (spec, base, lane) =>
          new Promise((resolve, reject) => {
            const worker = (workers[lane] ??= new Worker(
              "/compiler-worker.js",
              { type: "module" },
            ));
            worker.onmessage = (e) => resolve(e.data);
            worker.onerror = () =>
              reject(Error("Worker unavailable. Reload and retry."));
            worker.postMessage({ spec, base });
          }),
        +$("batchLimit").value,
      );
      const executionMs = performance.now() - start;
      status.textContent =
        outputs.length +
        " results · " +
        workerLabel(workers.length) +
        " · " +
        ((1 - plan.optimized / plan.original) * 100).toFixed(2) +
        "% fewer operations";
      results.innerHTML =
        "<h4>Results</h4>" +
        row("Compile & retrieve", plan.compileMs.toFixed(1) + " ms") +
        row("Execution & hashing", executionMs.toFixed(1) + " ms");
      function button(text, fn) {
        const b = document.createElement("button");
        b.textContent = text;
        b.onclick = fn;
        results.append(b);
      }
      button("Export report", () =>
        download(
          JSON.stringify(
            {
              ...plan,
              tasks: plan.tasks.map(({ out, ...t }) => t),
              executionMs,
              workers: workers.length,
            },
            null,
            2,
          ),
          "memory-compiler.json",
        ),
      );
      outputs.forEach((t, i) =>
        button(i + 1 + " · " + label(t) + " ↓ F32", () =>
          download(t.out, "matrix-" + (i + 1) + "-" + t.id + ".f32"),
        ),
      );
    } catch (err) {
      status.textContent = err.message;
    } finally {
      workers.forEach((w) => w.terminate());
      fields.disabled = run.disabled = false;
    }
  };
}
