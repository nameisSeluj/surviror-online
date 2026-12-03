const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const DiscordRPC = require("discord-rpc");
const { autoUpdater } = require("electron-updater");

// Définit le port et l'interface locale uniquement (127.0.0.1) avant de charger server.js
const LOCAL_PORT = 41739;
process.env.PORT = String(LOCAL_PORT);
process.env.HOST = "127.0.0.1";

// Démarre le serveur local
require("./server.js");

let mainWindow;

function setupAutoUpdater() {
  if (!app.isPackaged) {
    return;
  }

  // Télécharge automatiquement dès qu'une nouvelle version est détectée
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", (info) => {
    console.log(`[Updater] Mise à jour disponible : v${info.version}`);
  });

  autoUpdater.on("download-progress", (progress) => {
    console.log(`[Updater] Téléchargement : ${Math.round(progress.percent)}%`);
  });

  autoUpdater.on("update-downloaded", async (info) => {
    console.log(`[Updater] Mise à jour v${info.version} prête à être installée.`);

    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }

    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "info",
      title: "Mise à jour disponible",
      message: `La version ${info.version} de Castle Unbound est prête.`,
      detail: "Redémarrer maintenant pour appliquer la mise à jour ?",
      buttons: ["Redémarrer maintenant", "Plus tard"],
      defaultId: 0,
      cancelId: 1
    });

    if (response === 0) {
      autoUpdater.quitAndInstall();
    }
  });

  autoUpdater.on("error", (err) => {
    console.error("[Updater] Erreur :", err == null ? "inconnue" : err.message);
  });

  autoUpdater.checkForUpdates().catch(() => {});
}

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

app.whenReady().then(() => {
  createWindow();
  setupAutoUpdater();
});

app.on("window-all-closed", () => {
  app.quit();
});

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