const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("iw", {
  call: async (name, arg) => {
    const r = await ipcRenderer.invoke("iw", name, arg);
    if (r.error) throw Error(r.error);
    return r.value;
  },
  delta: (fn) => {
    const cb = (_, part) => fn(part);
    ipcRenderer.on("delta", cb);
    return () => ipcRenderer.removeListener("delta", cb);
  },
  listen: (fn) => {
    const cb = (_, msg) => fn(msg);
    ipcRenderer.on("update", cb);
    return () => ipcRenderer.removeListener("update", cb);
  },
});
