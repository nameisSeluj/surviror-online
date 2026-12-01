const { app, BrowserWindow } = require("electron");
const path = require("path");

// Définit le port local avant de charger server.js
const LOCAL_PORT = 41739;
process.env.PORT = String(LOCAL_PORT);

// Démarre ton serveur existant (Express + Socket.IO)
require("./server.js");

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
  width: 1280,
  height: 720,
  title: "Castle Unbound",
  icon: path.join(__dirname, "public", "icon.png"),
  backgroundColor: "#161310",
  autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // Charge le jeu servi par ton serveur local
  mainWindow.loadURL(`http://127.0.0.1:${LOCAL_PORT}`);

  // Raccourci F11 pour basculer en plein écran
  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.key === "F11" && input.type === "keyDown") {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  app.quit();
});

const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const DiscordRPC = require("discord-rpc");

const CLIENT_ID = "1577444568721522829";
const rpc = new DiscordRPC.Client({ transport: "ipc" });
const startTimestamp = new Date();

function setDiscordActivity(details = "Dans le menu principal", state = "Prêt à défendre le château") {
  rpc.setActivity({
    details,
    state,
    startTimestamp,
    largeImageKey: "castle_logo",
    largeImageText: "Castle Unbound",
    instance: false
  }).catch(() => {});
}

rpc.on("ready", () => setDiscordActivity());
ipcMain.on("discord-presence", (_event, data) => setDiscordActivity(data.details, data.state));
rpc.login({ clientId: CLIENT_ID }).catch(() => {});