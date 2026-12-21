const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 480,
    height: 480,
    show: false,
    resizable: true,
    backgroundColor: '#1e1f26',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // The renderer measures the smallest size that still fits a 1x1 grid plus
  // the calculator panel, then asks us to size the window to exactly that —
  // so the app always starts at its minimum possible size, and users can't
  // shrink it any further than that.
  ipcMain.once('set-min-size', (event, { width, height }) => {
    if (BrowserWindow.fromWebContents(event.sender) !== win) return;
    const w = Math.ceil(width);
    const h = Math.ceil(height);
    win.setMinimumSize(w, h);
    win.setContentSize(w, h);
    win.show();
  });

  // Fallback in case the renderer never reports back (e.g. preload failed):
  // don't leave the window hidden forever.
  setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) win.show();
  }, 2000);

  // When the advanced panel opens and its content would no longer fit
  // (i.e. it would need to scroll), the renderer asks us to grow the
  // window just enough to show it without scrolling. We only ever grow,
  // never shrink here, and we clamp to the display's work area so the
  // window never grows past the screen.
  ipcMain.on('grow-if-needed', (event, { width, height }) => {
    if (BrowserWindow.fromWebContents(event.sender) !== win) return;
    const [curW, curH] = win.getContentSize();
    const display = screen.getDisplayMatching(win.getBounds());
    const maxW = display.workAreaSize.width;
    const maxH = display.workAreaSize.height;
    const nextW = Math.min(Math.max(curW, Math.ceil(width || 0)), maxW);
    const nextH = Math.min(Math.max(curH, Math.ceil(height || 0)), maxH);
    if (nextW !== curW || nextH !== curH) {
      win.setContentSize(nextW, nextH);
    }
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
