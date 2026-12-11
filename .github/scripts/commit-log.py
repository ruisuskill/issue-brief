#!/usr/bin/env python3
"""Copy ci-log.txt into ci-logs/<timestamp>-<action>.txt for commit-back.

Defensive redaction: if the FORGE_API_TOKEN value somehow appears in the
Forge CLI output, replace it before the log is committed to this public
repo. The token is read from the environment only for this replacement
and is never printed.
"""
import datetime
import os
import sys

action = sys.argv[1] if len(sys.argv) > 1 else "unknown"
src = "ci-log.txt"
text = ""
if os.path.exists(src):
    with open(src, encoding="utf-8", errors="replace") as f:
        text = f.read()

token = os.environ.get("FORGE_API_TOKEN", "")
if token:
    text = text.replace(token, "[redacted]")

os.makedirs("ci-logs", exist_ok=True)
stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d-%H%M%S")
dest = os.path.join("ci-logs", f"{stamp}-{action}.txt")
with open(dest, "w", encoding="utf-8") as f:
    f.write(text)
print(f"log written to {dest} ({len(text)} chars)")
