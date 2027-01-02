import { recover } from "./recovery.js";
import { audit } from "./audit.js";
self.onmessage = async ({ data }) => {
  try {
    if (data.mode === "recover")
      postMessage(await recover(data.bytes, data.report, data.inputs));
    else postMessage({ count: await audit(...data) });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
