"""Fills the local dev analytics DB with fake requests so the dashboard has data.

Run by `npm run dev:full` (scripts/dev.mjs). The DB path comes from
ANALYTICS_DB_PATH; it is wiped and refilled on every start, so the "last 24h"
range always has fresh data.
"""
import random
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from app import analytics  # noqa: E402

conn = analytics._connection()
conn.execute("DELETE FROM requests")
random.seed(7)
now = int(time.time())
places = [("BR", "SP", "São Paulo"), ("BR", "SP", "Campinas"), ("BR", "RJ", "Rio de Janeiro"), ("BR", "MG", "Belo Horizonte"),
          ("BR", "PR", "Curitiba"), ("BR", "DF", "Brasília"), ("BR", "BA", "Salvador"), ("BR", "RS", "Porto Alegre"),
          ("BR", "PB", "João Pessoa"), ("US", None, None), ("PT", None, None), (None, None, None)]
weights = [30, 10, 14, 9, 7, 5, 4, 4, 3, 6, 3, 2]
sizes = [(1179, 2556, 1), (1206, 2622, 1), (1290, 2796, 1), (1320, 2868, 1), (1080, 2400, 1), (1170, 2532, 1), (1179, 2556, 0)]
clients = [("Atalhos (iOS)", "iPhone", "iOS 26"), ("Atalhos (iOS)", "iPhone", "iOS 18"), ("App Android", "Android", "Android 15"),
           ("GitHub README (Camo)", "Web", None), ("Navegador (desktop)", "Desktop", None)]
users = ["matheusaudibert", "torvalds", "gaearon", "sindresorhus", "yyx990803", "tj"]
rows = []
for _ in range(1400):
    ts = now - int(random.betavariate(1.2, 4) * 120 * 86400)
    country, region, city = random.choices(places, weights)[0]
    w, h, given = random.choice(sizes)
    client, platform, osv = random.choices(clients, [50, 15, 15, 12, 8])[0]
    status = random.choices([200, 404, 422, 502], [94, 3, 2, 1])[0]
    user = random.choice(users)
    error, detail = {
        200: (None, None),
        404: ("Usuário não existe no GitHub", f"GitHub user '{user}' not found"),
        422: ("Parâmetros inválidos", "shape: Input should be 'rounded', 'square' or 'circle'"),
        502: ("Falha ao buscar no GitHub", "Could not reach GitHub after 3 attempts: GitHub returned HTTP 503"),
    }[status]
    rows.append((ts, status, random.randint(40, 1400), user, w, h, given,
                 random.choice(["rounded", "circle", "square"]), random.choice(["github", "dark", "light"]),
                 random.choice(["green", "blue", "purple", "red"]), random.choice(["en", "pt"]),
                 client, platform, osv, "dev-seed", f"v{random.randint(1, 260)}", country, region, city,
                 random.choices(["vercel", "direto"], [95, 5])[0], error, detail))
conn.executemany(
    """INSERT INTO requests (ts, status, duration_ms, username, width, height, size_given, shape, background, color,
       language, client, platform, os_version, user_agent, visitor, country, region, city, via, error, error_detail)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
    rows,
)
print(f"[dev] {len(rows)} requisições falsas em {analytics.DB_PATH}")
