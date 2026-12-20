import { capture, cleanError } from './ytdlp.js';
import * as ui from './ui.js';

export async function search(query, limit) {
  const { code, stdout, stderr } = await capture([
    '--flat-playlist',
    '-J',
    '--no-warnings',
    `ytsearch${limit}:${query}`,
  ]);
  if (code !== 0) throw new Error(cleanError(stderr) || 'Search failed.');

  let data;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error('yt-dlp returned data that grab could not read.');
  }

  const entries = data.entries || [];
  if (!entries.length) {
    ui.log(ui.color.yellow(`  No results for "${query}".`));
    return [];
  }

  ui.log();
  ui.log(ui.color.bold(`  Results for "${query}"`));
  ui.log();

  const results = entries.map((e, index) => {
    const id = e.id || '';
    const url = e.url && String(e.url).includes('://')
      ? e.url
      : id
        ? `https://www.youtube.com/watch?v=${id}`
        : '';
    const n = String(index + 1).padStart(3);
    ui.log(`  ${ui.color.cyan(n)}  ${e.title || '—'}`);
    const meta = [e.channel || e.uploader || '—', ui.formatDuration(e.duration)];
    if (id) meta.push(id);
    ui.log(`       ${ui.color.dim(meta.join('  ·  '))}`);
    return { title: e.title || '', url, id };
  });

  ui.log();
  ui.log(ui.color.dim('  Save one with:  grab search "<words>" --get <number>'));
  ui.log();
  return results;
}
