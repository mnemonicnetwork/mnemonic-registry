import { hash } from "./engine.mjs";
import fs from "node:fs";
import http from "node:http";
const dir = process.env.PEER_DIR || "data/replica";
fs.mkdirSync(dir, { recursive: true });
if (!process.env.PEER_KEY) throw Error("Set PEER_KEY");
http
  .createServer(async (req, res) => {
    try {
      const id = req.url.slice(1);
      if (
        req.headers.authorization !== "Bearer " + process.env.PEER_KEY ||
        !/^([a-f0-9]{64})$/.test(id)
      )
        throw Error();
      const path = dir + "/" + id;
      if (req.method === "PUT") {
        let n = 0;
        const parts = [];
        for await (const chunk of req) {
          n += chunk.length;
          if (n > 1048576) throw Error();
          parts.push(chunk);
        }
        const b = Buffer.concat(parts);
        if (hash(b) !== id) throw Error();
        fs.writeFileSync(path, b);
      }
      const data = fs.readFileSync(path);
      if (hash(data) !== id) throw Error();
      res.end(req.method === "PUT" ? "ok" : data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  })
  .listen(+(process.env.PEER_PORT || 8942), "127.0.0.1", () =>
    process.send?.("ready"),
  );
if (process.send) process.on("disconnect", () => process.exit(0));
