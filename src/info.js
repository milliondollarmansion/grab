import { capture, cleanError } from './ytdlp.js';
import * as ui from './ui.js';

function row(label, value) {
  ui.log(`  ${ui.color.dim(label.padEnd(10))}${value}`);
}

function videoHeightList(formats) {
  const heights = new Set();
  for (const f of formats || []) {
    if (f && f.height && f.vcodec !== 'none') heights.add(Number(f.height));
  }
  return [...heights].sort((a, b) => a - b);
}

export async function info(url) {
  const { code, stdout, stderr } = await capture(['-J', '--flat-playlist', '--no-warnings', url]);
  if (code !== 0) throw new Error(cleanError(stderr) || `yt-dlp could not read ${url}`);

  let data;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error('yt-dlp returned data that grab could not read.');
  }

  ui.log();
  if (data._type === 'playlist') {
    row('Playlist', data.title || '—');
    row('Channel', data.channel || data.uploader || '—');
    const entries = data.entries || [];
    row('Videos', String(data.playlist_count ?? entries.length));
    ui.log();
    const shown = entries.slice(0, 20);
    shown.forEach((e, i) => {
      const n = String(i + 1).padStart(3);
      const len = e.duration ? `  ${ui.color.dim(ui.formatDuration(e.duration))}` : '';
      ui.log(`  ${ui.color.dim(n)}  ${e.title || '—'}${len}`);
    });
    if (entries.length > shown.length) {
      ui.log(ui.color.dim(`       … and ${entries.length - shown.length} more`));
    }
  } else {
    row('Title', data.title || '—');
    row('Channel', data.channel || data.uploader || '—');
    row('Length', data.is_live ? 'live' : ui.formatDuration(data.duration));
    row('Views', ui.formatNumber(data.view_count));
    row('Uploaded', ui.formatDate(data.upload_date));
    const heights = videoHeightList(data.formats);
    const list = heights.length ? heights.map((h) => `${h}p`).join(', ') : '—';
    row('Formats', list.length > 70 ? list.slice(0, 67) + '…' : list);
  }
  ui.log();
}
