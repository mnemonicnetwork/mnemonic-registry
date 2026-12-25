import { deltaUI } from "./delta-ui.js";
import { forks } from "./forks.js";
import { evolution } from "./evolution.js";
import {initCompiler} from "./compiler.js";
import {setupFusion,operators,ancestry} from "./fusion.js";
import { initRecall } from "./recall.js";
import { terms, reserve, mint } from "./economy.js";
import { renderLineage } from "./lineage.js";
function showLineage() {
  renderLineage(records, location.hash.split("/")[1]);
  const button = $("lRefresh");
  if (button) button.onclick = refresh;
}
const $ = (id) => document.getElementById(id),
  names = {
    ...operators,
    product: "Matrix product",
    gram: "Gram matrix",
    square: "Matrix square",
    relu: "ReLU activation",
  };
const enc = (s) => new TextEncoder().encode(s);
async function hash(bytes) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
const short = (s) => s.slice(0, 7) + "…" + s.slice(-5);
const price = (r) => (r.price ? r.price / 1e9 + " SOL" : "Free");
const row = (a, b) =>
  '<div class="row"><span>' + a + "</span><span>" + b + "</span></div>";
let records = [],
  local = true,
  addr = "",
  selected,
  index = 0,
  paused = matchMedia("(prefers-reduced-motion: reduce)").matches,
  timer;
function notify(t) {
  $("notice").textContent = t;
  $("notice").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("notice").hidden = true), 6500);
}
window.onunhandledrejection = (e) => notify(e.reason.message);
async function api(path, body) {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.ok) throw Error((await res.json()).error);
  return path === "fetch" ? res.arrayBuffer() : res.json();
}
async function refresh() {
  const d = await api("registry");
  records = d.records;
  if (!$("fusion").hidden && !$("fusionFields").disabled) loadFusion(location.hash.split("/")[1]);
  if (!$("lineage").hidden) showLineage();
  local = d.local;
  $("summary").textContent =
    records.length +
    " records　/　" +
    (local ? "Local node" : "Solana mainnet");
  tag();
  list();
  storage();
  plan();
  draw();
  exampleReady();
  $("summary").textContent = $("home").hidden
    ? records.length + " records · " + (local ? "Local node" : "Solana mainnet")
    : "";
}
const pages = [
    "home",
    "registry",
    "compute",
    "storage",
    "lineage",
    "evolution",
    "forks","delta","timeline",
    "compiler",
    "fusion",
    "recall",
    "mining",
    "protocol",
  ],
  modes = [
    "blocks",
    "self-attention",
    "dependencies",
    "matrix",
    "fingerprints",
  ];
let mode = 0,
  frame = 0,
  prev = 0,
  hover = false;
function menu(open) {
  $("menu").hidden = $("shade").hidden = !open;
  $("toggle").textContent = open ? "×" : "[M]";
  document.body.classList.toggle("open", open);
}
const openEvolution=evolution(api,download);
const openForks=forks(api,download,deltaUI(download));
function route() {
  const [page, id] = location.hash.slice(1).split("/");
  const active =
    !page || page === "welcome"
      ? "welcome"
      : pages.includes(page)
        ? page
        : "home";
  document
    .querySelectorAll("main")
    .forEach((x) => (x.hidden = x.id !== active));
  document.body.dataset.page = active;
  mode = Math.max(0, modes.indexOf(page));
  frame = 0;
  menu(false);
  if (active === "evolution") openEvolution(id);
  if(active==="forks"||active==="timeline") openForks(id);
  if (active === "fusion" && records.length) loadFusion(id);
  if (active === "lineage" && records.length) showLineage();
  if (active === "mining") loadMining();
  if (active === "registry") {
    if (id) {
      selected = id;
      $("filter").value = "";
    }
    list();
  }
  $("views").innerHTML =
    active === "home"
      ? modes
          .map(
            (v, i) =>
              '<a title="' +
              v +
              '" aria-label="' +
              v +
              '" href="#' +
              v +
              '">[' +
              (mode === i ? " " : i + 1) +
              "]</a>",
          )
          .join("")
      : pages
          .map(
            (v) =>
              '<a href="#' +
              v +
              '">' +
              (active === v ? "[" + v + "]" : v) +
              "</a>",
          )
          .join("");
  if (active === "welcome")
    $("views").innerHTML =
      '<a href="#registry">Registry</a><a href="#compute">Compute</a><a href="#lineage">Lineage</a><a href="#forks">Forks</a><a href="#delta">Delta</a><a href="#timeline">Time Machine</a><a href="#evolution">Evolution</a><a href="#compiler">Compiler</a><a href="#fusion">Fusion</a><a href="#recall">Partial Recall</a>';
  $("summary").textContent =
    active === "home"
      ? ""
      : records.length +
        " records · " +
        (local ? "Local node" : "Solana mainnet");
  tag();
  draw();
  matrix(spec());
  window.scrollTo(0, 0);
}
$("toggle").onclick = () => menu($("menu").hidden);
$("shade").onclick = $("menu").onclick = () => menu(false);
$("signIn").onclick = () => $("wallet").click();
function matches() {
  const query = $("query").value.toLowerCase();
  const choices = [
    ["welcome", "Introduction"],
    ...pages.map((p) => [p, p[0].toUpperCase() + p.slice(1)]),
    ...records.map((r) => [
      "registry/" + r.id,
      names[r.s.op] + " · " + r.s.n + "² · " + (r.s.inputs ? r.s.inputs.length+" sources" : r.s.seed) + " · " + short(r.id),
    ]),
  ];
  $("matches").innerHTML =
    choices
      .filter((a) => a.join(" ").toLowerCase().includes(query))
      .map(([path, label]) => '<a href="#' + path + '">' + label + "</a>")
      .join("") || "No matching entries";
}
$("find").onclick = () => {
  menu(false);
  $("query").value = "";
  matches();
  $("search").showModal();
};
$("query").oninput = matches;
$("query").onkeydown = (e) => {
  if (e.key === "Enter") $("matches").querySelector("a")?.click();
};
$("matches").onclick = () => $("search").close();
$("search").onclick = (e) => {
  if (e.target === $("search")) $("search").close();
};
onkeydown = (e) => {
  if (e.key === "Escape") menu(false);
  if (e.ctrlKey || e.metaKey || /INPUT|SELECT/.test(e.target.tagName)) return;
  if (e.key === "m") $("toggle").click();
  if (e.key === "f") $("find").click();
  if (e.key === "ArrowRight") $("next").click();
  if (/^[1-5]$/.test(e.key)) location.hash = modes[+e.key - 1];
};
onhashchange = route;
function tag() {
  const r = records[index % records.length];
  if (!r) return;
  $("tag").href = "#registry/" + r.id;
  $("tag").innerHTML =
    [
      "Block volume",
      "Workload identity",
      "Shared intermediates",
      "Input matrix A",
      "Digest bits",
    ][mode] +
    "<br>" +
    names[r.s.op] +
    "<br>" +
    short(r.id) +
    "<br>Inspect record ↗";
}
const canvas = document.querySelector("#visual canvas");
function surface(c) {
  const d = Math.min(2, devicePixelRatio),
    w = c.clientWidth,
    h = c.clientHeight;
  if (!w || !h) return;
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
    c.width = w * d;
    c.height = h * d;
  }
  const x = c.getContext("2d");
  x.setTransform(d, 0, 0, d, 0, 0);
  x.clearRect(0, 0, w, h);
  x.lineWidth = 0.8;
  return { x, w, h, d };
}
function grid(x, s, size, phase) {
  let seed = s.seed;
  const n = 48,
    step = size / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < s.n; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      if (j >= n) continue;
      const a = seed / 4294967296;
      x.fillStyle = i === Math.floor(phase % n) ? "#018638" : "black";
      const r = step * (0.08 + 0.39 * a);
      x.beginPath();
      x.arc((j + 0.5) * step, (i + 0.5) * step, r, 0, 7);
      x.fill();
    }
}
function matrix(s) {
  const surf = surface($("matrix"));
  if (!surf) return;
  const { x, w, h } = surf;
  x.save();
  x.translate(0, 8);
  grid(x, s, h - 16, 0);
  x.restore();
  x.font = "11px Mono";
  x.fillText("A [0:48, 0:48]", h + 12, h / 2 - 6);
  x.fillText("Seed " + s.seed, h + 12, h / 2 + 12);
}
function draw() {
  const r = records[index % records.length];
  if (!r || $("home").hidden) return;
  const surf = surface(canvas);
  if (!surf) return;
  const { x, w, h, d } = surf,
    scale = Math.min(w / 730, h / 545);
  x.translate(w / 2, h / 2);
  x.scale(scale, scale);
  x.font = "12px Mono";
  x.textAlign = "center";
  const line = (a, b, c, d, style = "#131313") => {
    x.strokeStyle = style;
    x.beginPath();
    x.moveTo(a, b);
    x.lineTo(c, d);
    x.stroke();
  };
  const label = (text, a, b) => {
    x.fillStyle = "#111";
    x.fillText(text, a, b);
  };
  if (mode === 1) {
    const parts = [
      r.s.inputs ? r.s.inputs.length+" sources" : "Seed " + r.s.seed,
      r.s.n + " × " + r.s.n,
      r.s.inputs ? "Fusion" : "A × B",
      names[r.s.op],
      "Float32",
      short(r.digest),
    ];
    const pos = [-290, -155, -40, 86, 208, 315],
      k = (Math.floor(frame / 2.1) % 5) + 1;
    if (w < 600) {
      x.setTransform(d, 0, 0, d, 0, 0);
      x.translate(w / 2, h / 2);
      const gap = Math.min(62, h / 6.5),
        Y = (j) => (j - 2.5) * gap;
      x.textAlign = "left";
      for (let j = 0; j < k; j++) {
        x.strokeStyle = j === k - 1 ? "#078139" : "#444";
        x.beginPath();
        x.moveTo(-45, Y(j));
        x.bezierCurveTo(
          -52 - 20 * (k - j),
          Y(j),
          -52 - 20 * (k - j),
          Y(k),
          -45,
          Y(k),
        );
        x.stroke();
      }
      parts.forEach((p, i) => {
        x.font = "18px News";
        label(p, -29, Y(i));
        x.font = "10px Mono";
        label(
          ["Input", "Shape", "Intermediate", "Operator", "Encoding", "SHA-256"][
            i
          ],
          -29,
          Y(i) + 16,
        );
        x.fillStyle = i === k ? "#058737" : "black";
        x.fillRect(-47, Y(i) - 2, 5, 5);
      });
      return;
    }
    x.font = "16px News";
    for (let j = 0; j < k; j++) {
      const height = (pos[k] - pos[j]) * 0.37;
      x.strokeStyle = j === k - 1 ? "#078139" : "#333";
      x.beginPath();
      x.moveTo(pos[j], -15);
      x.bezierCurveTo(pos[j], -height - 15, pos[k], -height - 15, pos[k], -15);
      x.stroke();
    }
    parts.forEach((p, i) => {
      x.font = "17px News";
      label(p, pos[i], 9);
      x.font = "10px Mono";
      label(
        ["Input", "Shape", "Intermediate", "Operator", "Encoding", "SHA-256"][
          i
        ],
        pos[i],
        28,
      );
      x.fillStyle = i === k ? "#058737" : "black";
      x.fillRect(pos[i] - 2, -18, 4, 4);
    });
    x.setLineDash([2, 3]);
    line(pos[k], 37, pos[k], 83);
    x.setLineDash([]);
    label("[" + String(k + 1).padStart(2, "0") + "]", pos[k], 99);
  } else if (mode === 0) {
    const blocks = [
      ...new Map(
        records.flatMap((v) => [
          [v.mid, v.size],
          [v.digest, v.size],
        ]),
      ).entries(),
    ].sort((a, b) => b[1] - a[1]);
    const side = Math.ceil(Math.sqrt(blocks.length)),
      width = 265 / side;
    const point = (i, j, z) => [
      (i - j) * width,
      (i + j - side) * width * 0.43 + 65 - z,
    ];
    const face = (points, color) => {
      x.fillStyle = color;
      x.strokeStyle = "#111";
      x.beginPath();
      points.forEach((p) => x.lineTo(...p));
      x.closePath();
      x.fill();
      x.stroke();
    };
    blocks.forEach(([d, size], i) => {
      const a = i % side,
        b = Math.floor(i / side),
        z =
          10 +
          (size / Math.max(...blocks.map((a) => a[1]))) * 133 +
          (d === r.digest ? 10 * Math.sin(frame) : 0);
      const A = point(a, b, z),
        B = point(a + 1, b, z),
        C = point(a + 1, b + 1, z),
        D = point(a, b + 1, z);
      face([B, C, point(a + 1, b + 1, 0), point(a + 1, b, 0)], "#f8f8f8");
      face([D, C, point(a + 1, b + 1, 0), point(a, b + 1, 0)], "white");
      face([A, B, C, D], d === r.digest ? "#9afcb8" : "white");
      if (side < 7) {
        x.font = "10px Mono";
        label(size / 1024 + " KiB", A[0], A[1] + width * 0.43 + 3);
      }
    });
  } else if (mode === 2) {
    x.setLineDash([2, 4]);
    x.beginPath();
    x.arc(0, 0, 220, 0, 7);
    x.stroke();
    x.setLineDash([]);
    records.forEach((v, i) => {
      const a = (i / records.length) * 6.283 + frame * 0.06,
        X = 220 * Math.cos(a),
        Y = 220 * Math.sin(a);
      const o = r.s.inputs ? r.s.inputs.includes(v.id) : v.mid === r.mid;
      x.beginPath();
      x.moveTo(0, 0);
      x.quadraticCurveTo(-Y * 0.34, X * 0.34, X, Y);
      x.strokeStyle = o ? "#00a737" : "#ddd";
      x.stroke();
      x.fillRect(X - 2, Y - 2, 4, 4);
      x.font = "11px Mono";
      label(v.id.slice(0, 6), X * 1.12, Y * 1.12 + 4);
    });
    x.fillStyle = "white";
    x.fillRect(-70, -14, 140, 28);
    label((r.s.inputs?"Fusion / ":"AB / ") + short(r.mid), 0, 4);
  } else if (mode === 3) {
    x.translate(-213, -213);
    if(r.s.inputs) r.s.inputs.forEach((id,i)=>label("Input "+(i+1)+" · "+short(id),213,140+i*38));
    else grid(x, r.s, 426, frame * 6);
  } else {
    const bits = r.digest
      .split("")
      .map((a) => parseInt(a, 16).toString(2).padStart(4, "0"))
      .join("");
    bits.split("").forEach((bit, i) => {
      const a = ((i % 16) - 7.5) * 25,
        b = (Math.floor(i / 16) - 7.5) * 25;
      x.fillStyle =
        i === Math.floor(frame * 20) % 256
          ? "#00a63b"
          : bit === "1"
            ? "#141414"
            : "#eee";
      x.fillRect(a - 10, b - 10, 20, 20);
    });
    label(short(r.digest) + " / 256 bits", 0, 230);
  }
}
function loop(now) {
  if (
    !paused &&
    $("menu").hidden &&
    !$("search").open &&
    !$("home").hidden &&
    now - prev > 45
  ) {
    frame += (Math.min(80, now - prev) * Number($("speed").value)) / 4000;
    if (frame > 10.5) {
      frame = 0;
      if (!location.hash || location.hash === "#home") {
        mode = (mode + 1) % 5;
        tag();
        [...$("views").children].forEach(
          (a, i) => (a.textContent = "[" + (mode === i ? " " : i + 1) + "]"),
        );
      }
    }
    draw();
    prev = now;
  }
  requestAnimationFrame(loop);
}
$("next").onclick = () => {
  index++;
  frame = 0;
  tag();
  draw();
};
function toggle() {
  $("pause").textContent = paused ? "Play" : "Pause";
}
$("pause").onclick = () => {
  paused = !paused;
  toggle();
};
toggle();
onresize = () => {
  draw();
  matrix(spec());
};
loop(0);
function list() {
  const q = $("filter").value.trim().toLowerCase();
  const items = records.filter((r) =>
    [r.id, r.digest, names[r.s.op], r.s.seed, r.s.n]
      .join(" ")
      .toLowerCase()
      .includes(q),
  );
  if (records.length && !items.some((r) => r.id === selected)) selected = items[0]?.id;
  $("list").innerHTML =
    items
      .map(
        (r) =>
          '<button data-id="' +
          r.id +
          '" class="item ' +
          (r.id === selected ? "selected" : "") +
          '"><span>' +
          names[r.s.op] +
          "<small>" +
          r.s.n +
          (r.s.inputs?"² · "+r.s.inputs.length+" sources":"² · seed "+r.s.seed) +
          '</small></span><span style="font:11px Mono">' +
          short(r.id) +
          "</span>" +
          price(r) +
          "</button>",
      )
      .join("") || "<p>No matching workloads.</p>";
  $("list")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          selected = b.dataset.id;
          list();
          if (innerWidth < 880) $("inspect").scrollIntoView();
        }),
    );
  inspect(items.find((r) => r.id === selected));
}
$("filter").oninput = list;
$("refresh").onclick = refresh;
function inspect(r) {
  $("inspect").innerHTML = "";
  if (!r) return;
  $("inspect").innerHTML =
    "<h3>" +
    names[r.s.op] +
    "</h3><small>Workload fingerprint</small><code>" +
    r.id +
    "</code><small>Output · SHA-256</small><code>" +
    r.digest +
    "</code>" +
    row("Format", "Float32 LE · " + r.s.n + " × " + r.s.n) +
    row("Output size", r.size / 1024 + " KiB") +
    row("First execution", r.state + " · " + r.ms.toFixed(3) + " ms") +
    row("Publisher", r.owner || "Open access") +
    '<button class="primary" id="get">Retrieve · ' +
    price(r) +
    '</button><button id="audit">Verify & recompute</button><button id="receipt">Manifest</button><a class="lLink" href="#lineage/' +
    r.id +
    '">Lineage</a><div id="check"></div>';
  if(r.s.inputs){
    $("inspect").querySelector(".lLink").remove();
    $("inspect").append(ancestry(r,records,names,download));
  }
  const forkLink=document.createElement("a"); forkLink.href="#forks/"+r.id;forkLink.className="lLink";forkLink.textContent="Memory Forks";$("inspect").append(forkLink);
  if(!r.price && !r.s.inputs){
    const fork=document.createElement("a");
    fork.href="#evolution/"+r.id;
    fork.className="lLink";
    fork.textContent="Fork in Memory Evolution";
    $("inspect").append(fork);
  }
  if(!r.price && (r.depth||0)<8){
    const link=document.createElement("a");
    link.href="#fusion/"+r.id;
    link.className="lLink";
    link.textContent="Use in Memory Fusion";
    $("inspect").append(link);
  }
  $("receipt").onclick = () =>
    download(JSON.stringify(r, null, 2), r.id + ".json");
  $("audit").onclick = () => audit(r, $("check"));
  $("get").onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await retrieve(r, $("check"));
    } finally {
      btn.disabled = false;
    }
  };
}
function download(data, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function audit(r, target) {
  target.textContent = r.s.inputs ? "Recomputing from verified sources…" : "Recomputing from seed…";
  const d = await api("check", { id: r.id });
  target.innerHTML =
    row("Recomputed", d.match ? "Digest matches" : "Mismatch") +
    d.copies
      .map((x) =>
        row(
          short(x.digest),
          (x.primary ? "Primary ✓" : "Primary missing") +
            " / " +
            (x.peer ? "Replica ✓" : "Replica missing"),
        ),
      )
      .join("");
}
function spec() {
  return {
    version: 1,
    op: $("op").value,
    n: +$("n").value,
    seed: +$("seed").value,
  };
}
async function plan() {
  const s = spec();
  matrix(s);
  const id = await hash(enc(JSON.stringify(s))),
    base = await hash(enc(JSON.stringify({ ...s, op: "product" })));
  const hit = records.find((r) => r.id === id),
    mid = records.find((r) => r.base === base);
  $("plan").innerHTML =
    "<small>SHA-256 fingerprint</small><code>" +
    id +
    "</code>" +
    row("Matrix product", mid ? "Cached" : "Compute") +
    row("Output", hit ? "Exact hit · " + price(hit) : "New record") +
    row("Bytes", s.n * s.n * 4) +
    row("Kernel", "v1 · float32");
  $("submit").textContent = hit ? "Load existing record" : "Execute & publish";
  $("price").disabled = !!hit;
}
$("job").oninput = () => {
  $("result").textContent = "";
  plan();
};
const phantom = () => window.phantom?.solana;
async function connect() {
  if (!phantom())
    throw Error("Open in Phantom or install its browser extension to sign.");
  addr = (await phantom().connect()).publicKey.toString();
  $("wallet").textContent = short(addr) + " · Disconnect";
  $("signIn").textContent = $("wallet").textContent;
  return addr;
}
$("wallet").onclick = async () => {
  if (addr) {
    await phantom().disconnect();
    addr = "";
    $("signIn").textContent = $("wallet").textContent = "Connect wallet";
  } else await connect();
};
async function sign(m) {
  return btoa(
    String.fromCharCode(
      ...(await phantom().signMessage(enc(m), "utf8")).signature,
    ),
  );
}
$("job").onsubmit = async (e) => {
  e.preventDefault();
  const s = spec();
  matrix(s);
  const id = await hash(enc(JSON.stringify(s))),
    price = records.some((r) => r.id === id)
      ? 0
      : Math.round(1e9 * Number($("price").value));
  $("submit").disabled = true;
  try {
    const data = { ...s, price };
    if (price) {
      data.owner = await connect();
      data.signature = await sign(terms(id, price, data.owner));
    }
    const d = await api("run", data);
    await refresh();
    $("result").innerHTML =
      "<h3>" +
      d.state +
      "</h3>" +
      row("Server time", d.elapsed.toFixed(3) + " ms") +
      "<code>" +
      d.record.digest +
      '</code><a class="primary" href="#registry/' +
      id +
      '">Inspect result</a>';
  } finally {
    $("submit").disabled = false;
  }
};
async function retrieve(r, target) {
  const data = { id: r.id };
  if (r.price) {
    const buyer = await connect(),
      key = "invoice:" + buyer + ":" + r.id;
    let i = JSON.parse(localStorage.getItem(key) || "null");
    if (buyer === r.owner && !local) {
      data.ownerProof = await sign("Mnemonic Network\nRetrieve " + r.id);
    } else {
      if (!i) {
        if (
          !confirm(
            "Pay " +
              price(r) +
              " plus network fees on Solana mainnet. " +
              (r.plan === 1
                ? "70% to " +
                  r.owner +
                  ", 15% buybacks, 10% storage and 5% treasury to " +
                  reserve
                : "100% to " + r.owner) +
              " for retrieval? Public inputs can also be recomputed independently.",
          )
        )
          return;
        i = await api("invoice", { id: r.id, buyer });
        if (
          i.plan !== r.plan ||
          i.owner !== r.owner ||
          i.price !== r.price ||
          i.buyer !== buyer ||
          i.note !== "memory:" + i.ticket + ":" + r.id
        )
          throw Error("Invoice mismatch");
        i.proof = await sign("Mnemonic Network\nAccess " + i.note);
        const { transfer } = await import("./sol.js");
        const tx = transfer(i);
        localStorage.setItem(key, JSON.stringify(i));
        try {
          i.sig = (await phantom().signAndSendTransaction(tx)).signature;
          localStorage.setItem(key, JSON.stringify(i));
        } catch (e) {
          if (e.code === 4001) localStorage.removeItem(key);
          throw e;
        }
      }
      if (!i.sig) {
        i.sig = prompt(
          "Interrupted purchase. Paste your transaction signature to recover. Check wallet activity first.",
        );
        if (!i.sig) return;
        localStorage.setItem(key, JSON.stringify(i));
      }
      Object.assign(data, { ticket: i.ticket, proof: i.proof, sig: i.sig });
      target.textContent =
        "Checking finalized transaction. Retry retrieval if still pending.";
    }
  }
  const bytes = await api("fetch", data);
  if ((await hash(bytes)) !== r.digest)
    throw Error("Digest mismatch. Download stopped.");
  download(bytes, r.id + ".f32");
  target.textContent =
    "SHA-256 verified locally. " + bytes.byteLength + " bytes retrieved.";
}
function storage() {
  const blocks = new Map();
  for (const r of records) {
    blocks.set(r.digest, r.size);
    blocks.set(r.mid, r.size);
  }
  $("storageInfo").innerHTML =
    "<h3>" +
    blocks.size +
    " unique blocks</h3><p>" +
    (local
      ? "Primary and replica are separate processes on this machine."
      : "Private storage in two Vercel regions (Washington, D.C. and San Francisco).") +
    " Check each record to recompute the output and repair missing or corrupted copies.</p>" +
    row(
      "Logical size",
      [...blocks.values()].reduce((a, b) => a + b, 0) / 1024 + " KiB",
    ) +
    records
      .map(
        (r) =>
          '<section><div class="bar"><a href="#registry/' +
          r.id +
          '">' +
          names[r.s.op] +
          "<br>" +
          short(r.id) +
          "</a><button>Check copies</button></div><div></div></section>",
      )
      .join("");
  $("storageInfo")
    .querySelectorAll("section")
    .forEach(
      (s, i) =>
        (s.querySelector("button").onclick = () =>
          audit(records[i], s.lastChild)),
    );
}
let sample;
function exampleReady() {
  sample =
    records.find(
      (r) =>
        !r.price && r.s.op === "product" && r.s.n === 256 && r.s.seed === 42,
    ) || records.find((r) => !r.price);
  $("example").disabled = !sample;
  if (!sample) {
    $("sample").textContent = "No free results available.";
    return;
  }
  const bits = sample.digest
    .split("")
    .map((c) => parseInt(c, 16).toString(2).padStart(4, "0"))
    .join("");
  let art =
    '<path d="M160 109H630" stroke="#696969" stroke-dasharray="2 5"/><path d="M255 105l6 4-6 4m272-8 6 4-6 4" fill="none" stroke="black"/>';
  let seed = sample.s.seed;
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < sample.s.n; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      if (j >= 16) continue;
      art +=
        '<circle cx="' +
        (42 + j * 8) +
        '" cy="' +
        (49 + i * 8) +
        '" r="' +
        (0.6 + (seed / 4294967296) * 2.9) +
        '"/>';
      art +=
        '<rect x="' +
        (615 + j * 8) +
        '" y="' +
        (46 + i * 8) +
        '" width="6.5" height="6.5" fill="' +
        (bits[i * 16 + j] === "1" ? "#111" : "#eee") +
        '"/>';
    }
  const face = (x, y, h, hi) =>
    '<g transform="translate(' +
    x +
    " " +
    y +
    ')" stroke="#111" stroke-width="1.1" stroke-linejoin="round"><path fill="#fff" d="M-24 0v' +
    h +
    'l24 12 24-12V0"/><path fill="#f6f6f6" d="M0 12v' +
    h +
    'l24-12V0Z"/><path fill="' +
    (hi ? "#95f8ab" : "white") +
    '" d="M-24 0 0-12 24 0 0 12Z"/></g>';
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x = 390 + (i - j) * 24,
        y = 98 + (i + j) * 12,
        h = [26, 37, 22, 36, 34, 32, 43, 19, 29, 31, 23, 32, 24, 17, 18, 16][
          i * 4 + j
        ];
      if (i === 1 && j === 1) {
        art +=
          '<path d="M366 51V95M414 51V95" stroke="#555" stroke-dasharray="2 3"/><g class="lift">' +
          face(x, y - 88, 32, true) +
          "</g>";
      } else art += face(x, y - h, h, false);
    }
  $("workflow").innerHTML = art;
}
$("example").onclick = async () => {
  const r = sample;
  $("example").disabled = true;
  $("sample").textContent = "Checking stored output…";
  try {
    const d = await api("run", r.s);
    if (d.record.digest !== r.digest || d.record.id !== r.id)
      throw Error("Lookup mismatch");
    const bytes = await api("fetch", { id: r.id });
    if ((await hash(bytes)) !== r.digest) throw Error("Output digest mismatch");
    $("sample").textContent =
      (d.state === "Exact hit" ? "Reused" : "Computed") +
      " · " +
      names[r.s.op] +
      " · " +
      r.s.n +
      "² · SHA-256 verified　";
    const a = document.createElement("a");
    a.href = "#registry/" + r.id;
    a.textContent = "Inspect result";
    $("sample").append(a);
  } catch (e) {
    $("sample").textContent = e.message;
  } finally {
    $("example").disabled = false;
  }
};
const loadFusion=setupFusion({names,records:()=>records,api,refresh,download,authorize:async(id,price)=>{
  const owner=await connect();
  return {owner,signature:await sign(terms(id,price,owner))};
}});
route();
refresh();

const solValue = (n) => (n / 1e9).toFixed(9) + " SOL";
const receiptLink = (sig, title) =>
  '<a href="https://explorer.solana.com/tx/' +
  encodeURIComponent(sig) +
  '" target="_blank" rel="noopener">' +
  title +
  "</a>";
async function loadMining() {
  const d = await api("mining");
  $("allocations").innerHTML =
    (d.truncated
      ? "<p>Partial sample of 500 receipts. Burns paused.</p>"
      : "") +
    Object.entries({
      publisher: "Publisher · 70%",
      buyback: "Buyback · 15%",
      storage: "Storage · 10%",
      treasury: "Treasury · 5%",
    })
      .map(([k, title]) => row(title, solValue(d.totals[k])))
      .join("") +
    row(
      "Unreconciled allocation",
      d.truncated ? "Partial" : solValue(d.available),
    ) +
    row("Verified burns", d.burns.length) +
    row(
      "Shared reserve",
      '<a href="https://explorer.solana.com/address/' +
        reserve +
        '">' +
        short(reserve) +
        "</a>",
    ) +
    "<p>Totals cover finalized split payments recorded here. Storage rewards await operator distribution. Allocations are not wallet balances.</p>";
  $("leaders").innerHTML =
    d.rankings
      .map(
        (r, i) =>
          "<section>" +
          row("#" + (i + 1) + " · " + short(r.owner), solValue(r.earned)) +
          row("Unique buyers / verified reuses", r.unique + " / " + r.reuses) +
          row("Copies available", Math.round(r.availability * 100) + "%") +
          row("Estimated MFLOPs saved", (r.flops / 1e6).toFixed(2)) +
          row("Discovery score", r.score) +
          "</section>",
      )
      .join("") ||
    "<p>Rankings start with the first paid recall under the new split.</p>";
  $("receipts").innerHTML =
    d.burns
      .map((b) =>
        row(
          receiptLink(b.swap, solValue(b.spent)),
          receiptLink(
            b.burn,
            Number(b.amount) / 10 ** b.decimals + " MNEMO burned",
          ),
        ),
      )
      .join("") +
      d.payments
        .map((p) =>
          row(
            '<a href="#registry/' + p.id + '">' + short(p.id) + "</a>",
            receiptLink(p.sig, solValue(p.publisher) + " to publisher"),
          ),
        )
        .join("") || "<p>No split receipts recorded.</p>";
  $("swapLink").href = "https://jup.ag/swap/SOL-" + mint;
  $("swapLink").hidden = d.truncated || d.available <= 0;
}
$("burnAction").onclick = async () => {
  const swap = $("swapSig").value.trim(),
    key = "mnemo-burn:" + swap;
  const burn = $("burnSig").value.trim() || localStorage.getItem(key);
  const status = $("burnStatus");
  $("burnAction").disabled = true;
  try {
    status.textContent = "Checking finalized mainnet transactions…";
    if (!swap) throw Error("Enter the reserve swap signature first.");
    if (burn === "pending")
      throw Error(
        "Review your wallet history and paste the signed burn signature before continuing.",
      );
    const q = await api("burn", { swap, burn });
    if (q.verified) {
      status.textContent = "Burn verified. Dashboard updates within a minute.";
      await loadMining();
      return;
    }
    if ((await connect()) !== reserve)
      throw Error("Only the reserve wallet can burn.");
    if (
      !confirm(
        "Burn " +
          Number(q.amount) / 10 ** q.decimals +
          " MNEMO received for " +
          solValue(q.spent) +
          "? This is permanent.",
      )
    )
      return;
    const { burnTx } = await import("./sol.js");
    const tx = burnTx(q);
    localStorage.setItem(key, "pending");
    const { signature } = await phantom().signAndSendTransaction(tx);
    $("burnSig").value = signature;
    localStorage.setItem(key, signature);
    status.textContent = "Submitted. Verify again after finalization.";
  } catch (e) {
    status.textContent = e.message;
  } finally {
    $("burnAction").disabled = false;
  }
};

initRecall(() => records, refresh, download);

initCompiler(api,download);
