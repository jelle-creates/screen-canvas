"""Passes a request from one Screen Canvas to Claude: add a screen, rename or make a board, change a setting.

The canvas is a web page and cannot reach Claude by itself, so it posts to
this listener, which prints one line of JSON that the plugin's hooks module
reads. It is started for one project's canvas: it takes a free port of its
own, prints it first, and answers only pages from that canvas's address
(argv[1]), on this machine. What the page sends is cut down to a short single
line and a known set of sizes.
"""

import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

ALLOWED = sys.argv[1]
SIZES = ("desktop", "tablet", "phone")


def one_line(value, limit):
    return " ".join(str(value or "").split())[:limit]


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path not in ("/add", "/rename", "/new", "/set") or self.headers.get("Origin") != ALLOWED:
            return self.answer(403)
        try:
            length = min(int(self.headers.get("Content-Length") or 0), 4096)
            sent = json.loads(self.rfile.read(length) or b"{}")
            if self.path == "/rename":
                request = {"rename": one_line(sent.get("flow"), 80), "to": one_line(sent.get("to"), 80)}
            elif self.path == "/set":
                request = {"set": {"openButton": sent.get("openButton") is True}}
            elif self.path == "/new":
                request = {"new": one_line(sent.get("to"), 80)}
            else:
                request = {
                    "flow": one_line(sent.get("flow"), 80),
                    "what": one_line(sent.get("what"), 300),
                    "sizes": [size for size in SIZES if size in (sent.get("sizes") or [])],
                }
        except (ValueError, AttributeError, TypeError):
            return self.answer(400)
        self.answer(204)
        print(json.dumps(request), flush=True)

    def answer(self, status):
        self.send_response(status)
        self.end_headers()

    def log_message(self, *args):
        pass


server = HTTPServer(("127.0.0.1", 0), Handler)
print(json.dumps({"port": server.server_address[1]}), flush=True)
server.serve_forever()
