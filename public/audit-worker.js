import { audit } from "./audit.js";
self.onmessage = async ({ data }) => {
  try {
    postMessage({ count: await audit(...data) });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
