import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE_URL = os.environ.get("API_BASE_URL", "http://127.0.0.1:3000")


def request_json(method, path, payload=None, token=None):
    url = f"{BASE_URL}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {}
    if payload is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        try:
            return err.code, json.loads(raw)
        except json.JSONDecodeError:
            return err.code, {"raw": raw}


def run_api_tests():
    print("Running ST-002 Auth & API Verification Tests...")

    # 1. Health check
    status, body = request_json("GET", "/api/health")
    assert status == 200 and body.get("status") == "ok", f"Health check failed: {status} {body}"
    print("  [PASS] GET /api/health -> 200 OK")

    # 2. Protected endpoint rejects unauthenticated request
    status, _ = request_json("GET", "/api/tasks")
    assert status == 401, f"Expected 401 for unauthenticated GET /api/tasks, got {status}"
    print("  [PASS] GET /api/tasks (unauthenticated) -> 401 Unauthorized")

    # 3. Register user
    unique_email = f"qa_{int(time.time() * 1000)}@taskmaster.app"
    status, body = request_json(
        "POST",
        "/api/auth/register",
        {"name": "Utkarsha Chavan", "email": unique_email, "password": "Password123"},
    )
    assert status == 201 and body.get("token"), f"Register failed: {status} {body}"
    token = body["token"]
    print(f"  [PASS] POST /api/auth/register -> 201 Created ({unique_email})")

    # 4. Verify /api/auth/me
    status, body = request_json("GET", "/api/auth/me", token=token)
    assert status == 200 and body["user"]["email"] == unique_email, f"Auth me failed: {status} {body}"
    print("  [PASS] GET /api/auth/me -> 200 OK")

    # 5. Authenticated POST /api/tasks (Report ST-002 test data: { "task": "New Task" })
    status, body = request_json("POST", "/api/tasks", {"task": "New Task"}, token=token)
    assert status == 201 and body.get("status") == "success", f"POST task failed: {status} {body}"
    task_id = body["data"]["id"]
    assert body["data"]["task"] == "New Task"
    print(f"  [PASS] POST /api/tasks -> 201 Created (id={task_id})")

    # 6. Authenticated GET /api/tasks
    status, body = request_json("GET", "/api/tasks", token=token)
    assert status == 200 and any(t["id"] == task_id for t in body.get("tasks", [])), "Created task missing in GET"
    print("  [PASS] GET /api/tasks -> contains created task")

    # 7. Negative validation check
    status, _ = request_json("POST", "/api/tasks", {"task": "   "}, token=token)
    assert status == 400, f"Expected 400 for empty task, got {status}"
    print("  [PASS] POST /api/tasks (empty) -> 400 Bad Request")

    # 8. Authenticated DELETE /api/tasks/:id
    status, body = request_json("DELETE", f"/api/tasks/{task_id}", token=token)
    assert status == 200 and body.get("status") == "deleted", f"DELETE failed: {status} {body}"
    print("  [PASS] DELETE /api/tasks/:id -> 200 Deleted")

    # 9. Logout invalidates token
    status, _ = request_json("POST", "/api/auth/logout", token=token)
    assert status == 200, f"Logout failed: {status}"
    status, _ = request_json("GET", "/api/auth/me", token=token)
    assert status == 401, f"Expected 401 after logout, got {status}"
    print("  [PASS] POST /api/auth/logout -> token invalidated")

    print("\nST-002 Auth & API Tests: 9 passed, 9 total")
    return 0


if __name__ == "__main__":
    sys.exit(run_api_tests())
