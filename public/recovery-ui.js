import { limit } from "./recovery.js";
export function recoveryPanel(panel, report, inputs) {
  const section = document.createElement("section");
  panel.before(section);
  section.innerHTML = `<h3>Phase 5 · Archive recovery</h3>
    <p>Check a backup on this device. Compare the exact file with the pinned testnet export, recompute every output and rebuild the checkpoint root.</p>
    <button type="button">Check published archive</button>
    <button type="button">Check local file</button>
    <input type="file" hidden accept=".json">
    <pre role="status" style="overflow-wrap:anywhere"></pre>
    <a hidden download="mnemonic-recovery.json">Download verification report</a>`;
  const [check, pick] = section.querySelectorAll("button"),
    file = section.querySelector("input"),
    status = section.querySelector("pre"),
    link = section.querySelector("a");
  async function run(local) {
    check.disabled = pick.disabled = true;
    link.hidden = true;
    if (link.href) URL.revokeObjectURL(link.href);
    status.textContent = "Checking archive and rebuilding results…";
    let worker, timer;
    try {
      if (local && local.size > limit) throw Error("Archive exceeds 1 MiB");
      const src =
        local ||
        (await fetch("/block-history.json", {
          cache: "no-store",
          signal: AbortSignal.timeout(15000),
        }));
      if (!local && !src.ok) throw Error("Archive unavailable");
      const bytes = await src.arrayBuffer();
      worker = new Worker("/audit-worker.js", { type: "module" });
      const result = await new Promise((resolve, reject) => {
        timer = setTimeout(
          () => reject(Error("Verification timed out")),
          60000,
        );
        worker.onerror = () => reject(Error("Worker interrupted"));
        worker.onmessage = ({ data }) =>
          data.error ? reject(Error(data.error)) : resolve(data);
        worker.postMessage({ mode: "recover", bytes, report, inputs }, [bytes]);
      });
      status.textContent = `Verified · ${result.blocks} blocks · ${result.outputs} outputs · Height ${result.height}\nRoot  ${result.root}\nFile  ${result.sha256}`;
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(result, null, 2)], {
          type: "application/json",
        }),
      );
      link.hidden = false;
    } catch (e) {
      status.textContent = "Check failed · " + e.message;
    } finally {
      clearTimeout(timer);
      worker?.terminate();
      check.disabled = pick.disabled = false;
    }
  }
  check.onclick = () => run();
  pick.onclick = () => file.click();
  file.onchange = () => {
    if (file.files.length) run(file.files[0]);
    file.value = "";
  };
}
