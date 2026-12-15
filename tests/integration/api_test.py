import json
import os
import sys
import urllib.error
import urllib.request

BASE_URL = os.environ.get("API_BASE_URL", "http://127.0.0.1:3000")


def request(method, path):
    url = f"{BASE_URL}{path}"
    req = urllib.request.Request(url, method=method)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req, timeout=5) as resp:
            return resp.status, resp.read().decode("utf-8"), resp.headers
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode("utf-8", errors="replace"), err.headers


def run_server_tests():
    print("Running local TaskMaster HTTP server tests...")

    status, body, _ = request("GET", "/api/health")
    data = json.loads(body)
    assert status == 200 and data.get("status") == "ok" and data.get("storage") == "localStorage", (
        f"Health check failed: {status} {body}"
    )
    print("  [PASS] Local server health check (no external database)")

    for asset, expected_type, snippet in [
        ("/", "text/html", "TaskMaster"),
        ("/index.html", "text/html", "auth-view"),
        ("/styles.css", "text/css", "--bg-canvas"),
        ("/script.js", "application/javascript", "localStorage"),
    ]:
        status, body, headers = request("GET", asset)
        content_type = headers.get("Content-Type", "")
        assert status == 200 and expected_type in content_type and snippet in body, (
            f"Asset check failed for {asset}: {status} {content_type}"
        )
    print("  [PASS] Static assets served cleanly at http://127.0.0.1:3000")

    status, _, _ = request("GET", "/nonexistent-route")
    assert status == 404, f"Expected 404 for unknown route, got {status}"

    status, _, _ = request("GET", "/api/unknown")
    assert status == 404, f"Expected 404 for unknown API route, got {status}"
    print("  [PASS] Unknown routes return 404")

    print("\nLocal server tests passed")
    return 0


if __name__ == "__main__":
    sys.exit(run_server_tests())
