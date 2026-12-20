import * as ui from './ui.js';

export async function lyrics(query) {
  const sep = query.indexOf(' - ');
  if (sep === -1) {
    throw new Error('Use this form: grab lyrics "Artist - Song title"');
  }
  const artist = query.slice(0, sep).trim();
  const title = query.slice(sep + 3).trim();
  if (!artist || !title) {
    throw new Error('Use this form: grab lyrics "Artist - Song title"');
  }

  const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error('Could not reach the lyrics service. Check your internet connection.');
  }

  if (res.status === 404) throw new Error(`No lyrics found for "${title}" by ${artist}.`);
  if (!res.ok) throw new Error(`The lyrics service answered with status ${res.status}.`);

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('The lyrics service sent a reply that grab could not read.');
  }
  if (!data.lyrics) throw new Error(`No lyrics found for "${title}" by ${artist}.`);

  const body = String(data.lyrics)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  ui.log();
  ui.log(ui.color.bold(`  ${title}`) + ui.color.dim(`  —  ${artist}`));
  ui.log();
  ui.log(body);
  ui.log();
}
