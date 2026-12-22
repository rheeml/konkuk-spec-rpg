"""Exercise local HTTP boundaries and a simulated OpenAI upstream without network keys."""
import http.client
import json
import os
import sys
import threading
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from auto import server

app = server.ThreadingHTTPServer(("127.0.0.1",0),server.LocalHandler)
worker=threading.Thread(target=app.serve_forever,daemon=True)
worker.start()
origin=f"http://127.0.0.1:{app.server_port}"


def call(path, status, data=None, source=origin):
    c=http.client.HTTPConnection("127.0.0.1",app.server_port,timeout=5)
    c.request("GET" if data is None else "POST",path,json.dumps(data).encode() if data is not None else None,
              {"Origin":source,"Content-Type":"application/json"})
    resp=c.getresponse()
    body=resp.read()
    c.close()
    assert resp.status==status,(path,resp.status)
    return body


try:
    for p in ("/","/data/feed.json","/assets/ku.js","/js/avatar.js","/js/campus.js",
              "/js/path-core.js","/js/life.js","/styles/life.css","/data/bulletins.json",
              "/data/wein.json","/data/careers.json"):
        assert call(p,200)
    import re
    sources = call("/", 200).decode() + call("/js/home.js", 200).decode()
    for asset in set(re.findall(r'(?:src|href)="((?:assets|js|data|styles|vendor)/[^"]+)"', sources)):
        assert call("/" + asset, 200), asset
    for p in ("/.git/config","/config.json","/.env","/auto/server.py","/../.env"):
        call(p,404)
    spec={"provider":"openai","model":"gpt-4.1-mini","prompt":"JSON example"}
    call("/api/chat",403,spec,"https://unexpected.example")
    call("/api/chat",400,{**spec,"model":"unknown"})
    call("/api/feed",400,{"department":"unknown","age":22,"ageType":"year"})
    with patch.dict(os.environ,{"OPENAI_API_KEY":""}):
        call("/api/chat",503,spec)
        call("/api/feed",503,{"department":"경영학과","age":22,"ageType":"year"})
    with patch.dict(os.environ,{"OPENAI_API_KEY":"server-only-fake"}),patch.object(server,"build_opener") as op:
        up=op.return_value.open
        up.return_value.__enter__.return_value.read.return_value=json.dumps(
            {"choices":[{"message":{"content":"{\"fitAnalysis\":{},\"storylines\":[]}"}}]}).encode()
        body=call("/api/chat",200,spec)
        assert b"server-only-fake" not in body
        assert up.call_args.args[0].get_header("Authorization")=="Bearer server-only-fake"
        assert json.loads(json.loads(body)["text"])["storylines"]==[]
    print("proxy and hosted assets: PASS")
finally:
    app.shutdown()
    app.server_close()
