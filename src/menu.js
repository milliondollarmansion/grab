import { createInterface } from 'node:readline/promises';
import path from 'node:path';
import { ytdlpVersion, findFfmpeg } from './ytdlp.js';
import { download } from './download.js';
import { askFormat } from './prompt.js';
import { setup } from './setup.js';
import { getSettings, saveSettings, getSaveDir, pickFolder } from './settings.js';
import * as ui from './ui.js';

const color = ui.color;

function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return rl.question(question).finally(() => rl.close());
}

function baseOptions() {
  return {
    urls: [],
    files: [],
    audio: false,
    quality: 'best',
    aquality: '0',
    aformat: null,
    vformat: null,
    out: null,
    name: null,
    single: false,
    subs: false,
    passthrough: [],
    help: false,
    version: false,
  };
}

function needYtdlp() {
  if (!ytdlpVersion()) {
    throw new Error(
      'yt-dlp is not installed. Run "grab setup yt-dlp" to install it. Or use: winget install yt-dlp.yt-dlp (Windows), pip install -U yt-dlp, or brew install yt-dlp (macOS).'
    );
  }
}

function printMenu() {
  const ffmpeg = findFfmpeg();
  const n = (x) => color.cyan(String(x));
  ui.log(color.bold('  grab') + color.dim('  —  videos and music'));
  if (!ffmpeg) {
    ui.log(color.yellow('  ! ffmpeg is missing. Audio formats and video with sound need it. Choose 2 to install it.'));
  }
  ui.log();
  ui.log(`   ${n(1)}  Install a video or audio   ${color.dim('(from a link)')}`);
  ui.log(`   ${n(2)}  Install ffmpeg            ${ffmpeg ? color.dim('(already installed)') : color.yellow('(needed)')}`);
  ui.log(`   ${n(3)}  Settings                  ${color.dim('(save folder)')}`);
  ui.log(`   ${n(0)}  Exit`);
  ui.log();
}

async function installFlow() {
  ui.log(color.bold('  Paste a link from YouTube, SoundCloud, Twitter/X, Facebook,'));
  ui.log(color.bold('  Instagram, TikTok, Vimeo, Twitch, Reddit, and more.'));
  ui.log();
  const raw = (await ask(`  ${color.cyan('?')} Paste a link (or links, separated by spaces): `)).trim();
  if (!raw) {
    ui.log(color.yellow('  No link given.'));
    return;
  }
  const urls = raw.split(/\s+/);
  const s = getSettings();
  let folder = getSaveDir(s);
  if (s.askEachTime) {
    const picked = pickFolder(folder);
    if (picked) folder = picked;
    else ui.log(color.yellow(`  No folder picked. Using: ${folder}`));
  }
  const opts = baseOptions();
  opts.urls = urls;
  opts.out = path.resolve(folder);
  ui.log(color.dim(`   Save folder: ${opts.out}`));

  ui.log();
  await askFormat(opts);
  ui.log();
  await download(opts, urls);
}

async function settingsFlow() {
  for (;;) {
    const s = getSettings();
    const dir = getSaveDir(s);
    ui.log(color.bold('  Settings'));
    ui.log(`   Save folder:     ${color.cyan(dir)}${s.saveDir ? '' : color.dim('  (default)')}`);
    ui.log(
      `   Ask every time:  ${
        s.askEachTime ? color.green('on') : color.dim('off')
      }${color.dim('  (opens the folder picker on each download)')}`
    );
    ui.log();
    ui.log(`   ${color.cyan('1')}) Change default save folder   ${color.dim('(opens the folder picker)')}`);
    ui.log(
      `   ${color.cyan('2')}) ${
        s.askEachTime ? 'Stop asking every time (use the default folder)' : 'Always ask for a folder'
      }`
    );
    ui.log(`   ${color.cyan('0')}) Back`);
    ui.log();

    const pick = (await ask(`  ${color.cyan('?')} Choose [0-2] ${color.dim('(0)')}: `)).trim();
    ui.log();

    if (pick === '' || pick === '0') return;

    if (pick === '2') {
      const next = !s.askEachTime;
      saveSettings({ ...s, askEachTime: next });
      ui.log(color.green(`  ✓ Ask every time is now ${next ? 'on' : 'off'}.`));
      ui.log();
      continue;
    }

    if (pick === '1') {
      ui.log(color.dim('  Opening the folder picker ...'));
      let folder = pickFolder(dir);
      if (!folder) {
        ui.log(color.dim('  No folder picked. Type a folder path instead.'));
        const typed = (await ask(`  ${color.cyan('?')} Folder path ${color.dim('(Enter to cancel)')}: `))
          .trim()
          .replace(/^"|"$/g, '');
        if (!typed) {
          ui.log(color.yellow('  Nothing changed.'));
          ui.log();
          continue;
        }
        folder = path.resolve(typed);
      }
      folder = path.resolve(folder);
      saveSettings({ ...s, saveDir: folder });
      ui.log(color.green(`  ✓ Default save folder: ${folder}`));
      ui.log();
      continue;
    }

    ui.log(color.yellow('  Not a choice. Type 1, 2 or 0.'));
    ui.log();
  }
}

export async function menu() {
  for (;;) {
    ui.log();
    printMenu();
    const choice = (await ask(`  ${color.cyan('?')} Choose a number [0-3] ${color.dim('(0)')}: `)).trim().toLowerCase();
    ui.log();

    if (choice === '' || choice === '0' || choice === 'q' || choice === 'exit') {
      ui.log(color.dim('  Bye.'));
      return 0;
    }

    try {
      switch (choice) {
        case '1':
          needYtdlp();
          await installFlow();
          break;
        case '2':
          await setup('ffmpeg');
          break;
        case '3':
          await settingsFlow();
          break;
        default:
          ui.log(color.yellow('  Not a choice. Type 1, 2, 3 or 0.'));
      }
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      ui.fail(`  ✗ ${err.message}`);
    }

    ui.log();
    await ask(color.dim('  Press Enter to go back to the menu ... '));
    ui.log();
  }
}
