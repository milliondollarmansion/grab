import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export const SETTINGS_FILE = path.join(homedir(), '.grab', 'settings.json');

export function defaultSaveDir() {
  return path.join(homedir(), 'Downloads');
}

export function getSettings() {
  try {
    const data = JSON.parse(readFileSync(SETTINGS_FILE, 'utf8'));
    return {
      saveDir: typeof data.saveDir === 'string' && data.saveDir ? data.saveDir : null,
      askEachTime: data.askEachTime === true,
    };
  } catch {
    return { saveDir: null, askEachTime: false };
  }
}

export function saveSettings(s) {
  mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2));
}

export function getSaveDir(s = getSettings()) {
  return s.saveDir || defaultSaveDir();
}

const WIN_FOLDER_PS = `
Add-Type -AssemblyName System.Windows.Forms
$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.Description = 'Choose a folder for grab'
if ($env:GRAB_START_DIR -and (Test-Path -LiteralPath $env:GRAB_START_DIR)) { $d.SelectedPath = $env:GRAB_START_DIR }
if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) }
`;

export function pickFolder(startDir) {
  const start = startDir && existsSync(startDir) ? startDir : homedir();
  try {
    if (process.platform === 'win32') {
      const encoded = Buffer.from(WIN_FOLDER_PS, 'utf16le').toString('base64');
      const r = spawnSync('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', encoded], {
        encoding: 'utf8',
        env: { ...process.env, GRAB_START_DIR: start },
      });
      const out = String(r.stdout || '').trim();
      return !r.error && r.status === 0 && out ? out : null;
    }
    if (process.platform === 'darwin') {
      const r = spawnSync(
        'osascript',
        ['-e', 'POSIX path of (choose folder with prompt "Choose a folder for grab")'],
        { encoding: 'utf8' }
      );
      const out = String(r.stdout || '').trim().replace(/\/+$/, '');
      return !r.error && r.status === 0 && out ? out : null;
    }
    const r = spawnSync(
      'zenity',
      ['--file-selection', '--directory', '--title=Choose a folder for grab', `--filename=${start}/`],
      { encoding: 'utf8' }
    );
    const out = String(r.stdout || '').trim();
    return !r.error && r.status === 0 && out ? out : null;
  } catch {
    return null;
  }
}
