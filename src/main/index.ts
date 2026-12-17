import { mkdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow } from 'electron'
import { connectVaultIpc } from './vault-ipc'

const profilePath = app.commandLine.getSwitchValue('user-data-dir')
if (isAbsolute(profilePath)) {
  mkdirSync(profilePath, { recursive: true })
  app.setPath('userData', profilePath)
}

async function createWindow(): Promise<void> {
  const window = new BrowserWindow({
    width: 1100,
    height: 760,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.once('ready-to-show', () => window.show())

  const rendererPath = join(__dirname, '../renderer/index.html')
  const developmentUrl = !app.isPackaged
    ? process.env.ELECTRON_RENDERER_URL
    : undefined
  connectVaultIpc(
    window,
    developmentUrl
      ? new URL(developmentUrl).href
      : pathToFileURL(rendererPath).href,
    join(app.getPath('userData'), 'vault', 'last-vault.json'),
  )
  if (developmentUrl) {
    await window.loadURL(developmentUrl)
  } else {
    await window.loadFile(rendererPath)
  }
}

app
  .whenReady()
  .then(createWindow)
  .catch((error: unknown) => {
    console.error(error)
    app.exit(1)
  })

app.on('window-all-closed', () => app.quit())
