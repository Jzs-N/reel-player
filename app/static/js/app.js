import {
  activeCues, formatTc, formatTime, parseSubtitles, parseTc, srtToVtt,
} from './subtitles.js';
import { SoundScope } from './visualizer.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const el = {
  body: document.body,
  library: $('#view-library'),
  player: $('#view-player'),
  shelf: $('.shelf'),
  locations: $('#locations'),
  drives: $('#drives'),
  crumbs: $('#crumbs'),
  search: $('#search'),
  btnUp: $('#btn-up'),
  shelfName: $('#shelf-name'),
  shelfCount: $('#shelf-count'),
  fileGrid: $('#file-grid'),
  empty: $('#library-empty'),
  libraryStatus: $('#library-status'),
  libraryStatusText: $('#library-status-text'),
  recentBlock: $('#recent-block'),
  recentList: $('#recent-list'),
  stageKicker: $('#stage-kicker'),
  stageTitle: $('#stage-title'),
  badgeContainer: $('#badge-container'),
  badgeMode: $('#badge-mode'),
  screen: $('#screen'),
  video: $('#video'),
  screenIdle: $('#screen-idle'),
  audioDeck: $('#audio-deck'),
  deckTitle: $('#deck-title'),
  deckArtist: $('#deck-artist'),
  deckMeta: $('#deck-meta'),
  vinyl: $('#vinyl'),
  vinylLabel: $('#vinyl-label'),
  deckWaveImg: $('#deck-wave-img'),
  deckPlayhead: $('#deck-playhead'),
  hudMode: $('#hud-mode'),
  hudRes: $('#hud-res'),
  centerPlay: $('#center-play'),
  subtitleLayer: $('#subtitle-layer'),
  prepareOverlay: $('#prepare-overlay'),
  preparePct: $('#prepare-pct'),
  prepareFile: $('#prepare-file'),
  prepareFill: $('#prepare-fill'),
  prepareMode: $('#prepare-mode'),
  prepareMsg: $('#prepare-msg'),
  prepareCancel: $('#prepare-cancel'),
  screenError: $('#screen-error'),
  errorTitle: $('#error-title'),
  errorDetail: $('#error-detail'),
  errorRetry: $('#error-retry'),
  filmstrip: $('#filmstrip'),
  filmstripImg: $('#filmstrip-img'),
  filmstripEmpty: $('#filmstrip-empty'),
  scrub: $('#scrub'),
  scrubBuffer: $('#scrub-buffer'),
  scrubPlayed: $('#scrub-played'),
  scrubHandle: $('#scrub-handle'),
  scrubHover: $('#scrub-hover'),
  scrubHoverImg: $('#scrub-hover-img'),
  scrubHoverTime: $('#scrub-hover-time'),
  abRange: $('#ab-range'),
  abMarkerA: $('#ab-marker-a'),
  abMarkerB: $('#ab-marker-b'),
  tcNow: $('#tc-now'),
  tcDur: $('#tc-dur'),
  tcFrame: $('#tc-frame'),
  playKey: $('#play-key'),
  muteBtn: $('#mute-btn'),
  volume: $('#volume'),
  speedBtn: $('#speed-btn'),
  abBtn: $('#ab-btn'),
  ccBtn: $('#cc-btn'),
  vuL: $('#vu-l'),
  vuR: $('#vu-r'),
  logbook: $('#logbook'),
  logbookTitle: $('#logbook-title'),
  logbookFile: $('#logbook-file'),
  markCount: $('#mark-count'),
  marksList: $('#marks-list'),
  notes: $('#notes'),
  addMark: $('#add-mark'),
  mediaInfo: $('#media-info'),
  audioTracks: $('#audio-tracks'),
  subtitleTracks: $('#subtitle-tracks'),
  subFile: $('#sub-file'),
  subOffset: $('#sub-offset'),
  subSize: $('#sub-size'),
  subSizeVal: $('#sub-size-val'),
  scope: $('#scope'),
  abATime: $('#ab-a-time'),
  abBTime: $('#ab-b-time'),
  abToggleBtn: $('#ab-toggle-btn'),
  clipForm: $('#clip-form'),
  clipStart: $('#clip-start'),
  clipEnd: $('#clip-end'),
  clipName: $('#clip-name'),
  clipSubmit: $('#clip-submit'),
  clipProgress: $('#clip-progress'),
  clipFill: $('#clip-fill'),
  clipMsg: $('#clip-msg'),
  clipPct: $('#clip-pct'),
  clipResult: $('#clip-result'),
  clipResultName: $('#clip-result-name'),
  clipDownload: $('#clip-download'),
  clipReveal: $('#clip-reveal'),
  btnStill: $('#btn-still'),
  speedPop: $('#speed-pop'),
  morePop: $('#more-pop'),
  preservePitch: $('#preserve-pitch'),
  tapeStop: $('#tape-stop'),
  helpModal: $('#help-modal'),
  toasts: $('#toasts'),
  dropVeil: $('#drop-veil'),
  filePicker: $('#file-picker'),
  clock: $('#clock'),
  topbarContext: $('#topbar-context'),
  railLogbook: $('.rail-btn[data-action="toggle-logbook"]'),
  logTabs: $$('.log-tabs button'),
  logPanels: $$('.log-panel'),
  speedButtons: $$('#speed-pop [data-rate]'),
  clipModes: $$('#clip-mode [data-mode]'),
};

const S = {
  system: null,
  view: 'library',
  path: '',
  browse: null,
  filter: '',
  meta: null,
  queue: [],
  queueIndex: -1,
  mediaQueue: [],
  loadToken: 0,
  mode: 'direct',
  pendingStart: 0,
  pendingAutoplay: false,
  duration: 0,
  audioOrdinal: 0,
  retried: false,
  prepareJob: null,
  prepareTimer: null,
  prepareSeq: 0,
  marks: [],
  subtitle: { cues: [], offset: 0, on: true, name: '', key: '', renderKey: '' },
  sidecars: [],
  embedded: [],
  ab: { a: null, b: null, on: false },
  clipMode: 'exact',
  clipJob: null,
  clipTimer: null,
  clipResultPath: '',
  errorAction: null,
  scrubbing: false,
  hoverTimer: null,
  hoverToken: 0,
  lastSave: 0,
  lastRecent: 0,
  toastSeq: 0,
  probeCache: new Map(),
};

const DB_KEY = 'reel.v1';
const DEFAULT_DB = {
  version: 1,
  settings: {
    theme: 'day', volume: 0.8, muted: false, rate: 1,
    preservePitch: true, tapeStop: false, subSize: 22,
  },
  recent: [],
  files: {},
};
let DB = loadDB();
let saveTimer = null;

const scope = new SoundScope(el.scope, el.vuL, el.vuR);

// --------------------------------------------------------------------- utils
function loadDB() {
  try {
    const raw = JSON.parse(localStorage.getItem(DB_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_DB);
    return {
      ...structuredClone(DEFAULT_DB),
      ...raw,
      settings: { ...DEFAULT_DB.settings, ...(raw.settings || {}) },
      recent: Array.isArray(raw.recent) ? raw.recent : [],
      files: raw.files && typeof raw.files === 'object' ? raw.files : {},
    };
  } catch {
    return structuredClone(DEFAULT_DB);
  }
}

function saveDB() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(DB_KEY, JSON.stringify(DB)); } catch { /* quota */ }
  }, 250);
}

function saveDBNow() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(DB)); } catch { /* quota */ }
}

function fs(path = S.meta?.path) {
  if (!path) return {};
  if (!DB.files[path]) DB.files[path] = {};
  return DB.files[path];
}

function basename(path) {
  return String(path || '').split(/[\\/]/).pop() || '';
}

function stem(path) {
  return basename(path).replace(/\.[^.]+$/, '');
}

function samePath(a, b) {
  return String(a || '').replace(/[\\/]+$/, '').toLowerCase() ===
    String(b || '').replace(/[\\/]+$/, '').toLowerCase();
}

function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (n > 1024 ** 4) return `${(n / 1024 ** 4).toFixed(1)} TB`;
  if (n > 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n > 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n > 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

function fmtBitrate(bps) {
  const n = Number(bps) || 0;
  if (!n) return '—';
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)} Mbps` : `${Math.round(n / 1000)} kbps`;
}

function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fmtShort(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--';
  return formatTime(seconds, seconds >= 3600);
}

function fmtChannels(n) {
  if (n === 1) return '单声道';
  if (n === 2) return '立体声';
  if (n === 6) return '5.1';
  if (n === 8) return '7.1';
  return n ? `${n} 声道` : '—';
}

function langName(lang) {
  const l = String(lang || '').toLowerCase();
  if (!l || l === 'und' || l === '—') return '';
  if (['zh', 'chi', 'zho', 'chs', 'cht', '中文'].includes(l)) return '中文';
  if (['en', 'eng', '英语'].includes(l)) return '英语';
  if (['ja', 'jpn', '日语'].includes(l)) return '日语';
  if (['ko', 'kor', '韩语'].includes(l)) return '韩语';
  if (['fr', 'fra', 'fre'].includes(l)) return '法语';
  if (['de', 'deu', 'ger'].includes(l)) return '德语';
  if (['es', 'spa'].includes(l)) return '西班牙语';
  return l.toUpperCase();
}

function codecName(codec) {
  const c = String(codec || '').toLowerCase();
  const map = {
    h264: 'H.264', hevc: 'HEVC', h265: 'HEVC', vp8: 'VP8', vp9: 'VP9', av1: 'AV1',
    mpeg4: 'MPEG-4', mpeg2video: 'MPEG-2', prores: 'ProRes', dnxhd: 'DNxHD',
    aac: 'AAC', mp3: 'MP3', flac: 'FLAC', vorbis: 'Vorbis', opus: 'Opus',
    ac3: 'AC-3', eac3: 'E-AC-3', dts: 'DTS', alac: 'ALAC', pcm_s16le: 'PCM 16',
    pcm_s24le: 'PCM 24', pcm_s32le: 'PCM 32', ape: 'APE', wmav2: 'WMA',
    truehd: 'TrueHD', subrip: 'SRT', ass: 'ASS', webvtt: 'VTT',
    hdmv_pgs_subtitle: 'PGS', dvd_subtitle: 'VOBSUB',
  };
  return map[c] || String(codec || '—').toUpperCase();
}

function toneFor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return `tone-${h % 4}`;
}

function initialFor(name) {
  const s = stem(name).trim();
  return [...s][0] || 'R';
}

function displayTitle(meta) {
  return (meta?.tags?.title || '').trim() || stem(meta?.name || '') || '未装载';
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function mediaUrl(path) {
  return `/api/media?path=${encodeURIComponent(path)}`;
}

function thumbUrl(path, t = 2, w = 360) {
  return `/api/thumb?path=${encodeURIComponent(path)}&t=${Number(t).toFixed(3)}&w=${w}`;
}

function coverUrl(path) {
  return `/api/cover?path=${encodeURIComponent(path)}`;
}

async function postJson(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch { /* ignore */ }
    throw new Error(message);
  }
  return res.json();
}

async function api(path, params = {}) {
  const url = new URL(path, location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch { /* ignore */ }
    throw new Error(message);
  }
  return res.json();
}

function toast(message, icon = '#i-check') {
  const node = document.createElement('div');
  node.className = 'toast';
  node.innerHTML = `<svg class="icon"><use href="${icon}"/></svg><span></span>`;
  node.querySelector('span').textContent = message;
  el.toasts.append(node);
  while (el.toasts.children.length > 2) el.toasts.firstElementChild.remove();
  const id = ++S.toastSeq;
  setTimeout(() => {
    if (node.dataset.id !== String(id)) return;
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 220);
  }, 2800);
  node.dataset.id = String(id);
  return node;
}

function setToast(node, text) {
  const span = node?.querySelector('span');
  if (span) span.textContent = text;
}

async function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve(JSON.parse(xhr.responseText)); } catch (err) { reject(err); }
      } else {
        let message = `HTTP ${xhr.status}`;
        try { message = JSON.parse(xhr.responseText).error || message; } catch { /* ignore */ }
        reject(new Error(message));
      }
    };
    xhr.onerror = () => reject(new Error('网络中断'));
    xhr.send(file);
  });
}

async function handleDroppedFiles(files) {
  const list = [...files].filter(Boolean);
  if (!list.length) return;
  const subtitleFiles = list.filter((f) => /\.(srt|vtt|ass|ssa)$/i.test(f.name));
  const mediaFiles = list.filter((f) => !/\.(srt|vtt|ass|ssa)$/i.test(f.name));
  for (const file of subtitleFiles) {
    if (S.meta) await loadLocalSubtitle(file);
    else toast('先装载一部片子，再拖入字幕。', '#i-help');
  }
  if (!mediaFiles.length) return;
  const uploaded = [];
  for (const file of mediaFiles) {
    const node = toast(`正在收下 ${file.name}…`, '#i-download');
    try {
      const data = await uploadFile(file, (pct) => setToast(node, `正在收下 ${file.name} · ${pct}%`));
      uploaded.push(data);
      setToast(node, `已收下 ${data.name}。`);
    } catch (err) {
      setToast(node, `收片失败：${err.message}`);
    }
  }
  if (!uploaded.length) return;
  const queue = uploaded.map((item) => ({
    path: item.path,
    name: item.name,
    kind: /\.(mp3|m4a|aac|flac|wav|wave|ogg|oga|opus|wma|ape|alac|aiff|aif|dsf|dff|mka|ac3|dts|wv|tta)$/i.test(item.name) ? 'audio' : 'video',
  }));
  openMedia(uploaded[0].path, {
    queue: queue.length > 1 ? queue : undefined,
    autoplay: true,
  });
}

function showError(title, detail, action = null) {
  el.screenError.hidden = false;
  el.errorTitle.textContent = title || '放映故障';
  el.errorDetail.textContent = detail || '—';
  el.prepareOverlay.hidden = true;
  S.errorAction = action || (() => {
    hideError();
    if (S.meta) prepareAndPlay({ force: true, start: S.pendingStart || 0, autoplay: true });
  });
  el.errorRetry.textContent = S.meta ? '强制重编码' : '回片库';
}

function hideError() {
  el.screenError.hidden = true;
}

// ------------------------------------------------------------------- settings
function applyTheme(theme) {
  const value = theme === 'night' ? 'night' : 'day';
  document.documentElement.dataset.theme = value;
  DB.settings.theme = value;
  saveDB();
}

function applySettings() {
  applyTheme(DB.settings.theme);
  el.video.volume = clamp(Number(DB.settings.volume), 0, 1);
  el.video.muted = !!DB.settings.muted;
  el.volume.value = String(DB.settings.volume);
  el.preservePitch.checked = !!DB.settings.preservePitch;
  el.tapeStop.checked = !!DB.settings.tapeStop;
  el.video.preservesPitch = !!DB.settings.preservePitch;
  document.documentElement.style.setProperty('--sub-size', `${DB.settings.subSize || 22}px`);
  if (el.subSize) el.subSize.value = String(DB.settings.subSize || 22);
  if (el.subSizeVal) el.subSizeVal.textContent = String(DB.settings.subSize || 22);
  setRate(DB.settings.rate, { quiet: true });
  updateMuteIcon();
}

function setRate(rate, { quiet = false } = {}) {
  const value = clamp(Number(rate) || 1, 0.25, 4);
  DB.settings.rate = value;
  if (el.video) el.video.playbackRate = value;
  el.speedBtn.textContent = `${value}×`;
  el.speedBtn.classList.toggle('is-active', value !== 1);
  for (const btn of el.speedButtons) {
    btn.classList.toggle('is-active', Number(btn.dataset.rate) === value);
  }
  if (!quiet) saveDB();
}

function updateMuteIcon() {
  const use = el.muteBtn.querySelector('use');
  use.setAttribute('href', el.video.muted || el.video.volume === 0 ? '#i-mute' : '#i-volume');
  el.muteBtn.classList.toggle('is-active', el.video.muted);
}

// -------------------------------------------------------------------- library
function setView(view) {
  S.view = view;
  el.library.hidden = view !== 'library';
  el.player.hidden = view !== 'player';
  el.body.dataset.view = view;
  el.topbarContext.textContent = view === 'player' ? '放映台' : '片库';
  for (const btn of $$('.rail-btn[data-nav]')) {
    btn.classList.toggle('is-active', btn.dataset.nav === view);
  }
  if (view === 'player') {
    el.screen.classList.toggle('is-idle', !S.meta);
    if (!S.meta) {
      el.screenIdle.hidden = false;
      el.screen.classList.add('is-idle');
    }
  }
  if (view === 'library') {
    renderRecent();
    if (window.innerWidth <= 980) el.body.classList.remove('logbook-open');
  }
}

async function init() {
  applySettings();
  bindEvents();
  updateClock();
  setInterval(updateClock, 20000);
  setView('library');
  try {
    S.system = await api('/api/system');
    document.body.dataset.remote = S.system.remote ? '1' : '0';
    renderPlaces();
    const query = new URLSearchParams(location.search).get('path');
    if (query) {
      await openMedia(query, { autoplay: false });
      return;
    }
    const first = S.system.suggested || S.system.locations?.[0]?.path || S.system.drives?.[0]?.path;
    if (first) await loadDir(first);
    else showLibraryEmpty('没有找到可读取的卷宗。');
  } catch (err) {
    toast(`无法连接本地服务：${err.message}`, '#i-help');
    showLibraryEmpty('本地服务没有响应。请重新启动 REEL。');
  }
  renderRecent();
}

function updateClock() {
  const d = new Date();
  el.clock.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function renderPlaces() {
  if (!S.system) return;
  const build = (box, list, start = 0) => {
    box.replaceChildren();
    list.forEach((item, i) => {
      const btn = document.createElement('button');
      btn.className = 'place-btn';
      btn.type = 'button';
      btn.dataset.path = item.path;
      const idx = document.createElement('i');
      idx.textContent = String(start + i + 1).padStart(2, '0');
      const label = document.createElement('span');
      label.textContent = item.label;
      btn.append(idx, label);
      btn.title = item.path;
      btn.classList.toggle('is-active', samePath(item.path, S.path));
      box.append(btn);
    });
  };
  build(el.locations, S.system.locations || []);
  build(el.drives, S.system.drives || []);
}

async function loadDir(path, { push = true } = {}) {
  if (!path) return;
  S.path = path;
  S.filter = '';
  el.search.value = '';
  el.libraryStatus.hidden = false;
  el.libraryStatusText.textContent = `正在读取 ${basename(path) || path} …`;
  el.empty.hidden = true;
  el.fileGrid.replaceChildren();
  try {
    const data = await api('/api/browse', { path });
    S.browse = data;
    S.path = data.path;
    renderPlaces();
    renderCrumbs(data);
    renderEntries();
    el.shelf.scrollTop = 0;
    if (push && location.hash !== `#${encodeURIComponent(data.path)}`) {
      history.replaceState(null, '', `#${encodeURIComponent(data.path)}`);
    }
  } catch (err) {
    toast(`打不开这个卷宗：${err.message}`, '#i-help');
    showLibraryEmpty(err.message);
  } finally {
    el.libraryStatus.hidden = true;
  }
}

function renderCrumbs(data) {
  el.crumbs.replaceChildren();
  let crumbs = data.crumbs || [];
  if (!crumbs.length) {
    const span = document.createElement('span');
    span.className = 'crumb is-last';
    span.textContent = '此电脑';
    el.crumbs.append(span);
    return;
  }
  if (window.innerWidth < 1180 && crumbs.length > 4) {
    crumbs = [crumbs[0], { ellipsis: true }, ...crumbs.slice(-2)];
  }
  crumbs.forEach((crumb, i) => {
    if (i) {
      const sep = document.createElement('span');
      sep.className = 'crumb-sep';
      sep.textContent = '/';
      el.crumbs.append(sep);
    }
    if (crumb.ellipsis) {
      const span = document.createElement('span');
      span.className = 'crumb crumb-more';
      span.textContent = '…';
      el.crumbs.append(span);
      return;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `crumb${i === crumbs.length - 1 ? ' is-last' : ''}`;
    btn.textContent = crumb.label;
    btn.dataset.path = crumb.path;
    btn.title = crumb.path;
    el.crumbs.append(btn);
  });
}

function renderEntries() {
  if (!S.browse) return;
  const q = S.filter.trim().toLowerCase();
  const entries = (S.browse.entries || []).filter((entry) => {
    if (!q) return true;
    return entry.name.toLowerCase().includes(q);
  });
  S.mediaQueue = entries.filter((e) => !e.isDir && (e.kind === 'video' || e.kind === 'audio'));
  el.fileGrid.replaceChildren();
  const frag = document.createDocumentFragment();
  entries.forEach((entry, i) => frag.append(createCard(entry, i)));
  el.fileGrid.append(frag);
  const name = S.browse.crumbs?.length ? S.browse.crumbs[S.browse.crumbs.length - 1].label : '片库';
  el.shelfName.textContent = name || '片库';
  el.shelfCount.textContent = `${entries.length} 件${S.browse.total > entries.length ? ` / ${S.browse.total}` : ''}`;
  el.empty.hidden = entries.length > 0;
  if (!entries.length) {
    const remote = S.system?.remote;
    const button = el.empty.querySelector('button');
    if (q) {
      el.empty.querySelector('h3').textContent = '这一卷里没有匹配的胶片。';
      el.empty.querySelector('p').textContent = '换个关键词，或清空筛选。';
      if (button) { button.textContent = '清空筛选'; button.dataset.action = 'clear-filter'; button.dataset.nav = ''; }
    } else if (remote) {
      el.empty.querySelector('h3').textContent = '还没有可播放的胶片。';
      el.empty.querySelector('p').textContent = '在飞牛「应用设置 → 授权目录」里把视频或音乐文件夹授权给 REEL，然后重新读取。';
      if (button) { button.textContent = '重新读取授权目录'; button.dataset.action = 'reload'; button.dataset.nav = ''; }
    } else {
      el.empty.querySelector('h3').textContent = '这里还没有胶片。';
      el.empty.querySelector('p').textContent = '换一个卷宗，或把文件拖到窗口里。支持的格式比浏览器多得多。';
      if (button) { button.textContent = '打开视频文件夹'; button.dataset.action = 'empty-home'; button.dataset.nav = ''; }
    }
  }
  if (lazyObserver) lazyObserver.disconnect();
  lazyObserver = new IntersectionObserver(onLazyIntersect, {
    root: el.shelf, rootMargin: '240px 0px', threshold: 0.01,
  });
  for (const card of el.fileGrid.children) lazyObserver.observe(card);
  renderRecent();
}

let lazyObserver = null;

function createCard(entry, index) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = `media-card${entry.isDir ? ' is-folder' : ''}`;
  card.dataset.path = entry.path;
  card.dataset.kind = entry.kind;
  card.title = entry.path;
  const thumb = document.createElement('div');
  thumb.className = 'card-thumb';
  const idx = document.createElement('span');
  idx.className = 'card-index';
  idx.textContent = String(index + 1).padStart(2, '0');
  thumb.append(idx);
  let img = null;

  if (entry.isDir) {
    const art = document.createElement('div');
    art.className = 'card-folder-art';
    art.innerHTML = '<svg class="icon"><use href="#i-folder"/></svg><span>FOLDER</span>';
    thumb.append(art);
    const name = document.createElement('div');
    name.className = 'card-name';
    name.textContent = entry.name;
    const meta = document.createElement('div');
    meta.className = 'card-meta';
    meta.innerHTML = '<b>文件夹</b><span>打开</span>';
    card.append(thumb, name, meta);
    card._entry = entry;
    return card;
  }

  const fallback = document.createElement('div');
  fallback.className = 'thumb-fallback';
  fallback.textContent = 'REEL';
  thumb.append(fallback);

  if (entry.kind === 'audio') {
    const sleeve = document.createElement('div');
    sleeve.className = `sleeve ${toneFor(entry.name)}`;
    sleeve.innerHTML = '<span class="micro">AUDIO / 33⅓</span><div class="sleeve-initial"></div><div class="sleeve-foot"><span>REEL</span><span>LOCAL</span></div>';
    sleeve.querySelector('.sleeve-initial').textContent = initialFor(entry.name);
    thumb.append(sleeve);
  }

  img = document.createElement('img');
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  thumb.append(img);

  const dur = document.createElement('span');
  dur.className = 'card-dur';
  const known = fs(entry.path);
  dur.textContent = known.duration ? fmtShort(known.duration) : '--:--';
  thumb.append(dur);

  if (known.duration && known.position) {
    const progress = document.createElement('div');
    progress.className = 'card-progress';
    progress.innerHTML = '<i></i>';
    progress.querySelector('i').style.width = `${clamp((known.position / known.duration) * 100, 0, 100)}%`;
    thumb.append(progress);
  }

  const name = document.createElement('div');
  name.className = 'card-name';
  name.textContent = entry.name;
  const meta = document.createElement('div');
  meta.className = 'card-meta';
  const left = document.createElement('b');
  left.textContent = entry.ext ? entry.ext.toUpperCase() : (entry.kind === 'audio' ? 'AUDIO' : 'VIDEO');
  const right = document.createElement('span');
  right.textContent = fmtSize(entry.size);
  meta.append(left, right);
  card.append(thumb, name, meta);
  card._entry = entry;
  card._img = img;
  return card;
}

function onLazyIntersect(entries, observer) {
  for (const item of entries) {
    if (!item.isIntersecting) continue;
    const card = item.target;
    observer.unobserve(card);
    loadCardMedia(card);
  }
}

function loadCardMedia(card) {
  const entry = card._entry;
  if (!entry || entry.isDir) return;
  const img = card._img;
  if (img) {
    if (entry.kind === 'video') {
      queueImage(img, thumbUrl(entry.path, 2, 420));
    } else if (entry.kind === 'audio') {
      queueImage(img, coverUrl(entry.path));
    }
  }
  queueProbe(entry.path, (meta) => applyProbeToCard(card, meta));
}

function applyProbeToCard(card, meta) {
  if (!card.isConnected) return;
  const dur = card.querySelector('.card-dur');
  if (dur) dur.textContent = fmtShort(meta.duration);
  const left = card.querySelector('.card-meta b');
  const right = card.querySelector('.card-meta span');
  if (left) {
    if (meta.video) left.textContent = `${meta.video.width}×${meta.video.height} · ${codecName(meta.video.codec)}`;
    else if (meta.audio?.length) left.textContent = `${codecName(meta.audio[0].codec)} · ${meta.audio[0].channels}ch`;
    else left.textContent = meta.ext.toUpperCase();
  }
  if (right) right.textContent = fmtSize(meta.size);
  const known = fs(meta.path);
  if (known.duration && known.position && !card.querySelector('.card-progress')) {
    const thumb = card.querySelector('.card-thumb');
    if (thumb) {
      const progress = document.createElement('div');
      progress.className = 'card-progress';
      progress.innerHTML = '<i></i>';
      progress.querySelector('i').style.width = `${clamp((known.position / known.duration) * 100, 0, 100)}%`;
      thumb.append(progress);
    }
  }
}

// --------------------------------------------------------------- image queue
const imageQueue = [];
let imageActive = 0;

function queueImage(img, url) {
  if (!img || !url) return;
  imageQueue.push({ img, url });
  pumpImages();
}

function pumpImages() {
  while (imageActive < 3 && imageQueue.length) {
    const { img, url } = imageQueue.shift();
    imageActive++;
    const pre = new Image();
    pre.onload = () => {
      if (img.isConnected) {
        img.src = url;
        img.classList.add('is-loaded');
      }
      imageActive--;
      pumpImages();
    };
    pre.onerror = () => {
      img.closest('.card-thumb, .recent-thumb')?.classList.add('is-failed');
      imageActive--;
      pumpImages();
    };
    pre.src = url;
  }
}

// ----------------------------------------------------------------- probe queue
const probeQueue = [];
let probeActive = 0;

function queueProbe(path, callback) {
  if (S.probeCache.has(path)) {
    callback(S.probeCache.get(path));
    return;
  }
  probeQueue.push({ path, callback });
  pumpProbe();
}

function pumpProbe() {
  while (probeActive < 3 && probeQueue.length) {
    const { path, callback } = probeQueue.shift();
    probeActive++;
    api('/api/probe', { path })
      .then((meta) => {
        S.probeCache.set(path, meta);
        callback(meta);
      })
      .catch(() => {})
      .finally(() => {
        probeActive--;
        pumpProbe();
      });
  }
}

// -------------------------------------------------------------------- recent
function renderRecent() {
  const items = DB.recent.slice(0, 8);
  const show = items.length > 0 && !S.filter.trim() && S.view === 'library';
  el.recentBlock.hidden = !show;
  if (!show) return;
  el.recentList.replaceChildren();
  for (const item of items) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'recent-card';
    card.dataset.path = item.path;
    card.title = item.path;
    const thumb = document.createElement('div');
    thumb.className = 'recent-thumb';
    const fallback = document.createElement('div');
    fallback.className = 'thumb-fallback';
    fallback.textContent = 'REEL';
    thumb.append(fallback);
    if (item.kind === 'audio') {
      const sleeve = document.createElement('div');
      sleeve.className = `sleeve ${toneFor(item.name)}`;
      sleeve.innerHTML = '<span class="micro">AUDIO</span><div class="sleeve-initial"></div><div class="sleeve-foot"><span>REEL</span><span>LOCAL</span></div>';
      sleeve.querySelector('.sleeve-initial').textContent = initialFor(item.name);
      thumb.append(sleeve);
    }
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    thumb.append(img);
    if (item.kind === 'video') queueImage(img, thumbUrl(item.path, 2, 380));
    else queueImage(img, coverUrl(item.path));
    const name = document.createElement('div');
    name.className = 'recent-name';
    name.textContent = item.name;
    const line = document.createElement('div');
    line.className = 'recent-line';
    const fill = document.createElement('i');
    fill.style.width = item.duration ? `${clamp((item.position / item.duration) * 100, 0, 100)}%` : '0';
    line.append(fill);
    card.append(thumb, name, line);
    el.recentList.append(card);
  }
}

function touchRecent(meta, position = 0) {
  if (!meta?.path) return;
  DB.recent = DB.recent.filter((item) => item.path !== meta.path);
  DB.recent.unshift({
    path: meta.path,
    name: meta.name,
    kind: meta.video ? 'video' : 'audio',
    position: Number(position) || 0,
    duration: Number(meta.duration) || 0,
    lastPlayed: Date.now(),
  });
  DB.recent = DB.recent.slice(0, 12);
  saveDB();
  if (S.view === 'library') renderRecent();
}

// -------------------------------------------------------------------- player
function stopCurrent() {
  clearTimeout(S.prepareTimer);
  S.prepareTimer = null;
  S.prepareJob = null;
  el.video.pause();
  el.video.removeAttribute('src');
  el.video.load();
  S.duration = 0;
  S.mode = 'direct';
  S.retried = false;
  el.body.classList.remove('is-playing');
  el.screen.classList.add('is-paused');
  el.screen.classList.remove('is-playing');
  updateProgressUI();
}

async function openMedia(path, opts = {}) {
  const token = ++S.loadToken;
  stopCurrent();
  hideError();
  el.prepareOverlay.hidden = true;
  S.meta = null;
  S.marks = [];
  S.ab = { a: null, b: null, on: false };
  S.subtitle = { cues: [], offset: 0, on: true, name: '', key: '', renderKey: '' };
  S.sidecars = [];
  S.embedded = [];
  el.subtitleLayer.replaceChildren();
  el.screenIdle.hidden = true;
  el.screen.classList.remove('is-idle');
  setView('player');
  el.stageTitle.textContent = basename(path);
  el.stageKicker.textContent = 'READING / 读取中';
  el.badgeContainer.textContent = '—';
  el.badgeMode.textContent = '—';
  el.logbookTitle.textContent = stem(path);
  el.logbookFile.textContent = basename(path);

  let meta;
  try {
    meta = await api('/api/probe', { path });
  } catch (err) {
    if (token !== S.loadToken) return;
    showError('无法读取这部片子', err.message, () => setView('library'));
    return;
  }
  if (token !== S.loadToken) return;
  S.meta = meta;
  S.audioOrdinal = Number.isInteger(meta.audioDefault) ? meta.audioDefault : 0;
  S.mode = meta.modeHint || 'direct';
  if (opts.queue?.length) {
    S.queue = opts.queue;
    S.queueIndex = Math.max(0, S.queue.findIndex((item) => item.path === path));
  } else if (!S.queue.some((item) => item.path === path)) {
    S.queue = [{ path, name: meta.name, kind: meta.video ? 'video' : 'audio' }];
    S.queueIndex = 0;
  } else {
    S.queueIndex = Math.max(0, S.queue.findIndex((item) => item.path === path));
  }
  const known = fs(path);
  S.ab = known.ab && typeof known.ab === 'object'
    ? { a: known.ab.a ?? null, b: known.ab.b ?? null, on: !!known.ab.on }
    : { a: null, b: null, on: false };
  S.subtitle.offset = Number(known.subOffset) || 0;
  S.subtitle.on = known.subOn !== false;
  S.marks = Array.isArray(known.marks) ? known.marks.map((m) => ({ ...m })) : [];
  el.notes.value = known.note || '';

  applyMeta(meta);
  await loadSubtitleTracks(meta, token);
  if (token !== S.loadToken) return;
  const start = opts.resume === false ? 0 : (Number(known.position) || 0);
  await startPlayback(meta, { start, autoplay: opts.autoplay !== false, token });
  if (token !== S.loadToken) return;
  autoSelectSubtitle(token);
  touchRecent(meta, start);
  updateRecent();
}

function applyMeta(meta) {
  const title = displayTitle(meta);
  const isAudio = !meta.video;
  el.body.dataset.media = isAudio ? 'audio' : 'video';
  el.stageKicker.textContent = isAudio
    ? `NOW PLAYING / 听音${S.queue.length > 1 ? ` · ${S.queueIndex + 1}/${S.queue.length}` : ''}`
    : `NOW SHOWING / 放映中${S.queue.length > 1 ? ` · ${S.queueIndex + 1}/${S.queue.length}` : ''}`;
  el.stageTitle.textContent = title;
  el.badgeContainer.textContent = (meta.ext || '').replace('.', '').toUpperCase() || 'FILE';
  el.badgeMode.textContent = modeLabel(meta.modeHint);
  el.badgeMode.classList.toggle('badge-red', meta.modeHint !== 'direct');
  el.badgeMode.classList.toggle('is-quiet', meta.modeHint === 'direct');
  el.hudMode.textContent = modeLabel(meta.modeHint).toUpperCase();
  el.hudRes.textContent = isAudio
    ? `${codecName(meta.audio?.[0]?.codec)} · ${Math.round((meta.audio?.[0]?.sampleRate || 0) / 1000)}kHz`
    : `${meta.video.width}×${meta.video.height} · ${meta.video.fps || '—'}fps`;
  el.logbookTitle.textContent = title;
  el.logbookFile.textContent = meta.name;
  el.screenIdle.hidden = true;
  el.screen.classList.remove('is-idle');
  el.screen.classList.add('is-paused');
  document.title = `REEL · ${title}`;
  el.video.poster = meta.video ? thumbUrl(meta.path, Math.min(3, (meta.duration || 10) * 0.2), 960) : '';
  el.audioDeck.hidden = !isAudio;
  if (isAudio) {
    el.deckTitle.textContent = title;
    el.deckArtist.textContent = meta.tags?.artist || meta.tags?.album || '未知演奏者';
    const a = meta.audio?.[0];
    el.deckMeta.textContent = `${codecName(a?.codec)} · ${Math.round((a?.sampleRate || 0) / 1000)} kHz · ${fmtChannels(a?.channels)} · ${fmtShort(meta.duration)}`;
    el.vinylLabel.textContent = initialFor(meta.name);
    el.vinylLabel.style.backgroundImage = '';
    el.vinylLabel.style.backgroundSize = '';
    el.vinylLabel.style.color = '';
    if (meta.hasCover) {
      const im = new Image();
      im.onload = () => {
        el.vinylLabel.textContent = '';
        el.vinylLabel.style.backgroundImage = `url("${coverUrl(meta.path)}")`;
        el.vinylLabel.style.backgroundSize = 'cover';
        el.vinylLabel.style.backgroundPosition = 'center';
      };
      im.src = coverUrl(meta.path);
    }
    el.deckWaveImg.hidden = false;
    el.deckWaveImg.onerror = () => { el.deckWaveImg.hidden = true; };
    el.deckWaveImg.src = `/api/waveform?path=${encodeURIComponent(meta.path)}`;
  } else {
    el.deckWaveImg.removeAttribute('src');
  }
  updateFilmstrip(meta);
  renderInfo(meta);
  renderAudioTracks(meta);
  renderSubTracks();
  renderMarks();
  renderAB();
  renderSubOffset();
  el.ccBtn.classList.toggle('is-active', S.subtitle.on && (S.sidecars.length || S.embedded.length || S.subtitle.cues.length));
  el.clipStart.value = formatTc(0);
  el.clipEnd.value = formatTc(meta.duration || 0);
  el.clipName.value = '';
  el.clipName.placeholder = stem(meta.name);
  el.clipResult.hidden = true;
  el.clipProgress.hidden = true;
  updateClipFields();
  el.speedBtn.textContent = `${DB.settings.rate}×`;
  setRate(DB.settings.rate, { quiet: true });
  el.screenError.hidden = true;
}

function modeLabel(mode) {
  if (mode === 'direct') return '原生直放';
  if (mode === 'copy') return '转封装';
  if (mode === 'encode') return '重编码';
  return '—';
}

function updateModeBadge(mode) {
  S.mode = mode;
  el.badgeMode.textContent = modeLabel(mode);
  el.badgeMode.classList.toggle('badge-red', mode !== 'direct');
  el.badgeMode.classList.toggle('is-quiet', mode === 'direct');
  el.hudMode.textContent = modeLabel(mode).toUpperCase();
}

function updateFilmstrip(meta) {
  if (!meta.video) {
    el.filmstrip.classList.remove('has-film');
    el.filmstripImg.style.backgroundImage = '';
    el.filmstripEmpty.textContent = 'NO FILM / 音频模式';
    return;
  }
  el.filmstripEmpty.textContent = 'LOADING FILMSTRIP / 胶片条';
  const url = `/api/filmstrip?path=${encodeURIComponent(meta.path)}`;
  const pre = new Image();
  pre.onload = () => {
    if (S.meta?.path !== meta.path) return;
    el.filmstripImg.style.backgroundImage = `url("${url}")`;
    el.filmstrip.classList.add('has-film');
  };
  pre.onerror = () => {
    el.filmstrip.classList.remove('has-film');
    el.filmstripEmpty.textContent = 'NO FILMSTRIP / 无胶片条';
  };
  pre.src = url;
}

async function startPlayback(meta, { start = 0, autoplay = true, token = S.loadToken } = {}) {
  if (meta.native && S.audioOrdinal === (meta.audioDefault ?? 0)) {
    setSource(mediaUrl(meta.path), 'direct', { start, autoplay, token });
    return;
  }
  await prepareAndPlay({ meta, start, autoplay, token, audio: S.audioOrdinal, force: false });
}

function setSource(url, mode, { start = 0, autoplay = true, token = S.loadToken } = {}) {
  if (token !== S.loadToken) return;
  updateModeBadge(mode);
  S.pendingStart = Number(start) || 0;
  S.pendingAutoplay = !!autoplay;
  S.retried = mode === 'direct' ? false : true;
  el.video.pause();
  el.video.src = url;
  el.video.playbackRate = DB.settings.rate;
  el.video.preservesPitch = !!DB.settings.preservePitch;
  el.video.load();
  el.screen.classList.remove('is-idle');
  el.screenIdle.hidden = true;
  el.screenError.hidden = true;
}

async function prepareAndPlay({ meta = S.meta, start = 0, autoplay = true, token = S.loadToken, audio = S.audioOrdinal, force = false } = {}) {
  if (!meta) return;
  const seq = ++S.prepareSeq;
  showPrepare({
    pct: 0,
    file: meta.name,
    mode: force ? '重编码' : '转封装',
    msg: '准备中',
    cancel: true,
  });
  let job;
  try {
    job = await api('/api/prepare', {
      path: meta.path,
      audio,
      force: force ? 1 : 0,
    });
  } catch (err) {
    if (token !== S.loadToken || seq !== S.prepareSeq) return;
    showError('冲印任务没有启动', err.message);
    return;
  }
  if (token !== S.loadToken || seq !== S.prepareSeq) return;
  S.prepareJob = job;
  if (job.status === 'direct') {
    el.prepareOverlay.hidden = true;
    setSource(job.url, 'direct', { start, autoplay, token });
    return;
  }
  if (job.status === 'done') {
    el.prepareOverlay.hidden = true;
    setSource(job.url || `/api/media?job=${job.id}`, job.mode, { start, autoplay, token });
    return;
  }
  updatePrepare(job);
  pollPrepare(job.id, token, start, autoplay, seq);
}

function pollPrepare(id, token, start, autoplay, seq) {
  clearTimeout(S.prepareTimer);
  const step = async () => {
    if (token !== S.loadToken || seq !== S.prepareSeq) return;
    let job;
    try {
      job = await api('/api/job', { id });
    } catch (err) {
      if (token !== S.loadToken || seq !== S.prepareSeq) return;
      showError('冲印状态丢失', err.message);
      return;
    }
    if (token !== S.loadToken || seq !== S.prepareSeq) return;
    if (job.status === 'done') {
      el.prepareOverlay.hidden = true;
      setSource(job.url || `/api/media?job=${job.id}`, job.mode, { start, autoplay, token });
      return;
    }
    if (job.status === 'error') {
      showError('冲印失败', job.error || job.message || '未知错误');
      return;
    }
    if (job.status === 'cancelled') {
      el.prepareOverlay.hidden = true;
      showError('冲印已取消', '这部片子还没有装载。', () => {
        hideError();
        prepareAndPlay({ force: false, start, autoplay: true });
      });
      return;
    }
    updatePrepare(job);
    S.prepareTimer = setTimeout(step, 650);
  };
  step();
}

function showPrepare({ pct = 0, file = '', mode = '', msg = '', cancel = true }) {
  el.prepareOverlay.hidden = false;
  el.preparePct.innerHTML = `${Math.round(clamp(pct, 0, 100))}<span>%</span>`;
  el.prepareFile.textContent = file;
  el.prepareMode.textContent = mode;
  el.prepareMsg.textContent = msg;
  el.prepareFill.style.width = `${clamp(pct, 0, 100)}%`;
  el.prepareCancel.hidden = !cancel;
}

function updatePrepare(job) {
  const pct = clamp(Number(job.progress) || 0, 0, 1) * 100;
  showPrepare({
    pct,
    file: S.meta?.name || '',
    mode: job.mode === 'copy' ? '转封装' : job.mode === 'direct' ? '原生直放' : '重编码',
    msg: job.message || '处理中',
    cancel: true,
  });
}

async function cancelPrepare() {
  const job = S.prepareJob;
  S.prepareSeq++;
  clearTimeout(S.prepareTimer);
  S.prepareTimer = null;
  el.prepareOverlay.hidden = true;
  if (job?.id) {
    try { await fetch('/api/job/cancel', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: job.id }),
    }); } catch { /* ignore */ }
  }
  showError('冲印已取消', '这部片子还没有装载。', () => {
    hideError();
    prepareAndPlay({ force: false, start: S.pendingStart || 0, autoplay: true });
  });
}

// ------------------------------------------------------------------ transport
function updateProgressUI() {
  const duration = S.duration || S.meta?.duration || 0;
  const now = el.video.currentTime || 0;
  const ratio = duration > 0 ? clamp(now / duration, 0, 1) : 0;
  el.scrubPlayed.style.width = `${ratio * 100}%`;
  el.scrubHandle.style.left = `${ratio * 100}%`;
  el.scrub.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  el.tcNow.textContent = formatTime(now);
  el.tcDur.textContent = formatTime(duration);
  if (el.deckPlayhead && el.body.dataset.media === 'audio') {
    el.deckPlayhead.style.left = `${ratio * 100}%`;
  }
  const fps = S.meta?.video?.fps || 0;
  if (fps > 0) {
    const frame = Math.floor((now % 1) * fps);
    el.tcFrame.textContent = String(frame).padStart(2, '0');
  } else {
    el.tcFrame.textContent = '00';
  }
  updateBuffer();
  updateABMarkers();
}

function updateBuffer() {
  const duration = S.duration || S.meta?.duration || 0;
  if (!duration) { el.scrubBuffer.style.width = '0'; return; }
  let end = 0;
  try {
    for (let i = 0; i < el.video.buffered.length; i++) {
      const s = el.video.buffered.start(i);
      const e = el.video.buffered.end(i);
      if (el.video.currentTime >= s - 1 && el.video.currentTime <= e + 1) end = Math.max(end, e);
      else end = Math.max(end, e);
    }
  } catch { /* ignore */ }
  el.scrubBuffer.style.width = `${clamp((end / duration) * 100, 0, 100)}%`;
}

function seek(time) {
  const duration = S.duration || S.meta?.duration || 0;
  if (!duration) return;
  const t = clamp(Number(time) || 0, 0, Math.max(0, duration - 0.02));
  try { el.video.currentTime = t; } catch { /* ignore */ }
  updateProgressUI();
  updateSubtitles(true);
}

function seekBy(delta) {
  if (!S.meta) return;
  seek((el.video.currentTime || 0) + delta);
}

function seekFromClientX(clientX) {
  const duration = S.duration || S.meta?.duration || 0;
  if (!duration) return;
  const rect = el.scrub.getBoundingClientRect();
  const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  seek(ratio * duration);
}

function togglePlay() {
  if (!S.meta) {
    toast('先选一部片子。', '#i-help');
    setView('library');
    return;
  }
  if (el.video.paused) {
    safePlay();
  } else if (DB.settings.tapeStop) {
    tapeStopPause();
  } else {
    el.video.pause();
  }
}

function safePlay() {
  if (!S.meta) return;
  const p = el.video.play();
  if (p?.catch) {
    p.catch((err) => {
      if (err.name === 'NotAllowedError') toast('浏览器拦截了播放，请再点一下播放键。', '#i-help');
      else if (err.name !== 'AbortError') toast(`播放失败：${err.message}`, '#i-help');
    });
  }
}

function tapeStopPause() {
  if (el.video.paused) return;
  const target = el.video.playbackRate || 1;
  const pitch = el.video.preservesPitch;
  el.video.preservesPitch = false;
  let rate = target;
  const step = () => {
    rate *= 0.72;
    if (rate <= 0.07) {
      el.video.pause();
      el.video.playbackRate = target;
      el.video.preservesPitch = pitch;
      return;
    }
    el.video.playbackRate = rate;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function onVideoPlay() {
  S.playing = true;
  el.body.classList.add('is-playing');
  el.screen.classList.add('is-playing');
  el.screen.classList.remove('is-paused');
  scope.ensure(el.video);
  scope.resume();
  hideError();
}

function onVideoPause() {
  S.playing = false;
  el.body.classList.remove('is-playing');
  el.screen.classList.remove('is-playing');
  el.screen.classList.add('is-paused');
  savePosition(true);
}

function savePosition(force = false) {
  if (!S.meta) return;
  const now = el.video.currentTime || 0;
  const duration = S.duration || S.meta.duration || 0;
  if (!duration) return;
  const stamp = Date.now();
  if (!force && stamp - S.lastSave < 4000) return;
  S.lastSave = stamp;
  const state = fs(S.meta.path);
  state.position = now > duration - 3 ? 0 : now;
  state.duration = duration;
  state.lastPlayed = stamp;
  saveDB();
  if (stamp - S.lastRecent > 15000) {
    S.lastRecent = stamp;
    touchRecent(S.meta, state.position);
  }
}

function onVideoEnded() {
  savePosition(true);
  const state = fs(S.meta?.path);
  state.position = 0;
  saveDB();
  if (S.queue.length > 1 && S.queueIndex >= 0 && S.queueIndex < S.queue.length - 1) {
    const next = S.queue[S.queueIndex + 1];
    openMedia(next.path, { queue: S.queue, resume: false, autoplay: true });
  } else {
    toast('放映结束。', '#i-check');
  }
}

function onVideoError() {
  if (!S.meta || !el.video.currentSrc) return;
  if (S.mode === 'direct' && !S.retried) {
    S.retried = true;
    toast('浏览器放不了这个封装，交给 FFmpeg 冲印。', '#i-reel');
    prepareAndPlay({ force: false, start: el.video.currentTime || S.pendingStart || 0, autoplay: true });
    return;
  }
  const code = el.video.error?.code;
  const message = el.video.error?.message || `视频解码失败（错误码 ${code ?? '未知'}）`;
  showError('放映故障', message, () => {
    hideError();
    prepareAndPlay({ force: true, start: el.video.currentTime || 0, autoplay: true });
  });
}

function updateSubtitles(force = false) {
  if (!S.meta) return;
  if (!S.subtitle.on || !S.subtitle.cues.length) {
    if (S.subtitle.renderKey !== '') {
      el.subtitleLayer.replaceChildren();
      S.subtitle.renderKey = '';
    }
    return;
  }
  const cues = activeCues(S.subtitle.cues, el.video.currentTime || 0, S.subtitle.offset);
  const key = cues.map((c) => `${c.start}:${c.text}`).join('|');
  if (!force && key === S.subtitle.renderKey) return;
  S.subtitle.renderKey = key;
  if (!cues.length) {
    el.subtitleLayer.replaceChildren();
    return;
  }
  const frag = document.createDocumentFragment();
  cues.forEach((cue, i) => {
    if (i) frag.append(document.createElement('br'));
    const span = document.createElement('span');
    span.className = 'cue';
    span.textContent = cue.text;
    frag.append(span);
  });
  el.subtitleLayer.replaceChildren(frag);
}

function checkAB() {
  if (!S.ab.on || S.ab.a == null || S.ab.b == null) return;
  const t = el.video.currentTime || 0;
  if (t >= S.ab.b - 0.03 || t < S.ab.a - 0.5) {
    seek(S.ab.a);
  }
}

// --------------------------------------------------------------------- marks
function renderMarks() {
  el.marksList.replaceChildren();
  el.markCount.textContent = `${S.marks.length} 条`;
  if (!S.marks.length) {
    const empty = document.createElement('div');
    empty.className = 'panel-empty';
    empty.innerHTML = '还没有标记。<br>看到要紧的一帧，按 <kbd>M</kbd>。';
    el.marksList.append(empty);
    return;
  }
  const sorted = [...S.marks].sort((a, b) => a.t - b.t);
  for (const mark of sorted) {
    const item = document.createElement('div');
    item.className = 'mark-item';
    let thumb;
    if (mark.thumb) {
      thumb = document.createElement('img');
      thumb.className = 'mark-thumb';
      thumb.alt = '';
      thumb.loading = 'lazy';
      thumb.src = mark.thumb;
      thumb.onerror = () => {
        const ph = document.createElement('div');
        ph.className = 'mark-thumb mark-audio';
        ph.textContent = 'NO FRAME';
        thumb.replaceWith(ph);
      };
    } else {
      thumb = document.createElement('div');
      thumb.className = 'mark-thumb mark-audio';
      thumb.textContent = 'AUDIO';
    }
    const body = document.createElement('div');
    body.className = 'mark-body';
    const timeBtn = document.createElement('button');
    timeBtn.type = 'button';
    timeBtn.className = 'mark-time';
    timeBtn.textContent = formatTime(mark.t);
    timeBtn.title = '跳到这一帧';
    timeBtn.addEventListener('click', () => seek(mark.t));
    const note = document.createElement('input');
    note.className = 'mark-note';
    note.type = 'text';
    note.placeholder = '写一句…';
    note.value = mark.note || '';
    note.addEventListener('input', () => {
      mark.note = note.value;
      fs().marks = S.marks;
      saveDB();
    });
    body.append(timeBtn, note);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'mark-del';
    del.title = '删除标记';
    del.innerHTML = '<svg class="icon"><use href="#i-x"/></svg>';
    del.addEventListener('click', () => {
      S.marks = S.marks.filter((m) => m.id !== mark.id);
      fs().marks = S.marks;
      saveDB();
      renderMarks();
    });
    item.append(thumb, body, del);
    el.marksList.append(item);
  }
}

function addMark() {
  if (!S.meta) {
    toast('先装载一部片子。', '#i-help');
    return;
  }
  const t = el.video.currentTime || 0;
  if (S.marks.some((m) => Math.abs(m.t - t) < 0.5)) {
    toast('这一帧已经记过了。', '#i-check');
    return;
  }
  const mark = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
    t,
    note: '',
    thumb: S.meta.video ? thumbUrl(S.meta.path, t, 320) : '',
  };
  S.marks.push(mark);
  fs().marks = S.marks;
  saveDB();
  renderMarks();
  toast(`已记下 ${formatTime(t)}。`, '#i-check');
}

// ----------------------------------------------------------------------- AB
function renderAB() {
  const duration = S.duration || S.meta?.duration || 0;
  const hasA = S.ab.a != null && duration > 0;
  const hasB = S.ab.b != null && duration > 0;
  el.abMarkerA.hidden = !hasA;
  el.abMarkerB.hidden = !hasB;
  if (hasA) el.abMarkerA.style.left = `${clamp((S.ab.a / duration) * 100, 0, 100)}%`;
  if (hasB) el.abMarkerB.style.left = `${clamp((S.ab.b / duration) * 100, 0, 100)}%`;
  if (hasA && hasB && S.ab.b > S.ab.a) {
    el.abRange.hidden = false;
    el.abRange.style.left = `${clamp((S.ab.a / duration) * 100, 0, 100)}%`;
    el.abRange.style.width = `${clamp(((S.ab.b - S.ab.a) / duration) * 100, 0, 100)}%`;
  } else {
    el.abRange.hidden = true;
  }
  el.abATime.textContent = hasA ? formatTc(S.ab.a) : '—';
  el.abBTime.textContent = hasB ? formatTc(S.ab.b) : '—';
  el.abBtn.classList.toggle('is-active', S.ab.on);
  el.abToggleBtn.textContent = `循环：${S.ab.on ? '开' : '关'}`;
  el.abToggleBtn.classList.toggle('is-on', S.ab.on);
}

function saveAB() {
  if (!S.meta) return;
  fs().ab = { ...S.ab };
  saveDB();
}

function setA() {
  if (!S.meta) return;
  const t = el.video.currentTime || 0;
  S.ab.a = t;
  if (S.ab.b != null && S.ab.b <= S.ab.a + 0.1) S.ab.b = null;
  saveAB();
  renderAB();
  el.clipStart.value = formatTc(S.ab.a);
  toast(`A 点：${formatTc(t)}`, '#i-check');
}

function setB() {
  if (!S.meta) return;
  const t = el.video.currentTime || 0;
  if (S.ab.a == null) {
    S.ab.a = Math.max(0, t - 10);
    el.clipStart.value = formatTc(S.ab.a);
  }
  if (t <= S.ab.a + 0.1) {
    toast('B 点必须在 A 点之后。', '#i-help');
    return;
  }
  S.ab.b = t;
  saveAB();
  renderAB();
  el.clipEnd.value = formatTc(t);
  toast(`B 点：${formatTc(t)}`, '#i-check');
}

function toggleAB() {
  if (!S.meta) return;
  if (S.ab.a == null && S.ab.b == null) {
    const t = el.video.currentTime || 0;
    S.ab.a = t;
    S.ab.b = Math.min(S.duration || S.meta.duration || t + 15, t + 15);
    S.ab.on = true;
    el.clipStart.value = formatTc(S.ab.a);
    el.clipEnd.value = formatTc(S.ab.b);
    toast('已建立 15 秒 A/B 循环。', '#i-loop');
  } else if (S.ab.b == null) {
    const t = el.video.currentTime || 0;
    S.ab.b = Math.min(S.duration || S.meta.duration || t, Math.max(t, S.ab.a + 1));
    S.ab.on = true;
    el.clipEnd.value = formatTc(S.ab.b);
    toast('A/B 循环已打开。', '#i-loop');
  } else {
    S.ab.on = !S.ab.on;
    toast(S.ab.on ? 'A/B 循环已打开。' : 'A/B 循环已关闭。', '#i-loop');
  }
  saveAB();
  renderAB();
}

function clearAB() {
  S.ab = { a: null, b: null, on: false };
  saveAB();
  renderAB();
  el.clipStart.value = formatTc(0);
  el.clipEnd.value = formatTc(S.duration || S.meta?.duration || 0);
  toast('A/B 区间已清除。', '#i-check');
}

function updateABMarkers() {
  if (!S.meta) return;
  const duration = S.duration || S.meta.duration || 0;
  if (!duration) return;
  if (S.ab.a != null) el.abMarkerA.style.left = `${clamp((S.ab.a / duration) * 100, 0, 100)}%`;
  if (S.ab.b != null) el.abMarkerB.style.left = `${clamp((S.ab.b / duration) * 100, 0, 100)}%`;
}

// ----------------------------------------------------------------- subtitles
function renderSubOffset() {
  el.subOffset.textContent = `${S.subtitle.offset >= 0 ? '+' : ''}${S.subtitle.offset.toFixed(1)}s`;
}

async function loadSubtitleTracks(meta, token) {
  try {
    const data = await api('/api/sidecars', { path: meta.path });
    if (token !== S.loadToken) return;
    S.sidecars = data.sidecars || [];
    S.embedded = data.embedded || [];
    renderSubTracks();
    el.ccBtn.classList.toggle('is-active', S.subtitle.on && (S.sidecars.length || S.embedded.length));
  } catch {
    S.sidecars = [];
    S.embedded = [];
    renderSubTracks();
    el.ccBtn.classList.remove('is-active');
  }
}

function renderSubTracks() {
  el.subtitleTracks.replaceChildren();
  const items = [
    ...S.sidecars.map((s) => ({
      ...s, key: `sc:${s.path}`, label: s.name, tag: s.ext.replace('.', '').toUpperCase(), kindLabel: '外挂',
    })),
    ...S.embedded.map((s) => ({
      ...s, key: `em:${s.index}`, label: `内嵌 ${langName(s.language) || s.language || `#${s.ordinal + 1}`}`,
      tag: codecName(s.codec), kindLabel: '内嵌', title: s.title,
    })),
  ];
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'panel-empty';
    empty.textContent = '没有发现字幕。可以载入本地 .srt / .vtt。';
    el.subtitleTracks.append(empty);
    return;
  }
  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sub-item${S.subtitle.key === item.key ? ' is-active' : ''}`;
    btn.innerHTML = `<span class="track-dot"></span><span class="track-name"></span><span class="track-tag"></span>`;
    btn.querySelector('.track-name').textContent = item.label;
    const small = document.createElement('small');
    small.textContent = item.kindLabel;
    btn.querySelector('.track-name').append(small);
    btn.querySelector('.track-tag').textContent = item.tag;
    btn.title = item.title || item.path || item.label;
    btn.addEventListener('click', () => loadSubtitle(item));
    el.subtitleTracks.append(btn);
  }
}

async function loadSubtitle(track, { silent = false } = {}) {
  if (!S.meta) return;
  const url = track.kind === 'embedded'
    ? `/api/subtitle?path=${encodeURIComponent(S.meta.path)}&index=${track.ordinal ?? track.index}`
    : `/api/subtitle?path=${encodeURIComponent(track.path)}`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const parsed = parseSubtitles(text);
    S.subtitle.cues = parsed.cues;
    S.subtitle.name = track.label || track.name || '字幕';
    S.subtitle.key = track.key || '';
    S.subtitle.on = true;
    S.subtitle.renderKey = '';
    fs().subKey = S.subtitle.key;
    fs().subOn = true;
    saveDB();
    renderSubTracks();
    renderSubOffset();
    el.ccBtn.classList.add('is-active');
    if (!silent) toast(`已载入 ${S.subtitle.name}（${parsed.cues.length} 条）。`, '#i-cc');
    if (!parsed.cues.length) toast('这份字幕是空的。', '#i-help');
  } catch (err) {
    if (!silent) toast(`字幕载入失败：${err.message}`, '#i-help');
  }
}

function autoSelectSubtitle(token) {
  if (token !== S.loadToken || !S.subtitle.on) return;
  const key = fs().subKey;
  const all = [
    ...S.sidecars.map((s) => ({ ...s, key: `sc:${s.path}`, kind: 'sidecar', label: s.name })),
    ...S.embedded.map((s) => ({
      ...s, key: `em:${s.index}`, kind: 'embedded',
      label: `内嵌 ${langName(s.language) || s.language || `#${s.ordinal + 1}`}`,
    })),
  ];
  if (!all.length) return;
  const chosen = all.find((t) => t.key === key) ||
    all.find((t) => /zh|chi|中文|chs|cht/i.test(`${t.name || ''} ${t.language || ''} ${t.label || ''}`)) ||
    all.find((t) => t.kind === 'sidecar') ||
    all.find((t) => !/pgs|dvd_sub/i.test(t.codec || '')) ||
    all[0];
  if (chosen) loadSubtitle(chosen, { silent: true });
}

function toggleSubtitles() {
  if (!S.meta) return;
  if (!S.subtitle.cues.length) {
    const first = S.sidecars[0] || S.embedded[0];
    if (first) {
      loadSubtitle({
        ...first,
        key: S.sidecars[0] ? `sc:${first.path}` : `em:${first.index}`,
        kind: S.sidecars[0] ? 'sidecar' : 'embedded',
        label: first.name || `内嵌 ${first.language || ''}`,
      });
      return;
    }
    toast('这部片子没有字幕。', '#i-help');
    return;
  }
  S.subtitle.on = !S.subtitle.on;
  fs().subOn = S.subtitle.on;
  saveDB();
  el.ccBtn.classList.toggle('is-active', S.subtitle.on);
  updateSubtitles(true);
  toast(S.subtitle.on ? '字幕已打开。' : '字幕已关闭。', '#i-cc');
}

function changeSubOffset(delta) {
  S.subtitle.offset = clamp(S.subtitle.offset + Number(delta || 0), -30, 30);
  fs().subOffset = S.subtitle.offset;
  saveDB();
  renderSubOffset();
  updateSubtitles(true);
}

async function loadLocalSubtitle(file) {
  try {
    let text = await file.text();
    if (/\.srt$/i.test(file.name)) text = srtToVtt(text);
    const parsed = parseSubtitles(text);
    S.subtitle.cues = parsed.cues;
    S.subtitle.name = file.name;
    S.subtitle.key = 'local';
    S.subtitle.on = true;
    S.subtitle.renderKey = '';
    fs().subKey = 'local';
    fs().subOn = true;
    saveDB();
    renderSubTracks();
    el.ccBtn.classList.add('is-active');
    toast(`已载入 ${file.name}（${parsed.cues.length} 条）。`, '#i-cc');
  } catch (err) {
    toast(`字幕读取失败：${err.message}`, '#i-help');
  }
}

// --------------------------------------------------------------- tracks / info
function renderInfo(meta) {
  const rows = [
    ['容器', `${(meta.ext || '').replace('.', '').toUpperCase()} · ${(meta.format || '').split(',')[0]}`],
    ['画面', meta.video ? `${codecName(meta.video.codec)} ${meta.video.width}×${meta.video.height} ${meta.video.fps || '—'}fps` : '纯音频'],
    ['声音', meta.audio?.length ? `${codecName(meta.audio[0].codec)} · ${meta.audio[0].channels}ch · ${Math.round((meta.audio[0].sampleRate || 0) / 1000)}kHz` : '无音轨'],
    ['体积', `${fmtSize(meta.size)} · ${fmtBitrate(meta.bitrate)}`],
  ];
  el.mediaInfo.replaceChildren();
  for (const [label, value] of rows) {
    const s = document.createElement('span');
    s.textContent = label;
    const b = document.createElement('b');
    b.textContent = value;
    b.title = value;
    el.mediaInfo.append(s, b);
  }
}

function renderAudioTracks(meta) {
  el.audioTracks.replaceChildren();
  if (!meta.audio?.length) {
    const empty = document.createElement('div');
    empty.className = 'panel-empty';
    empty.textContent = '没有音轨。';
    el.audioTracks.append(empty);
    return;
  }
  for (const track of meta.audio) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `track-item${track.ordinal === S.audioOrdinal ? ' is-active' : ''}`;
    btn.innerHTML = `<span class="track-dot"></span><span class="track-name"></span><span class="track-tag"></span>`;
    const name = btn.querySelector('.track-name');
    name.textContent = `音轨 ${track.ordinal + 1}`;
    const small = document.createElement('small');
    small.textContent = [langName(track.language), track.title].filter(Boolean).join(' · ');
    name.append(small);
    btn.querySelector('.track-tag').textContent = codecName(track.codec);
    btn.title = `${codecName(track.codec)} · ${fmtChannels(track.channels)} · ${Math.round((track.sampleRate || 0) / 1000)}kHz`;
    btn.addEventListener('click', () => switchAudio(track.ordinal));
    el.audioTracks.append(btn);
  }
}

async function switchAudio(ordinal) {
  if (!S.meta || ordinal === S.audioOrdinal) return;
  S.audioOrdinal = ordinal;
  renderAudioTracks(S.meta);
  const start = el.video.currentTime || 0;
  if (S.meta.native && ordinal === (S.meta.audioDefault ?? 0)) {
    setSource(mediaUrl(S.meta.path), 'direct', { start, autoplay: true });
    toast(`已切到音轨 ${ordinal + 1}。`, '#i-check');
    return;
  }
  toast(`正在切换音轨 ${ordinal + 1}…`, '#i-reel');
  await prepareAndPlay({
    force: false,
    start,
    autoplay: true,
    audio: ordinal,
  });
}

// --------------------------------------------------------------------- output
function updateClipFields() {
  if (S.ab.a != null) el.clipStart.value = formatTc(S.ab.a);
  if (S.ab.b != null) el.clipEnd.value = formatTc(S.ab.b);
  else if (S.meta?.duration) el.clipEnd.value = formatTc(S.meta.duration);
}

async function submitClip(event) {
  event.preventDefault();
  if (!S.meta) { toast('先装载一部片子。', '#i-help'); return; }
  const start = parseTc(el.clipStart.value);
  const end = parseTc(el.clipEnd.value);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start + 0.05) {
    toast('入点和出点不成立。', '#i-help');
    return;
  }
  el.clipProgress.hidden = false;
  el.clipResult.hidden = true;
  el.clipFill.style.width = '0%';
  el.clipPct.textContent = '0%';
  el.clipMsg.textContent = '提交中…';
  el.clipSubmit.disabled = true;
  try {
    const job = await postJson('/api/clip', {
      path: S.meta.path,
      start,
      end,
      mode: S.clipMode,
      name: el.clipName.value.trim() || stem(S.meta.name),
    });
    S.clipJob = job;
    if (job.status === 'done') {
      finishClip(job);
    } else {
      pollClip(job.id);
    }
  } catch (err) {
    el.clipSubmit.disabled = false;
    el.clipProgress.hidden = true;
    toast(`导出失败：${err.message}`, '#i-help');
  }
}

function pollClip(id) {
  clearTimeout(S.clipTimer);
  const step = async () => {
    let job;
    try {
      job = await api('/api/job', { id });
    } catch (err) {
      el.clipSubmit.disabled = false;
      toast(`导出状态丢失：${err.message}`, '#i-help');
      return;
    }
    if (job.status === 'done') { finishClip(job); return; }
    if (job.status === 'error') {
      el.clipSubmit.disabled = false;
      el.clipProgress.hidden = true;
      toast(`导出失败：${job.error || job.message}`, '#i-help');
      return;
    }
    if (job.status === 'cancelled') {
      el.clipSubmit.disabled = false;
      el.clipProgress.hidden = true;
      return;
    }
    const pct = Math.round(clamp(Number(job.progress) || 0, 0, 1) * 100);
    el.clipFill.style.width = `${pct}%`;
    el.clipPct.textContent = `${pct}%`;
    el.clipMsg.textContent = job.message || '导出中';
    S.clipTimer = setTimeout(step, 700);
  };
  step();
}

function finishClip(job) {
  el.clipSubmit.disabled = false;
  el.clipProgress.hidden = true;
  el.clipResult.hidden = false;
  el.clipResultName.textContent = job.outputPath ? basename(job.outputPath) : (job.title || '已导出');
  S.clipResultPath = job.outputPath || '';
  el.clipDownload.href = job.download || '#';
  el.clipDownload.toggleAttribute('disabled', !job.download);
  toast('片段已导出到 exports 文件夹。', '#i-export');
}

async function captureStill() {
  if (!S.meta?.video) {
    toast('纯音频没有画面可截。', '#i-help');
    return;
  }
  const w = el.video.videoWidth;
  const h = el.video.videoHeight;
  if (!w || !h) {
    toast('画面还没有准备好。', '#i-help');
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(el.video, 0, 0, w, h);
  const time = formatTime(el.video.currentTime || 0).replace(/:/g, '-');
  const name = `reel_${stem(S.meta.name)}_${time}.png`;
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    toast(`已截取 ${name}`, '#i-camera');
  }, 'image/png');
}

async function revealPath(path) {
  if (!path) { toast('没有可显示的路径。', '#i-help'); return; }
  try {
    await fetch('/api/reveal', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
  } catch {
    toast('无法打开资源管理器。', '#i-help');
  }
}

async function shutdown() {
  if (!window.confirm('退出 REEL？本地服务会停止。')) return;
  try {
    await fetch('/api/shutdown', { method: 'POST' });
  } catch { /* ignore */ }
  toast('REEL 已停止。可以关闭这个窗口了。', '#i-reel');
  setTimeout(() => { try { window.close(); } catch { /* ignore */ } }, 350);
}

// --------------------------------------------------------------------- events
function bindEvents() {
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', closePopovers);
  window.addEventListener('beforeunload', () => {
    savePosition(true);
    saveDBNow();
  });

  el.video.addEventListener('play', onVideoPlay);
  el.video.addEventListener('pause', onVideoPause);
  el.video.addEventListener('ended', onVideoEnded);
  el.video.addEventListener('error', onVideoError);
  el.video.addEventListener('loadedmetadata', onLoadedMetadata);
  el.video.addEventListener('canplay', () => {
    if (S.pendingAutoplay) {
      S.pendingAutoplay = false;
      safePlay();
    }
  });
  el.video.addEventListener('timeupdate', () => {
    if (!S.scrubbing) updateProgressUI();
    updateSubtitles();
    checkAB();
  });
  el.video.addEventListener('progress', updateBuffer);
  el.video.addEventListener('volumechange', updateMuteIcon);
  el.video.addEventListener('ratechange', () => {
    el.speedBtn.textContent = `${el.video.playbackRate}×`;
  });
  el.filePicker.addEventListener('change', () => {
    const files = [...(el.filePicker.files || [])];
    el.filePicker.value = '';
    if (files.length) handleDroppedFiles(files);
  });
  let dragDepth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    el.dropVeil.hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) el.dropVeil.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    el.dropVeil.hidden = true;
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) handleDroppedFiles(files);
  });
  let screenClickTimer = null;
  el.screen.addEventListener('click', (e) => {
    if (!S.meta) return;
    if (e.target.closest('button, .prepare-overlay, .screen-error')) return;
    clearTimeout(screenClickTimer);
    screenClickTimer = setTimeout(() => togglePlay(), 210);
  });
  el.screen.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, .prepare-overlay, .screen-error')) return;
    clearTimeout(screenClickTimer);
    toggleFullscreen();
  });

  el.locations.addEventListener('click', onPlaceClick);
  el.drives.addEventListener('click', onPlaceClick);
  el.crumbs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-path]');
    if (btn) loadDir(btn.dataset.path);
  });
  el.btnUp.addEventListener('click', () => {
    if (S.browse?.parent) loadDir(S.browse.parent);
    else toast('已经在最上层。', '#i-help');
  });
  el.search.addEventListener('input', () => {
    S.filter = el.search.value;
    renderEntries();
  });
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (S.browse) renderCrumbs(S.browse);
    }, 180);
  });
  el.fileGrid.addEventListener('click', onCardClick);
  el.recentList.addEventListener('click', (e) => {
    const card = e.target.closest('.recent-card');
    if (!card) return;
    const queue = DB.recent.map((item) => ({ path: item.path, name: item.name, kind: item.kind }));
    openMedia(card.dataset.path, { queue, resume: true, autoplay: true });
  });

  el.scrub.addEventListener('pointerdown', (e) => {
    if (!S.meta) return;
    S.scrubbing = true;
    el.scrub.setPointerCapture?.(e.pointerId);
    seekFromClientX(e.clientX);
    el.scrubHover.hidden = true;
  });
  el.scrub.addEventListener('pointermove', (e) => {
    if (!S.meta) return;
    if (S.scrubbing) seekFromClientX(e.clientX);
    else updateHover(e);
  });
  const endScrub = () => {
    if (!S.scrubbing) return;
    S.scrubbing = false;
    savePosition(true);
  };
  el.scrub.addEventListener('pointerup', endScrub);
  el.scrub.addEventListener('pointercancel', endScrub);
  el.scrub.addEventListener('pointerleave', () => {
    if (!S.scrubbing) el.scrubHover.hidden = true;
  });

  el.volume.addEventListener('input', () => {
    const v = clamp(Number(el.volume.value), 0, 1);
    el.video.volume = v;
    el.video.muted = v === 0;
    DB.settings.volume = v;
    DB.settings.muted = el.video.muted;
    updateMuteIcon();
    saveDB();
  });
  el.preservePitch.addEventListener('change', () => {
    DB.settings.preservePitch = el.preservePitch.checked;
    el.video.preservesPitch = el.preservePitch.checked;
    saveDB();
  });
  el.tapeStop.addEventListener('change', () => {
    DB.settings.tapeStop = el.tapeStop.checked;
    saveDB();
  });
  el.subFile.addEventListener('change', () => {
    const file = el.subFile.files?.[0];
    if (file) loadLocalSubtitle(file);
    el.subFile.value = '';
  });
  el.subSize.addEventListener('input', () => {
    const value = Number(el.subSize.value) || 22;
    DB.settings.subSize = value;
    document.documentElement.style.setProperty('--sub-size', `${value}px`);
    el.subSizeVal.textContent = String(value);
    saveDB();
  });
  el.notes.addEventListener('input', () => {
    if (!S.meta) return;
    fs().note = el.notes.value;
    saveDB();
  });
  el.addMark.addEventListener('click', addMark);
  el.clipForm.addEventListener('submit', submitClip);
  el.clipReveal.addEventListener('click', () => revealPath(S.clipResultPath));
  el.btnStill.addEventListener('click', captureStill);
  el.prepareCancel.addEventListener('click', cancelPrepare);
  el.errorRetry.addEventListener('click', () => {
    hideError();
    if (S.meta) (S.errorAction || (() => prepareAndPlay({ force: true, start: 0, autoplay: true })))();
    else setView('library');
  });
  el.helpModal.addEventListener('click', (e) => {
    if (e.target === el.helpModal) closeHelp();
  });
  el.logTabs.forEach((tab) => tab.addEventListener('click', () => selectTab(tab.dataset.tab)));
  el.speedButtons.forEach((btn) => btn.addEventListener('click', () => {
    setRate(Number(btn.dataset.rate));
    closePopovers();
    toast(`播放速度 ${btn.dataset.rate}×`, '#i-check');
  }));
  el.clipModes.forEach((btn) => btn.addEventListener('click', () => {
    S.clipMode = btn.dataset.mode;
    el.clipModes.forEach((b) => b.classList.toggle('is-active', b === btn));
  }));
  el.scrub.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); seekBy(-5); }
    if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); seekBy(5); }
    if (e.key === 'Home') { e.preventDefault(); seek(0); }
    if (e.key === 'End') { e.preventDefault(); seek((S.duration || 0) - 0.1); }
  });
}

function onPlaceClick(e) {
  const btn = e.target.closest('.place-btn');
  if (btn?.dataset.path) loadDir(btn.dataset.path);
}

function onCardClick(e) {
  const card = e.target.closest('.media-card');
  if (!card) return;
  const entry = S.mediaQueue.find((item) => item.path === card.dataset.path);
  if (card.classList.contains('is-folder')) {
    loadDir(card.dataset.path);
    return;
  }
  const queue = S.mediaQueue.length ? S.mediaQueue : (entry ? [entry] : []);
  openMedia(card.dataset.path, { queue, resume: true, autoplay: true });
}

function onDocumentClick(e) {
  const nav = e.target.closest('[data-nav]');
  if (nav) {
    e.preventDefault();
    setView(nav.dataset.nav === 'library' ? 'library' : 'player');
    closePopovers();
    return;
  }
  const tab = e.target.closest('[data-tab]');
  if (tab) { selectTab(tab.dataset.tab); return; }
  const act = e.target.closest('[data-action]');
  if (act) {
    e.preventDefault();
    runAction(act.dataset.action, act);
  }
  if (!e.target.closest('.popover') && !e.target.closest('[data-action="speed"]') && !e.target.closest('[data-action="more"]')) {
    closePopovers();
  }
}

function runAction(action, node) {
  switch (action) {
    case 'theme': {
      const next = document.documentElement.dataset.theme === 'night' ? 'day' : 'night';
      applyTheme(next);
      closePopovers();
      break;
    }
    case 'help': toggleHelp(); break;
    case 'toggle-logbook': toggleLogbook(); break;
    case 'toggle-play': togglePlay(); break;
    case 'prev': playQueue(-1); break;
    case 'next': playQueue(1); break;
    case 'back': seekBy(-10); break;
    case 'fwd': seekBy(10); break;
    case 'mute': {
      el.video.muted = !el.video.muted;
      DB.settings.muted = el.video.muted;
      saveDB();
      updateMuteIcon();
      break;
    }
    case 'speed': togglePopover(el.speedPop, node); break;
    case 'more': togglePopover(el.morePop, node); break;
    case 'ab': toggleAB(); break;
    case 'cc': toggleSubtitles(); break;
    case 'pip': togglePip(); break;
    case 'fullscreen': toggleFullscreen(); break;
    case 'reveal': revealPath(S.meta?.path); break;
    case 'shutdown': shutdown(); break;
    case 'set-a': setA(); break;
    case 'set-b': setB(); break;
    case 'ab-clear': clearAB(); break;
    case 'ab-toggle': toggleAB(); break;
    case 'sub-offset': changeSubOffset(Number(node.dataset.delta || 0)); break;
    case 'pick-file': el.filePicker.click(); break;
    case 'reload': location.reload(); break;
    case 'clear-filter':
      S.filter = '';
      el.search.value = '';
      renderEntries();
      break;
    case 'empty-home': {
      const first = S.system?.locations?.[0]?.path;
      if (first) loadDir(first);
      break;
    }
    default: break;
  }
}

function playQueue(delta) {
  if (!S.queue.length) { toast('没有可切换的队列。', '#i-help'); return; }
  let index = S.queue.findIndex((item) => item.path === S.meta?.path);
  if (index < 0) index = S.queueIndex;
  const next = index + delta;
  if (next < 0 || next >= S.queue.length) {
    toast(delta > 0 ? '已经是最后一部。' : '已经是第一部。', '#i-help');
    return;
  }
  openMedia(S.queue[next].path, { queue: S.queue, resume: false, autoplay: true });
}

function selectTab(name) {
  for (const tab of el.logTabs) {
    const active = tab.dataset.tab === name;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  for (const panel of el.logPanels) {
    const active = panel.dataset.panel === name;
    panel.classList.toggle('is-active', active);
    panel.hidden = !active;
  }
}

function toggleLogbook() {
  if (window.innerWidth <= 980) {
    el.body.classList.toggle('logbook-open');
    if (!S.meta) setView('player');
  } else {
    el.body.classList.toggle('logbook-closed');
  }
  el.railLogbook.classList.toggle('is-active', isLogbookOpen());
}

function isLogbookOpen() {
  if (window.innerWidth <= 980) return el.body.classList.contains('logbook-open');
  return !el.body.classList.contains('logbook-closed');
}

function toggleHelp() {
  if (el.helpModal.hidden) {
    el.helpModal.hidden = false;
    $('.modal-sheet button', el.helpModal)?.focus();
  } else {
    closeHelp();
  }
}

function closeHelp() { el.helpModal.hidden = true; }

function togglePopover(pop, anchor) {
  if (!pop.hidden) { pop.hidden = true; return; }
  closePopovers();
  pop.hidden = false;
  const rect = anchor.getBoundingClientRect();
  const width = pop.offsetWidth;
  const height = pop.offsetHeight;
  let left = Math.min(window.innerWidth - width - 12, Math.max(12, rect.right - width));
  let top = rect.bottom + 8;
  if (top + height > window.innerHeight - 12) top = rect.top - height - 8;
  pop.style.left = `${left}px`;
  pop.style.top = `${Math.max(12, top)}px`;
}

function closePopovers() {
  el.speedPop.hidden = true;
  el.morePop.hidden = true;
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen?.();
  } else {
    el.screen.requestFullscreen?.().catch(() => toast('无法进入全屏。', '#i-help'));
  }
}

async function togglePip() {
  if (!S.meta?.video) { toast('纯音频不支持画中画。', '#i-help'); return; }
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else await el.video.requestPictureInPicture();
  } catch {
    toast('浏览器拒绝了画中画。', '#i-help');
  }
}

function onLoadedMetadata() {
  const d = Number.isFinite(el.video.duration) && el.video.duration > 0
    ? el.video.duration
    : (S.meta?.duration || 0);
  S.duration = d;
  const start = clamp(S.pendingStart || 0, 0, Math.max(0, d - 0.05));
  if (start > 0.01) {
    try { el.video.currentTime = start; } catch { /* ignore */ }
  }
  S.pendingStart = 0;
  el.tcDur.textContent = formatTime(d);
  updateProgressUI();
  renderAB();
  if (!el.clipEnd.value || parseTc(el.clipEnd.value) <= 0) el.clipEnd.value = formatTc(d);
  el.video.playbackRate = DB.settings.rate;
  el.video.preservesPitch = !!DB.settings.preservePitch;
  if (S.pendingAutoplay) {
    S.pendingAutoplay = false;
    safePlay();
  }
}

function updateHover(e) {
  const duration = S.duration || S.meta?.duration || 0;
  if (!duration || !S.meta) { el.scrubHover.hidden = true; return; }
  const rect = el.scrub.getBoundingClientRect();
  const ratio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  const t = ratio * duration;
  const x = clamp(e.clientX - rect.left, 66, rect.width - 66);
  el.scrubHover.style.left = `${x}px`;
  el.scrubHoverTime.textContent = formatTime(t);
  el.scrubHover.hidden = false;
  el.scrubHoverImg.style.display = S.meta.video ? 'block' : 'none';
  if (!S.meta.video) return;
  clearTimeout(S.hoverTimer);
  const token = ++S.hoverToken;
  S.hoverTimer = setTimeout(() => {
    const url = thumbUrl(S.meta.path, t, 280);
    const pre = new Image();
    pre.onload = () => {
      if (token !== S.hoverToken) return;
      el.scrubHoverImg.src = url;
    };
    pre.src = url;
  }, 110);
}

// ------------------------------------------------------------------- keyboard
function onKeyDown(e) {
  const target = e.target;
  const typing = target instanceof HTMLElement && (
    target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' || target.isContentEditable
  );
  if (e.key === 'Escape') {
    if (!el.helpModal.hidden) { closeHelp(); return; }
    if (!el.speedPop.hidden || !el.morePop.hidden) { closePopovers(); return; }
    if (el.body.classList.contains('logbook-open')) { el.body.classList.remove('logbook-open'); return; }
    if (document.fullscreenElement) document.exitFullscreen?.();
    return;
  }
  if (typing) return;
  if (e.ctrlKey || e.metaKey) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); playQueue(-1); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); playQueue(1); return; }
    if (e.key === '1') { e.preventDefault(); setView('library'); return; }
    if (e.key === '2') { e.preventDefault(); setView('player'); return; }
    return;
  }
  if (e.altKey) return;
  if (target instanceof HTMLElement && target.closest('button') && (e.key === ' ' || e.key === 'Enter')) {
    return;
  }
  const key = e.key;
  if (key === ' ' || key === 'k' || key === 'K') {
    e.preventDefault();
    togglePlay();
  } else if (key === 'ArrowLeft') {
    e.preventDefault(); seekBy(-10);
  } else if (key === 'ArrowRight') {
    e.preventDefault(); seekBy(10);
  } else if (key === 'j' || key === 'J') {
    e.preventDefault(); seekBy(-30);
  } else if (key === 'l' || key === 'L') {
    e.preventDefault(); seekBy(30);
  } else if (key === 'ArrowUp') {
    e.preventDefault();
    el.volume.value = String(clamp(Number(el.volume.value) + 0.05, 0, 1));
    el.volume.dispatchEvent(new Event('input'));
  } else if (key === 'ArrowDown') {
    e.preventDefault();
    el.volume.value = String(clamp(Number(el.volume.value) - 0.05, 0, 1));
    el.volume.dispatchEvent(new Event('input'));
  } else if (/^[0-9]$/.test(key)) {
    e.preventDefault();
    seek((S.duration || S.meta?.duration || 0) * (Number(key) / 10));
  } else if (key === 'm' || key === 'M') {
    e.preventDefault();
    if (e.shiftKey) {
      el.video.muted = !el.video.muted;
      DB.settings.muted = el.video.muted;
      saveDB();
      updateMuteIcon();
    } else addMark();
  } else if (key === '[') {
    e.preventDefault(); setA();
  } else if (key === ']') {
    e.preventDefault(); setB();
  } else if (key === 'r' || key === 'R') {
    e.preventDefault(); toggleAB();
  } else if (key === 'c' || key === 'C') {
    e.preventDefault(); toggleSubtitles();
  } else if (key === ',') {
    e.preventDefault(); changeSubOffset(-0.5);
  } else if (key === '.') {
    e.preventDefault(); changeSubOffset(0.5);
  } else if (key === 's' || key === 'S') {
    e.preventDefault(); captureStill();
  } else if (key === 'f' || key === 'F') {
    e.preventDefault(); toggleFullscreen();
  } else if (key === 'p' || key === 'P') {
    e.preventDefault(); togglePip();
  } else if (key === 't' || key === 'T') {
    e.preventDefault();
    applyTheme(document.documentElement.dataset.theme === 'night' ? 'day' : 'night');
  } else if (key === '?') {
    e.preventDefault(); toggleHelp();
  } else if (key === '/') {
    e.preventDefault();
    setView('library');
    el.search.focus();
    el.search.select();
  } else if (key === 'Backspace') {
    if (S.view === 'library') {
      e.preventDefault();
      if (S.browse?.parent) loadDir(S.browse.parent);
    }
  } else if (key === 'Home') {
    e.preventDefault(); seek(0);
  } else if (key === 'End') {
    e.preventDefault(); seek((S.duration || 0) - 0.1);
  }
}

// ---------------------------------------------------------------------- loop
let lastTick = 0;
function tick(ts) {
  if (ts - lastTick > 33) {
    lastTick = ts;
    if (S.meta) {
      if (!S.scrubbing) updateProgressUI();
      updateSubtitles();
      checkAB();
    }
  }
  if (S.playing) savePosition();
  if (scope.ready) scope.draw(!!S.playing);
  else scope.paintIdle();
  requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------- boot
function showLibraryEmpty(message) {
  el.empty.hidden = false;
  el.empty.querySelector('h3').textContent = message || '没有可读取的卷宗。';
  el.empty.querySelector('p').textContent = S.system?.remote
    ? '请在飞牛「应用设置 → 授权目录」中授权媒体文件夹，然后重新读取。'
    : '确认文件夹存在，或换一个磁盘。';
  const button = el.empty.querySelector('button');
  if (button) {
    button.textContent = S.system?.remote ? '重新读取授权目录' : '打开视频文件夹';
    button.dataset.action = S.system?.remote ? 'reload' : 'empty-home';
    button.dataset.nav = '';
  }
  el.fileGrid.replaceChildren();
  el.libraryStatus.hidden = true;
}

function updateRecent() {
  if (S.view === 'library') renderRecent();
}

// Kick off.
requestAnimationFrame(tick);
init();
