import { hash } from "./engine.mjs";
import { basename, join } from "node:path";
import { timingSafeEqual, randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";

const dir = process.env.PEER_DIR || "data/replica";
fs.mkdirSync(dir, { recursive: true });
if (!process.env.PEER_KEY) throw Error("Missing replica credential");
const expected = Buffer.from(hash("Bearer " + process.env.PEER_KEY), "hex");
delete process.env.PEER_KEY;

const maxBytes = 1024 * 1024;
const deadline = Number(process.env.PEER_TIMEOUT_MS || 10000);
if (!Number.isInteger(deadline) || deadline < 100 || deadline > 30000)
  throw Error("Invalid upload deadline");

const server = http.createServer(
  { headersTimeout: 5000, requestTimeout: 30000 },
  async (req, res) => {
    const fail = (status) => {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(status, { Connection: "close" });
      res.end();
    };
    const supplied = Buffer.from(hash(req.headers.authorization || ""), "hex");
    if (!timingSafeEqual(expected, supplied)) return fail(401);
    if (!["PUT", "GET"].includes(req.method)) return fail(405);
    const id = req.url.slice(1);
    if (!/^[a-f0-9]{64}$/.test(id)) return fail(404);
    const path = join(dir, basename(Buffer.from(id, "hex").toString("hex")));
    if (req.method === "GET") {
      try {
        const fd = fs.openSync(
          path,
          fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW,
        );
        let data;
        try {
          data = fs.readFileSync(fd);
        } finally {
          fs.closeSync(fd);
        }
        if (hash(data) !== id) return fail(409);
        return res.end(data);
      } catch {
        return fail(404);
      }
    }
    if (Number(req.headers["content-length"]) > maxBytes) return fail(413);
    // A fixed deadline also bounds clients that send a trickle of bytes.
    const timer = setTimeout(() => {
      fail(408);
      req.socket.destroySoon();
    }, deadline);
    try {
      let length = 0;
      const data = Buffer.allocUnsafe(maxBytes);
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        if (res.writableEnded) return;
        if (length + chunk.length > maxBytes) return fail(413);
        chunk.copy(data, length);
        length += chunk.length;
      }
      if (res.writableEnded || !req.complete) return;
      const body = data.subarray(0, length);
      if (hash(body) !== id) return fail(422);
      const temp = join(dir, randomUUID() + ".part");
      try {
        fs.writeFileSync(temp, body, { flag: "wx", mode: 0o600 });
        fs.renameSync(temp, join(dir, hash(body)));
      } finally {
        fs.rmSync(temp, { force: true });
      }
      res.end("ok");
    } catch {
      fail(500);
    } finally {
      clearTimeout(timer);
    }
  },
);
server.maxConnections = 32;
server.listen(+(process.env.PEER_PORT || 8942), "127.0.0.1", () =>
  process.send?.("ready"),
);
if (process.send) process.on("disconnect", () => process.exit(0));
