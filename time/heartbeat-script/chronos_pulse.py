import os
import signal
import sys
import time

import requests

API_URL = os.getenv("TIME_API_URL", "http://time-api:8080/api/time")
INTERVAL_SECONDS = int(os.getenv("INTERVAL_SECONDS", "60"))
ERROR_BACKOFF_SECONDS = int(os.getenv("ERROR_BACKOFF_SECONDS", "10"))

_running = True


def _handle_signal(signum, _frame):
    global _running
    print(f"[PULSE] Received signal {signum}, shutting down.", flush=True)
    _running = False


def start_pulse():
    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)

    print(f"--- Chronos Pulse Initialized (target: {API_URL}) ---", flush=True)

    while _running:
        try:
            response = requests.get(API_URL, timeout=5)
            if response.status_code == 200:
                data = response.json()
                print(
                    f"[PULSE] UTC: {data['utc_format']} | Unix: {data['unix_timestamp']}",
                    flush=True,
                )
                _sleep(INTERVAL_SECONDS)
            else:
                print(f"[ERROR] API returned {response.status_code}", flush=True)
                _sleep(ERROR_BACKOFF_SECONDS)
        except requests.RequestException as e:
            print(f"[CONNECTION ERROR] {e}", flush=True)
            _sleep(ERROR_BACKOFF_SECONDS)


def _sleep(seconds: int) -> None:
    """Sleep in 1s slices so signals are honored quickly."""
    end = time.monotonic() + seconds
    while _running and time.monotonic() < end:
        time.sleep(min(1.0, end - time.monotonic()))


if __name__ == "__main__":
    start_pulse()
    sys.exit(0)
