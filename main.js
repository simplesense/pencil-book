"use strict";
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, Menu } = require("electron");
const fs = require("fs/promises");
const fss = require("fs");
const path = require("path");

if (process.env.PENCIL_BOOK_DATA) app.setPath("userData", process.env.PENCIL_BOOK_DATA);   // used by the tests
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId("app.pencilbook.desktop");
Menu.setApplicationMenu(null);

const BOOK = path.join(app.getPath("userData"), "book");
const okId = id => typeof id === "string" && /^[a-z0-9]{6,40}$/.test(id);
const file = (id, ext) => path.join(BOOK, id + ext);
async function write(p, text) {           // never leave a half-written page behind
  const tmp = p + ".tmp", h = await fs.open(tmp, "w");
  try { await h.writeFile(text); await h.sync(); } finally { await h.close(); }
  await fs.rename(tmp, p);
}

let win = null, ready = false;
const BAR = 52;
const overlay = () => nativeTheme.shouldUseDarkColors ? { color: "#23272c", symbolColor: "#eef0f1", height: BAR } : { color: "#fbfbf9", symbolColor: "#1c2024", height: BAR };

function create() {
  let b = {};
  const bf = path.join(app.getPath("userData"), "window.json");
  try { b = JSON.parse(fss.readFileSync(bf, "utf8")); } catch (e) {}
  win = new BrowserWindow({
    width: b.width || 1280, height: b.height || 820, minWidth: 820, minHeight: 560,
    title: "Pencil Book", show: false, backgroundColor: overlay().color,
    titleBarStyle: "hidden", titleBarOverlay: overlay(),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  if (b.max !== false) win.maximize();
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", e => e.preventDefault());
  win.webContents.session.setSpellCheckerEnabled(false);
  win.webContents.session.setPermissionRequestHandler((w, p, cb) => cb(false));
  win.loadFile(path.join(__dirname, "src", "index.html"));
  win.on("close", e => {
    try { fss.writeFileSync(bf, JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })); } catch (x) {}
    if (!ready) return;                   // page finished saving, or never loaded
    e.preventDefault(); win.webContents.send("closing");
    setTimeout(() => { if (win) win.destroy(); }, 5000);
  });
  win.on("closed", () => { win = null; });
  win.webContents.on("render-process-gone", () => { ready = false; if (win) win.reload(); });
}

ipcMain.on("ready", () => { ready = true; });
ipcMain.on("saved-all", () => { if (win) win.destroy(); });
ipcMain.handle("list", async () => {
  await fs.mkdir(BOOK, { recursive: true });
  const out = [];
  for (const f of await fs.readdir(BOOK)) {
    if (!f.endsWith(".meta.json")) continue;
    const id = f.slice(0, -10); if (!okId(id)) continue;
    try { out.push({ id, meta: JSON.parse(await fs.readFile(path.join(BOOK, f), "utf8")) }); } catch (e) {}
  }
  return out;
});
ipcMain.handle("load", (e, id) => { if (!okId(id)) throw new Error("bad id"); return fs.readFile(file(id, ".ink.json"), "utf8"); });
ipcMain.handle("save", async (e, id, ink, meta) => {
  if (!okId(id) || typeof ink !== "string" || typeof meta !== "string") throw new Error("bad page");
  await fs.mkdir(BOOK, { recursive: true });
  await write(file(id, ".ink.json"), ink); await write(file(id, ".meta.json"), meta);
});
ipcMain.handle("remove", async (e, id) => {   // goes to the Recycle Bin
  if (!okId(id)) throw new Error("bad id");
  for (const x of [".meta.json", ".ink.json"]) if (fss.existsSync(file(id, x))) await shell.trashItem(file(id, x));
});
ipcMain.handle("picture", async (e, name, data) => {
  const safe = String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, "").replace(/[. ]+$/, "").slice(0, 80) || "My page";
  const r = await dialog.showSaveDialog(win, { title: "Save picture", defaultPath: path.join(app.getPath("pictures"), safe + ".png"), filters: [{ name: "Picture", extensions: ["png"] }] });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, Buffer.from(data)); return path.basename(r.filePath);
});

nativeTheme.on("updated", () => { if (win && win.setTitleBarOverlay) win.setTitleBarOverlay(overlay()); });
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on("window-all-closed", () => app.quit());
app.whenReady().then(create);
