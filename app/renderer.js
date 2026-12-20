const $ = (id) => document.getElementById(id);

const state = {
  data: null,
  kind: 'video',
  vformat: 'mp4',
  aformat: 'mp3',
  quality: 'best',
  aquality: '0',
  customOut: null,
  running: false,
  lastOut: null,
};

const FORMAT_NOTES = {
  mp4: 'plays on most phones, TVs and computers',
  mkv: 'keeps the best quality',
  mov: 'for Apple QuickTime and iMovie',
  webm: 'small files for the web',
  avi: 'for old players',
  mp3: 'plays everywhere',
  wav: 'no compression, big files',
  flac: 'no quality loss, medium files',
  m4a: 'good quality, small files',
  opus: 'small files for the web',
  aac: 'good for Apple devices',
  ogg: 'open format, good quality',
};

function setMessage(el, text, kind = '') {
  el.textContent = text || '';
  el.className = kind ? `message ${kind}` : 'message';
}

function showView(name) {
  const views = ['home', 'install', 'settings'];
  for (const v of views) {
    const el = $(`view-${v}`);
    el.classList.toggle('hidden', v !== name);
    el.classList.remove('enter');
  }
  const shown = $(`view-${name}`);
  void shown.offsetWidth;
  shown.classList.add('enter');
  if (name === 'settings') renderSettings();
  if (name === 'install') renderInstall();
}

function setDisabled(id, off) {
  $(id).disabled = off;
  $(id).classList.toggle('disabled', off);
}

function warnHome(text) {
  setMessage($('home-message'), text, text ? 'warn' : '');
}

function renderStatus() {
  const d = state.data;
  const hasFfmpeg = Boolean(d.ffmpeg);
  const hasYtdlp = Boolean(d.ytdlp);
  const canInstall = hasFfmpeg && hasYtdlp;

  const status = $('status');
  status.innerHTML = '';
  for (const [ok, text] of [
    [hasYtdlp, hasYtdlp ? `✓ yt-dlp ${d.ytdlp}` : '✗ yt-dlp is missing'],
    [hasFfmpeg, hasFfmpeg ? `✓ ffmpeg (${d.ffmpeg.source})` : '✗ ffmpeg is missing'],
  ]) {
    const span = document.createElement('span');
    span.className = ok ? 'ok' : 'bad';
    span.textContent = text;
    status.append(span);
  }

  const s = d.settings;
  $('ffmpeg-note').textContent = hasFfmpeg ? 'already installed' : 'needed for audio formats and video with sound';
  $('ytdlp-note').textContent = hasYtdlp ? 'already installed' : 'needed to download';
  $('settings-note').textContent = `${s.dir}${s.askEachTime ? ' · always ask' : ''}`;
  $('install-note').textContent = canInstall
    ? 'from a link'
    : hasFfmpeg
      ? 'Install yt-dlp first'
      : 'Install ffmpeg first';

  setDisabled('go-install', !canInstall || state.running);
  setDisabled('go-ytdlp', hasYtdlp || state.running);
  setDisabled('go-setup', hasFfmpeg || state.running);

  warnHome(!hasFfmpeg ? 'ffmpeg is missing. Install ffmpeg first.' : !hasYtdlp ? 'yt-dlp is missing. Install yt-dlp first.' : '');
}

async function refresh() {
  state.data = await window.grab.state();
  renderStatus();
}

function makeChoice(item, activeValue, onPick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = item.value === activeValue ? 'choice active' : 'choice';
  button.disabled = state.running;
  if (item.note) {
    button.append(document.createTextNode(item.label));
    const small = document.createElement('small');
    small.textContent = item.note;
    button.append(small);
  } else {
    button.textContent = item.label;
  }
  button.addEventListener('click', () => onPick(item.value));
  return button;
}

function renderChoices(container, items, activeValue, onPick) {
  container.replaceChildren(...items.map((item) => makeChoice(item, activeValue, onPick)));
}

function formatItems(d, audio) {
  return (audio ? d.formats.audio : d.formats.video).map((name) => ({
    value: name,
    label: name,
    note: FORMAT_NOTES[name] || '',
  }));
}

function qualityItems(d, audio) {
  if (!audio) {
    return d.qualities.video.map((q) => ({
      value: q.value,
      label: q.label === 'best available' ? 'best' : q.label,
      note: q.note,
    }));
  }
  return d.qualities.audio;
}

function renderInstall() {
  const d = state.data;
  const audio = state.kind === 'audio';

  for (const button of $('kind-choices').querySelectorAll('.choice')) {
    button.classList.toggle('active', button.dataset.kind === state.kind);
    button.disabled = state.running;
  }

  $('format-title').textContent = audio ? 'Audio format' : 'Video format';
  renderChoices($('format-choices'), formatItems(d, audio), audio ? state.aformat : state.vformat, (value) => {
    if (audio) state.aformat = value;
    else state.vformat = value;
    renderInstall();
  });

  const lossless = audio && (state.aformat === 'wav' || state.aformat === 'flac');
  $('quality-block').classList.toggle('hidden', lossless);
  if (!lossless) {
    $('quality-title').textContent = audio ? 'Audio quality' : 'Video quality';
    renderChoices($('quality-choices'), qualityItems(d, audio), audio ? state.aquality : state.quality, (value) => {
      if (audio) state.aquality = value;
      else state.quality = value;
      renderInstall();
    });
  }

  renderFolderRow();
  $('start-install').disabled = state.running;
  $('start-install').textContent = state.running ? 'Working...' : 'Start download';
  $('links').disabled = state.running;
  $('install-back').disabled = state.running;
  $('install-result').classList.toggle('hidden', state.running || !state.lastOut);
}

function renderFolderRow() {
  const s = state.data.settings;
  const dir = state.customOut || s.dir;
  $('folder-path').textContent = dir;
  $('folder-path').title = dir;
  $('ask-note').classList.toggle('hidden', !s.askEachTime);
  $('change-folder').disabled = state.running;
  $('change-folder').textContent = state.customOut ? 'Reset' : 'Change...';
  $('change-folder').onclick = async () => {
    if (state.running) return;
    if (state.customOut) {
      state.customOut = null;
      renderInstall();
      return;
    }
    const picked = await window.grab.pickFolder(dir);
    if (!picked) return;
    state.customOut = picked;
    renderInstall();
  };
}

function showResult(ok, text, out = null) {
  $('install-result-text').textContent = text;
  $('install-result').classList.toggle('fail', !ok);
  $('install-result').classList.remove('hidden');
  state.lastOut = out;
  $('open-folder').classList.toggle('hidden', !out);
  if (out) $('open-folder').onclick = () => window.grab.openFolder(out);
}

function readLinks() {
  return $('links')
    .value.split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function pickOutDir() {
  const fallback = state.data.settings.dir;
  if (!state.data.settings.askEachTime) return state.customOut || fallback;
  return (await window.grab.pickFolder(state.customOut || fallback)) || state.customOut || fallback;
}

function buildPayload(urls, out) {
  const audio = state.kind === 'audio';
  return {
    urls,
    audio,
    aformat: audio ? state.aformat : null,
    aquality: state.aquality,
    vformat: audio ? null : state.vformat,
    quality: state.quality,
    out,
  };
}

async function startInstall() {
  if (state.running) return;
  if (!state.data.ffmpeg || !state.data.ytdlp) {
    showResult(false, 'Install yt-dlp and ffmpeg first.');
    return;
  }
  const urls = readLinks();
  if (!urls.length) {
    showResult(false, 'Paste a link first.');
    return;
  }

  const out = await pickOutDir();
  state.running = true;
  state.lastOut = null;
  $('install-result').classList.add('hidden');
  $('install-state').textContent = 'The command window shows the progress.';
  renderInstall();

  let result = null;
  let error = null;
  try {
    result = await window.grab.install(buildPayload(urls, out));
  } catch (err) {
    error = err;
  } finally {
    state.running = false;
    $('install-state').textContent = '';
    renderInstall();
    await refresh();
  }

  if (error) {
    showResult(false, `✗ ${error.message || error}`);
  } else if (result.code === 0) {
    showResult(true, `✓ Installed into ${result.out}`, result.out);
  } else {
    const text = result.error ? `✗ Download failed: ${result.error}` : `✗ Download failed (code ${result.code}).`;
    showResult(false, text);
  }
}

function renderSettings() {
  const s = state.data.settings;
  $('settings-dir').textContent = s.dir;
  $('settings-dir').title = s.dir;
  $('settings-dir-note').textContent = s.saveDir ? '' : '(default)';
  $('settings-ask').checked = s.askEachTime;
  setMessage($('settings-message'), '');
}

async function pickDefaultFolder() {
  const picked = await window.grab.pickFolder(state.data.settings.dir);
  if (!picked) return;
  state.data.settings = await window.grab.saveSettings({ saveDir: picked });
  state.customOut = null;
  renderSettings();
  renderStatus();
  setMessage($('settings-message'), `✓ Default save folder: ${picked}`);
}

async function toggleAsk() {
  const on = $('settings-ask').checked;
  state.data.settings = await window.grab.saveSettings({ askEachTime: on });
  renderStatus();
  setMessage($('settings-message'), `✓ Ask every time is now ${on ? 'on' : 'off'}.`);
}

function setupMessage(target, result) {
  if (target === 'ffmpeg') {
    return result.ok && state.data.ffmpeg
      ? `✓ Installed ffmpeg: ${state.data.ffmpeg.path}`
      : `✗ ${result.error || 'ffmpeg is still missing.'}`;
  }
  return result.ok && state.data.ytdlp
    ? `✓ Installed yt-dlp ${state.data.ytdlp}`
    : `✗ ${result.error || 'yt-dlp is still missing.'}`;
}

async function runSetup(target) {
  if (state.running || !state.data) return;
  if (target === 'ffmpeg' && state.data.ffmpeg) return;
  if (target === 'yt-dlp' && state.data.ytdlp) return;

  state.running = true;
  renderStatus();
  setMessage($('home-message'), 'The command window shows the progress.');

  let msg = '';
  try {
    const result = await window.grab.setupTool(target);
    await refresh();
    msg = setupMessage(target, result);
  } catch (err) {
    msg = `✗ ${err.message || err}`;
  } finally {
    state.running = false;
    renderStatus();
    setMessage($('home-message'), msg, msg.startsWith('✗') ? 'err' : '');
  }
}

function bind() {
  $('go-install').addEventListener('click', () => {
    if (state.data && state.data.ffmpeg) showView('install');
  });
  $('go-settings').addEventListener('click', () => showView('settings'));
  $('go-setup').addEventListener('click', () => runSetup('ffmpeg'));
  $('go-ytdlp').addEventListener('click', () => runSetup('yt-dlp'));
  $('do-quit').addEventListener('click', () => window.close());
  $('install-back').addEventListener('click', () => {
    if (!state.running) showView('home');
  });
  $('settings-back').addEventListener('click', () => showView('home'));
  $('start-install').addEventListener('click', startInstall);
  $('settings-pick').addEventListener('click', pickDefaultFolder);
  $('settings-ask').addEventListener('change', toggleAsk);
  for (const button of $('kind-choices').querySelectorAll('.choice')) {
    button.addEventListener('click', () => {
      if (state.running) return;
      state.kind = button.dataset.kind;
      renderInstall();
    });
  }
}

async function init() {
  if (window.grab.platform === 'win32') document.body.classList.add('win');
  bind();
  await refresh();
  showView('home');
}

init();
