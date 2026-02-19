#!/usr/bin/env bash
# Run the reception time tracker. Uses port 5001 by default.
cd "$(dirname "$0")"
python3 -m pip install -r requirements.txt -q 2>/dev/null || true
exec python3 server.py
