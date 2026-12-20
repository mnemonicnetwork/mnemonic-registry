import { step } from "./plan.js";
self.onmessage = ({ data: { spec, base } }) => {
  const out = step(spec, base);
  self.postMessage(out, [out.buffer]);
};
