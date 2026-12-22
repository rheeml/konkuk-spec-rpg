"""Run python auto/server.py and open http://127.0.0.1:8765/ ."""
import argparse
import json
import os
import subprocess
import sys
import threading
import time
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = {"js/contest.js", "js/home.js", "js/transfer.js", "js/safe.js", "styles/kujunhi-theme.css",
          "js/path-core.js", "js/proof.js", "js/ocr-import.js", "js/life.js", "js/auth.js", "js/notices.js", "styles/life.css", "styles/auth.css", "styles/glass.css",
          "data/bulletins.json", "data/wein.json", "data/careers.json", "data/notices.json",
          "index.html", "data/majors.json", "data/feed.json", "data/friend_presets.json",
          "data/offline.js", "data/dept_urls.json", "styles/campus.css", "js/campus.js",
          "assets/ku.js", "assets/three.min.js", "js/avatar.js", "vendor/chart.umd.js"}
PUBLIC.update("styles/home/" + name for name in (
    "activity.svg", "books.svg", "cap.svg", "essay.svg", "folder.svg", "ku.webp",
    "lake.svg", "map.svg", "medal.svg", "study.svg", "trophy.svg",
))
MODELS = {"openai": {"gpt-4.1-mini", "gpt-4o-mini", "gpt-4o"},
          "gemini": {"gemini-2.5-flash", "gemini-2.5-pro"}}
MAX_BYTES = 96000


BOT = ROOT / "auto" / "통합_알리미_봇" / "main_bot.py"
CRAWL_LOCK = threading.Lock()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def periodic_refresh(hours):
    safe_hours = max(6.0, float(hours))
    while True:
        time.sleep(safe_hours * 3600)
        with CRAWL_LOCK:
            changed = False
            for name, args, seconds in (
                ("통합공지", ["-m", "auto.notices.collector", "--limit", "10"], 180),
                ("알림", [str(BOT), "--all-departments", "--no-ai"], 360),
                ("채용", [str(ROOT / "auto/careers.py"), "--details", "12"], 180),
            ):
                try:
                    subprocess.run([sys.executable, *args], timeout=seconds, check=True)
                    changed = True
                except (subprocess.SubprocessError, OSError):
                    print(f"{name} 수집 지연. 마지막 정상 자료를 사용합니다.", flush=True)
            if changed:
                try:
                    subprocess.run([sys.executable, str(ROOT / "auto/pack.py")], timeout=45, check=True)
                except (subprocess.SubprocessError, OSError):
                    print("저장본 갱신 지연. 원본 JSON을 확인하세요.", flush=True)


def request_model(provider, model, prompt, key):
    if provider == "openai":
        url = "https://api.openai.com/v1/chat/completions"
        headers = {"Authorization": "Bearer " + key}
        data = {"model": model, "messages": [{"role": "user", "content": prompt}],
                "response_format": {"type": "json_object"}, "store": False}
    else:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        headers = {"x-goog-api-key": key}
        data = {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json"}}
    headers["Content-Type"] = "application/json"
    with build_opener(NoRedirect()).open(Request(url, json.dumps(data).encode(), headers), timeout=50) as res:
        obj = json.loads(res.read(2_000_000))
    if provider == "openai":
        text = obj["choices"][0]["message"]["content"]
    else:
        text = "".join(p.get("text", "") for p in obj["candidates"][0]["content"]["parts"])
    if not isinstance(json.loads(text), dict):
        raise ValueError("not JSON")
    return text


class LocalHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # No prompts, URLs or provider responses in access logs.

    def send_data(self, code, content, mime="application/json"):
        if not isinstance(content, bytes):
            content = json.dumps(content, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", mime if mime == "image/webp" else mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def valid_host(self):
        return self.headers.get("Host") in [f"{name}:{self.server.server_port}" for name in ("localhost", "127.0.0.1")]

    def query_notices_api(self, query_string):
        """Serve paginated, filtered notices from SQLite (or JSON snapshot fallback). Never live-crawls."""
        params = parse_qs(query_string)
        category = (params.get("category") or [""])[0].strip()
        q = (params.get("q") or [""])[0].strip()
        try:
            page = max(1, int((params.get("page") or ["1"])[0]))
            limit = max(1, min(50, int((params.get("limit") or ["10"])[0])))
        except ValueError:
            return self.send_data(400, {"error": "잘못된 페이지 파라미터입니다."})

        db_path = ROOT / "data" / "notices.db"
        if db_path.is_file():
            sys.path.insert(0, str(ROOT))
            from auto.notices.store import query_sqlite
            return self.send_data(200, query_sqlite(db_path=db_path, category=category, q=q, page=page, limit=limit))

        snap_path = ROOT / "data" / "notices.json"
        if not snap_path.is_file():
            return self.send_data(200, {"updatedAt": "", "total": 0, "page": 1, "limit": limit, "totalPages": 1, "categories": [], "items": []})
        snap = json.loads(snap_path.read_text(encoding="utf-8"))
        all_items = snap.get("items", [])
        counts = {}
        for row in all_items:
            c = row.get("category", "기타")
            counts[c] = counts.get(c, 0) + 1
        filtered = []
        ql = q.lower()
        for row in all_items:
            if category and category != "전체" and row.get("category") != category:
                continue
            if ql:
                hay = " ".join([row.get("title", ""), row.get("category", ""), row.get("source", ""), *(row.get("summary_lines") or [])]).lower()
                if ql not in hay:
                    continue
            filtered.append(row)
        total = len(filtered)
        total_pages = max(1, (total + limit - 1) // limit)
        start = (page - 1) * limit
        return self.send_data(200, {
            "updatedAt": snap.get("updatedAt", ""),
            "total": total,
            "page": page,
            "limit": limit,
            "totalPages": total_pages,
            "categories": [{"name": k, "count": v} for k, v in sorted(counts.items(), key=lambda x: -x[1])],
            "items": filtered[start:start + limit],
        })

    def do_GET(self):
        if not self.valid_host():
            return self.send_data(403, {})
        parsed = urlsplit(self.path)
        if parsed.path == "/api/notices":
            return self.query_notices_api(parsed.query)
        name = parsed.path.removeprefix("/") or "index.html"
        if name not in PUBLIC or not (ROOT / name).is_file():
            return self.send_data(404, {})
        mime = {".js": "text/javascript", ".html": "text/html", ".json": "application/json",
                ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml"}[Path(name).suffix]
        self.send_data(200, (ROOT / name).read_bytes(), mime)

    def profile_feed(self, body):
        """Serve snapshot-only filtered recommendations. Never live-crawls university servers on user requests."""
        majors = json.loads((ROOT / "data/majors.json").read_text(encoding="utf-8"))
        dept, age, unit = body["department"], body["age"], body["ageType"]
        if dept not in majors or type(age) is not int or not 1 <= age <= 120 or unit not in ("year", "full"):
            raise ValueError()
        if not os.getenv("OPENAI_API_KEY"):
            return self.send_data(503, {"error": "서버에 OPENAI_API_KEY가 없어 저장된 스냅샷 기본 추천을 유지해요."})
        feed_path = ROOT / "data/feed.json"
        if not feed_path.is_file():
            return self.send_data(503, {"error": "저장된 공고 스냅샷(data/feed.json)이 없습니다."})
        snapshot = json.loads(feed_path.read_text(encoding="utf-8"))
        info = majors[dept]
        keywords = [k.lower() for k in info.get("keywords", [])]
        filtered = []
        for item in snapshot.get("items", []):
            depts = item.get("departments") or ([item["department"]] if item.get("department") else [])
            if depts and dept not in depts:
                continue
            if item.get("college") and item["college"] != info.get("college"):
                continue
            hay = " ".join([item.get("title", ""), *(item.get("tags") or [])]).lower()
            score = int(item.get("score") or 50) + (20 if dept in depts else 0) + sum(8 for k in keywords if k in hay)
            filtered.append({**item, "score": min(100, score)})
        filtered.sort(key=lambda r: (r.get("score", 0), r.get("publishedAt", "")), reverse=True)
        return self.send_data(200, {
            "updatedAt": snapshot.get("updatedAt", ""),
            "cachedOnly": True,
            "items": filtered[:40],
        })

    def do_POST(self):
        if self.path not in ("/api/chat", "/api/feed"):
            return self.send_data(404, {})
        if not self.valid_host() or self.headers.get("Origin") != "http://" + self.headers["Host"]:
            return self.send_data(403, {"error": "같은 로컬 주소에서 요청하세요."})
        if self.headers.get_content_type() != "application/json":
            return self.send_data(415, {})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BYTES:
                return self.send_data(413, {"error": "요청 내용을 줄여 주세요."})
            body = json.loads(self.rfile.read(length))
            if self.path == "/api/feed":
                return self.profile_feed(body)
            provider, model, prompt = body["provider"], body["model"], body["prompt"]
            if model not in MODELS[provider] or not isinstance(prompt, str) or not prompt.strip():
                raise ValueError
        except (TypeError, KeyError, ValueError):
            return self.send_data(400, {"error": "제공자, 모델 또는 요청 형식을 확인하세요."})
        var = "OPENAI_API_KEY" if provider == "openai" else "GEMINI_API_KEY"
        key = os.environ.get(var, "").strip()
        if not key:
            return self.send_data(503, {"error": f"로컬 서버에 {var} 설정이 필요합니다."})
        try:
            result = request_model(provider, model, prompt, key)
        except HTTPError as exc:
            return self.send_data(502, {"error": f"제공자 응답 오류 (HTTP {exc.code}). 모델과 한도를 확인하세요."})
        except (OSError, URLError, ValueError, KeyError, IndexError, AttributeError, TypeError):
            return self.send_data(502, {"error": "AI 응답을 읽지 못했습니다. 다시 시도하거나 모드 B를 이용하세요."})
        self.send_data(200, {"text": result})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--refresh-hours", type=int, default=0, help="Refresh public notices and job postings every N hours")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), LocalHandler)
    print(f"http://127.0.0.1:{server.server_port}/", flush=True)
    if args.refresh_hours > 0:
        threading.Thread(target=periodic_refresh, args=(args.refresh_hours,), daemon=True).start()
    server.serve_forever()
