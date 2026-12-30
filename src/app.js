"use strict";
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- definitions ---------- */
const ICON = {
  pencil: "M4 20l1-4L16 5l3 3L8 19z M14 7l3 3",
  ink: "M12 3l5 9-5 9-5-9z M12 12v9",
  pen: "M4 20h4L20 8l-4-4L4 16z",
  brush: "M14 4l6 6-7 7-6-6z M7 11c-3 1-3 5-4 9 4-1 7-1 8-5",
  marker: "M9 3h6v10l-3 8-3-8z M9 13h6",
  highlighter: "M6 14l8-10 5 4-8 10z M6 14l-2 6 6-2",
  eraser: "M4 15l9-9 7 7-6 6H8z M9 10l7 7",
  shape: "M4 4h9v9H4z M20 16a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  label: "M5 5h14 M12 5v14 M9 19h6",
  move: "M12 3v18 M3 12h18 M9 6l3-3 3 3 M9 18l3 3 3-3 M6 9l-3 3 3 3 M18 9l3 3-3 3"
};
const TOOLS = {
  pencil:      {name: "Pencil", size: 3, o: .9, min: 1, max: 14, grain: true, w: (p, t) => (.5 + .65 * p) * (1 + Math.max(0, t - .45) * 7)},
  ink:         {name: "Ink", size: 4, o: 1, min: 1, max: 24, w: p => .18 + 1.3 * p},
  pen:         {name: "Pen", size: 2.5, o: 1, min: 1, max: 10, w: p => .75 + .45 * p},
  brush:       {name: "Brush", size: 22, o: .55, min: 4, max: 80, w: p => .2 + 1.2 * p},
  marker:      {name: "Marker", size: 7, o: 1, min: 2, max: 40, mono: true},
  highlighter: {name: "Highlight", size: 22, o: .42, min: 8, max: 60, mono: true, blend: "multiply", cap: "butt"},
  eraser:      {name: "Eraser", size: 26, o: 1, min: 6, max: 120, mono: true, erase: true},
  shape:       {name: "Shape", size: 4, o: 1, min: 1, max: 24},
  label:       {name: "Label", size: 36, o: 1, min: 12, max: 120},
  move:        {name: "Move"}
};
const HI_COLORS = ["#ffe14d", "#8ff0a4", "#ffa3c4", "#9bdcff", "#ffc078"];
const KINDS = {
  sketch: {one: "sketch", many: "Sketches", tools: ["pencil", "ink", "brush", "marker", "eraser"], paper: "plain", tint: "#f6f1e4", view: {x: 0, y: 0, s: 1},
           palette: ["#2b2b2b", "#6b6b6b", "#8a6a4f", "#b5482f", "#d99a2b", "#4f6d3a", "#2f5f8a", "#6b4a7a", "#ffffff"]},
  doodle: {one: "doodle", many: "Doodles", tools: ["marker", "ink", "highlighter", "shape", "label", "eraser"], paper: "dots", tint: "#ffffff", view: {x: 0, y: 0, s: 1},
           palette: ["#111111", "#ff3b6b", "#ff8a00", "#ffd60a", "#19c37d", "#12b5ea", "#6a5cff", "#ffffff"]},
  note:   {one: "note", many: "Notes", tools: ["pen", "highlighter", "label", "shape", "eraser"], paper: "lined", tint: "#ffffff", view: {x: 84, y: 14, s: 1},
           palette: ["#16181d", "#1f4fd8", "#d92d20", "#0e8a4f", "#7a3ff2"]}
};
const PAPERS = {plain: "Plain", lined: "Lined", grid: "Grid", dots: "Dots"};
const TINTS = ["#ffffff", "#f6f1e4", "#d8c3a0", "#20242b"];
const SHAPES = {line: "Line", arrow: "Arrow", rect: "Box", ell: "Oval"};
const LSTYLES = {plain: "Plain", tag: "Tag", bubble: "Bubble", hi: "Highlighted"};
const FONTS = {
  hand:   {name: "Handwritten", f: '"Caveat", "Bradley Hand", cursive', w: 600},
  marker: {name: "Marker", f: '"Permanent Marker", "Marker Felt", cursive', w: 400},
  print:  {name: "Print", f: '"Instrument Sans", system-ui, sans-serif', w: 600},
  type:   {name: "Typewriter", f: 'ui-monospace, Menlo, Consolas, monospace', w: 500}
};

/* ---------- state ---------- */
const book = new Map();          // id -> page {meta, items|null, undo, redo, dirty, view, saved}
let cur = null;                  // current page
let kind = "sketch";
let tool = "pencil";
let shapeKind = "arrow";
const toolState = {};            // kind -> tool -> {c, s}
for (const k in KINDS) {
  toolState[k] = {last: KINDS[k].tools[0]};
  for (const t of KINDS[k].tools) toolState[k][t] = {c: t === "highlighter" ? HI_COLORS[0] : KINDS[k].palette[0], s: k === "note" && t === "label" ? 24 : TOOLS[t].size};
}
let view = {x: 0, y: 0, s: 1};
/* ---------- canvases ---------- */
const stage = $("stage"), pad = $("pad");
function bundle(c) { return {c, ctx: c.getContext("2d"), sc: null, sctx: null, grain: null, m: {s: 1, x: 0, y: 0, d: 1}}; }
const P = bundle($("paper")), I = bundle($("ink")), L = bundle($("live"));
let W = 0, H = 0, DPR = 1;
function setT(ctx, m) { ctx.setTransform(m.d * m.s, 0, 0, m.d * m.s, m.d * m.x, m.d * m.y); }
const noise = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 200;
  const x = c.getContext("2d"), d = x.createImageData(200, 200);
  for (let i = 0; i < d.data.length; i += 4) { const r = Math.random(); d.data[i + 3] = r < .5 ? Math.random() * 235 : Math.random() * 70; }
  x.putImageData(d, 0, 0); return c;
})();
function scratch(B) {
  if (!B.sc) { B.sc = document.createElement("canvas"); B.sctx = B.sc.getContext("2d"); }
  if (B.sc.width !== B.c.width || B.sc.height !== B.c.height) { B.sc.width = B.c.width; B.sc.height = B.c.height; B.grain = null; }
  if (!B.grain) B.grain = B.sctx.createPattern(noise, "repeat");
}

/* ---------- geometry ---------- */
function bbOf(it) {
  if (it._bb) return it._bb;
  if (it.k === "s") {
    const p = it.p; let a = 1e9, b = 1e9, c = -1e9, d = -1e9, mw = 0;
    for (let i = 0; i < p.length; i += 3) { const x = p[i] / 10, y = p[i + 1] / 10; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; if (p[i + 2] > mw) mw = p[i + 2]; }
    const r = it.s * Math.max(1, mw / 100) / 2 + 2;
    return it._bb = [a - r, b - r, c + r, d + r];
  }
  if (it.k === "h") {
    const [x1, y1, x2, y2] = it.a, r = it.s * 3 + 14;
    return it._bb = [Math.min(x1, x2) - r, Math.min(y1, y2) - r, Math.max(x1, x2) + r, Math.max(y1, y2) + r];
  }
  return null; // labels are measured when drawn
}
function devRect(B, bb) {
  const m = B.m, x0 = Math.max(0, Math.floor((bb[0] * m.s + m.x) * m.d) - 2), y0 = Math.max(0, Math.floor((bb[1] * m.s + m.y) * m.d) - 2);
  const x1 = Math.min(B.c.width, Math.ceil((bb[2] * m.s + m.x) * m.d) + 2), y1 = Math.min(B.c.height, Math.ceil((bb[3] * m.s + m.y) * m.d) + 2);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

/* ---------- drawing items ---------- */
function strokePath(ctx, it) {
  const p = it.p, n = p.length / 3, T = TOOLS[it.t] || TOOLS.pen;
  ctx.lineCap = T.cap || "round"; ctx.lineJoin = "round";
  let px = p[0] / 10, py = p[1] / 10, pw = T.mono ? 1 : p[2] / 100;
  if (n === 1) { ctx.beginPath(); ctx.arc(px, py, Math.max(.4, it.s * pw / 2), 0, 7); ctx.fill(); return; }
  if (T.mono) {
    ctx.lineWidth = it.s; ctx.beginPath(); ctx.moveTo(px, py);
    for (let i = 1; i < n; i++) { const x = p[i * 3] / 10, y = p[i * 3 + 1] / 10; ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); px = x; py = y; }
    ctx.lineTo(px, py); ctx.stroke(); return;
  }
  let mx = px, my = py;
  for (let i = 1; i < n; i++) {
    const x = p[i * 3] / 10, y = p[i * 3 + 1] / 10, w = p[i * 3 + 2] / 100, nx = (px + x) / 2, ny = (py + y) / 2;
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.quadraticCurveTo(px, py, nx, ny); ctx.lineWidth = Math.max(.4, it.s * pw); ctx.stroke();
    mx = nx; my = ny; px = x; py = y; pw = w;
  }
  ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(px, py); ctx.lineWidth = Math.max(.4, it.s * pw); ctx.stroke();
}
function drawStroke(B, it) {
  const ctx = B.ctx, T = TOOLS[it.t] || TOOLS.pen;
  if (T.erase) {
    ctx.save(); setT(ctx, B.m); ctx.globalCompositeOperation = "destination-out"; ctx.strokeStyle = ctx.fillStyle = "#000"; strokePath(ctx, it); ctx.restore(); return;
  }
  if (T.grain || (!T.mono && it.o < 1)) {
    const r = devRect(B, bbOf(it)); if (!r) return;
    scratch(B); const s = B.sctx;
    s.setTransform(1, 0, 0, 1, 0, 0); s.globalCompositeOperation = "source-over"; s.clearRect(r[0], r[1], r[2], r[3]);
    s.save(); s.beginPath(); s.rect(r[0], r[1], r[2], r[3]); s.clip();
    setT(s, B.m); s.strokeStyle = s.fillStyle = it.c; strokePath(s, it);
    if (T.grain) {
      const m = B.m, g = m.d * m.s * .7;
      try { B.grain.setTransform(new DOMMatrix([g, 0, 0, g, m.d * m.x, m.d * m.y])); } catch (e) {}
      s.setTransform(1, 0, 0, 1, 0, 0); s.globalCompositeOperation = "destination-out"; s.fillStyle = B.grain; s.fillRect(r[0], r[1], r[2], r[3]);
    }
    s.restore();
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = it.o; ctx.drawImage(B.sc, r[0], r[1], r[2], r[3], r[0], r[1], r[2], r[3]); ctx.restore(); return;
  }
  ctx.save(); setT(ctx, B.m); ctx.globalAlpha = it.o; if (T.blend) ctx.globalCompositeOperation = T.blend;
  ctx.strokeStyle = ctx.fillStyle = it.c; strokePath(ctx, it); ctx.restore();
}
function drawShape(B, it) {
  const ctx = B.ctx, [x1, y1, x2, y2] = it.a;
  ctx.save(); setT(ctx, B.m); ctx.strokeStyle = it.c; ctx.lineWidth = it.s; ctx.lineCap = ctx.lineJoin = "round"; ctx.beginPath();
  if (it.h === "rect") { rr(ctx, Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1), Math.min(6, Math.abs(x2 - x1) / 4, Math.abs(y2 - y1) / 4)); }
  else if (it.h === "ell") { ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, 7); }
  else {
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    if (it.h === "arrow") {
      const a = Math.atan2(y2 - y1, x2 - x1), h = it.s * 3 + 9;
      ctx.moveTo(x2 - h * Math.cos(a - .45), y2 - h * Math.sin(a - .45)); ctx.lineTo(x2, y2); ctx.lineTo(x2 - h * Math.cos(a + .45), y2 - h * Math.sin(a + .45));
    }
  }
  ctx.stroke(); ctx.restore();
}
function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function lum(hex) { const n = parseInt(hex.slice(1), 16); return (.299 * (n >> 16 & 255) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; }
function drawLabel(B, it, ghost) {
  const ctx = B.ctx, F = FONTS[it.f] || FONTS.hand, z = it.z;
  ctx.save(); setT(ctx, B.m);
  ctx.font = `${F.w} ${z}px ${F.f}`; ctx.textBaseline = "alphabetic";
  const lines = (it.tx || (ghost ? "Label" : " ")).split("\n"), lh = z * 1.18;
  let w = 0; for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
  const h = lh * lines.length, pad = it.st === "plain" ? 0 : z * .42, x0 = it.x - pad, y0 = it.y - pad, Wd = w + 2 * pad, Hd = h + 2 * pad;
  it._bb = [x0 - 6, y0 - 6, x0 + Wd + 6, y0 + Hd + (it.st === "bubble" ? z * .7 : 6)];
  if (ghost && !it.tx) ctx.globalAlpha = .35;
  let tc = it.c;
  if (it.st === "tag") { ctx.fillStyle = it.c; ctx.beginPath(); rr(ctx, x0, y0, Wd, Hd, z * .35); ctx.fill(); tc = lum(it.c) > .6 ? "#16181d" : "#ffffff"; }
  else if (it.st === "bubble") {
    ctx.fillStyle = "#ffffff"; ctx.strokeStyle = it.c; ctx.lineWidth = Math.max(2, z * .09); ctx.lineJoin = "round";
    const r = z * .5, t = z * .55, bx = x0 + Math.min(Wd * .25, z * 1.2);
    ctx.beginPath(); ctx.moveTo(x0 + r, y0); ctx.arcTo(x0 + Wd, y0, x0 + Wd, y0 + Hd, r); ctx.arcTo(x0 + Wd, y0 + Hd, x0, y0 + Hd, r);
    ctx.lineTo(bx + t, y0 + Hd); ctx.lineTo(bx - t * .2, y0 + Hd + t); ctx.lineTo(bx, y0 + Hd);
    ctx.arcTo(x0, y0 + Hd, x0, y0, r); ctx.arcTo(x0, y0, x0 + Wd, y0, r); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (lum(it.c) > .8) tc = "#16181d";
  }
  else if (it.st === "hi") {
    ctx.fillStyle = it.c; const a = ctx.globalAlpha; ctx.globalAlpha = a * .5;
    ctx.beginPath(); ctx.moveTo(x0 + z * .1, y0 + z * .12); ctx.lineTo(x0 + Wd, y0); ctx.lineTo(x0 + Wd - z * .1, y0 + Hd - z * .1); ctx.lineTo(x0, y0 + Hd); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = a; tc = "#16181d";
  }
  ctx.fillStyle = tc;
  lines.forEach((l, i) => ctx.fillText(l, it.x, it.y + lh * i + z * .9));
  ctx.restore();
}
function drawItem(B, it) {
  if (it.k === "s") drawStroke(B, it); else if (it.k === "h") drawShape(B, it); else if (it.k === "l") drawLabel(B, it, it === editing);
}
function drawPaper(ctx, w, h, m, meta) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = meta.tint || "#fff"; ctx.fillRect(0, 0, w, h);
  const dark = lum(meta.tint || "#ffffff") < .4, col = dark ? "rgba(255,255,255,.16)" : "rgba(38,72,128,.2)";
  const sp = meta.paper === "lined" ? 34 : meta.paper === "grid" ? 28 : 24;
  if (meta.paper === "plain" || m.s * sp < 7) return;
  const x0 = -m.x / m.s, y0 = -m.y / m.s, x1 = (w / m.d - m.x) / m.s, y1 = (h / m.d - m.y) / m.s;
  setT(ctx, m); ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 1 / m.s;
  if (meta.paper === "dots") {
    const r = 1.3;
    for (let y = Math.ceil(y0 / sp) * sp; y < y1; y += sp) for (let x = Math.ceil(x0 / sp) * sp; x < x1; x += sp) ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    return;
  }
  ctx.beginPath();
  for (let y = Math.ceil(y0 / sp) * sp; y < y1; y += sp) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  if (meta.paper === "grid") for (let x = Math.ceil(x0 / sp) * sp; x < x1; x += sp) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
  ctx.stroke();
  if (meta.paper === "lined") { ctx.strokeStyle = "rgba(214,69,65,.45)"; ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(0, y1); ctx.stroke(); }
}

/* ---------- screen rendering ---------- */
let inkView = {x: 0, y: 0, s: 1}, inkMs = 0, inkTimer = 0, raf = 0, needInk = false, needLive = false;
function resize() {
  const r = stage.getBoundingClientRect(); if (!r.width) return; W = r.width; H = r.height; DPR = Math.min(window.devicePixelRatio || 1, 2);
  for (const B of [P, I, L]) { B.c.width = Math.round(W * DPR); B.c.height = Math.round(H * DPR); }
  renderAll();
}
function renderPaper() { if (!cur) return; P.m = {...view, d: DPR}; drawPaper(P.ctx, P.c.width, P.c.height, P.m, cur.meta); }
function renderInk() {
  clearTimeout(inkTimer); I.c.style.transform = "";
  const t0 = performance.now(), ctx = I.ctx;
  I.m = {...view, d: DPR}; inkView = {...view};
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, I.c.width, I.c.height);
  if (cur && cur.items) for (const it of cur.items) { const bb = bbOf(it); if (!bb || devRect(I, bb)) drawItem(I, it); }
  inkMs = performance.now() - t0;
}
function renderLive() {
  const ctx = L.ctx; L.m = {...view, d: DPR};
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, L.c.width, L.c.height);
  if (act && act.item && !act.erase) drawItem(L, act.item);
}
function renderAll() { renderPaper(); renderInk(); renderLive(); }
function tick() { raf = 0; if (needInk) { needInk = false; renderInk(); } if (needLive) { needLive = false; renderLive(); } }
function askFrame() { if (!raf) raf = requestAnimationFrame(tick); }
function viewChanged() {
  if (cur) cur.view = {...view};
  renderPaper(); syncZoom(); drawRing();
  if (inkMs < 9) { needInk = true; askFrame(); return; }
  const k = view.s / inkView.s;
  I.c.style.transform = `translate(${view.x - inkView.x * k}px,${view.y - inkView.y * k}px) scale(${k})`;
  clearTimeout(inkTimer); inkTimer = setTimeout(renderInk, 140);
}

/* ---------- undo ---------- */
function pushOp(op) { cur.undo.push(op); if (cur.undo.length > 200) cur.undo.shift(); cur.redo.length = 0; changed(); }
function applyOp(op, back) {
  const it = cur.items;
  if (op.a === "add") { if (back) { const i = it.indexOf(op.it); if (i >= 0) it.splice(i, 1); } else it.push(op.it); }
  else if (op.a === "del") { if (back) it.splice(Math.min(op.i, it.length), 0, op.it); else { const i = it.indexOf(op.it); if (i >= 0) it.splice(i, 1); } }
  else if (op.a === "mod") { Object.assign(op.it, back ? op.before : op.after); op.it._bb = null; op.it._j = null; }
  else if (op.a === "clear") { if (back) cur.items = op.items.slice(); else cur.items = []; }
}
function undo() { if (!cur || !cur.items || !cur.undo.length || act) return; closeLabel(); const op = cur.undo.pop(); applyOp(op, true); cur.redo.push(op); changed(); renderInk(); }
function redo() { if (!cur || !cur.items || !cur.redo.length || act) return; closeLabel(); const op = cur.redo.pop(); applyOp(op, false); cur.undo.push(op); changed(); renderInk(); }
function changed() { cur.dirty = true; syncButtons(); scheduleSave(); }
function syncButtons() { $("undo").disabled = !(cur && cur.undo.length); $("redo").disabled = !(cur && cur.redo.length); }

/* ---------- pointer input ---------- */
let act = null;                 // current drawing action {id, item, ...}
const touches = new Map();
let gest = null, padRect = null;
const worldOf = e => [(e.clientX - padRect.left - view.x) / view.s, (e.clientY - padRect.top - view.y) / view.s];
function tiltOf(e) {
  if (e.pointerType !== "pen") return 0;
  if (typeof e.altitudeAngle === "number") return clamp(1 - e.altitudeAngle / (Math.PI / 2), 0, 1);
  return clamp(Math.hypot(e.tiltX || 0, e.tiltY || 0) / 90, 0, 1);
}
function startAct(e, tool) {
  if (!cur || !cur.items) return;
  closePops();
  const [x, y] = worldOf(e), st = toolState[kind][tool], T = TOOLS[tool];
  if (tool === "label") {
    const hit = hitLabel(x, y);
    if (editing && hit !== editing) closeLabel();
    act = {id: e.pointerId, label: hit, sx: x, sy: y, ox: hit ? hit.x : 0, oy: hit ? hit.y : 0, moved: false};
    return;
  }
  closeLabel();
  if (tool === "shape") { act = {id: e.pointerId, item: {k: "h", h: shapeKind, c: st.c, s: st.s, a: [x, y, x, y]}}; return; }
  const tilt = tiltOf(e);
  const item = {k: "s", t: tool, c: st.c, s: st.s, o: T.grain && tilt > .55 ? T.o * .6 : T.o, p: []};
  act = {id: e.pointerId, item, erase: !!T.erase, pr: isPen(e) ? (e.pressure || .1) : .4, last: null, raw: null, t: e.timeStamp};
  addPoint(e);
  needLive = true; askFrame();
}
const isPen = e => e.pointerType === "pen";
function addPoint(e, final) {
  const T = TOOLS[act.item.t], p = act.item.p;
  const [rx, ry] = final ? act.raw : worldOf(e);
  // a light steadying of the hand: each point goes most of the way to the pen, and the last one all the way
  const k = final || !act.last ? 1 : .62;
  const x = act.last ? act.last[0] + (rx - act.last[0]) * k : rx, y = act.last ? act.last[1] + (ry - act.last[1]) * k : ry;
  const speed = act.raw && !final ? Math.hypot(rx - act.raw[0], ry - act.raw[1]) * view.s / Math.max(1, e.timeStamp - act.t) : 0;
  act.raw = [rx, ry]; if (!final) act.t = e.timeStamp;
  if (act.last && Math.hypot(x - act.last[0], y - act.last[1]) < .6 / view.s) return;
  if (!final) {
    if (isPen(e)) act.pr += ((e.pressure || 0) - act.pr) * .55;
    else act.pr += (clamp(.72 - speed * .16, .22, .72) - act.pr) * .18;   // no pressure from a mouse: slow is thick, fast is thin
  }
  if (!final) act.tilt = tiltOf(e);
  const w = T.w ? T.w(act.pr, act.tilt || 0) : 1;
  if (act.erase && act.last) {
    const ctx = I.ctx; ctx.save(); setT(ctx, I.m); ctx.globalCompositeOperation = "destination-out"; ctx.lineCap = "round"; ctx.lineWidth = act.item.s;
    ctx.beginPath(); ctx.moveTo(act.last[0], act.last[1]); ctx.lineTo(x, y); ctx.stroke(); ctx.restore();
  }
  p.push(Math.round(x * 10), Math.round(y * 10), Math.round(w * 100));
  act.last = [x, y];
  if (p.length >= 10500) { // keep one stroke small enough to store; carry on seamlessly
    const done = act.item; commitItem(done);
    act.item = {k: "s", t: done.t, c: done.c, s: done.s, o: done.o, p: p.slice(-3)};
  }
}
function commitItem(it) {
  it._bb = null; cur.items.push(it);
  drawItem(I, it);
  pushOp({a: "add", it});
}
function moveAct(e) {
  if (act.label !== undefined) {
    const [x, y] = worldOf(e);
    if (!act.moved && Math.hypot(x - act.sx, y - act.sy) * view.s > 6) act.moved = true;
    if (act.moved && act.label) { act.label.x = act.ox + x - act.sx; act.label.y = act.oy + y - act.sy; act.label._bb = null; needInk = true; askFrame(); }
    return;
  }
  if (act.item.k === "h") { const [x, y] = worldOf(e); act.item.a[2] = x; act.item.a[3] = y; needLive = true; askFrame(); return; }
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
  if (evs && evs.length) for (const c of evs) addPoint(c); else addPoint(e);
  needLive = true; askFrame();
}
function endAct(e, cancel) {
  const a = act;
  if (a.item && a.item.k === "s" && !cancel && a.last) addPoint(e, true);
  act = null;
  if (a.label !== undefined) {
    if (cancel) { if (a.label && a.moved) { a.label.x = a.ox; a.label.y = a.oy; a.label._bb = null; renderInk(); } return; }
    if (a.label && a.moved) {
      a.label._j = null;
      if (a.label !== editing) pushOp({a: "mod", it: a.label, before: {x: a.ox, y: a.oy}, after: {x: a.label.x, y: a.label.y}}); else changed();
    } else if (a.label) openLabel(a.label, false);
    else if (!a.moved) newLabel(a.sx, a.sy);
    return;
  }
  const it = a.item;
  if (cancel) { if (a.erase) renderInk(); needLive = true; askFrame(); return; }
  if (it.k === "h") { if (Math.hypot(it.a[2] - it.a[0], it.a[3] - it.a[1]) * view.s > 4) commitItem(it); }
  else if (it.p.length) commitItem(it);
  needLive = true; askFrame();
}
function startGesture() {
  const t = [...touches.values()], n = t.length;
  const mx = t.reduce((s, p) => s + p.x, 0) / n, my = t.reduce((s, p) => s + p.y, 0) / n;
  const d = n > 1 ? Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y) : 0;
  gest = {v: {...view}, mx, my, d, n, t0: gest ? gest.t0 : performance.now(), max: Math.max(n, gest ? gest.max : 0), moved: gest ? gest.moved : false};
}
function moveGesture() {
  const t = [...touches.values()], n = t.length; if (!gest || n !== gest.n) return;
  const mx = t.reduce((s, p) => s + p.x, 0) / n, my = t.reduce((s, p) => s + p.y, 0) / n;
  let s = gest.v.s;
  if (n > 1 && gest.d > 0) s = clamp(gest.v.s * Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y) / gest.d, .15, 12);
  if (Math.hypot(mx - gest.mx, my - gest.my) > 8 || Math.abs(s / gest.v.s - 1) > .04) gest.moved = true;
  if (!gest.moved) return;
  view.s = s; view.x = mx - (gest.mx - gest.v.x) / gest.v.s * s; view.y = my - (gest.my - gest.v.y) / gest.v.s * s;
  viewChanged();
}
let spaceDown = false, pan = null, hover = null;
function startPan(e) { pan = {id: e.pointerId, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y}; closePops(); syncCursor(); }
pad.addEventListener("pointerdown", e => {
  padRect = pad.getBoundingClientRect();
  try { pad.setPointerCapture(e.pointerId); } catch (x) {}
  if (e.pointerType === "touch") {
    if (act || pan) return;                                   // a resting hand while the pen is down
    touches.set(e.pointerId, {x: e.clientX - padRect.left, y: e.clientY - padRect.top}); startGesture(); return;
  }
  if (gest) { gest = null; touches.clear(); }
  if (act || pan) return;
  if (document.activeElement && document.activeElement !== $("labelText")) document.activeElement.blur();
  if (e.button === 5 || (e.buttons & 32)) startAct(e, "eraser");   // pen flipped over, or its eraser button
  else if (tool === "move" || spaceDown || e.button === 1 || e.button === 2) startPan(e);   // pen side button moves the page
  else if (e.button === 0) startAct(e, tool);
  trackHover(e);
});
pad.addEventListener("pointermove", e => {
  trackHover(e);
  if (pan && e.pointerId === pan.id) { view.x = pan.vx + e.clientX - pan.x; view.y = pan.vy + e.clientY - pan.y; viewChanged(); return; }
  if (act && e.pointerId === act.id) { moveAct(e); return; }
  const t = touches.get(e.pointerId);
  if (t && gest) { t.x = e.clientX - padRect.left; t.y = e.clientY - padRect.top; moveGesture(); }
});
function up(e, cancel) {
  if (pan && e.pointerId === pan.id) { pan = null; clearTimeout(inkTimer); renderInk(); syncCursor(); return; }
  if (act && e.pointerId === act.id) { endAct(e, cancel); return; }
  if (!touches.delete(e.pointerId) || !gest) return;
  if (touches.size) { startGesture(); return; }
  const g = gest; gest = null;
  if (!g.moved && !cancel && performance.now() - g.t0 < 320) { if (g.max === 2) undo(); else if (g.max === 3) redo(); }
  if (g.moved) { clearTimeout(inkTimer); renderInk(); }
}
pad.addEventListener("pointerup", e => up(e, false));
pad.addEventListener("pointercancel", e => up(e, true));
pad.addEventListener("pointerleave", () => { if (!act) { hover = null; drawRing(); } });
document.addEventListener("contextmenu", e => { if (!e.target.matches("input,textarea")) e.preventDefault(); });

/* The ring shows where the pen is and how big the tip is: with a tablet you look at the screen, not your hand. */
function trackHover(e) { if (e.pointerType === "touch") return; const r = padRect || (padRect = pad.getBoundingClientRect()); hover = [e.clientX - r.left, e.clientY - r.top]; drawRing(); }
function drawRing() {
  const el = $("ring"), t = act && act.erase ? "eraser" : tool;
  if (!hover || !cur || t === "move" || t === "label" || pan || spaceDown) { el.hidden = true; return; }
  const d = Math.max(7, toolState[kind][t].s * view.s);
  el.hidden = false; el.style.width = el.style.height = d + "px"; el.style.transform = `translate(${hover[0] - d / 2}px,${hover[1] - d / 2}px)`;
}
function syncCursor() { pad.className = pan ? "panning" : spaceDown || tool === "move" ? "move" : tool === "label" ? "text" : ""; drawRing(); }

function zoomTo(s, mx, my) { s = clamp(s, .15, 12); view.x = mx - (mx - view.x) / view.s * s; view.y = my - (my - view.y) / view.s * s; view.s = s; viewChanged(); }
const zoomBy = f => zoomTo(view.s * f, W / 2, H / 2);
function zoomFit() {
  const bb = cur.items && contentBox(cur);
  if (!bb) view = {...KINDS[kind].view};
  else {
    const l = 100, t = 30, r = 40, b = 90, s = clamp(Math.min((W - l - r) / (bb[2] - bb[0]), (H - t - b) / (bb[3] - bb[1])), .15, 1);
    view = {s, x: l + (W - l - r - (bb[0] + bb[2]) * s) / 2, y: t + (H - t - b - (bb[1] + bb[3]) * s) / 2};
  }
  viewChanged();
}
function syncZoom() { $("zoomText").textContent = Math.round(view.s * 100) + "%"; }
$("zoomIn").onclick = () => zoomBy(1.25); $("zoomOut").onclick = () => zoomBy(.8); $("zoomText").onclick = zoomFit;
pad.addEventListener("wheel", e => {
  e.preventDefault(); if (act || pan) return;
  if (e.ctrlKey) { padRect = pad.getBoundingClientRect(); zoomTo(view.s * Math.exp(-clamp(e.deltaY, -60, 60) * .004), e.clientX - padRect.left, e.clientY - padRect.top); }
  else { view.x -= e.shiftKey ? e.deltaY : e.deltaX; view.y -= e.shiftKey ? 0 : e.deltaY; viewChanged(); }
}, {passive: false});
addEventListener("keydown", e => {
  if (penTest.open) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === "n") { e.preventDefault(); if (cur) goGallery(); openPage(blankPage(kind)); return; }
  if (!cur) return;
  if (mod && k === "s") { e.preventDefault(); flush(); toast("Your pages save by themselves"); return; }
  if (mod && k === "e") { e.preventDefault(); savePicture(); return; }
  if (e.key === "Escape") { if (editing) closeLabel(); else if (!$("paperPop").hidden) closePops(); else if (e.target.matches("input")) e.target.blur(); else if (!act) goGallery(); return; }
  if (e.target.matches("textarea,input[type=text]")) return;
  if (mod) {
    if (k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (k === "y") { e.preventDefault(); redo(); }
    else if (k === "=" || k === "+") { e.preventDefault(); zoomBy(1.25); }
    else if (k === "-") { e.preventDefault(); zoomBy(.8); }
    else if (k === "0") { e.preventDefault(); zoomFit(); }
    return;
  }
  if (e.key === " ") { if (e.target.matches("button")) e.target.blur(); e.preventDefault(); if (!spaceDown) { spaceDown = true; syncCursor(); } return; }
  if (act) return;
  if (k === "e") setTool("eraser"); else if (k === "b") setTool(KINDS[kind].tools[0]); else if (k === "h") setTool("move");
  else if ((k === "[" || k === "]") && tool !== "move") { const s = toolState[kind][tool], T = TOOLS[tool]; setSize(clamp(Math.round(s.s * (k === "]" ? 1.2 : .83) * 2) / 2 + (k === "]" ? .5 : 0), T.min, T.max)); }
});
addEventListener("keyup", e => { if (e.key === " ") { spaceDown = false; syncCursor(); } });
addEventListener("blur", () => { spaceDown = false; syncCursor(); });

/* ---------- labels ---------- */
let editing = null, editNew = false, editBefore = null;
const labelProps = it => ({tx: it.tx, f: it.f, z: it.z, c: it.c, st: it.st, x: it.x, y: it.y});
function hitLabel(x, y) {
  for (let i = cur.items.length - 1; i >= 0; i--) { const it = cur.items[i]; if (it.k === "l" && it._bb && x >= it._bb[0] && x <= it._bb[2] && y >= it._bb[1] && y <= it._bb[3]) return it; }
  return null;
}
let lastStyle = {doodle: ["tag", "marker"], note: ["plain", "print"], sketch: ["plain", "hand"]};
function newLabel(x, y) {
  const st = toolState[kind].label, ls = lastStyle[kind];
  const it = {k: "l", x, y: y - st.s * .6, tx: "", f: ls[1], z: st.s, c: st.c, st: ls[0]};
  cur.items.push(it); openLabel(it, true);
}
function openLabel(it, isNew) {
  if (editing && editing !== it) closeLabel();
  editing = it; editNew = isNew; editBefore = labelProps(it);
  $("labelText").value = it.tx; $("labelPop").hidden = false; $("labelPop").classList.toggle("low", it.y * view.s + view.y < 300); $("labelDelete").hidden = isNew;
  chipSel("labelStyles", it.st); chipSel("labelFonts", it.f);
  if (!isNew) { toolState[kind].label.c = it.c; toolState[kind].label.s = it.z; syncDock(); }
  renderInk(); setTimeout(() => $("labelText").focus(), 30);
}
function closeLabel(remove) {
  const it = editing; if (!it) return;
  editing = null; $("labelPop").hidden = true; $("labelText").blur();
  it._bb = null; it._j = null;
  const i = cur.items.indexOf(it);
  if (remove || !it.tx.trim()) {
    if (i >= 0) cur.items.splice(i, 1);
    if (!editNew) { Object.assign(it, editBefore); pushOp({a: "del", it, i: Math.max(0, i)}); }
  } else if (editNew) pushOp({a: "add", it});
  else { const after = labelProps(it); if (JSON.stringify(after) !== JSON.stringify(editBefore)) pushOp({a: "mod", it, before: editBefore, after}); }
  renderInk();
}
function editLabel(patch) { if (!editing) return; Object.assign(editing, patch); editing._bb = null; needInk = true; askFrame(); }
$("labelText").addEventListener("input", e => editLabel({tx: e.target.value}));
$("labelDone").onclick = () => closeLabel();
$("labelDelete").onclick = () => closeLabel(true);

/* ---------- chrome ---------- */
function chips(id, map, onPick) {
  const el = $(id); el.textContent = "";
  for (const k in map) { const b = document.createElement("button"); b.textContent = typeof map[k] === "string" ? map[k] : map[k].name; b.dataset.v = k; b.setAttribute("aria-pressed", "false"); b.onclick = () => { chipSel(id, k); onPick(k); }; el.appendChild(b); }
}
function chipSel(id, v) { for (const b of $(id).children) b.setAttribute("aria-pressed", b.dataset.v === v ? "true" : "false"); }
chips("shapeKinds", SHAPES, v => { shapeKind = v; });
chips("labelStyles", LSTYLES, v => { lastStyle[kind][0] = v; editLabel({st: v}); });
chips("labelFonts", FONTS, v => { lastStyle[kind][1] = v; editLabel({f: v}); });
chips("paperKinds", PAPERS, v => { cur.meta.paper = v; renderPaper(); cur.dirty = true; scheduleSave(); });
chipSel("shapeKinds", shapeKind);
function buildRail() {
  const el = $("rail"); el.textContent = "";
  for (const t of [...KINDS[kind].tools, "move"]) {
    if (t === "move") el.appendChild(document.createElement("hr"));
    const b = document.createElement("button"); b.dataset.t = t; b.title = TOOLS[t].name + ({eraser: " (E)", move: " (H, or hold Space)"}[t] || "");
    b.innerHTML = `<svg class="i" viewBox="0 0 24 24"><path d="${ICON[t]}"/></svg><span></span>`; b.lastChild.textContent = TOOLS[t].name;
    b.onclick = () => setTool(t); el.appendChild(b);
  }
}
function setTool(t) {
  if (editing && t !== "label") closeLabel();
  tool = t; if (t !== "move") toolState[kind].last = t;
  for (const b of $("rail").querySelectorAll("button")) b.setAttribute("aria-pressed", b.dataset.t === t ? "true" : "false");
  syncDock(); syncCursor();
}
function swatches(id, list, sel, onPick) {
  const el = $(id); el.textContent = "";
  for (const c of list) { const b = document.createElement("button"); b.style.background = c; b.setAttribute("aria-label", "Color " + c); b.setAttribute("aria-pressed", c === sel ? "true" : "false"); b.onclick = () => onPick(c); el.appendChild(b); }
}
function syncDock() {
  $("dock").hidden = tool === "move"; if (tool === "move") return;
  const st = toolState[kind][tool], T = TOOLS[tool], er = tool === "eraser";
  $("colors").hidden = er;
  swatches("swatches", tool === "highlighter" ? HI_COLORS : KINDS[kind].palette, st.c, setColor);
  if (/^#[0-9a-f]{6}$/i.test(st.c)) $("custom").value = st.c;
  const r = $("size"); r.min = T.min; r.max = T.max; r.value = st.s;
  r.setAttribute("aria-label", tool === "label" ? "Label size" : TOOLS[tool].name + " size");
  const d = Math.max(2, Math.min(34, tool === "label" ? st.s / 3 : st.s)), dot = $("dot").firstChild;
  dot.style.width = dot.style.height = d + "px"; dot.style.background = er ? "transparent" : st.c; dot.style.border = er || lum(st.c) > .85 ? "1px solid var(--muted)" : "0";
  $("shapeKinds").hidden = tool !== "shape";
}
function setColor(c) { toolState[kind][tool].c = c; if (editing) editLabel({c}); syncDock(); }
$("custom").addEventListener("input", e => setColor(e.target.value));
function setSize(v) { toolState[kind][tool].s = v; if (editing) editLabel({z: v}); syncDock(); drawRing(); }
$("size").addEventListener("input", e => setSize(+e.target.value));
$("size").addEventListener("change", e => e.target.blur());
$("undo").onclick = undo; $("redo").onclick = redo;
function closePops() { $("paperPop").hidden = true; $("btnPaper").setAttribute("aria-expanded", "false"); }
$("btnPaper").onclick = () => { const open = $("paperPop").hidden; closeLabel(); $("paperPop").hidden = !open; $("btnPaper").setAttribute("aria-expanded", String(open)); if (open) { chipSel("paperKinds", cur.meta.paper); showTints(); } };
function showTints() { swatches("tints", TINTS, cur.meta.tint, c => { cur.meta.tint = c; renderPaper(); showTints(); cur.dirty = true; scheduleSave(); }); }
$("clearPage").onclick = () => { closePops(); closeLabel(); if (!cur.items || !cur.items.length) return; const items = cur.items.slice(); cur.items = []; pushOp({a: "clear", items}); renderInk(); toast("Page cleared", "Undo", undo); };
$("title").addEventListener("input", e => { cur.meta.title = e.target.value; cur.dirty = true; scheduleSave(); });
$("title").addEventListener("keydown", e => { if (e.key === "Enter") e.target.blur(); });
for (const b of document.querySelectorAll(".kinds button")) b.onclick = () => { kind = b.dataset.kind; try { localStorage.setItem("pb:kind", kind); } catch (e) {} renderGallery(); };
let toastT = 0;
function toast(msg, action, fn) {
  const t = $("toast"), b = t.lastElementChild; t.firstElementChild.textContent = msg; t.hidden = false;
  b.hidden = !action; b.textContent = action || ""; b.onclick = () => { t.hidden = true; fn(); };
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, action ? 7000 : 2600);
}

/* ---------- pages ---------- */
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function blankPage(k) {
  const pg = {meta: {id: newId(), kind: k, title: "", paper: KINDS[k].paper, tint: KINDS[k].tint, updated: 0, thumb: ""}, items: [], undo: [], redo: [], dirty: false, view: {...KINDS[k].view}};
  book.set(pg.meta.id, pg); return pg;
}
const pagesOf = k => [...book.values()].filter(p => p.meta.kind === k && !p.gone && (p.meta.updated || p.dirty)).sort((a, b) => (b.meta.updated || 9e15) - (a.meta.updated || 9e15));
function show(page) { $("pageBar").hidden = !page; $("galleryBar").hidden = page; $("gallery").hidden = page; $("stage").inert = !page; }
let openToken = 0;
async function openPage(pg) {
  const tok = ++openToken;
  if (pg.items === null) {
    try { const items = parseItems(await disk.load(pg.meta.id)); if (pg.items === null) pg.items = items; }
    catch (e) { toast("This page could not be opened"); return; }
    if (tok !== openToken) return;
  }
  cur = pg; kind = pg.meta.kind; view = {...pg.view}; hover = null;
  buildRail(); setTool(toolState[kind].last); syncButtons();
  $("title").value = pg.meta.title; $("title").placeholder = untitled(pg); $("backText").textContent = KINDS[kind].many;
  show(true); renderAll();
  if (!pg.seen && pg.items.length) zoomFit();
  pg.seen = true; syncZoom();
}
const untitled = pg => "My " + KINDS[pg.meta.kind].one;
function goGallery() {
  if (!cur) return;
  openToken++; closeLabel(); closePops(); act = null; pan = null; renderLive();
  const pg = cur; flush(); cur = null; document.activeElement && document.activeElement.blur();
  if (!pg.items.length && !pg.meta.title && !pg.meta.updated) book.delete(pg.meta.id);
  show(false); renderGallery();
}
$("back").onclick = goGallery;
function when(t) {
  const d = new Date(t), n = new Date(), days = Math.round((new Date(n).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString(undefined, {month: "long", day: "numeric", year: d.getFullYear() === n.getFullYear() ? undefined : "numeric"});
}
function renderGallery() {
  for (const b of document.querySelectorAll(".kinds button")) b.setAttribute("aria-selected", b.dataset.kind === kind ? "true" : "false");
  const el = $("cards"), svg = d => `<svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg>`; el.textContent = "";
  const card = (pic, title, sub, fn) => {
    const c = document.createElement("div"); c.className = "card"; const b = document.createElement("button"); b.className = "open";
    const t = document.createElement("span"); t.className = "t"; t.textContent = title; b.append(pic, t);
    if (sub) { const d = document.createElement("span"); d.className = "d"; d.textContent = sub; b.append(d); }
    b.onclick = fn; c.append(b); el.append(c); return c;
  };
  const plus = document.createElement("span"); plus.className = "pic new"; plus.innerHTML = svg("M12 5v14 M5 12h14");
  card(plus, "New " + KINDS[kind].one, "", () => openPage(blankPage(kind)));
  for (const pg of pagesOf(kind)) {
    let th;
    if (/^data:image\/jpeg;base64,/.test(pg.meta.thumb)) { th = document.createElement("img"); th.alt = ""; th.draggable = false; th.src = pg.meta.thumb; } else { th = document.createElement("span"); th.style.background = pg.meta.tint; }
    th.classList.add("pic");
    const c = card(th, pg.meta.title || untitled(pg), when(pg.meta.updated || Date.now()), () => openPage(pg));
    const del = document.createElement("button"); del.className = "del"; del.title = "Delete"; del.setAttribute("aria-label", "Delete " + (pg.meta.title || untitled(pg)));
    del.innerHTML = svg("M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13"); del.onclick = () => deletePage(pg); c.append(del);
  }
}
/* The file goes to the Recycle Bin only after the Undo message has gone. */
function deletePage(pg) {
  pg.gone = true; renderGallery();
  const t = setTimeout(() => { book.delete(pg.meta.id); queue(() => disk.remove(pg.meta.id)).catch(() => toast("That page could not be deleted")); }, 7500);
  toast("Page deleted", "Undo", () => { clearTimeout(t); pg.gone = false; if (!cur) renderGallery(); });
}

/* ---------- export + thumbnails ---------- */
function contentBox(pg) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const it of pg.items) { const bb = bbOf(it) || it._bb; if (!bb) continue; a = Math.min(a, bb[0]); b = Math.min(b, bb[1]); c = Math.max(c, bb[2]); d = Math.max(d, bb[3]); }
  return c > a ? [a, b, c, d] : null;
}
function renderOut(pg, w, h, m) {
  const ic = document.createElement("canvas"); ic.width = w; ic.height = h; const B = bundle(ic); B.m = m;
  for (const it of pg.items) drawItem(B, it);
  const out = document.createElement("canvas"); out.width = w; out.height = h; const ctx = out.getContext("2d");
  drawPaper(ctx, w, h, m, pg.meta); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(ic, 0, 0); return out;
}
function makeThumb(pg) {
  const w = 480, h = 360, bb = contentBox(pg); let m = {s: .5, x: 0, y: 0, d: 1};
  if (bb) { const s = Math.min((w - 40) / (bb[2] - bb[0]), (h - 40) / (bb[3] - bb[1]), 1); m = {s, x: (w - (bb[2] + bb[0]) * s) / 2, y: (h - (bb[3] + bb[1]) * s) / 2, d: 1}; }
  try { return renderOut(pg, w, h, m).toDataURL("image/jpeg", .8); } catch (e) { return ""; }
}
function savePicture() {
  closeLabel(); const pg = cur, bb = contentBox(pg); if (!bb) { toast("Draw something first"); return; }
  const pad = 40, cw = bb[2] - bb[0] + pad * 2, ch = bb[3] - bb[1] + pad * 2, sc = Math.min(2, 6000 / Math.max(cw, ch));
  renderOut(pg, Math.round(cw * sc), Math.round(ch * sc), {s: sc, x: (pad - bb[0]) * sc, y: (pad - bb[1]) * sc, d: 1}).toBlob(async blob => {
    try { const name = await disk.picture(pg.meta.title || untitled(pg), new Uint8Array(await blob.arrayBuffer())); if (name) toast("Picture saved"); }
    catch (e) { toast("The picture could not be saved there. Try another folder."); }
  }, "image/png");
}
$("btnExport").onclick = savePicture;

/* ---------- storage ---------- */
function ser(it) {
  if (it._j) return it._j;
  const o = it.k === "s" ? {k: "s", t: it.t, c: it.c, s: it.s, o: it.o, p: it.p} : it.k === "h" ? {k: "h", h: it.h, c: it.c, s: it.s, a: it.a.map(v => Math.round(v * 10) / 10)} : {k: "l", x: Math.round(it.x), y: Math.round(it.y), tx: it.tx, f: it.f, z: it.z, c: it.c, st: it.st};
  const j = JSON.stringify(o); return it._j = j;
}
const inkText = pg => "[" + pg.items.filter(it => !(it === editing && !it.tx.trim())).map(ser).join(",") + "]";
function parseItems(text) {
  const a = JSON.parse(text); if (!Array.isArray(a)) throw new Error("not a page");
  return a.filter(it => it && (it.k === "s" && Array.isArray(it.p) || it.k === "h" && Array.isArray(it.a) || it.k === "l" && typeof it.tx === "string"));
}
const metaDoc = m => ({kind: m.kind, title: m.title, paper: m.paper, tint: m.tint, updated: m.updated, thumb: m.thumb});
function cleanMeta(id, d) {
  const k = KINDS[d.kind] ? d.kind : "sketch";
  return {id, kind: k, title: typeof d.title === "string" ? d.title.slice(0, 80) : "", paper: PAPERS[d.paper] ? d.paper : KINDS[k].paper, tint: /^#[0-9a-f]{6}$/i.test(d.tint) ? d.tint : KINDS[k].tint, updated: +d.updated || 0, thumb: typeof d.thumb === "string" ? d.thumb : ""};
}
let chain = Promise.resolve(), saveT = 0;
const queue = fn => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(flush, 1200); }
function flush() {
  clearTimeout(saveT);
  for (const pg of book.values()) {
    if (!pg.dirty || pg.items === null) continue;
    pg.dirty = false;
    if (!pg.items.length && !pg.meta.title && !pg.meta.updated) continue;      // an untouched blank page is not kept
    pg.meta.updated = Date.now(); pg.meta.thumb = makeThumb(pg);
    const ink = inkText(pg), meta = JSON.stringify(metaDoc(pg.meta));
    queue(() => disk.save(pg.meta.id, ink, meta)).catch(() => { pg.dirty = true; toast("Not saved yet. The computer's disk may be full."); clearTimeout(saveT); saveT = setTimeout(flush, 8000); });
  }
  return chain;
}
document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
disk.onClosing(async () => { closeLabel(); await flush(); });

/* ---------- pen test ---------- */
const penTest = $("penTest"), testPad = $("testPad"); let lo = 1, hi = 0, seen = 0;
$("btnPen").onclick = () => { lo = 1; hi = 0; seen = 0; $("testMsg").textContent = ""; $("testBar").style.width = "0"; penTest.showModal(); };
$("testDone").onclick = () => penTest.close();
testPad.addEventListener("pointerdown", e => testPad.setPointerCapture(e.pointerId));
testPad.addEventListener("pointermove", e => {
  if (!e.buttons || e.pointerType === "touch") return;
  const m = $("testMsg");
  if (!isPen(e)) { m.textContent = "Windows sees this as a mouse, so pressing harder will not change the line. If this is the Huion pen: open the Huion Tablet app, turn on Windows Ink in the pen settings, then restart Pencil Book."; return; }
  seen++; lo = Math.min(lo, e.pressure); hi = Math.max(hi, e.pressure); $("testBar").style.width = e.pressure * 100 + "%";
  if (hi - lo > .15) m.textContent = "The pen works. Press harder for thicker lines.";
  else if (seen > 60) m.textContent = "The pen works, but its pressure is not changing. Try pressing softly, then hard.";
});

/* ---------- start ---------- */
(async () => {
  try { const k = localStorage.getItem("pb:kind"); if (KINDS[k]) kind = k; } catch (e) {}
  resize(); new ResizeObserver(() => { padRect = null; resize(); }).observe(stage);
  try { for (const {id, meta} of await disk.list()) book.set(id, {meta: cleanMeta(id, meta), items: null, undo: [], redo: [], dirty: false, view: {...KINDS[cleanMeta(id, meta).kind].view}}); }
  catch (e) { toast("Your saved pages could not be read"); }
  await Promise.all(Object.values(FONTS).map(f => document.fonts.load(`${f.w} 20px ${f.f}`).catch(() => {})));
  renderGallery(); disk.ready();
})();
