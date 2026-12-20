import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, createWriteStream, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BIN_DIR, YTDLP_EXE, FFMPEG_URLS, YTDLP_URLS, findFfmpeg, findYtdlp, ytdlpVersion } from './ytdlp.js';
import * as ui from './ui.js';

const isWin = process.platform === 'win32';
const mb = (n) => (n / 1024 / 1024).toFixed(1);

function findBinary(dir, name) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const hit = findBinary(full, name);
      if (hit) return hit;
    } else if (entry.name.toLowerCase() === name.toLowerCase()) {
      return full;
    }
  }
  return null;
}

async function downloadFile(url, dest) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15 * 60 * 1000) });
  if (!res.ok || !res.body) throw new Error(`Download failed with status ${res.status}.`);

  const total = Number(res.headers.get('content-length') || 0);
  let seen = 0;
  let lastMark = -1;

  const draw = () => {
    const text = total
      ? `${String(Math.floor((seen / total) * 100)).padStart(3)}%  ${mb(seen)}/${mb(total)} MB`
      : `${mb(seen)} MB`;
    process.stdout.write(`\r  ${ui.color.green(text)}   `);
  };

  const body = Readable.fromWeb(res.body);
  body.on('data', (chunk) => {
    seen += chunk.length;
    const mark = total ? Math.floor((seen / total) * 50) : Math.floor(seen / (1024 * 1024));
    if (mark > lastMark) {
      lastMark = mark;
      draw();
    }
  });

  await pipeline(body, createWriteStream(dest));
  draw();
  process.stdout.write('\n');
}

function extract(archive, dest) {
  mkdirSync(dest, { recursive: true });
  const tar = isWin ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  const r = spawnSync(tar, ['-xf', archive, '-C', dest], { encoding: 'utf8' });
  if (r.error || r.status !== 0) {
    throw new Error(`Could not open the ffmpeg archive: ${(r.stderr || r.error?.message || '').trim()}`);
  }
}

function alreadyInstalled(name, found, version = null) {
  ui.log(ui.color.green(`\n  ✓ ${name} is already installed: ${found.path}${version ? ` (${version})` : ''}\n`));
  return 0;
}

function beginInstall(name, about) {
  ui.log();
  ui.log(ui.step(`Installing ${name} into ${BIN_DIR}`));
  ui.log(ui.color.dim(`   ${about}`));
  ui.log();
}

async function installYtdlp() {
  const found = findYtdlp();
  if (found) return alreadyInstalled('yt-dlp', found, ytdlpVersion());

  const url = YTDLP_URLS[process.platform];
  if (!url) throw new Error(`grab cannot install yt-dlp on this system (${process.platform}).`);

  beginInstall('yt-dlp', 'yt-dlp is about 20 MB. grab needs it to download videos and music.');

  const target = path.join(BIN_DIR, YTDLP_EXE);
  const part = `${target}.part`;
  try {
    ui.step('Downloading yt-dlp');
    await downloadFile(url, part);
    if (!isWin) chmodSync(part, 0o755);
    rmSync(target, { force: true });
    renameSync(part, target);
  } finally {
    rmSync(part, { force: true });
  }

  const after = findYtdlp();
  const version = ytdlpVersion();
  if (!after || !version) throw new Error('yt-dlp was copied but grab cannot start it.');
  ui.log(ui.color.green(`\n  ✓ Installed yt-dlp: ${after.path} (${version})`));
  ui.log();
  return 0;
}

function unpackFfmpeg(archive, work) {
  const unpacked = path.join(work, 'x');
  extract(archive, unpacked);

  const names = isWin ? ['ffmpeg.exe', 'ffprobe.exe'] : ['ffmpeg', 'ffprobe'];
  const ffmpeg = findBinary(unpacked, names[0]);
  if (!ffmpeg) throw new Error('The ffmpeg archive did not contain the ffmpeg program.');

  mkdirSync(BIN_DIR, { recursive: true });
  copyFileSync(ffmpeg, path.join(BIN_DIR, names[0]));
  const probe = findBinary(unpacked, names[1]);
  if (probe) copyFileSync(probe, path.join(BIN_DIR, names[1]));
}

async function installFfmpeg() {
  const found = findFfmpeg();
  if (found) return alreadyInstalled('ffmpeg', found);

  if (process.platform === 'darwin') throw new Error('On macOS, install ffmpeg with: brew install ffmpeg');
  const url = FFMPEG_URLS[process.platform];
  if (!url) throw new Error(`grab cannot install ffmpeg on this system (${process.platform}).`);

  beginInstall('ffmpeg', 'ffmpeg is about 100 MB. It lets grab merge video with sound and convert audio.');

  const work = path.join(tmpdir(), `grab-ffmpeg-${Date.now()}`);
  mkdirSync(work, { recursive: true });
  try {
    const archive = path.join(work, isWin ? 'ffmpeg.zip' : 'ffmpeg.tar.xz');
    ui.step('Downloading ffmpeg');
    await downloadFile(url, archive);
    ui.log(ui.step('Extracting ffmpeg'));
    unpackFfmpeg(archive, work);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  const after = findFfmpeg();
  if (!after) throw new Error('ffmpeg was copied but grab cannot start it.');
  ui.log(ui.color.green(`\n  ✓ Installed ffmpeg: ${after.path}`));
  ui.log(ui.color.dim('    Video with sound, audio conversion, and subtitle embedding now work.'));
  ui.log();
  return 0;
}

export async function setup(only = null) {
  if (only === 'yt-dlp' || only === 'ytdlp') return installYtdlp();
  if (only === 'ffmpeg') return installFfmpeg();
  await installYtdlp();
  await installFfmpeg();
  return 0;
}
