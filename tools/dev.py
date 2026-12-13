#!/usr/bin/env python3
"""Serves src/ on http://127.0.0.1:8080 and passes every other path to a running Lupa server (LUPA_SERVER, default http://127.0.0.1:7400)."""
import http.server, os, urllib.request, urllib.error
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src")
SERVER = os.environ.get("LUPA_SERVER", "http://127.0.0.1:7400")
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def _proxy(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)) if self.command in ("POST", "PUT", "DELETE") else None
        req = urllib.request.Request(SERVER + self.path, data=body, method=self.command, headers={k: v for k, v in self.headers.items() if k.lower() in ("authorization", "content-type")})
        try: r = urllib.request.urlopen(req)
        except urllib.error.HTTPError as e: r = e
        data = r.read(); self.send_response(r.status); self.send_header("Content-Type", r.headers.get("Content-Type", "application/json")); self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
    def do_GET(self):
        p = self.path.split("?")[0]
        if p == "/" or os.path.exists(os.path.join(ROOT, p.lstrip("/"))): return super().do_GET()
        self._proxy()
    do_POST = do_PUT = do_DELETE = _proxy
http.server.ThreadingHTTPServer(("127.0.0.1", 8080), H).serve_forever()
