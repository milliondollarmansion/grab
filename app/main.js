import { app, BrowserWindow, Menu, dialog, ipcMain, shell } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIDEO_FORMATS, AUDIO_FORMATS, VIDEO_QUALITIES, AUDIO_QUALITIES } from '../src/download.js';
import { ytdlpVersion, findFfmpeg, findYtdlp } from '../src/ytdlp.js';
import { getSettings, saveSettings, getSaveDir } from '../src/settings.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CLI = path.join(ROOT, 'bin', 'grab.js');
const VERSION = '1.0.0';

let win = null;
let busy = false;

function createWindow() {
  const isWin = process.platform === 'win32';
  win = new BrowserWindow({
    width: 852,
    height: 650,
    minWidth: 700,
    minHeight: 620,
    title: 'grab',
    backgroundColor: isWin ? '#00000000' : '#202020',
    ...(isWin
      ? {
          backgroundMaterial: 'mica',
          titleBarStyle: 'hidden',
          titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 36 },
        }
      : {}),
    icon: path.join(ROOT, 'assets', isWin ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(HERE, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(HERE, 'index.html'));
  win.on('closed', () => {
    win = null;
  });
}

function state() {
  const settings = getSettings();
  return {
    version: VERSION,
    ytdlp: ytdlpVersion(),
    ytdlpInfo: findYtdlp(),
    ffmpeg: findFfmpeg(),
    settings: { ...settings, dir: getSaveDir(settings) },
    formats: { video: VIDEO_FORMATS, audio: AUDIO_FORMATS },
    qualities: { video: VIDEO_QUALITIES, audio: AUDIO_QUALITIES },
  };
}

function needYtdlp() {
  if (!ytdlpVersion()) {
    throw new Error(
      'yt-dlp is not installed. Install it with: winget install yt-dlp.yt-dlp (Windows), pip install -U yt-dlp, or brew install yt-dlp (macOS).'
    );
  }
}

const quote = (arg) => (/[\s&|<>^()]/.test(arg) ? `"${arg}"` : arg);

function readIfExists(file) {
  try {
    return readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
}

function removeFiles(files) {
  for (const file of files) rmSync(file, { force: true });
}

function buildScript(base, args) {
  const codeFile = `${base}.code`;
  const errorFile = `${base}.err`;
  const lines = [
    '@echo off',
    'title grab',
    'set ELECTRON_RUN_AS_NODE=1',
    'set NODE_OPTIONS=',
    `set "GRAB_ERROR_FILE=${errorFile}"`,
    `set "GRAB_RESULT_FILE=${codeFile}"`,
    `start "" /b /wait "${process.execPath}" "${CLI}" ${args.map(quote).join(' ')}`,
    `if not exist "${codeFile}" echo 1>"${codeFile}"`,
    `set /p GRAB_CODE=<"${codeFile}"`,
    'echo.',
    'if "%GRAB_CODE%"=="0" ping -n 4 127.0.0.1 >nul',
    'if not "%GRAB_CODE%"=="0" (',
    '  echo The window stays open so you can read the error above.',
    '  echo Close this window when you are done.',
    '  pause >nul',
    ')',
  ];
  writeFileSync(`${base}.cmd`, lines.join('\r\n') + '\r\n');
  return { codeFile, errorFile };
}

function waitForResult(base, codeFile, errorFile) {
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      const raw = readIfExists(codeFile);
      if (!/^-?\d+$/.test(raw)) return;

      clearInterval(timer);
      const error = readIfExists(errorFile);
      removeFiles([`${base}.cmd`, codeFile, errorFile]);
      resolve({ code: parseInt(raw, 10), error });
    }, 300);
  });
}

function runInCmd(args) {
  const base = path.join(tmpdir(), `grab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const { codeFile, errorFile } = buildScript(base, args);
  const launcher = spawn('cmd.exe', ['/c', 'start', '""', 'cmd.exe', '/c', `${base}.cmd`], {
    stdio: 'ignore',
    windowsHide: false,
  });
  launcher.on('error', () => {});
  return waitForResult(base, codeFile, errorFile);
}

function downloadArgs(payload, out, urls) {
  const args = [];
  if (payload.audio === true) {
    const format = AUDIO_FORMATS.includes(payload.aformat) ? payload.aformat : 'mp3';
    const quality = AUDIO_QUALITIES.find((x) => x.value === String(payload.aquality));
    args.push('-a', '--aformat', format, '--aquality', quality ? quality.value : '0');
  } else {
    const format = VIDEO_FORMATS.includes(payload.vformat) ? payload.vformat : 'mp4';
    const quality = VIDEO_QUALITIES.find((x) => x.value === String(payload.quality));
    args.push('--vformat', format, '-q', quality ? quality.value : 'best');
  }
  return [...args, '-o', out, ...urls];
}

async function locked(task) {
  if (busy) throw new Error('A download is already running.');
  busy = true;
  try {
    return await task();
  } finally {
    busy = false;
  }
}

ipcMain.handle('state', () => state());

ipcMain.handle('settings:save', (_event, patch = {}) => {
  const next = { ...getSettings() };
  if (typeof patch.saveDir === 'string') next.saveDir = path.resolve(patch.saveDir);
  if (typeof patch.askEachTime === 'boolean') next.askEachTime = patch.askEachTime;
  saveSettings(next);
  return state().settings;
});

ipcMain.handle('pick-folder', async (_event, startDir) => {
  const result = await dialog.showOpenDialog(win, {
    title: 'Choose a folder for grab',
    defaultPath: startDir || getSaveDir(),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('install', (_event, payload = {}) =>
  locked(async () => {
    needYtdlp();
    const urls = (Array.isArray(payload.urls) ? payload.urls : [])
      .filter((u) => typeof u === 'string' && u.trim())
      .map((u) => u.trim());
    if (!urls.length) throw new Error('Paste at least one link first.');

    const out = path.resolve(payload.out || getSaveDir());
    mkdirSync(out, { recursive: true });

    const { code, error } = await runInCmd(downloadArgs(payload, out, urls));
    return { code, out, error };
  })
);

ipcMain.handle('setup', (_event, which) =>
  locked(async () => {
    const target = which === 'yt-dlp' ? 'yt-dlp' : 'ffmpeg';
    const { code, error } = await runInCmd(['setup', target]);
    if (target === 'yt-dlp') {
      const version = ytdlpVersion();
      return { ok: Boolean(version) && code === 0, version, error };
    }
    const ffmpeg = findFfmpeg();
    return { ok: Boolean(ffmpeg) && code === 0, path: ffmpeg ? ffmpeg.path : null, error };
  })
);

ipcMain.handle('open-folder', async (_event, dir) => {
  if (typeof dir !== 'string' || !dir) return 'No folder.';
  return shell.openPath(path.resolve(dir));
});

function start() {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return;
  }

  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

start();
