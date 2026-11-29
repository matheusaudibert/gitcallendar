"""Private usage dashboard at /dashboard.

The UI is a React app built with beUI components (source in dashboard-ui/,
built into app/static/dashboard/). This module serves that build and the JSON
endpoints it calls.

Login (user DASHBOARD_USER, default "audi", and DASHBOARD_PASSWORD) sets a
signed, HttpOnly session cookie valid for a year, so the browser stays logged
in. Changing the password invalidates every existing session. Everything is
disabled (404) when the password isn't configured.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from . import analytics

DASHBOARD_USER = os.environ.get("DASHBOARD_USER", "audi")
DASHBOARD_PASSWORD = os.environ.get("DASHBOARD_PASSWORD", "")
DASHBOARD_TZ = ZoneInfo(os.environ.get("DASHBOARD_TZ", "America/Sao_Paulo"))
NO_STORE = {"Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store"}
BUILD_DIR = Path(__file__).resolve().parent / "static" / "dashboard"

SESSION_COOKIE = "gc_dash"
SESSION_TTL = 365 * 86400
# The signing key depends on the password, so a password change logs everyone out.
_SESSION_KEY = hashlib.sha256(
    f"gc-dashboard|{DASHBOARD_USER}|{DASHBOARD_PASSWORD}|{os.environ.get('ORIGIN_SECRET', '')}".encode()
).digest()

router = APIRouter()

# Hashed, immutable build assets (JS/CSS). Mounted by main.py.
assets_app = StaticFiles(directory=BUILD_DIR / "assets", check_dir=False)


def _sign(expires: int) -> str:
    mac = hmac.new(_SESSION_KEY, f"{DASHBOARD_USER}|{expires}".encode(), hashlib.sha256).hexdigest()
    return f"{expires}.{mac}"


def _logged_in(request: Request) -> bool:
    token = request.cookies.get(SESSION_COOKIE, "")
    expires = token.partition(".")[0]
    if not expires.isdigit() or int(expires) < time.time():
        return False
    return secrets.compare_digest(token, _sign(int(expires)))


def _enabled() -> None:
    if not DASHBOARD_PASSWORD:
        raise HTTPException(status_code=404)


def _is_https(request: Request) -> bool:
    return request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"


# Hosts whose root opens the dashboard (e.g. logs.thegitcalendar.com).
DASHBOARD_HOSTS = {
    h.strip().lower() for h in os.environ.get("DASHBOARD_HOSTS", "logs.thegitcalendar.com").split(",") if h.strip()
}


async def dashboard_host_only(request: Request, call_next):
    """HTTP middleware (registered in main.py): on a dashboard host, anything
    outside /dashboard - the root, /graph, typos - goes to the dashboard."""
    host = request.headers.get("host", "").split(":")[0].lower()
    path = request.url.path
    inside = path == "/dashboard" or (path.startswith("/dashboard/") and path != "/dashboard/")
    if host in DASHBOARD_HOSTS and not inside:
        return RedirectResponse("/dashboard", status_code=302)
    return await call_next(request)


@router.get("/dashboard")
async def dashboard_page():
    """The app shell; it shows the login form itself when there's no session."""
    _enabled()
    index = BUILD_DIR / "index.html"
    if not index.exists():
        raise HTTPException(status_code=503, detail="Dashboard build missing: run npm run build in dashboard-ui/")
    return FileResponse(index, media_type="text/html", headers=NO_STORE)


# Top-level files from dashboard-ui/public (the thegitcalendar.com icon).
_PUBLIC_FILES = {"favicon.ico": "image/x-icon", "logo.png": "image/png"}


@router.get("/dashboard/{name}")
async def dashboard_public_file(name: str):
    if name not in _PUBLIC_FILES:
        raise HTTPException(status_code=404)
    return FileResponse(BUILD_DIR / name, media_type=_PUBLIC_FILES[name], headers={"Cache-Control": "public, max-age=86400"})


@router.get("/dashboard/api/session")
async def dashboard_session(request: Request) -> JSONResponse:
    _enabled()
    return JSONResponse({"authenticated": _logged_in(request), "user": DASHBOARD_USER}, headers=NO_STORE)


@router.post("/dashboard/api/login")
async def dashboard_login(request: Request) -> JSONResponse:
    _enabled()
    body = (await request.body()).decode("utf-8", "replace")
    if request.headers.get("content-type", "").startswith("application/json"):
        try:
            data = json.loads(body or "{}")
        except ValueError:
            data = {}
        user, password = str(data.get("user", "")), str(data.get("password", ""))
    else:
        form = parse_qs(body)
        user, password = (form.get("user") or [""])[0], (form.get("password") or [""])[0]

    ok_user = secrets.compare_digest(user.strip().lower().encode(), DASHBOARD_USER.lower().encode())
    ok_pass = secrets.compare_digest(password.encode(), DASHBOARD_PASSWORD.encode())
    if not (ok_user and ok_pass):
        return JSONResponse({"ok": False, "error": "Usuário ou senha incorretos."}, status_code=401, headers=NO_STORE)

    response = JSONResponse({"ok": True}, headers=NO_STORE)
    response.set_cookie(
        SESSION_COOKIE,
        _sign(int(time.time()) + SESSION_TTL),
        max_age=SESSION_TTL,
        path="/dashboard",
        httponly=True,
        secure=_is_https(request),
        samesite="lax",
    )
    return response


@router.post("/dashboard/api/logout")
async def dashboard_logout() -> JSONResponse:
    response = JSONResponse({"ok": True}, headers=NO_STORE)
    response.delete_cookie(SESSION_COOKIE, path="/dashboard")
    return response


@router.get("/dashboard/api/stats")
async def dashboard_stats(
    request: Request,
    range: str = Query("24h"),
    day_from: str | None = Query(None, alias="from"),
    day_to: str | None = Query(None, alias="to"),
) -> JSONResponse:
    """`range` is a rolling window. `from`/`to` (YYYY-MM-DD, `to` inclusive and
    optional) are calendar days in DASHBOARD_TZ (Brasília): from midnight of the
    first day to midnight after the last one."""
    _enabled()
    if not _logged_in(request):
        return JSONResponse({"detail": "login required"}, status_code=401, headers=NO_STORE)
    window = days = None
    if day_from:
        try:
            first = datetime.strptime(day_from, "%Y-%m-%d").replace(tzinfo=DASHBOARD_TZ)
            last = datetime.strptime(day_to or day_from, "%Y-%m-%d").replace(tzinfo=DASHBOARD_TZ)
        except ValueError:
            return JSONResponse({"detail": "invalid date"}, status_code=422, headers=NO_STORE)
        if last < first:
            first, last = last, first
        end = (last + timedelta(days=1)).replace(tzinfo=DASHBOARD_TZ)
        window = (int(first.timestamp()), int(end.timestamp()))
        days = (first.strftime("%Y-%m-%d"), last.strftime("%Y-%m-%d"))
        offset = int(first.utcoffset().total_seconds())
    else:
        offset = int(datetime.now(DASHBOARD_TZ).utcoffset().total_seconds())
    data = await asyncio.to_thread(analytics.stats, range, offset, window, days)
    data["tz_offset"] = offset
    return JSONResponse(data, headers=NO_STORE)
