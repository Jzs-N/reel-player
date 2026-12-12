"""Media probing, compatibility decisions, thumbnails and background jobs for REEL."""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP_DIR = Path(__file__).resolve().parent


def _bin_dir():
    env = os.environ.get("REEL_BIN_DIR")
    if env:
        return Path(env)
    local = APP_DIR / "bin"
    if local.is_dir():
        return local
    return ROOT / "bin"


BIN = _bin_dir()
CACHE = Path(os.environ.get("REEL_DATA_DIR") or (ROOT / "cache"))
EXPORTS = Path(os.environ.get("REEL_EXPORT_DIR") or (ROOT / "exports"))
FFMPEG = BIN / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
FFPROBE = BIN / ("ffprobe.exe" if os.name == "nt" else "ffprobe")
CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0

VIDEO_EXT = {
    ".mp4", ".m4v", ".mov", ".mkv", ".webm", ".avi", ".wmv", ".flv", ".f4v",
    ".mpg", ".mpeg", ".m2v", ".ts", ".m2ts", ".mts", ".vob", ".ogv", ".rm",
    ".rmvb", ".3gp", ".3g2", ".asf", ".divx", ".xvid", ".dv", ".mxf", ".wtv",
    ".nut", ".y4m", ".h264", ".h265", ".hevc", ".av1", ".vp9",
}
AUDIO_EXT = {
    ".mp3", ".m4a", ".aac", ".flac", ".wav", ".wave", ".ogg", ".oga", ".opus",
    ".wma", ".ape", ".alac", ".aiff", ".aif", ".aifc", ".dsf", ".dff", ".mka",
    ".m4b", ".m4p", ".amr", ".ac3", ".eac3", ".dts", ".m3u", ".wv", ".tta",
    ".spx", ".ra", ".au", ".snd", ".caf", ".w64", ".rf64",
}
MEDIA_EXT = VIDEO_EXT | AUDIO_EXT
SUB_EXT = {".srt", ".vtt", ".ass", ".ssa"}

NATIVE_AUDIO = {
    ".mp3": {"mp3"},
    ".m4a": {"aac"},
    ".aac": {"aac"},
    ".flac": {"flac"},
    ".wav": {"pcm_s16le", "pcm_s24le", "pcm_s32le", "pcm_f32le", "pcm_u8", "pcm_s16be", "pcm_s24be", "pcm_s32be"},
    ".wave": {"pcm_s16le", "pcm_s24le", "pcm_s32le", "pcm_f32le", "pcm_u8", "pcm_s16be", "pcm_s24be", "pcm_s32be"},
    ".ogg": {"vorbis", "opus"},
    ".oga": {"vorbis", "opus"},
    ".opus": {"opus"},
    ".webm": {"opus", "vorbis"},
    ".weba": {"opus", "vorbis"},
}


def _run(cmd, timeout=30):
    try:
        p = subprocess.run(
            [str(c) for c in cmd],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout,
            creationflags=CREATE_NO_WINDOW,
        )
        return p.returncode, p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")
    except Exception as exc:  # noqa: BLE001
        return -1, "", str(exc)


def ffmpeg_info():
    if not FFMPEG.exists():
        return {"available": False, "version": None}
    code, out, _ = _run([FFMPEG, "-version"], timeout=10)
    first = out.splitlines()[0] if out else ""
    m = re.search(r"ffmpeg version ([^\s]+)", first)
    return {"available": code == 0, "version": m.group(1) if m else first[:80]}


def _fraction(value):
    try:
        if not value or value == "0/0":
            return 0.0
        a, b = value.split("/")
        return round(float(a) / float(b), 3) if float(b) else 0.0
    except Exception:  # noqa: BLE001
        return 0.0


def _num(value, default=0):
    try:
        return float(value)
    except Exception:  # noqa: BLE001
        return default


def _int(value, default=0):
    try:
        return int(float(value))
    except Exception:  # noqa: BLE001
        return default


def _clean(value):
    if value is None:
        return ""
    return str(value).strip()


def probe_file(path, use_cache=True):
    path = os.path.abspath(str(path))
    try:
        st = os.stat(path)
    except OSError as exc:
        raise FileNotFoundError(str(exc)) from exc
    key = (path, st.st_mtime_ns, st.st_size)
    if use_cache:
        with _PROBE_LOCK:
            hit = _PROBE_CACHE.get(key)
        if hit:
            return hit
    code, out, err = _run(
        [FFPROBE, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
        timeout=45,
    )
    if code != 0 or not out.strip():
        raise ValueError(err.strip().splitlines()[-1] if err.strip() else "无法解析该文件")
    data = json.loads(out)
    fmt = data.get("format") or {}
    streams = data.get("streams") or []
    video = None
    audios = []
    subs = []
    covers = []
    for s in streams:
        ctype = s.get("codec_type")
        disp = s.get("disposition") or {}
        if ctype == "video":
            if disp.get("attached_pic"):
                covers.append(s)
            elif video is None:
                video = s
        elif ctype == "audio":
            audios.append(s)
        elif ctype == "subtitle":
            subs.append(s)

    def tags(s):
        return s.get("tags") or {}

    def lang(s):
        return _clean(tags(s).get("language")) or "—"

    audio_tracks = []
    for i, s in enumerate(audios):
        audio_tracks.append({
            "ordinal": i,
            "index": _int(s.get("index")),
            "codec": _clean(s.get("codec_name")) or "unknown",
            "codecLong": _clean(s.get("codec_long_name")),
            "channels": _int(s.get("channels")),
            "channelLayout": _clean(s.get("channel_layout")),
            "sampleRate": _int(s.get("sample_rate")),
            "bitrate": _int(s.get("bit_rate")),
            "language": lang(s),
            "title": _clean(tags(s).get("title")),
            "default": bool((s.get("disposition") or {}).get("default")),
        })
    subtitle_tracks = []
    for i, s in enumerate(subs):
        subtitle_tracks.append({
            "ordinal": i,
            "index": _int(s.get("index")),
            "codec": _clean(s.get("codec_name")),
            "language": lang(s),
            "title": _clean(tags(s).get("title")),
            "default": bool((s.get("disposition") or {}).get("default")),
        })

    ext = Path(path).suffix.lower()
    duration = _num(fmt.get("duration"))
    if duration <= 0 and video:
        duration = _num(video.get("duration"))
    meta = {
        "path": path,
        "name": os.path.basename(path),
        "dir": os.path.dirname(path),
        "ext": ext,
        "size": st.st_size,
        "mtime": st.st_mtime,
        "mtimeNs": st.st_mtime_ns,
        "duration": round(duration, 3),
        "format": _clean(fmt.get("format_name")),
        "formatLong": _clean(fmt.get("format_long_name")),
        "bitrate": _int(fmt.get("bit_rate")),
        "tags": {
            "title": _clean((fmt.get("tags") or {}).get("title")),
            "artist": _clean((fmt.get("tags") or {}).get("artist")),
            "album": _clean((fmt.get("tags") or {}).get("album")),
            "date": _clean((fmt.get("tags") or {}).get("date")),
        },
        "video": None,
        "audio": audio_tracks,
        "subtitles": subtitle_tracks,
        "hasCover": bool(covers),
        "audioDefault": next((a["ordinal"] for a in audio_tracks if a["default"]), 0),
    }
    if video:
        meta["video"] = {
            "index": _int(video.get("index")),
            "codec": _clean(video.get("codec_name")) or "unknown",
            "codecLong": _clean(video.get("codec_long_name")),
            "profile": _clean(video.get("profile")),
            "width": _int(video.get("width")),
            "height": _int(video.get("height")),
            "fps": _fraction(video.get("avg_frame_rate") or video.get("r_frame_rate")),
            "pixFmt": _clean(video.get("pix_fmt")),
            "bitrate": _int(video.get("bit_rate")),
            "language": lang(video),
        }
    playability(meta)
    with _PROBE_LOCK:
        if len(_PROBE_CACHE) > 240:
            _PROBE_CACHE.clear()
        _PROBE_CACHE[key] = meta
    return meta


def playability(meta):
    ext = meta["ext"]
    video = meta.get("video")
    auds = meta.get("audio") or []
    audio_codecs = {a["codec"] for a in auds}
    if video:
        if ext in {".mp4", ".m4v", ".mov"}:
            good_video = video["codec"] in {"h264"} and video.get("pixFmt") in {"yuv420p", "yuvj420p", "nv12"}
            good_audio = all(c in {"aac", "mp3"} for c in audio_codecs)
            if good_video and good_audio:
                meta.update(native=True, nativeReason="H.264 / AAC 原生直放", modeHint="direct")
                return
        elif ext == ".webm":
            good_video = video["codec"] in {"vp8", "vp9", "av1"}
            good_audio = all(c in {"opus", "vorbis"} for c in audio_codecs)
            if good_video and good_audio:
                meta.update(native=True, nativeReason="WebM 原生直放", modeHint="direct")
                return
        if video["codec"] in {"h264"} and all(c in {"aac", "mp3"} for c in audio_codecs):
            meta.update(native=False, nativeReason=f"{ext.upper().lstrip('.')} 容器需转封装", modeHint="remux")
        else:
            meta.update(native=False, nativeReason=f"{video['codec'].upper()} / {ext.upper().lstrip('.')} 需转码", modeHint="transcode")
        return
    if not auds:
        meta.update(native=False, nativeReason="没有可播放的音频流", modeHint="transcode")
        return
    allowed = NATIVE_AUDIO.get(ext)
    if allowed and all(a["codec"] in allowed for a in auds):
        meta.update(native=True, nativeReason="音频原生直放", modeHint="direct")
    elif all(a["codec"] in {"aac", "mp3"} for a in auds):
        meta.update(native=False, nativeReason="容器需转封装", modeHint="remux")
    else:
        meta.update(native=False, nativeReason=f"{auds[0]['codec'].upper()} 需转码", modeHint="transcode")


_PROBE_CACHE = {}
_PROBE_LOCK = threading.Lock()


def cache_key(*parts):
    h = hashlib.sha1()
    for p in parts:
        h.update(str(p).encode("utf-8", "replace"))
        h.update(b"\x00")
    return h.hexdigest()[:20]


def _cache_dir(name):
    d = CACHE / name
    d.mkdir(parents=True, exist_ok=True)
    return d


def thumb(path, t=0.0, width=360):
    meta = probe_file(path)
    key = cache_key("thumb", meta["path"], meta["mtimeNs"], meta["size"], round(float(t), 2), width)
    out = _cache_dir("thumbs") / f"{key}.jpg"
    if out.exists() and out.stat().st_size > 64:
        return out
    src = ["-ss", f"{max(0.0, float(t)):.3f}", "-i", meta["path"]]
    vf = f"scale={width}:-2:flags=lanczos"
    if not meta.get("video"):
        return None
    code, _, _ = _run([
        FFMPEG, "-hide_banner", "-v", "error", "-y", *src,
        "-frames:v", "1", "-vf", vf, "-q:v", "4", "-f", "image2", str(out),
    ], timeout=45)
    if code != 0 or not out.exists() or out.stat().st_size < 64:
        return None
    return out


def cover(path):
    meta = probe_file(path)
    key = cache_key("cover", meta["path"], meta["mtimeNs"], meta["size"])
    out = _cache_dir("covers") / f"{key}.jpg"
    if out.exists() and out.stat().st_size > 64:
        return out
    if not meta.get("hasCover") and not meta.get("video"):
        return None
    code, _, _ = _run([
        FFMPEG, "-hide_banner", "-v", "error", "-y", "-i", meta["path"],
        "-map", "0:v:0", "-frames:v", "1", "-vf", "scale=640:-2:flags=lanczos",
        "-q:v", "4", "-f", "image2", str(out),
    ], timeout=60)
    if code != 0 or not out.exists() or out.stat().st_size < 64:
        return None
    return out


def waveform(path, width=1800, height=180):
    meta = probe_file(path)
    key = cache_key("wave", meta["path"], meta["mtimeNs"], meta["size"], width, height)
    out = _cache_dir("waves") / f"{key}.png"
    if out.exists() and out.stat().st_size > 128:
        return out
    if not meta.get("audio"):
        return None
    code, _, _ = _run([
        FFMPEG, "-hide_banner", "-v", "error", "-y", "-i", meta["path"],
        "-filter_complex", f"aformat=channel_layouts=mono,showwavespic=s={width}x{height}:colors=0x1b1915",
        "-frames:v", "1", "-f", "image2", str(out),
    ], timeout=120)
    if code != 0 or not out.exists() or out.stat().st_size < 128:
        return None
    return out


def filmstrip(path, meta=None, frames=12, width=176, height=100):
    meta = meta or probe_file(path)
    if not meta.get("video") or meta.get("duration", 0) <= 0:
        return None
    key = cache_key("strip", meta["path"], meta["mtimeNs"], meta["size"], frames, width, height)
    out = _cache_dir("strips") / f"{key}.jpg"
    if out.exists() and out.stat().st_size > 256:
        return out
    duration = max(0.5, meta["duration"])
    fps = frames / duration
    vf = (
        f"fps={fps:.8f},scale={width}:{height}:force_original_aspect_ratio=decrease,"
        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=0x12110e,tile={frames}x1"
    )
    code, _, _ = _run([
        FFMPEG, "-hide_banner", "-v", "error", "-y", "-i", meta["path"],
        "-vf", vf, "-frames:v", "1", "-q:v", "5", "-f", "image2", str(out),
    ], timeout=120)
    if code != 0 or not out.exists() or out.stat().st_size < 256:
        return None
    return out


def sidecar_subtitles(path):
    p = Path(path)
    found = []
    for ext in (".srt", ".vtt", ".ass", ".ssa"):
        for cand in (p.with_suffix(ext), p.with_suffix(ext.upper())):
            if cand.exists() and cand.is_file():
                found.append({"path": str(cand), "name": cand.name, "ext": ext, "kind": "sidecar"})
                break
    subs_dir = p.parent / "subs"
    if subs_dir.is_dir():
        for cand in subs_dir.iterdir():
            if cand.is_file() and cand.suffix.lower() in SUB_EXT and cand.stem.lower().startswith(p.stem.lower()):
                if not any(f["path"] == str(cand) for f in found):
                    found.append({"path": str(cand), "name": cand.name, "ext": cand.suffix.lower(), "kind": "sidecar"})
    return found


def subtitle_to_vtt(path, index=None):
    p = Path(path)
    ext = p.suffix.lower()
    if index is None and ext == ".vtt":
        return p.read_text(encoding="utf-8", errors="replace")
    key = cache_key("sub", str(p.resolve()), p.stat().st_mtime_ns, p.stat().st_size, index)
    out = _cache_dir("subs") / f"{key}.vtt"
    if not out.exists() or out.stat().st_size < 4:
        if index is None:
            cmd = [FFMPEG, "-hide_banner", "-v", "error", "-y", "-i", str(p), "-f", "webvtt", str(out)]
        else:
            cmd = [FFMPEG, "-hide_banner", "-v", "error", "-y", "-i", str(p), "-map", f"0:s:{index}", "-f", "webvtt", str(out)]
        code, _, err = _run(cmd, timeout=120)
        if code != 0:
            raise ValueError(err.strip().splitlines()[-1] if err.strip() else "字幕提取失败")
    return out.read_text(encoding="utf-8", errors="replace")


# ---------------------------------------------------------------------------
# Background jobs
# ---------------------------------------------------------------------------

class JobManager:
    def __init__(self, workers=2):
        self.lock = threading.RLock()
        self.jobs = {}
        self.procs = {}
        self.pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="reel-job")

    def snapshot(self, job_id):
        with self.lock:
            job = self.jobs.get(job_id)
            if not job:
                return None
            out = {k: v for k, v in job.items() if k not in {"cmd", "fallback"}}
            return out

    def submit(self, job_id, kind, source, output, duration, cmd, fallback=None, mode="encode", title=""):
        output = Path(output)
        with self.lock:
            existing = self.jobs.get(job_id)
            if existing and existing["status"] in {"queued", "running"}:
                return self.snapshot(job_id)
            if output.exists() and output.stat().st_size > 512:
                job = {
                    "id": job_id, "kind": kind, "status": "done", "progress": 1.0,
                    "message": "已就绪", "source": source, "output": str(output),
                    "duration": duration, "mode": mode, "title": title, "error": "",
                    "created": time.time(), "url": f"/api/media?job={job_id}",
                }
                self.jobs[job_id] = job
                return self.snapshot(job_id)
            if output.exists():
                try:
                    output.unlink()
                except OSError:
                    pass
            job = {
                "id": job_id, "kind": kind, "status": "queued", "progress": 0.0,
                "message": "排队中", "source": source, "output": str(output),
                "duration": duration, "mode": mode, "title": title, "error": "",
                "created": time.time(), "url": "",
            }
            self.jobs[job_id] = job
        self.pool.submit(self._run, job_id, cmd, fallback)
        return self.snapshot(job_id)

    def _update(self, job_id, **fields):
        with self.lock:
            job = self.jobs.get(job_id)
            if job:
                job.update(fields)

    def _exec(self, job_id, cmd, duration):
        job = self.jobs.get(job_id)
        self._update(job_id, status="running", message="处理中", progress=0.01)
        tail = []
        proc = subprocess.Popen(
            [str(c) for c in cmd],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            creationflags=CREATE_NO_WINDOW,
        )
        with self.lock:
            self.procs[job_id] = proc
        try:
            for line in proc.stdout:
                line = line.strip()
                if not line:
                    continue
                tail.append(line)
                if len(tail) > 40:
                    tail.pop(0)
                m = re.search(r"out_time_us=(\d+)", line)
                if m and duration > 0:
                    pct = min(0.995, float(m.group(1)) / 1_000_000 / duration)
                    self._update(job_id, progress=pct, message=f"处理中 {pct * 100:.0f}%")
                if self.jobs.get(job_id, {}).get("status") == "cancelled":
                    proc.terminate()
                    break
            proc.wait()
        finally:
            with self.lock:
                self.procs.pop(job_id, None)
        return proc.returncode, tail

    def _run(self, job_id, cmd, fallback):
        job = self.jobs.get(job_id)
        if not job:
            return
        output = Path(job["output"])
        duration = job["duration"]
        code, tail = self._exec(job_id, cmd, duration)
        if self.jobs.get(job_id, {}).get("status") == "cancelled":
            self._safe_unlink(output)
            return
        if (code != 0 or not output.exists() or output.stat().st_size < 512) and fallback:
            self._update(job_id, mode="encode", message="转封装失败，改用重编码", progress=0.0)
            self._safe_unlink(output)
            code, tail = self._exec(job_id, fallback, duration)
        if code == 0 and output.exists() and output.stat().st_size > 512:
            self._update(job_id, status="done", progress=1.0, message="已完成",
                         url=f"/api/media?job={job_id}", error="")
        else:
            self._safe_unlink(output)
            err = "\n".join(tail[-6:]) if tail else "未知错误"
            self._update(job_id, status="error", progress=0.0, message="处理失败", error=err)

    def _safe_unlink(self, path):
        try:
            Path(path).unlink(missing_ok=True)
        except OSError:
            pass

    def cancel(self, job_id):
        with self.lock:
            job = self.jobs.get(job_id)
            if not job:
                return False
            if job["status"] in {"done", "error", "cancelled"}:
                return False
            job["status"] = "cancelled"
            job["message"] = "已取消"
            proc = self.procs.get(job_id)
        if proc:
            try:
                proc.terminate()
            except OSError:
                pass
        output = job.get("output")
        if output:
            threading.Timer(1.5, self._safe_unlink, args=(output,)).start()
        return True


JOBS = JobManager()


def prepare(path, audio_ordinal=0, force_encode=False):
    meta = probe_file(path)
    audio_ordinal = max(0, min(int(audio_ordinal or 0), max(0, len(meta["audio"]) - 1)))
    if meta.get("native") and audio_ordinal == meta.get("audioDefault", 0) and not force_encode:
        return {
            "id": None, "kind": "prepare", "status": "direct", "progress": 1.0,
            "message": meta.get("nativeReason", "原生直放"), "mode": "direct",
            "source": meta["path"], "duration": meta["duration"], "url": "/api/media?path=" + _quote(meta["path"]),
            "title": meta["name"],
        }
    video = meta.get("video")
    audio = meta["audio"][audio_ordinal] if meta["audio"] else None
    out_ext = ".m4a" if not video else ".mp4"
    key = cache_key("prep", meta["path"], meta["mtimeNs"], meta["size"], audio_ordinal, "v2")
    out = _cache_dir("transcode") / f"{key}{out_ext}"
    video_copy = bool(video) and video["codec"] == "h264" and video.get("pixFmt") in {"yuv420p", "yuvj420p", "nv12"}
    audio_copy = bool(audio) and audio["codec"] in {"aac", "mp3"}
    if not audio:
        audio_copy = True
    mode = "copy" if (video_copy or not video) and audio_copy else "encode"
    if force_encode:
        mode = "encode"
    cmd = _prepare_cmd(meta, audio_ordinal, out, force_encode=False)
    fallback = _prepare_cmd(meta, audio_ordinal, out, force_encode=True) if mode == "copy" else None
    return JOBS.submit(
        key, "prepare", meta["path"], out, meta["duration"], cmd, fallback=fallback,
        mode=mode, title=meta["name"],
    )


def _quote(value):
    from urllib.parse import quote
    return quote(str(value), safe="")


def _prepare_cmd(meta, audio_ordinal, out, force_encode=False):
    path = meta["path"]
    video = meta.get("video")
    audio = meta["audio"][audio_ordinal] if meta["audio"] else None
    video_copy = (not force_encode) and bool(video) and video["codec"] == "h264" and video.get("pixFmt") in {"yuv420p", "yuvj420p", "nv12"}
    audio_copy = (not force_encode) and bool(audio) and audio["codec"] in {"aac", "mp3"}
    cmd = [FFMPEG, "-hide_banner", "-v", "warning", "-y", "-i", path]
    if video:
        cmd += ["-map", "0:v:0", "-map", f"0:a:{audio_ordinal}?"]
        if video_copy:
            cmd += ["-c:v", "copy"]
        else:
            cmd += [
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                "-pix_fmt", "yuv420p", "-vf", "scale=w='min(1920,iw)':h=-2",
            ]
    else:
        if meta["audio"]:
            cmd += ["-map", f"0:a:{audio_ordinal}", "-vn"]
        else:
            cmd += ["-vn"]
    if audio_copy:
        cmd += ["-c:a", "copy"]
    elif audio:
        cmd += ["-c:a", "aac", "-b:a", "192k", "-ac", "2"]
    cmd += ["-map_metadata", "0", "-map_chapters", "0", "-movflags", "+faststart",
            "-max_muxing_queue_size", "2048", "-progress", "pipe:1", "-nostats", str(out)]
    return cmd


def export_clip(path, start, end, mode="exact", name=None):
    meta = probe_file(path)
    start = max(0.0, float(start))
    end = min(meta["duration"] or end, float(end))
    if end <= start + 0.05:
        raise ValueError("导出区间太短")
    video = meta.get("video")
    ext = ".mp4" if video else ".m4a"
    stem = re.sub(r'[\\/:*?"<>|]+', "_", name or Path(path).stem)[:80]
    stamp = time.strftime("%Y%m%d-%H%M%S") + f"-{int(time.time() * 1000) % 1000:03d}"
    out = EXPORTS / f"{stem}_{stamp}{ext}"
    EXPORTS.mkdir(parents=True, exist_ok=True)
    video_copy = bool(video) and video["codec"] == "h264" and video.get("pixFmt") in {"yuv420p", "yuvj420p", "nv12"}
    audio_copy = bool(meta["audio"]) and meta["audio"][0]["codec"] in {"aac", "mp3"}
    copy_mode = mode == "fast" and video_copy and audio_copy
    cmd = [FFMPEG, "-hide_banner", "-v", "warning", "-y", "-ss", f"{start:.3f}", "-i", path, "-t", f"{end - start:.3f}"]
    if video:
        cmd += ["-map", "0:v:0", "-map", "0:a:0?"]
        if copy_mode:
            cmd += ["-c", "copy", "-avoid_negative_ts", "make_zero"]
        else:
            cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                    "-vf", "scale=w='min(1920,iw)':h=-2", "-c:a", "aac", "-b:a", "192k"]
    else:
        cmd += ["-vn"]
        if copy_mode:
            cmd += ["-c:a", "copy"]
        else:
            cmd += ["-c:a", "aac", "-b:a", "192k", "-ac", "2"]
    cmd += ["-movflags", "+faststart", "-progress", "pipe:1", "-nostats", str(out)]
    key = cache_key("clip", path, meta["mtimeNs"], start, end, mode, stamp)
    job = JOBS.submit(key, "clip", path, out, end - start, cmd, mode="copy" if copy_mode else "encode",
                      title=out.name)
    with JOBS.lock:
        stored = JOBS.jobs.get(key)
        if stored:
            stored["download"] = f"/api/download?path={_quote(str(out))}"
            stored["outputPath"] = str(out)
    return JOBS.snapshot(key)


def cleanup_jobs():
    now = time.time()
    with JOBS.lock:
        stale = [k for k, v in JOBS.jobs.items()
                 if v["status"] in {"done", "error", "cancelled"} and now - v["created"] > 6 * 3600]
        for k in stale:
            JOBS.jobs.pop(k, None)
