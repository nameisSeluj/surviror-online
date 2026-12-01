const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopAPI", {
  updatePresence: (details, state) => ipcRenderer.send("discord-presence", { details, state })
});