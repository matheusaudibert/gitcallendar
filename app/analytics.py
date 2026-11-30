"""Request analytics: every /graph hit is stored in a small SQLite database so
the /dashboard page can show volume, origin (country/city), devices and
clients.

Privacy: the raw IP is never stored, only a salted hash of it (to count
unique visitors) plus the coarse location Vercel already resolved.

The client IP comes from `x-vercel-forwarded-for`, added by the Vercel proxy
project. It is trusted only when the request also carries the shared
`x-origin-secret`, so anyone calling the VPS directly cannot forge it.
Country/region/city come from a local GeoIP database (DB-IP / MaxMind .mmdb
at GEOIP_DB_PATH) when present — Vercel does not forward its geo headers on
external rewrites.
"""

from __future__ import annotations

import hashlib
import os
import re
import secrets
import sqlite3
import threading
import time
import unicodedata
from dataclasses import dataclass
from pathlib import Path

DB_PATH = Path(os.environ.get("ANALYTICS_DB_PATH", "data/analytics.db"))
RETENTION_DAYS = int(os.environ.get("ANALYTICS_RETENTION_DAYS", "180"))
ORIGIN_SECRET = os.environ.get("ORIGIN_SECRET", "")
RESOLUTIONS_PATH = Path(__file__).resolve().parent.parent / "RESOLUTIONS.md"
GEOIP_DB_PATH = Path(os.environ.get("GEOIP_DB_PATH", "data/geoip-city.mmdb"))

_SCHEMA = """
CREATE TABLE IF NOT EXISTS requests (
    id          INTEGER PRIMARY KEY,
    ts          INTEGER NOT NULL,
    status      INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    username    TEXT,
    width       INTEGER,
    height      INTEGER,
    size_given  INTEGER NOT NULL DEFAULT 0,
    shape       TEXT,
    background  TEXT,
    color       TEXT,
    language    TEXT,
    client      TEXT,
    platform    TEXT,
    os_version  TEXT,
    user_agent  TEXT,
    visitor     TEXT,
    country     TEXT,
    region      TEXT,
    city        TEXT,
    via         TEXT,
    error       TEXT,
    error_detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_requests_ts ON requests(ts);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None
_salt: str = ""
_inserts_since_prune = 0


# Reason recorded for rows stored before the error columns existed, inferred
# from the status code (the only thing kept for them).
_LEGACY_ERRORS = {
    400: "Username inválido",
    404: "Usuário não existe no GitHub",
    422: "Parâmetros inválidos",
    502: "Falha ao buscar no GitHub",
}


def _migrate(conn: sqlite3.Connection) -> None:
    cols = {r[1] for r in conn.execute("PRAGMA table_info(requests)")}
    if "error" in cols:
        return
    conn.execute("ALTER TABLE requests ADD COLUMN error TEXT")
    conn.execute("ALTER TABLE requests ADD COLUMN error_detail TEXT")
    note = "Registrada antes de o motivo ser salvo; motivo deduzido pelo status HTTP."
    for status, reason in _LEGACY_ERRORS.items():
        conn.execute("UPDATE requests SET error = ?, error_detail = ? WHERE status = ?", (reason, note, status))
    conn.execute(
        "UPDATE requests SET error = 'HTTP ' || status, error_detail = ? WHERE status >= 400 AND error IS NULL",
        (note,),
    )


def _connection() -> sqlite3.Connection:
    global _conn, _salt
    if _conn is None:
        DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(DB_PATH, check_same_thread=False, isolation_level=None)
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.executescript(_SCHEMA)
        _migrate(conn)
        row = conn.execute("SELECT value FROM meta WHERE key='salt'").fetchone()
        if row:
            _salt = row[0]
        else:
            _salt = secrets.token_hex(16)
            conn.execute("INSERT INTO meta(key, value) VALUES('salt', ?)", (_salt,))
        _conn = conn
    return _conn


# --------------------------------------------------------------------------
# Client / platform detection from the User-Agent
# --------------------------------------------------------------------------

_DARWIN_RE = re.compile(r"Darwin/(\d+)(?:\.(\d+))?")
_IOS_RE = re.compile(r"(?:iPhone OS|CPU OS|iOS)[ /](\d+)[_.](\d+)")
_ANDROID_RE = re.compile(r"Android (\d+(?:\.\d+)?)")
_BOT_RE = re.compile(
    r"bot|crawl|spider|preview|discord|telegram|whatsapp|slack|facebookexternalhit|embed",
    re.IGNORECASE,
)


def _ios_from_darwin(major: int, minor: int | None = None) -> str | None:
    """iOS version behind a Darwin kernel version, as "iOS X.Y".

    Checked against real phones: Darwin 27.0.0 -> iOS 27.0.x, 27.2.0 -> iOS
    27.2 (Apple aligned Darwin with the iOS number in 2026). Darwin 25.x was
    iOS 26.x; before that iOS = Darwin - 6 (24 -> 18, 23 -> 17, ...). The
    patch number (27.0.1) never shows up in the User-Agent. Darwin 26 has no
    known iOS release, so it is reported as unknown rather than guessed.
    """
    if major >= 27:
        ios = major
    elif major == 25:
        ios = 26
    elif 17 <= major <= 24:
        ios = major - 6
    else:
        return None
    return f"iOS {ios}.{minor}" if minor is not None else f"iOS {ios}"


def classify_user_agent(ua: str) -> tuple[str, str, str | None]:
    """Returns (client, platform, os_version) for a User-Agent string."""
    if not ua:
        return "Desconhecido", "Desconhecido", None

    os_version: str | None = None
    m = _IOS_RE.search(ua)
    if m:
        os_version = f"iOS {m.group(1)}.{m.group(2)}"
    elif (d := _DARWIN_RE.search(ua)) and "Mac OS X" not in ua:
        os_version = _ios_from_darwin(int(d.group(1)), int(d.group(2)) if d.group(2) else None)
    if (a := _ANDROID_RE.search(ua)) and os_version is None:
        os_version = f"Android {a.group(1)}"

    low = ua.lower()
    if "github-camo" in low:
        return "GitHub README (Camo)", "Web", None
    if any(k in ua for k in ("Shortcuts", "WorkflowKit", "BackgroundShortcutRunner")):
        return "Atalhos (iOS)", "iPhone", os_version
    if "iphone" in low or "ipad" in low or ("cfnetwork" in low and "darwin" in low):
        if "safari" in low and "mozilla" in low:
            return "Navegador (iOS)", "iPhone", os_version
        return "App iOS", "iPhone", os_version
    for name in ("Tasker", "MacroDroid", "Automate", "HTTP Shortcuts"):
        if name.lower() in low:
            return f"{name} (Android)", "Android", os_version
    if "android" in low:
        if "mozilla" in low:
            return "Navegador (Android)", "Android", os_version
        return "App Android", "Android", os_version
    if "okhttp" in low or "dalvik" in low:
        return "App Android", "Android", os_version
    if _BOT_RE.search(ua):
        return "Bot / preview de link", "Web", None
    if any(k in low for k in ("curl", "wget", "python", "httpx", "go-http", "node", "axios", "postman")):
        return "Script / CLI", "Outro", None
    if "mozilla" in low:
        return "Navegador (desktop)", "Desktop", None
    return "Outro", "Outro", None


# --------------------------------------------------------------------------
# Device lookup by resolution (from RESOLUTIONS.md)
# --------------------------------------------------------------------------

_ROW_RE = re.compile(r"^\|\s*([^|]+?)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*$")


def _load_resolutions() -> dict[tuple[int, int], dict[str, list[str]]]:
    table: dict[tuple[int, int], dict[str, list[str]]] = {}
    try:
        lines = RESOLUTIONS_PATH.read_text(encoding="utf-8").splitlines()
    except OSError:
        return table
    section = ""
    for line in lines:
        if line.startswith("## "):
            section = "iphone" if "iphone" in line.lower() else "android"
            continue
        m = _ROW_RE.match(line)
        if m and section:
            name, height, width = m.group(1), int(m.group(2)), int(m.group(3))
            table.setdefault((width, height), {"iphone": [], "android": []})[section].append(name)
    return table


RESOLUTIONS = _load_resolutions()


def device_label(width: int | None, height: int | None, size_given: bool, platform: str | None) -> str:
    """Best guess of the device family behind a resolution. Several phones
    share a resolution, so this is a family, not an exact model."""
    if not width or not height:
        return "Desconhecido"
    suffix = "" if size_given else " · tamanho padrão"
    match = RESOLUTIONS.get((width, height))
    if not match:
        return f"Personalizado {width}×{height}{suffix}"

    iphones, androids = match["iphone"], match["android"]
    if platform == "Android" and androids:
        names, kind = androids, "android"
    elif platform == "iPhone" and iphones:
        names, kind = iphones, "iphone"
    elif iphones:
        names, kind = iphones, "iphone"
    else:
        names, kind = androids, "android"

    if kind == "iphone" or len(names) <= 2:
        return " / ".join(names) + suffix
    return f"Android {width}×{height} ({len(names)} modelos, ex.: {names[0]}){suffix}"


# --------------------------------------------------------------------------
# GeoIP (optional)
# --------------------------------------------------------------------------

_geo_reader = None
_geo_mtime = 0.0


def _plain(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c)).lower().strip()


# DB-IP Lite has no subdivision ISO codes and names states in English, so map
# names (accent-insensitive) to the UF abbreviation.
_BR_STATES = {
    _plain(name): uf
    for uf, names in {
        "AC": ["Acre"], "AL": ["Alagoas"], "AP": ["Amapá"], "AM": ["Amazonas"], "BA": ["Bahia"],
        "CE": ["Ceará"], "DF": ["Distrito Federal", "Federal District"], "ES": ["Espírito Santo"],
        "GO": ["Goiás"], "MA": ["Maranhão"], "MT": ["Mato Grosso"], "MS": ["Mato Grosso do Sul"],
        "MG": ["Minas Gerais"], "PA": ["Pará"], "PB": ["Paraíba"], "PR": ["Paraná"],
        "PE": ["Pernambuco"], "PI": ["Piauí"], "RJ": ["Rio de Janeiro"],
        "RN": ["Rio Grande do Norte"], "RS": ["Rio Grande do Sul"], "RO": ["Rondônia"],
        "RR": ["Roraima"], "SC": ["Santa Catarina"], "SP": ["São Paulo"], "SE": ["Sergipe"],
        "TO": ["Tocantins"],
    }.items()
    for name in names
}


def br_state_code(name: str | None) -> str | None:
    if not name:
        return None
    return _BR_STATES.get(_plain(name.replace("State of ", "").replace("Estado de ", "")))


def _geo_lookup(ip: str | None) -> tuple[str | None, str | None, str | None]:
    """(country ISO code, region, city) for an IP, or Nones when no database
    is installed. Reopens the file when it is replaced by a monthly update."""
    global _geo_reader, _geo_mtime
    if not ip:
        return None, None, None
    try:
        mtime = GEOIP_DB_PATH.stat().st_mtime
    except OSError:
        return None, None, None
    try:
        if _geo_reader is None or mtime != _geo_mtime:
            import maxminddb

            _geo_reader = maxminddb.open_database(str(GEOIP_DB_PATH))
            _geo_mtime = mtime
        rec = _geo_reader.get(ip) or {}
    except Exception:  # noqa: BLE001 - bad IP or unreadable file: just no geo
        return None, None, None

    def name(node) -> str | None:
        names = (node or {}).get("names") or {}
        return names.get("pt-BR") or names.get("en")

    country = (rec.get("country") or {}).get("iso_code")
    if country != "BR":
        # Only Brazil is broken down; everything else is reported as "Outro".
        return country, None, None
    subdivisions = rec.get("subdivisions") or []
    state = name(subdivisions[0]) if subdivisions else None
    return country, br_state_code(state) or state, name(rec.get("city"))


# --------------------------------------------------------------------------
# Recording
# --------------------------------------------------------------------------


@dataclass
class Origin:
    ip: str | None
    country: str | None
    region: str | None
    city: str | None
    via: str  # "vercel" (trusted proxy) or "direto"


def resolve_origin(headers, peer_ip: str | None) -> Origin:
    """Trusts Vercel's client headers only when the shared secret matches."""
    supplied = headers.get("x-origin-secret", "")
    if ORIGIN_SECRET and supplied and secrets.compare_digest(supplied, ORIGIN_SECRET):
        # On external rewrites Vercel sends the client IP here; X-Real-Ip is
        # Vercel's own egress IP (set by Traefik), so it must not be used.
        forwarded = headers.get("x-vercel-forwarded-for") or headers.get("x-vercel-proxied-for") or ""
        ip = forwarded.split(",")[0].strip() or None
        return Origin(ip, None, None, None, "vercel")

    # Direct hit (or proxy without the secret): Traefik sets X-Real-Ip to the
    # actual TCP peer, which can't be spoofed by the client.
    return Origin(headers.get("x-real-ip") or peer_ip, None, None, None, "direto")


def _visitor_hash(ip: str | None) -> str | None:
    if not ip:
        return None
    return hashlib.sha256(f"{_salt}|{ip}".encode()).hexdigest()[:16]


def record(
    *,
    status: int,
    duration_ms: int,
    query: dict[str, str],
    user_agent: str,
    origin: Origin,
    width: int,
    height: int,
    error: str | None = None,
    error_detail: str | None = None,
) -> None:
    global _inserts_since_prune
    if status < 400:
        error = error_detail = None
    elif not error:
        error = f"HTTP {status}"
    client, platform, os_version = classify_user_agent(user_agent)
    country, region, city = _geo_lookup(origin.ip)
    with _lock:
        conn = _connection()
        conn.execute(
            """INSERT INTO requests (ts, status, duration_ms, username, width, height, size_given,
                   shape, background, color, language, client, platform, os_version, user_agent,
                   visitor, country, region, city, via, error, error_detail)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                int(time.time()),
                status,
                duration_ms,
                (query.get("username") or "")[:40] or None,
                width,
                height,
                int("width" in query or "height" in query),
                (query.get("shape") or "rounded")[:20],
                (query.get("background") or "github")[:20],
                (query.get("color") or "green")[:20],
                (query.get("language") or "en")[:10],
                client,
                platform,
                os_version,
                user_agent[:300] or None,
                _visitor_hash(origin.ip),
                country,
                (region or "")[:80] or None,
                (city or "")[:80] or None,
                origin.via,
                (error or "")[:120] or None,
                (error_detail or "")[:1000] or None,
            ),
        )
        _inserts_since_prune += 1
        if _inserts_since_prune >= 1000:
            _inserts_since_prune = 0
            conn.execute("DELETE FROM requests WHERE ts < ?", (int(time.time()) - RETENTION_DAYS * 86400,))


# --------------------------------------------------------------------------
# Queries for the dashboard
# --------------------------------------------------------------------------

RANGES = {"24h": 24 * 3600, "7d": 7 * 86400, "30d": 30 * 86400, "90d": 90 * 86400}


def stats(
    range_key: str,
    tz_offset_seconds: int,
    window: tuple[int, int] | None = None,
    days: tuple[str, str] | None = None,
) -> dict:
    """Dashboard numbers for a rolling range ("24h", "7d", ...) or, when
    `window` is given, for that exact [since, until) span: the calendar days
    `days` (first, last), midnight to midnight."""
    now = int(time.time())
    if window:
        since, until = window
        range_key = "custom"
    else:
        range_key = range_key if range_key in RANGES else "24h"
        since, until = now - RANGES[range_key], now + 1
    bucket = 3600 if until - since <= 7 * 86400 + 1 else 86400

    with _lock:
        conn = _connection()
        q = lambda sql, *args: conn.execute(sql, (since, until, *args)).fetchall()  # noqa: E731

        total, visitors, users, errors, avg_ms = q(
            """SELECT COUNT(*), COUNT(DISTINCT visitor), COUNT(DISTINCT lower(username)),
                      SUM(status >= 400), AVG(duration_ms)
               FROM requests WHERE ts >= ? AND ts < ?"""
        )[0]
        p95_row = q(
            "SELECT duration_ms FROM requests WHERE ts >= ? AND ts < ? ORDER BY duration_ms LIMIT 1 OFFSET ?",
            max(int((total or 0) * 0.95) - 1, 0),
        )

        # Buckets are aligned to the viewer's local hour/day, then shifted back to UTC.
        series = conn.execute(
            f"""SELECT ((ts + ?) / {bucket}) * {bucket} - ? AS b, COUNT(*), COUNT(DISTINCT visitor),
                       SUM(status >= 400)
                FROM requests WHERE ts >= ? AND ts < ? GROUP BY b ORDER BY b""",
            (tz_offset_seconds, tz_offset_seconds, since, until),
        ).fetchall()

        def top(column: str, limit: int = 10, where: str = "") -> list[list]:
            rows = q(
                f"""SELECT {column} AS k, COUNT(*) AS n, COUNT(DISTINCT visitor)
                    FROM requests WHERE ts >= ? AND ts < ? {where} GROUP BY k ORDER BY n DESC LIMIT ?""",
                limit,
            )
            return [list(r) for r in rows]

        device_rows = q(
            """SELECT width, height, size_given, platform, COUNT(*), COUNT(DISTINCT visitor)
               FROM requests WHERE ts >= ? AND ts < ? GROUP BY width, height, size_given, platform"""
        )
        recent = q(
            """SELECT ts, status, duration_ms, username, width, height, size_given, client, platform,
                      os_version, country, region, city, via, background, color, shape,
                      error, error_detail
               FROM requests WHERE ts >= ? AND ts < ? ORDER BY ts DESC, id DESC LIMIT 100"""
        )
        # Every failed request of the period (capped), with its reason.
        failures = q(
            """SELECT ts, status, duration_ms, username, error, error_detail, client, platform,
                      os_version, country, region, city
               FROM requests WHERE ts >= ? AND ts < ? AND status >= 400
               ORDER BY ts DESC, id DESC LIMIT 1000"""
        )
        # Requests per local calendar day (total, successes, errors, visitors) for the
        # monthly view; the whole retention window, independent of the range.
        daily = conn.execute(
            """SELECT date(ts + ?, 'unixepoch') AS day, COUNT(*), SUM(status < 400), SUM(status >= 400),
                      COUNT(DISTINCT visitor)
               FROM requests WHERE ts >= ? GROUP BY day ORDER BY day""",
            (tz_offset_seconds, now - (RETENTION_DAYS + 1) * 86400),
        ).fetchall()

    devices: dict[str, list[int]] = {}
    for width, height, size_given, platform, n, v in device_rows:
        label = device_label(width, height, bool(size_given), platform)
        agg = devices.setdefault(label, [0, 0])
        agg[0] += n
        agg[1] += v

    return {
        "range": range_key,
        "from": days[0] if days else None,
        "to": days[1] if days else None,
        "since": since,
        "until": until,
        "bucket": bucket,
        "generated_at": now,
        "totals": {
            "requests": total or 0,
            "visitors": visitors or 0,
            "usernames": users or 0,
            "errors": errors or 0,
            "avg_ms": round(avg_ms or 0),
            "p95_ms": p95_row[0][0] if p95_row else 0,
        },
        "series": [list(r) for r in series],
        "countries": top("CASE WHEN country = 'BR' THEN 'BR' ELSE 'Outro' END", 2),
        "states": top("region", 27, "AND country = 'BR' AND region IS NOT NULL"),
        "cities": top("city || ' (' || COALESCE(region, '?') || ')'", 20, "AND country = 'BR' AND city IS NOT NULL"),
        "devices": sorted(([k, *v] for k, v in devices.items()), key=lambda r: -r[1])[:15],
        "clients": top("client"),
        "os_versions": top(
            "CASE WHEN platform = 'iPhone' AND os_version IS NOT NULL "
            "THEN 'iPhone (' || os_version || ')' ELSE COALESCE(platform, '?') END"
        ),
        "usernames": top("lower(username)", 10),
        "backgrounds": top("background"),
        "colors": top("color"),
        "shapes": top("shape"),
        "languages": top("language"),
        "statuses": top("status"),
        "error_reasons": top("COALESCE(error, 'HTTP ' || status)", 20, "AND status >= 400"),
        "failures": [list(r) for r in failures],
        "via": top("via"),
        "recent": [list(r) for r in recent],
        "daily": [list(r) for r in daily],
        "retention_days": RETENTION_DAYS,
        "today": time.strftime("%Y-%m-%d", time.gmtime(now + tz_offset_seconds)),
    }
