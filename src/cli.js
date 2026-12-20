import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ytdlpVersion, findFfmpeg, findYtdlp } from './ytdlp.js';
import { download, AUDIO_FORMATS, VIDEO_FORMATS } from './download.js';
import { askFormat } from './prompt.js';
import { menu } from './menu.js';
import { getSaveDir } from './settings.js';
import { info } from './info.js';
import { search } from './search.js';
import { lyrics } from './lyrics.js';
import { getHistory, clearHistory, HISTORY_FILE } from './history.js';
import { setup } from './setup.js';
import * as ui from './ui.js';

const VERSION = '1.0.0';
const QUALITIES = ['best', '2160', '1440', '1080', '720', '480', '360'];
const COMMANDS = new Set(['info', 'search', 'lyrics', 'history', 'check', 'setup', 'help', 'menu']);

const color = ui.color;

function printHelp() {
  const b = color.bold;
  const d = color.dim;
  ui.log(`
  ${b('grab')} ${d('v' + VERSION)}  —  one tool for videos, music and lyrics

  ${b('USAGE')}
    grab                             Open the menu (in a terminal)
    grab <url...> [options]          Download video (or audio with -a)
    grab info <url...>               Show title, length, views and formats
    grab search "<words>"            Search YouTube and list the results
    grab search "<words>" --get <n>  Download result number n
    grab lyrics "<Artist - Song>"    Show the lyrics of a song
    grab history [-n <count>]        Show your recent downloads
    grab history --clear             Delete the history list
    grab setup [yt-dlp|ffmpeg]       Install yt-dlp and ffmpeg (or only one of them)
    grab check                       Show which tools grab can use

  When you run grab in a terminal, it asks: video or audio, which format, then quality.

  ${b('DOWNLOAD OPTIONS')}
    -a, --audio              Save audio only (skip the question)
    --aformat <name>         Audio format: mp3, wav, flac, m4a, opus, aac, ogg
    --aquality <n>           Audio quality: 0 best, 2 high, 5 medium, 9 small (default: 0)
    --vformat <name>         Video format: mp4, mkv, mov, webm, avi (default: mp4)
    -q, --quality <n>        Max video height: best, 2160, 1440, 1080, 720, 480, 360
                             (default: 1080)
    -o, --out <dir>          Save folder (default: Settings folder, else your Downloads folder)
    --name <template>        File name template for yt-dlp
    --single                 Download only the video, not the whole playlist
    --subs                   Also save English subtitles
    -f, --file <file>        Read links from a text file (one link per line)
    --                       Pass everything after this to yt-dlp

  ${b('SEARCH OPTIONS')}
    -n, --limit <count>      Number of results (default: 8)
    --get <number>           Download that result
    (you can also add -a, -q, -o, --subs)

  ${b('EXAMPLES')}
    grab "https://youtu.be/VIDEO_ID"
    grab -a "https://youtu.be/VIDEO_ID" -o ./music
    grab --vformat mkv "https://youtu.be/VIDEO_ID"
    grab -a --aformat flac "https://youtu.be/VIDEO_ID"
    grab -q 720 --subs "https://youtu.be/VIDEO_ID"
    grab -f links.txt -a
    grab search "lofi hip hop" -n 5
    grab search "lofi hip hop" --get 2 -a
    grab lyrics "Daft Punk - Harder Better Faster Stronger"

  ${b('NOTES')}
    Audio conversion (mp3, and so on) and video with sound need ffmpeg.
    Run ${color.cyan('grab setup')} once to install ffmpeg into ~/.grab/bin.
    Without ffmpeg, grab saves the best ready-made file (m4a for audio).
    History is kept at ${HISTORY_FILE}
`);
}

function ensureYtdlp() {
  if (!ytdlpVersion()) {
    throw new Error(
      'yt-dlp is not installed.\n' +
        'Run: grab setup yt-dlp   (grab installs it for you)\n' +
        'Or install it with: winget install yt-dlp.yt-dlp (Windows), pip install -U yt-dlp, or brew install yt-dlp (macOS).'
    );
  }
}

function defaultDownloadOptions() {
  return {
    urls: [],
    files: [],
    audio: false,
    quality: '1080',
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

function parseDownloadArgs(argv) {
  const opts = defaultDownloadOptions();

  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];

    if (arg === '--') {
      opts.passthrough.push(...argv.slice(i + 1));
      break;
    }

    let inlineValue = null;
    if (arg.startsWith('--') && arg.includes('=')) {
      const at = arg.indexOf('=');
      inlineValue = arg.slice(at + 1);
      arg = arg.slice(0, at);
    }

    const value = () => {
      if (inlineValue !== null) return inlineValue;
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${arg}`);
      return v;
    };

    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '-v':
      case '--version':
        opts.version = true;
        break;
      case '-a':
      case '--audio':
        opts.audio = true;
        break;
      case '-q':
      case '--quality':
        opts.quality = value().toLowerCase();
        break;
      case '--aformat':
        opts.aformat = value().toLowerCase();
        break;
      case '--aquality':
        opts.aquality = value();
        break;
      case '--vformat':
        opts.vformat = value().toLowerCase();
        break;
      case '-o':
      case '--out':
        opts.out = value();
        break;
      case '--name':
        opts.name = value();
        break;
      case '--single':
        opts.single = true;
        break;
      case '--subs':
        opts.subs = true;
        break;
      case '-f':
      case '--file':
        opts.files.push(value());
        break;
      default:
        if (arg.startsWith('-') && arg !== '-') throw new Error(`Unknown option: ${arg}`);
        opts.urls.push(arg);
    }
  }

  return opts;
}

function readUrlFiles(files) {
  const urls = [];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      throw new Error(`Cannot open link file: ${file}`);
    }
    for (const line of text.split(/\r?\n/)) {
      const clean = line.trim();
      if (clean && !clean.startsWith('#')) urls.push(clean);
    }
  }
  return urls;
}

function validateDownloadOptions(opts) {
  if (!QUALITIES.includes(opts.quality)) {
    throw new Error(`Unknown quality "${opts.quality}". Use one of: ${QUALITIES.join(', ')}`);
  }
  if (!/^([0-9]|10)$/.test(String(opts.aquality ?? '0'))) {
    throw new Error(`Unknown audio quality "${opts.aquality}". Use a number from 0 (best) to 10 (worst).`);
  }
  if (opts.aformat && !AUDIO_FORMATS.includes(opts.aformat)) {
    throw new Error(`Unknown audio format "${opts.aformat}". Use one of: ${AUDIO_FORMATS.join(', ')}`);
  }
  if (opts.vformat && !VIDEO_FORMATS.includes(opts.vformat)) {
    throw new Error(`Unknown video format "${opts.vformat}". Use one of: ${VIDEO_FORMATS.join(', ')}`);
  }
  opts.out = path.resolve(opts.out || getSaveDir());
  return opts;
}

async function downloadFlow(argv) {
  const opts = parseDownloadArgs(argv);
  if (opts.help) {
    printHelp();
    return 0;
  }
  if (opts.version) {
    ui.log(`grab ${VERSION}`);
    return 0;
  }

  opts.urls.push(...readUrlFiles(opts.files));
  if (!opts.urls.length) {
    ui.fail('  No link given. Run "grab --help" to see how to use grab.');
    return 1;
  }
  ensureYtdlp();
  await askFormat(opts);
  validateDownloadOptions(opts);
  return download(opts, opts.urls);
}

function parseSearchArgs(argv) {
  const opts = defaultDownloadOptions();
  const queryParts = [];
  let limit = 8;
  let get = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${arg}`);
      return v;
    };
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '-n':
      case '--limit':
        limit = Number(next());
        break;
      case '--get':
        get = Number(next());
        break;
      case '-a':
      case '--audio':
        opts.audio = true;
        break;
      case '-q':
      case '--quality':
        opts.quality = next().toLowerCase();
        break;
      case '-o':
      case '--out':
        opts.out = next();
        break;
      case '--vformat':
        opts.vformat = next().toLowerCase();
        break;
      case '--subs':
        opts.subs = true;
        break;
      default:
        if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}`);
        queryParts.push(arg);
    }
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > 25) {
    throw new Error('Use --limit with a whole number from 1 to 25.');
  }
  if (get !== null && (!Number.isInteger(get) || get < 1)) {
    throw new Error('Use --get with a result number, for example: --get 2');
  }
  return { opts, query: queryParts.join(' ').trim(), limit, get };
}

async function searchFlow(argv) {
  const { opts, query, limit, get } = parseSearchArgs(argv);
  if (opts.help) {
    printHelp();
    return 0;
  }
  if (!query) throw new Error('Give words to search for: grab search "lofi hip hop"');
  ensureYtdlp();

  const results = await search(query, limit);
  if (get === null) return 0;

  const pick = results[get - 1];
  if (!pick || !pick.url) {
    throw new Error(`There is no result number ${get}. The list has ${results.length} results.`);
  }
  ui.log(ui.color.bold(`  Saving: ${pick.title}`));
  await askFormat(opts);
  validateDownloadOptions(opts);
  return download(opts, [pick.url]);
}

async function infoFlow(argv) {
  if (argv.includes('-h') || argv.includes('--help')) {
    printHelp();
    return 0;
  }
  const urls = argv.filter((a) => !a.startsWith('-'));
  if (!urls.length) throw new Error('Give one or more links: grab info <url>');
  ensureYtdlp();
  let code = 0;
  for (const url of urls) {
    try {
      await info(url);
    } catch (err) {
      ui.fail(`  ✗ ${err.message}`);
      code = 1;
    }
  }
  return code;
}

async function lyricsFlow(argv) {
  if (argv.includes('-h') || argv.includes('--help')) {
    printHelp();
    return 0;
  }
  const query = argv.join(' ').trim();
  if (!query) throw new Error('Use this form: grab lyrics "Artist - Song title"');
  await lyrics(query);
  return 0;
}

function historyFlow(argv) {
  if (argv.includes('-h') || argv.includes('--help')) {
    printHelp();
    return 0;
  }
  if (argv.includes('--clear')) {
    clearHistory();
    ui.log(ui.color.green('  ✓ History cleared.'));
    return 0;
  }

  let count = 20;
  const at = argv.findIndex((a) => a === '-n' || a === '--count');
  if (at !== -1) {
    count = Number(argv[at + 1]);
    if (!Number.isInteger(count) || count < 1) throw new Error('Use -n with a positive number.');
  }

  const list = getHistory();
  if (!list.length) {
    ui.log(ui.color.dim('  No downloads in history yet.'));
    return 0;
  }

  const shown = list.slice(-count).reverse();
  ui.log();
  ui.log(ui.color.bold(`  Last ${shown.length} download${shown.length > 1 ? 's' : ''}`));
  ui.log();
  for (const e of shown) {
    const when = new Date(e.time).toLocaleString();
    const tag =
      e.kind === 'audio'
        ? `audio ${e.quality}`
        : `video ${e.quality === 'best' ? 'best' : e.quality ? e.quality + 'p' : ''}`.trim();
    ui.log(`  ${ui.color.dim(when)}  ${ui.color.cyan(tag.padEnd(12))}  ${e.out}`);
    for (const u of e.urls || []) ui.log(`      ${ui.color.dim(u)}`);
  }
  ui.log();
  return 0;
}

function checkFlow() {
  const ytdlp = ytdlpVersion();
  const ytdlpInfo = findYtdlp();
  const ffmpeg = findFfmpeg();
  const mark = (ok) => (ok ? ui.color.green('✓') : ui.color.red('✗'));

  ui.log();
  ui.log(
    `  ${mark(Boolean(ytdlp))}  yt-dlp   ${
      ytdlp
        ? ui.color.dim(`${ytdlp} (${ytdlpInfo ? ytdlpInfo.source : 'PATH'})`)
        : 'not found — run "grab setup yt-dlp" to install it'
    }`
  );
  ui.log(
    `  ${mark(Boolean(ffmpeg))}  ffmpeg   ${
      ffmpeg
        ? ui.color.dim(`${ffmpeg.path} (${ffmpeg.source})`)
        : ui.color.dim('not found — run "grab setup" to install it')
    }`
  );
  ui.log(`  ${ui.color.green('✓')}  node     ${ui.color.dim(process.version)}`);
  ui.log(`  ${ui.color.green('✓')}  history  ${ui.color.dim(HISTORY_FILE)}`);
  ui.log();
  return ytdlp ? 0 : 1;
}

export async function main(argv) {
  const [command, ...rest] = argv;
  try {
    if (!command) {
      if (process.stdin.isTTY && process.stdout.isTTY) return await menu();
      printHelp();
      return 0;
    }
    if (command === '--version' || command === '-v' || command === 'version') {
      ui.log(`grab ${VERSION}`);
      return 0;
    }
    if (command === 'help' || command === '--help' || command === '-h') {
      printHelp();
      return 0;
    }

    if (COMMANDS.has(command)) {
      switch (command) {
        case 'info':
          return await infoFlow(rest);
        case 'search':
          return await searchFlow(rest);
        case 'lyrics':
          return await lyricsFlow(rest);
        case 'history':
          return historyFlow(rest);
        case 'check':
          return checkFlow();
        case 'setup':
          return await setup(rest[0] ? rest[0].toLowerCase() : null);
        case 'menu':
          return await menu();
      }
    }
    return await downloadFlow(argv);
  } catch (err) {
    if (err && err.name === 'AbortError') return 130;
    ui.fail(`\n  ✗ ${err?.message || err}`);
    if (process.env.GRAB_ERROR_FILE) {
      try {
        writeFileSync(process.env.GRAB_ERROR_FILE, String(err?.message || err));
      } catch {

      }
    }
    return 1;
  }
}
