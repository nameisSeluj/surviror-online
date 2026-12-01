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