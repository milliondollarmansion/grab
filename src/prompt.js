import { createInterface } from 'node:readline/promises';
import { AUDIO_FORMATS, VIDEO_FORMATS, AUDIO_QUALITIES, VIDEO_QUALITIES } from './download.js';
import * as ui from './ui.js';

const LOSSLESS = ['wav', 'flac'];
const color = ui.color;

const VIDEO_NOTES = {
  mp4: 'plays on most phones, TVs and computers',
  mkv: 'keeps the best quality',
  mov: 'for Apple QuickTime and iMovie',
  webm: 'small files for the web',
  avi: 'for old players',
};

const AUDIO_NOTES = {
  mp3: 'plays everywhere',
  wav: 'no compression, big files',
  flac: 'no quality loss, medium files',
  m4a: 'good quality, small files',
  opus: 'small files for the web',
  aac: 'good for Apple devices',
  ogg: 'open format, good quality',
};

function printOptions(menu, notes = null) {
  ui.log();
  menu.forEach((item, i) => {
    const label = typeof item === 'string' ? item : item.label;
    const note = typeof item === 'string' ? notes[item] : item.note;
    const width = typeof item === 'string' ? 6 : 14;
    ui.log(`   ${color.cyan(String(i + 1))}) ${label.padEnd(width)} ${color.dim(note)}`);
  });
  ui.log();
}

function askLine(rl, text) {
  return rl.question(`  ${color.cyan('?')} ${text}: `);
}

function pickIndex(menu, input) {
  const v = String(input || '').trim().toLowerCase();
  if (!v) return menu[0];
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= menu.length) return menu[n - 1];
  if (typeof menu[0] === 'string') return menu.includes(v) ? v : null;
  return menu.find((x) => x.label === v || x.value === v) || null;
}

async function askQuality(rl, wantAudio, format, opts) {
  if (wantAudio && LOSSLESS.includes(format)) {
    opts.aquality = '0';
    return;
  }
  const menu = wantAudio ? AUDIO_QUALITIES : VIDEO_QUALITIES;

  ui.log();
  ui.log(ui.step(wantAudio ? 'Audio quality' : 'Video quality'));
  printOptions(menu);

  const raw = await askLine(rl, `Choose quality [1-${menu.length}] ${color.dim('(1)')}`);
  let chosen = pickIndex(menu, raw);
  if (!chosen) {
    ui.log(color.yellow(`  Not a choice. grab will use ${menu[0].label}.`));
    chosen = menu[0];
  }
  if (wantAudio) opts.aquality = chosen.value;
  else opts.quality = chosen.value;
}

async function askFormatChoice(rl, opts) {
  ui.log();
  ui.log(ui.step('What do you want to save?'));
  ui.log(`   ${color.cyan('1')}) Video   ${color.dim(VIDEO_FORMATS.join(', '))}`);
  ui.log(`   ${color.cyan('2')}) Audio   ${color.dim(AUDIO_FORMATS.join(', '))}`);
  ui.log();

  const first = (await askLine(rl, `Choose video or audio [1-2] ${color.dim('(1)')}`)).trim().toLowerCase();

  if (AUDIO_FORMATS.includes(first) || VIDEO_FORMATS.includes(first)) {
    const wantAudio = AUDIO_FORMATS.includes(first);
    return { wantAudio, format: first };
  }

  const wantAudio = first === '2' || first === 'a' || first === 'audio';
  if (!wantAudio && first !== '' && first !== '1' && first !== 'v' && first !== 'video') {
    ui.log(color.yellow(`  Not a choice. grab will save video as ${VIDEO_FORMATS[0]}.`));
    opts.quality = 'best';
    return null;
  }

  const menu = wantAudio ? AUDIO_FORMATS : VIDEO_FORMATS;
  ui.log();
  ui.log(ui.step(wantAudio ? 'Audio format' : 'Video format'));
  printOptions(menu, wantAudio ? AUDIO_NOTES : VIDEO_NOTES);

  const second = await askLine(rl, `Choose format [1-${menu.length}] ${color.dim('(1)')}`);
  let format = pickIndex(menu, second);
  if (!format) {
    ui.log(color.yellow(`  Not a choice. grab will use ${menu[0]}.`));
    format = menu[0];
  }
  return { wantAudio, format };
}

export async function askFormat(opts) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return;
  if (opts.audio || opts.aformat || opts.vformat) return;

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const choice = await askFormatChoice(rl, opts);
    if (!choice) return;

    if (choice.wantAudio) {
      opts.audio = true;
      opts.aformat = choice.format;
    } else {
      opts.vformat = choice.format;
    }
    await askQuality(rl, choice.wantAudio, choice.format, opts);
  } finally {
    rl.close();
  }
}
