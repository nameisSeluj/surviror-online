const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopAPI", {
  isDesktop: true,
  updatePresence: (details, state) => ipcRenderer.send("discord-presence", { details, state })
});