import { buildDownloadArgs, findFfmpeg, runWithProgress } from './ytdlp.js';
import { addHistory } from './history.js';
import * as ui from './ui.js';

export const AUDIO_FORMATS = ['mp3', 'wav', 'flac', 'm4a', 'opus', 'aac', 'ogg'];
export const VIDEO_FORMATS = ['mp4', 'mkv', 'mov', 'webm', 'avi'];

export const VIDEO_QUALITIES = [
  { value: 'best', label: 'best available', note: 'highest quality, biggest file' },
  { value: '2160', label: '2160p', note: '4K' },
  { value: '1440', label: '1440p', note: '2K' },
  { value: '1080', label: '1080p', note: 'full HD' },
  { value: '720', label: '720p', note: 'HD, smaller file' },
  { value: '480', label: '480p', note: 'small file' },
  { value: '360', label: '360p', note: 'lowest, smallest file' },
];

export const AUDIO_QUALITIES = [
  { value: '0', label: 'best available', note: 'highest bitrate' },
  { value: '2', label: 'high', note: 'about 190 kbps' },
  { value: '5', label: 'medium', note: 'about 130 kbps' },
  { value: '9', label: 'small', note: 'about 80 kbps' },
];

export function audioQualityLabel(value) {
  const q = AUDIO_QUALITIES.find((x) => x.value === String(value ?? '0'));
  return q ? q.label : 'best available';
}

export async function download(opts, urls) {
  const ffmpeg = findFfmpeg();
  const container = opts.vformat || 'mp4';

  if (opts.audio) {
    if (!opts.aformat) {
      opts.aformat = ffmpeg ? 'mp3' : 'm4a';
    } else if (!ffmpeg && opts.aformat !== 'm4a') {
      ui.log(ui.color.yellow(`  ffmpeg is missing. Saving as m4a instead of ${opts.aformat}.`));
      opts.aformat = 'm4a';
    }
  } else if (!ffmpeg && container !== 'mp4') {
    ui.log(ui.color.yellow(`  ffmpeg is missing. Saving the original format instead of ${container}.`));
    opts.vformat = 'mp4';
  }

  opts.aquality = opts.aquality ?? '0';
  const args = buildDownloadArgs(opts, urls, {
    hasFfmpeg: Boolean(ffmpeg),
    ffmpegHome: ffmpeg ? ffmpeg.home : null,
  });

  const summary = opts.audio
    ? `audio (${opts.aformat}, ${audioQualityLabel(opts.aquality)})`
    : `video ${opts.vformat || 'mp4'} (${opts.quality === 'best' ? 'best available' : `${opts.quality}p`})`;

  ui.log();
  ui.log(ui.step(`grab: ${urls.length} link${urls.length > 1 ? 's' : ''}  →  ${summary}`));
  ui.log(ui.color.dim(`   Save folder: ${opts.out}`));
  ui.log();

  const started = Date.now();
  const { code, titles } = await runWithProgress(args);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  if (code === 0) {
    const what =
      titles.length === 0
        ? `${urls.length} item${urls.length > 1 ? 's' : ''}`
        : titles.length === 1
          ? titles[0]
          : `${titles.length} items`;
    ui.log();
    ui.log(ui.color.green(`  ✓ Installed: ${what}`));
    ui.log(ui.color.dim(`    ${seconds}s  ·  ${opts.out}`));
    ui.log();
    addHistory({
      time: new Date().toISOString(),
      kind: opts.audio ? 'audio' : 'video',
      quality: opts.audio ? opts.aformat : opts.quality,
      out: opts.out,
      urls,
    });
  } else {
    ui.fail(`\n  ✗ yt-dlp stopped with code ${code}. Some items may not be saved.`);
  }
  return code;
}
