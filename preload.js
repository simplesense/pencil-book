"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("disk", {
  list: () => ipcRenderer.invoke("list"),
  load: id => ipcRenderer.invoke("load", id),
  save: (id, ink, meta) => ipcRenderer.invoke("save", id, ink, meta),
  remove: id => ipcRenderer.invoke("remove", id),
  picture: (name, data) => ipcRenderer.invoke("picture", name, data),
  ready: () => ipcRenderer.send("ready"),
  onClosing: fn => ipcRenderer.on("closing", async () => { try { await fn(); } finally { ipcRenderer.send("saved-all"); } })
});
