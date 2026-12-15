"""Risk Desk Hotline prototype.

Runs with the Python standard library only, so it can be tested before the
Twilio account and promo credit are ready. Sample mode needs no keys.
Live CoinGecko data is added later through environment variables only.
"""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from risk_desk import Token, assess  # noqa: E402

SAMPLE_PATH = ROOT / "sample_data.json"


def load_tokens():
    rows = json.loads(SAMPLE_PATH.read_text(encoding="utf-8"))
    return [Token(**row) for row in rows]


def find_token(query):
    query = (query or "").strip().lower()
    tokens = load_tokens()
    if not query:
        return None
    for token in tokens:
        if query in (token.symbol.lower(), token.name.lower()):
            return token
    for token in tokens:
        if query in token.symbol.lower() or query in token.name.lower():
            return token
    return None


def money(value):
    if value >= 1000:
        return f"{value:,.0f} dollars"
    return f"{value:,.2f} dollars"


def spoken_report(query):
    token = find_token(query)
    if token is None:
        names = ", ".join(t.symbol for t in load_tokens()[:5])
        return (
            "I could not find that token in sample mode. "
            f"Try one of these. {names}. "
            "This measures risk only. It is not financial advice."
        )
    report = assess(token)
    impact_100 = report.price_impact_pct.get("100", 0)
    return (
        f"{report.symbol}. Risk score {report.risk_score} out of 100. "
        f"Verdict, {report.verdict}. "
        f"Pool liquidity is {money(report.liquidity_usd)}. "
        f"A 100 dollar buy could move the price about {impact_100:.2f} percent. "
        f"The safe size cap is {money(report.safe_max_usd)}, which is 1 percent of liquidity. "
        "This measures risk only. It is not financial advice."
    )


def twiml_gather():
    return """<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather input="speech" action="/check" method="POST" speechTimeout="auto">
    <Say>Welcome to Risk Desk Hotline. Say a Solana token symbol to check its pool risk. This measures risk only, not financial advice.</Say>
  </Gather>
  <Say>No token heard. Goodbye.</Say>
</Response>"""


def twiml_say(text):
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say>{escape(text)}</Say>
  <Gather input="speech" action="/check" method="POST" speechTimeout="auto">
    <Say>Say another token symbol, or hang up to finish.</Say>
  </Gather>
</Response>"""


class Handler(BaseHTTPRequestHandler):
    def send_body(self, body, content_type="text/plain; charset=utf-8"):
        data = body.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            self.send_body(json.dumps({"ok": True, "mode": "sample"}), "application/json")
        elif self.path == "/voice":
            self.send_body(twiml_gather(), "text/xml; charset=utf-8")
        else:
            self.send_body("Risk Desk Hotline prototype. Use /health or /voice.")

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length).decode("utf-8", "replace")
        fields = parse_qs(raw)
        if self.path == "/voice":
            self.send_body(twiml_gather(), "text/xml; charset=utf-8")
        elif self.path == "/check":
            heard = (fields.get("SpeechResult") or [""])[0]
            self.send_body(twiml_say(spoken_report(heard)), "text/xml; charset=utf-8")
        else:
            self.send_body("Not found.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "demo":
        symbol = sys.argv[2] if len(sys.argv) > 2 else ""
        print(spoken_report(symbol))
    else:
        port = int(os.environ.get("PORT", "8080"))
        print(f"Risk Desk Hotline sample server on port {port}")
        HTTPServer(("0.0.0.0", port), Handler).serve_forever()
