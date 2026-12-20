import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import * as ui from './ui.js';

const PROGRESS_TAG = '@@GRAB@@';
const isWin = process.platform === 'win32';
const FFMPEG_EXE = isWin ? 'ffmpeg.exe' : 'ffmpeg';

export const YTDLP_EXE = isWin ? 'yt-dlp.exe' : 'yt-dlp';
export const BIN_DIR = path.join(homedir(), '.grab', 'bin');

export const FFMPEG_URLS = {
  win32: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
  linux: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz',
};

export const YTDLP_URLS = {
  win32: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe',
  darwin: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos',
  linux: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux',
};

export function findYtdlp() {
  const local = path.join(BIN_DIR, YTDLP_EXE);
  if (existsSync(local)) return { path: local, source: 'grab' };

  const r = spawnSync('yt-dlp', ['--version'], { encoding: 'utf8' });
  if (!r.error && r.status === 0) return { path: 'yt-dlp', source: 'PATH' };
  return null;
}

function ytdlpCommand() {
  const found = findYtdlp();
  return found ? found.path : 'yt-dlp';
}

export function ytdlpVersion() {
  const found = findYtdlp();
  if (!found) return null;
  const r = spawnSync(found.path, ['--version'], { encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  return String(r.stdout || '').trim() || null;
}

export function findFfmpeg() {
  const local = path.join(BIN_DIR, FFMPEG_EXE);
  if (existsSync(local)) return { path: local, source: 'grab', home: BIN_DIR };

  const r = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  if (!r.error && r.status === 0) return { path: 'ffmpeg', source: 'PATH', home: null };
  return null;
}

function truncate(text, max) {
  const s = String(text || '');
  return s.length > max ? s.slice(0, Math.max(1, max - 1)) + '…' : s;
}

export function runWithProgress(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ytdlpCommand(), args, { stdio: ['inherit', 'pipe', 'pipe'] });
    const errorLines = [];
    const tty = Boolean(process.stdout.isTTY);
    const cols = Number(process.stdout.columns) || 80;
    const titles = [];
    let currentTitle = '';
    let lineOpen = false;
    let lastMilestone = -1;

    const closeLine = () => {
      if (!lineOpen) return;
      process.stdout.write('\n');
      lineOpen = false;
    };

    const say = (text) => {
      closeLine();
      ui.log(text);
    };

    const showProgress = (pct, speed, eta, title) => {
      const parts = [ui.color.green(`${String(Math.round(pct)).padStart(3)}%`)];
      if (speed && !/unknown/i.test(speed)) parts.push(speed);
      if (eta && !/unknown|^na$/i.test(eta)) parts.push(`ETA ${eta}`);
      const extra = parts.join('  ');
      const plain = extra.replace(/\x1b\[[0-9;]*m/g, '').length;
      const line = `  ${truncate(title, Math.max(12, cols - plain - 6))}  ${extra}`;

      if (!tty) {
        const milestone = Math.floor(pct / 25);
        if (milestone === lastMilestone) return;
        lastMilestone = milestone;
        ui.log(line);
        return;
      }
      process.stdout.write(`\r\x1b[2K${line}`);
      lineOpen = true;
    };

    const statusLine = (t) => {
      if (t.startsWith('[ExtractAudio]')) return 'Converting audio';
      if (t.startsWith('[Merger]')) return 'Merging video and audio';
      if (/^\[(VideoRemuxer|VideoConvertor|FixupM3u8|FixupM4a)\]/.test(t)) return 'Converting video container';
      return null;
    };

    const rl = createInterface({ input: child.stdout });
    rl.on('line', (raw) => {
      const line = raw.replace(/\r/g, '');
      if (line.startsWith(PROGRESS_TAG)) {
        const [pctText = '0', speed = '', eta = '', ...rest] = line.slice(PROGRESS_TAG.length).split('\t');
        const title = rest.join('\t').trim();
        if (title && title !== currentTitle) {
          currentTitle = title;
          if (!titles.includes(title)) titles.push(title);
          say(ui.step(`Installing: ${title}`));
          lastMilestone = -1;
        }
        const pct = Math.max(0, Math.min(100, parseFloat(pctText) || 0));
        showProgress(pct, speed.trim(), eta.trim(), title || currentTitle || 'download');
        return;
      }

      const t = line.trim();
      if (!t || t.startsWith('[download]') || /^(Deleting original file|Not remuxing media file)/.test(t)) return;
      if (/^\[(youtube|generic|info|clean)\b/i.test(t)) return;

      const status = statusLine(t);
      say(status ? ui.step(status) : ui.color.dim(`  ${t}`));
    });

    child.stderr.on('data', (chunk) => {
      const text = String(chunk);
      process.stderr.write(text);
      for (const raw of text.split(/\r?\n/)) {
        const t = raw.trim();
        if (t.startsWith('ERROR:')) errorLines.push(t.replace(/^ERROR:\s*/, ''));
      }
    });

    child.on('error', reject);
    child.on('close', (code) => {
      closeLine();
      if ((code ?? 1) !== 0 && process.env.GRAB_ERROR_FILE && errorLines.length) {
        try {
          writeFileSync(process.env.GRAB_ERROR_FILE, errorLines[errorLines.length - 1]);
        } catch {}
      }
      resolve({ code: code ?? 1, titles });
    });
  });
}

export function capture(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ytdlpCommand(), args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

function videoFormatArgs(container, quality, ffmpeg) {
  const height = quality === 'best' ? '' : `[height<=${quality}]`;
  const b = `b${height}`;
  const avc = `vcodec^=avc1`;

  if (!ffmpeg) return ['-f', `${b}[ext=${container}]/${b}/b`];

  let format;
  if (container === 'mov') {
    format = `bv*${height}[${avc}]+ba[ext=m4a]/bv*${height}[${avc}]+ba/${b}[${avc}]/bv*${height}+ba/${b}/b`;
  } else if (container === 'avi') {
    format = `bv*${height}[ext=mp4]+ba[ext=m4a]/b${height}[ext=mp4]/bv*${height}+ba/${b}/b`;
  } else if (container === 'webm') {
    format = `bv*${height}[ext=webm]+ba[ext=webm]/bv*${height}+ba/${b}/b`;
  } else {
    format = `bv*${height}[${avc}]+ba[ext=m4a]/bv*${height}+ba/${b}/b`;
  }
  return ['-f', format, '--merge-output-format', container, '--remux-video', container];
}

export function buildDownloadArgs(opts, urls, { hasFfmpeg, ffmpegHome = null }) {
  const args = [
    '-N',
    '4',
    '--newline',
    '--progress-template',
    `download:${PROGRESS_TAG}%(progress._percent_str)s\t%(progress._speed_str)s\t%(progress._eta_str)s\t%(info.title)s`,
  ];
  if (ffmpegHome) args.push('--ffmpeg-location', ffmpegHome);

  const watchFromPlaylist = urls.some((u) => /[?&]v=/.test(u) && /[?&]list=/.test(u));
  if (opts.single || watchFromPlaylist) args.push('--no-playlist');

  if (opts.subs) {
    args.push('--write-subs', '--sub-langs', 'en.*,en');
    if (hasFfmpeg) args.push('--embed-subs');
  }

  if (opts.audio) {
    if (hasFfmpeg) {
      const format = opts.aformat === 'ogg' ? 'vorbis' : opts.aformat;
      args.push('-x', '--audio-format', format, '--audio-quality', opts.aquality ?? '0');
    } else {
      args.push('-f', 'bestaudio[ext=m4a]/bestaudio');
    }
  } else {
    args.push(...videoFormatArgs(opts.vformat || 'mp4', opts.quality, hasFfmpeg));
  }

  args.push('-P', opts.out, '-o', opts.name ?? '%(title)s [%(id)s].%(ext)s');
  args.push(...opts.passthrough, ...urls);
  return args;
}

export function cleanError(stderr) {
  const lines = String(stderr || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('ERROR:'));
  return lines.length ? lines[lines.length - 1].replace(/^ERROR:\s*/, '') : '';
}
