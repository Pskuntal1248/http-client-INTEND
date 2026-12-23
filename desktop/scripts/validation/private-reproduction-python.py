"""Execute only nonprivate local fixture snapshots, including failure paths."""

import sys, importlib.util, threading, http.server, contextlib, io, base64

spec = importlib.util.spec_from_file_location("private_fixture", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
hits = []


class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        self.do_GET()

    def do_GET(self):
        body = self.rfile.read(int(self.headers.get("content-length", "0")))
        hits.append((self.path, body, self.headers.get("Authorization")))
        if self.path == "/redirect":
            self.send_response(302)
            self.send_header("Location", "/never")
            self.end_headers()
            return
        self.send_response(401 if self.path == "/error" else 200)
        self.end_headers()
        try:
            self.wfile.write(b"x" * (2097153 if self.path == "/large" else 2))
        except OSError:
            pass

    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def run(path, args):
    module.SNAPSHOT = {
        "version": 1,
        "url": "http://127.0.0.1:%s%s" % (server.server_port, path),
        "method": "POST",
        "headers": {"Authorization": "Bearer PRIVATE_FIXTURE"},
        "bodyBase64": base64.b64encode("雪 private-body".encode()).decode(),
        "observedStatus": 201,
    }
    old = sys.argv
    sys.argv = ["repro.py"] + args
    try:
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = module.main()
        assert (
            "PRIVATE_FIXTURE" not in out.getvalue()
            and "private-body" not in out.getvalue()
        )
        return code, out.getvalue()
    finally:
        sys.argv = old


try:
    assert run("/ok", [])[0] == 0 and not hits
    assert run("/ok", ["--unexpected"])[0] == 0 and not hits
    code, out = run("/ok", ["--send"])
    assert (
        code == 0
        and "HTTP 200" in out
        and len(hits) == 1
        and hits[-1][1] == "雪 private-body".encode()
        and hits[-1][2] == "Bearer PRIVATE_FIXTURE"
    )
    code, out = run("/redirect", ["--send"])
    assert code == 0 and "HTTP 302" in out and len(hits) == 2
    code, out = run("/error", ["--send"])
    assert code == 0 and "HTTP 401" in out and len(hits) == 3
    assert run("/large", ["--send"])[0] == 2 and len(hits) == 4
    assert not any(x[0] == "/never" for x in hits)
    print(
        "PASS default no traffic,exact body/auth,one explicit send,no redirects/retries,HTTP error status,response cap,private-output omission"
    )
finally:
    server.shutdown()
    server.server_close()
