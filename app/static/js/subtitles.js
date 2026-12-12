// Minimal, dependency-free SRT / WebVTT parsing for REEL.

const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ',
};

export function decodeEntities(text) {
  return text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] || m);
}

export function stripTags(text) {
  return decodeEntities(text.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ''));
}

function parseTimestamp(value) {
  const m = value.trim().match(/(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?/);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  const ms = Number((m[4] || '0').padEnd(3, '0'));
  return h * 3600 + min * 60 + sec + ms / 1000;
}

export function srtToVtt(text) {
  const body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  return `WEBVTT\n\n${body.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`;
}

export function parseSubtitles(text) {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const isVtt = /^WEBVTT/.test(src.trimStart());
  const blocks = src.split(/\n{2,}/);
  const cues = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    if (/^WEBVTT/.test(lines[0]) || /^NOTE\b/.test(lines[0]) || /^STYLE\b/.test(lines[0])) continue;
    const timeIndex = lines.findIndex((l) => l.includes('-->'));
    if (timeIndex < 0) continue;
    const timing = lines[timeIndex].split('-->');
    if (timing.length < 2) continue;
    const start = parseTimestamp(timing[0]);
    const end = parseTimestamp(timing[1].trim().split(/\s+/)[0]);
    if (start == null || end == null) continue;
    const body = lines.slice(timeIndex + 1).join('\n').trim();
    if (!body) continue;
    cues.push({
      start,
      end,
      text: stripTags(body),
      raw: body,
      id: lines[0].includes('-->') ? '' : lines[0],
    });
  }
  cues.sort((a, b) => a.start - b.start);
  return { cues, isVtt };
}

export function activeCues(cues, time, offset = 0) {
  const t = time - offset;
  const out = [];
  for (const cue of cues) {
    if (cue.start <= t && t < cue.end) out.push(cue);
    else if (cue.start > t) break;
  }
  return out;
}

export function formatTime(seconds, withHours = true) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return withHours || h > 0 ? `${String(h).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatTc(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const ms = Math.round((seconds - Math.floor(seconds)) * 1000);
  return `${formatTime(seconds)}.${String(ms).padStart(3, '0')}`;
}

export function parseTc(value) {
  if (typeof value === 'number') return value;
  const text = String(value || '').trim();
  if (!text) return NaN;
  const parts = text.split(':').map((p) => p.trim());
  let h = 0, m = 0, s = 0;
  if (parts.length === 3) [h, m, s] = parts.map(Number);
  else if (parts.length === 2) [m, s] = parts.map(Number);
  else s = Number(parts[0]);
  if (![h, m, s].every(Number.isFinite)) return NaN;
  return h * 3600 + m * 60 + s;
}
