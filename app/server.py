#!/usr/bin/env python3
"""REEL — local cinema desk. A dependency-free local media server + browser UI."""
from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import re
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from media import (
    AUDIO_EXT, CACHE, EXPORTS, MEDIA_EXT, VIDEO_EXT,
    JOBS, cleanup_jobs, cover, export_clip, ffmpeg_info,
    filmstrip, prepare, probe_file, sidecar_subtitles, subtitle_to_vtt, thumb, waveform,
)

ROOT = Path(__file__).resolve().parent.parent
APP_DIR = Path(__file__).resolve().parent
STATIC = APP_DIR / "static"
STARTED = time.time()
VERSION = "1.0.0"
SERVER = None
TRANSPARENT_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=="
)


def json_bytes(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def natural_key(text):
    return [int(p) if p.isdigit() else p.lower() for p in re.split(r"(\d+)", str(text))]


def share_paths():
    raw = os.environ.get("REEL_SHARE_PATHS") or os.environ.get("TRIM_DATA_SHARE_PATHS") or ""
    out = []
    seen = set()
    for i, value in enumerate(part.strip() for part in raw.split(":") if part.strip()):
        path = os.path.abspath(value)
        if path in seen or not os.path.isdir(path):
            continue
        seen.add(path)
        out.append({
            "label": os.path.basename(path.rstrip("\\/")) or f"共享 {i + 1}",
            "path": path,
            "share": True,
        })
    return out


def existing_locations():
    home = Path.home()
    candidates = [
        ("视频", home / "Videos"),
        ("音乐", home / "Music"),
        ("下载", home / "Downloads"),
        ("桌面", home / "Desktop"),
        ("文档", home / "Documents"),
        ("图片", home / "Pictures"),
    ]
    out = share_paths()
    seen = {os.path.abspath(item["path"]) for item in out}
    for label, p in candidates:
        if p.is_dir():
            path = os.path.abspath(str(p))
            if path not in seen:
                seen.add(path)
                out.append({"label": label, "path": path})
    samples = ROOT / "samples"
    if samples.is_dir() and os.path.abspath(str(samples)) not in seen:
        out.append({"label": "样片", "path": str(samples)})
    return out


def suggested_path():
    locations = existing_locations()
    for loc in locations:
        try:
            with os.scandir(loc["path"]) as it:
                for de in it:
                    try:
                        if de.is_file() and Path(de.name).suffix.lower() in MEDIA_EXT:
                            return loc["path"]
                    except OSError:
                        continue
        except OSError:
            continue
    shares = [loc for loc in locations if loc.get("share")]
    if shares:
        return shares[0]["path"]
    return locations[0]["path"] if locations else None


def drives():
    out = []
    if os.name == "nt":
        for letter in "CDEFGHIJKLMNOPQRSTUVWXYZ":
            p = f"{letter}:\\"
            if os.path.exists(p):
                out.append({"label": f"{letter}:", "path": p})
    else:
        out.append({"label": "/", "path": "/"})
    return out


def kind_of(path):
    ext = Path(path).suffix.lower()
    if ext in VIDEO_EXT:
        return "video"
    if ext in AUDIO_EXT:
        return "audio"
    return "other"


def entry(path):
    p = Path(path)
    try:
        st = p.stat()
    except OSError:
        return None
    is_dir = p.is_dir()
    ext = p.suffix.lower()
    return {
        "name": p.name,
        "path": str(p),
        "isDir": is_dir,
        "ext": ext.lstrip("."),
        "kind": "dir" if is_dir else kind_of(p),
        "size": 0 if is_dir else st.st_size,
        "mtime": st.st_mtime,
    }


def list_dir(path, q=""):
    p = Path(path)
    if not p.is_dir():
        raise FileNotFoundError("目录不存在")
    items = []
    ql = q.strip().lower()
    try:
        with os.scandir(p) as it:
            for de in it:
                try:
                    if de.name.startswith("$") or de.name in {"System Volume Information", "Recovery"}:
                        continue
                    if de.is_dir(follow_symlinks=False):
                        if de.name.startswith("."):
                            continue
                        if ql and ql not in de.name.lower():
                            continue
                        items.append(entry(de.path))
                    else:
                        ext = Path(de.name).suffix.lower()
                        if ext not in MEDIA_EXT:
                            continue
                        if ql and ql not in de.name.lower():
                            continue
                        items.append(entry(de.path))
                except OSError:
                    continue
    except PermissionError as exc:
        raise PermissionError("没有权限读取该目录") from exc
    items = [i for i in items if i]
    items.sort(key=lambda x: (0 if x["isDir"] else 1, natural_key(x["name"])))
    total = len(items)
    return items[:600], total


def crumbs_for(path):
    p = Path(path)
    parts = p.parts
    out = []
    if os.name == "nt" and parts:
        drive = parts[0]
        out.append({"label": drive, "path": drive + "\\"})
        acc = drive + "\\"
        for part in parts[1:]:
            acc = os.path.join(acc, part)
            out.append({"label": part, "path": acc})
    else:
        acc = "/"
        out.append({"label": "/", "path": "/"})
        for part in parts[1:]:
            acc = os.path.join(acc, part)
            out.append({"label": part, "path": acc})
    return out


class ReelHandler(BaseHTTPRequestHandler):
    server_version = "REEL/1.0"
    protocol_version = "HTTP/1.1"

    # ------------------------------------------------------------------ utils
    def log_message(self, fmt, *args):
        if os.environ.get("REEL_VERBOSE"):
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def host_ok(self):
        if os.environ.get("REEL_ALLOW_REMOTE") == "1":
            return True
        host = (self.headers.get("Host") or "").split(":")[0].strip("[]").lower()
        return host in {"127.0.0.1", "localhost", "::1"}

    def send_json(self, obj, status=200):
        data = json_bytes(obj)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def send_error_json(self, message, status=400):
        self.send_json({"error": str(message)}, status)

    def send_file(self, path, content_type=None, download=False, cache="no-store", head=False):
        p = Path(path)
        try:
            st = p.stat()
        except OSError:
            self.send_error_json("文件不存在", 404)
            return
        ctype = content_type or mimetypes.guess_type(p.name)[0] or "application/octet-stream"
        range_header = self.headers.get("Range")
        start, end = 0, st.st_size - 1
        status = 200
        if range_header and st.st_size > 0:
            m = re.match(r"bytes=(\d*)-(\d*)", range_header.strip())
            if not m:
                self.send_error(416)
                return
            if m.group(1) == "" and m.group(2):
                length = int(m.group(2))
                start = max(0, st.st_size - length)
            else:
                start = int(m.group(1) or 0)
                if m.group(2):
                    end = min(int(m.group(2)), st.st_size - 1)
            if start > end or start >= st.st_size:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{st.st_size}")
                self.end_headers()
                return
            status = 206
        length = max(0, end - start + 1)
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{st.st_size}")
        if download:
            safe = urllib.parse.quote(p.name)
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{safe}")
        self.end_headers()
        if head:
            return
        try:
            with open(p, "rb") as fh:
                fh.seek(start)
                left = length
                while left > 0:
                    chunk = fh.read(min(1024 * 1024, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        raw = self.rfile.read(min(length, 8 * 1024 * 1024))
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            raise ValueError("请求格式错误") from exc

    # -------------------------------------------------------------------- GET
    def do_GET(self):
        if not self.host_ok():
            self.send_error(403)
            return
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        route = parsed.path
        try:
            if route.startswith("/api/"):
                self.route_get(route, qs)
            else:
                self.serve_static(route)
        except FileNotFoundError as exc:
            self.send_error_json(str(exc) or "未找到", 404)
        except PermissionError as exc:
            self.send_error_json(str(exc) or "没有权限", 403)
        except ValueError as exc:
            self.send_error_json(str(exc), 400)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        except Exception as exc:  # noqa: BLE001
            sys.stderr.write(f"[reel] GET {route} failed: {exc}\n")
            try:
                self.send_error_json(f"服务错误：{exc}", 500)
            except Exception:  # noqa: BLE001
                pass

    def do_HEAD(self):
        if not self.host_ok():
            self.send_error(403)
            return
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        if parsed.path == "/api/media":
            self.serve_media(qs, head=True)
        else:
            self.send_error(404)

    def route_get(self, route, qs):
        if route == "/api/ping":
            self.send_json({"ok": True, "version": VERSION, "uptime": round(time.time() - STARTED, 1)})
        elif route == "/api/system":
            self.send_json({
                "ok": True, "name": "REEL", "version": VERSION, "ffmpeg": ffmpeg_info(),
                "home": str(Path.home()), "locations": existing_locations(), "drives": drives(),
                "suggested": suggested_path(),
                "remote": os.environ.get("REEL_ALLOW_REMOTE") == "1",
                "shares": share_paths(),
                "platform": sys.platform, "uptime": round(time.time() - STARTED, 1),
            })
        elif route == "/api/browse":
            path = (qs.get("path") or [""])[0]
            q = (qs.get("q") or [""])[0]
            if not path:
                self.send_json({
                    "path": "", "parent": None, "crumbs": [], "entries": [],
                    "total": 0, "locations": existing_locations(), "drives": drives(),
                })
                return
            path = os.path.abspath(path)
            items, total = list_dir(path, q)
            parent = os.path.dirname(path.rstrip("\\/")) or None
            if parent and not os.path.isdir(parent):
                parent = None
            self.send_json({
                "path": path, "parent": parent, "crumbs": crumbs_for(path),
                "entries": items, "total": total, "q": q,
            })
        elif route == "/api/probe":
            path = self.required_path(qs)
            self.send_json(probe_file(path))
        elif route == "/api/prepare":
            path = self.required_path(qs)
            audio = int((qs.get("audio") or ["0"])[0] or 0)
            force = (qs.get("force") or ["0"])[0] in {"1", "true", "yes"}
            self.send_json(prepare(path, audio_ordinal=audio, force_encode=force))
        elif route == "/api/job":
            job_id = (qs.get("id") or [""])[0]
            job = JOBS.snapshot(job_id)
            if not job:
                self.send_error_json("任务不存在", 404)
            else:
                self.send_json(job)
        elif route == "/api/media":
            self.serve_media(qs)
        elif route == "/api/thumb":
            path = self.required_path(qs)
            t = float((qs.get("t") or ["0"])[0] or 0)
            width = int((qs.get("w") or ["360"])[0] or 360)
            out = thumb(path, t, max(120, min(width, 960)))
            if not out:
                self.send_error_json("无法生成缩略图", 404)
            else:
                self.send_file(out, "image/jpeg", cache="public, max-age=86400")
        elif route == "/api/cover":
            path = self.required_path(qs)
            out = cover(path)
            if not out:
                # A transparent pixel keeps the sleeve visible without a noisy 404.
                self.send_response(200)
                self.send_header("Content-Type", "image/png")
                self.send_header("Content-Length", str(len(TRANSPARENT_PNG)))
                self.send_header("Cache-Control", "public, max-age=86400")
                self.end_headers()
                self.wfile.write(TRANSPARENT_PNG)
            else:
                self.send_file(out, "image/jpeg", cache="public, max-age=86400")
        elif route == "/api/waveform":
            path = self.required_path(qs)
            out = waveform(path)
            if not out:
                self.send_error_json("无法生成波形", 404)
            else:
                self.send_file(out, "image/png", cache="public, max-age=86400")
        elif route == "/api/filmstrip":
            path = self.required_path(qs)
            out = filmstrip(path)
            if not out:
                self.send_error_json("无法生成胶片条", 404)
            else:
                self.send_file(out, "image/jpeg", cache="public, max-age=86400")
        elif route == "/api/sidecars":
            path = self.required_path(qs)
            meta = probe_file(path)
            self.send_json({
                "sidecars": sidecar_subtitles(path),
                "embedded": [{"index": s["index"], "ordinal": s["ordinal"], "language": s["language"],
                              "title": s["title"], "codec": s["codec"], "kind": "embedded"}
                             for s in meta.get("subtitles", [])],
            })
        elif route == "/api/subtitle":
            path = self.required_path(qs)
            index = (qs.get("index") or [None])[0]
            text = subtitle_to_vtt(path, int(index) if index not in (None, "") else None)
            data = text.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/vtt; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
        elif route == "/api/download":
            path = self.required_path(qs)
            real = os.path.realpath(path)
            if os.path.commonpath([real, str(EXPORTS.resolve())]) != str(EXPORTS.resolve()):
                self.send_error_json("只能下载导出的片段", 403)
                return
            self.send_file(real, download=True)
        else:
            self.send_error_json("未知接口", 404)

    def required_path(self, qs):
        path = (qs.get("path") or [""])[0]
        if not path:
            raise ValueError("缺少文件路径")
        path = os.path.abspath(path)
        if not os.path.isfile(path):
            raise FileNotFoundError("文件不存在")
        return path

    def serve_media(self, qs, head=False):
        job_id = (qs.get("job") or [""])[0]
        if job_id:
            job = JOBS.snapshot(job_id)
            if not job or job.get("status") != "done" or not job.get("output"):
                self.send_error_json("任务尚未完成", 409)
                return
            path = job["output"]
            ctype = mimetypes.guess_type(path)[0] or "video/mp4"
            self.send_file(path, ctype, cache="no-store", head=head)
            return
        path = self.required_path(qs)
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        self.send_file(path, ctype, cache="no-store", head=head)

    # ------------------------------------------------------------------ static
    def serve_static(self, route):
        rel = urllib.parse.unquote(route.lstrip("/")) or "index.html"
        if rel == "favicon.ico":
            rel = "favicon.svg"
        target = (STATIC / rel).resolve()
        if os.path.commonpath([str(target), str(STATIC.resolve())]) != str(STATIC.resolve()):
            self.send_error(404)
            return
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            # SPA fallback for unknown non-asset paths
            if "." not in Path(rel).name:
                target = STATIC / "index.html"
            else:
                self.send_error(404)
                return
        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if target.suffix == ".js":
            ctype = "text/javascript; charset=utf-8"
        elif target.suffix == ".css":
            ctype = "text/css; charset=utf-8"
        elif target.suffix == ".html":
            ctype = "text/html; charset=utf-8"
        elif target.suffix == ".svg":
            ctype = "image/svg+xml"
        cache = "no-store" if target.suffix in {".html", ".js", ".css"} else "public, max-age=3600"
        self.send_file(target, ctype, cache=cache)

    # ------------------------------------------------------------------- POST
    def do_POST(self):
        if not self.host_ok():
            self.send_error(403)
            return
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        try:
            if parsed.path == "/api/job/cancel":
                body = self.read_json()
                ok = JOBS.cancel(str(body.get("id") or ""))
                self.send_json({"ok": ok})
            elif parsed.path == "/api/clip":
                body = self.read_json()
                path = os.path.abspath(str(body.get("path") or ""))
                if not os.path.isfile(path):
                    raise FileNotFoundError("文件不存在")
                start = float(body.get("start") or 0)
                end = float(body.get("end") or 0)
                mode = str(body.get("mode") or "exact")
                name = str(body.get("name") or "").strip() or None
                job = export_clip(path, start, end, mode=mode, name=name)
                self.send_json(job)
            elif parsed.path == "/api/upload":
                self.handle_upload()
            elif parsed.path == "/api/reveal":
                body = self.read_json()
                if os.environ.get("REEL_ALLOW_REMOTE") == "1":
                    raise ValueError("远程访问时请在 NAS 的文件管理器中定位文件")
                path = os.path.abspath(str(body.get("path") or ""))
                if not os.path.exists(path):
                    raise FileNotFoundError("路径不存在")
                if os.name == "nt":
                    if os.path.isfile(path):
                        subprocess.Popen(["explorer", "/select,", path], creationflags=0x08000000)
                    else:
                        os.startfile(path)  # noqa: S606
                else:
                    opener = "open" if sys.platform == "darwin" else "xdg-open"
                    subprocess.Popen([opener, os.path.dirname(path) if os.path.isfile(path) else path])
                self.send_json({"ok": True})
            elif parsed.path == "/api/shutdown":
                self.send_json({"ok": True})
                threading.Thread(target=lambda: (time.sleep(0.3), SERVER.shutdown()), daemon=True).start()
            else:
                self.send_error_json("未知接口", 404)
        except FileNotFoundError as exc:
            self.send_error_json(str(exc) or "未找到", 404)
        except PermissionError as exc:
            self.send_error_json(str(exc) or "没有权限", 403)
        except ValueError as exc:
            self.send_error_json(str(exc), 400)
        except Exception as exc:  # noqa: BLE001
            sys.stderr.write(f"[reel] POST {parsed.path} failed: {exc}\n")
            self.send_error_json(f"服务错误：{exc}", 500)

    def handle_upload(self):
        raw_name = urllib.parse.unquote(self.headers.get("X-Filename") or "upload.bin")
        name = re.sub(r'[\\/:*?"<>|]+', "_", Path(raw_name).name) or "upload.bin"
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            raise ValueError("空文件")
        inbox = CACHE / "inbox"
        inbox.mkdir(parents=True, exist_ok=True)
        stem, ext = os.path.splitext(name)
        target = inbox / name
        n = 1
        while target.exists():
            target = inbox / f"{stem} ({n}){ext}"
            n += 1
        left = length
        with open(target, "wb") as fh:
            while left > 0:
                chunk = self.rfile.read(min(1024 * 1024, left))
                if not chunk:
                    break
                fh.write(chunk)
                left -= len(chunk)
        if target.stat().st_size == 0:
            target.unlink(missing_ok=True)
            raise ValueError("上传失败")
        self.send_json({"ok": True, "path": str(target), "name": target.name, "size": target.stat().st_size})


def open_app_window(url):
    if os.name == "nt":
        edge_candidates = [
            Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe",
            Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Microsoft/Edge/Application/msedge.exe",
            Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/Edge/Application/msedge.exe",
        ]
        edge = next((p for p in edge_candidates if p.is_file()), None)
        if edge:
            profile = CACHE / "edge-profile"
            profile.mkdir(parents=True, exist_ok=True)
            try:
                subprocess.Popen([
                    str(edge), f"--app={url}", "--window-size=1500,980",
                    f"--user-data-dir={profile}", "--no-first-run", "--no-default-browser-check",
                    "--disable-features=Translate,msEdgeSplitScreen",
                ], creationflags=0x08000000)
                return
            except Exception:  # noqa: BLE001
                pass
    try:
        webbrowser.open(url)
    except Exception:  # noqa: BLE001
        pass


def port_alive(port, timeout=0.4):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/ping", timeout=timeout) as r:
            return r.status == 200
    except Exception:  # noqa: BLE001
        return False


def port_file():
    return CACHE / "server.port"


def find_running(start, count=4):
    candidates = []
    try:
        candidates.append(int(port_file().read_text(encoding="utf-8").strip()))
    except Exception:  # noqa: BLE001
        pass
    candidates.extend(range(start, start + count))
    for port in dict.fromkeys(candidates):
        if 0 < port < 65536 and port_alive(port):
            return port
    return None


def main():
    global SERVER
    parser = argparse.ArgumentParser(description="REEL local media desk")
    parser.add_argument("--port", type=int, default=int(os.environ.get("REEL_PORT", "8737")))
    parser.add_argument("--host", default=os.environ.get("REEL_HOST", "127.0.0.1"))
    parser.add_argument("--strict-port", action="store_true", help="fail instead of trying the next port")
    parser.add_argument("--open", action="store_true", help="open the app window after starting")
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()

    host = args.host or "127.0.0.1"
    if host not in {"127.0.0.1", "localhost", "::1"}:
        os.environ["REEL_ALLOW_REMOTE"] = "1"
    loopback = "127.0.0.1" if host in {"0.0.0.0", "::", ":::"} else host

    if args.open and not args.no_open:
        running = find_running(args.port)
        if running:
            open_app_window(f"http://127.0.0.1:{running}/")
            print(f"REEL 已在运行：http://127.0.0.1:{running}/")
            return

    httpd = None
    port = args.port
    candidates = [args.port] if args.strict_port else list(range(args.port, args.port + 30))
    for candidate in candidates:
        try:
            httpd = ThreadingHTTPServer((host, candidate), ReelHandler)
            httpd.daemon_threads = True
            port = candidate
            break
        except OSError:
            continue
    if httpd is None:
        print(f"端口 {args.port} 无法绑定（strict={args.strict_port}）。", file=sys.stderr)
        raise SystemExit(1)
    SERVER = httpd
    url = f"http://{loopback}:{port}/"
    try:
        CACHE.mkdir(parents=True, exist_ok=True)
        port_file().write_text(str(port), encoding="utf-8")
    except OSError:
        pass
    info = ffmpeg_info()
    print("\n  REEL · 卷   声画工作台")
    print(f"  {url}")
    if host not in {"127.0.0.1", "localhost", "::1"}:
        print(f"  LAN: http://<NAS-IP>:{port}/")
    print(f"  FFmpeg {info.get('version') or '未找到'}   cache: {CACHE}")
    print("  Ctrl+C 停止\n")
    if args.open and not args.no_open:
        threading.Thread(target=lambda: (time.sleep(0.5), open_app_window(url)), daemon=True).start()
    cleanup_jobs()
    try:
        httpd.serve_forever(poll_interval=0.4)
    except KeyboardInterrupt:
        print("\n  REEL 已停止。")
    finally:
        try:
            for proc in list(JOBS.procs.values()):
                proc.terminate()
            JOBS.pool.shutdown(wait=False, cancel_futures=True)
        except Exception:  # noqa: BLE001
            pass
        try:
            if port_file().read_text(encoding="utf-8").strip() == str(port):
                port_file().unlink(missing_ok=True)
        except OSError:
            pass
        httpd.server_close()


if __name__ == "__main__":
    main()
