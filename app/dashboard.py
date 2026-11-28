"""Password-protected usage dashboard at /dashboard (HTTP Basic auth; any
username, password = DASHBOARD_PASSWORD). Disabled (404) when the password
isn't configured."""

from __future__ import annotations

import asyncio
import os
import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.security import HTTPBasic, HTTPBasicCredentials

from . import analytics

DASHBOARD_PASSWORD = os.environ.get("DASHBOARD_PASSWORD", "")
DASHBOARD_TZ = ZoneInfo(os.environ.get("DASHBOARD_TZ", "America/Sao_Paulo"))
NO_STORE = {"Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store"}

router = APIRouter()
_basic = HTTPBasic(auto_error=False)


def _require_auth(credentials: HTTPBasicCredentials | None = Depends(_basic)) -> None:
    if not DASHBOARD_PASSWORD:
        raise HTTPException(status_code=404)
    if credentials is None or not secrets.compare_digest(
        credentials.password.encode(), DASHBOARD_PASSWORD.encode()
    ):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized",
            headers={"WWW-Authenticate": 'Basic realm="gitcalendar dashboard"', **NO_STORE},
        )


@router.get("/dashboard", response_class=HTMLResponse, dependencies=[Depends(_require_auth)])
async def dashboard_page() -> HTMLResponse:
    return HTMLResponse(_PAGE, headers=NO_STORE)


@router.get("/dashboard/api/stats", dependencies=[Depends(_require_auth)])
async def dashboard_stats(range: str = Query("24h")) -> JSONResponse:
    offset = int(datetime.now(DASHBOARD_TZ).utcoffset().total_seconds())
    data = await asyncio.to_thread(analytics.stats, range, offset)
    data["tz_offset"] = offset
    return JSONResponse(data, headers=NO_STORE)


_PAGE = """<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>gitcalendar · consumo</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>
<style>
  :root {
    --bg: #0d1117; --panel: #161b22; --border: #30363d; --text: #e6edf3; --muted: #8b949e;
    --green-1: #0e4429; --green-2: #006d32; --green-3: #26a641; --green-4: #39d353; --red: #f85149;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text);
         font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between;
           padding: 20px 24px; border-bottom: 1px solid var(--border); }
  h1 { margin: 0; font-size: 18px; font-weight: 600; display: flex; gap: 10px; align-items: center; }
  h1 .dots { display: grid; grid-template-columns: repeat(4, 8px); gap: 3px; }
  h1 .dots i { width: 8px; height: 8px; border-radius: 2px; display: block; }
  .ranges { display: flex; gap: 4px; background: var(--panel); border: 1px solid var(--border);
            border-radius: 8px; padding: 3px; }
  .ranges button { background: none; border: 0; color: var(--muted); padding: 6px 12px; border-radius: 6px;
                   cursor: pointer; font: inherit; }
  .ranges button.on { background: var(--green-2); color: #fff; }
  .meta { color: var(--muted); font-size: 12px; }
  main { padding: 20px 24px 40px; max-width: 1400px; margin: 0 auto; display: grid; gap: 16px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
  .card { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 16px; min-width: 0; }
  .kpi .label { color: var(--muted); font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
  .kpi .value { font-size: 28px; font-weight: 600; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .kpi .sub { color: var(--muted); font-size: 12px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; }
  h2 { margin: 0 0 12px; font-size: 13px; font-weight: 600; color: var(--muted);
       text-transform: uppercase; letter-spacing: .05em; }
  .chart { position: relative; height: 260px; }
  .bars { display: grid; gap: 8px; }
  .bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; }
  .bar .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar .num { color: var(--muted); font-variant-numeric: tabular-nums; text-align: right; }
  .bar .track { grid-column: 1 / -1; height: 6px; background: #21262d; border-radius: 3px; overflow: hidden; }
  .bar .fill { height: 100%; background: var(--green-3); border-radius: 3px; }
  .empty { color: var(--muted); font-style: italic; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #21262d; white-space: nowrap; }
  th { color: var(--muted); font-weight: 500; position: sticky; top: 0; background: var(--panel); }
  td.err { color: var(--red); }
  .pill { display: inline-block; padding: 1px 7px; border-radius: 10px; font-size: 11px;
          border: 1px solid var(--border); color: var(--muted); }
  @media (max-width: 600px) {
    header, main { padding-left: 16px; padding-right: 16px; }
    .grid { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
<header>
  <h1><span class="dots"><i style="background:var(--green-1)"></i><i style="background:var(--green-2)"></i><i style="background:var(--green-3)"></i><i style="background:var(--green-4)"></i></span>gitcalendar · consumo</h1>
  <div class="ranges" id="ranges">
    <button data-r="24h">24h</button><button data-r="7d">7 dias</button>
    <button data-r="30d">30 dias</button><button data-r="90d">90 dias</button>
  </div>
  <div class="meta" id="meta">carregando…</div>
</header>
<main>
  <section class="kpis" id="kpis"></section>
  <section class="card"><h2>Requests ao longo do tempo</h2><div class="chart"><canvas id="series"></canvas></div></section>
  <section class="grid">
    <div class="card"><h2>Brasil × Outro</h2><div class="bars" id="countries"></div></div>
    <div class="card"><h2>Estados</h2><div class="bars" id="states"></div></div>
    <div class="card"><h2>Cidades</h2><div class="bars" id="cities"></div></div>
    <div class="card"><h2>Celulares (pela resolução)</h2><div class="bars" id="devices"></div></div>
    <div class="card"><h2>Cliente</h2><div class="bars" id="clients"></div></div>
    <div class="card"><h2>Sistema</h2><div class="bars" id="os_versions"></div></div>
    <div class="card"><h2>Usuários do GitHub mais pedidos</h2><div class="bars" id="usernames"></div></div>
    <div class="card"><h2>Fundo</h2><div class="bars" id="backgrounds"></div></div>
    <div class="card"><h2>Cor</h2><div class="bars" id="colors"></div></div>
    <div class="card"><h2>Formato</h2><div class="bars" id="shapes"></div></div>
    <div class="card"><h2>Idioma</h2><div class="bars" id="languages"></div></div>
    <div class="card"><h2>Status HTTP</h2><div class="bars" id="statuses"></div></div>
    <div class="card"><h2>Origem do tráfego</h2><div class="bars" id="via"></div></div>
  </section>
  <section class="card"><h2>Últimas 100 requests</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Quando</th><th>Status</th><th>ms</th><th>Usuário</th><th>Celular</th><th>Cliente</th>
      <th>Sistema</th><th>Local</th><th>Tema</th><th>Via</th></tr></thead>
      <tbody id="recent"></tbody>
    </table></div>
  </section>
</main>
<script>
const $ = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat("pt-BR");
let range = localStorageGet("range") || "24h";
let chart;

function localStorageGet(k) { try { return localStorage.getItem("gc-" + k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem("gc-" + k, v); } catch {} }

function flag(code) {
  if (!code || !/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) + " ";
}
const UF = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul",
  MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí",
  RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima",
  SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};
function countryName(code) {
  return code === "BR" ? flag("BR") + "Brasil" : "Outro (fora do Brasil ou sem localização)";
}
function stateName(code) { return UF[code] ? `${UF[code]} (${code})` : String(code); }

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text") node.textContent = v; else if (k === "style") node.style.cssText = v; else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

function bars(id, rows, label = (k) => (k === null ? "Desconhecido" : String(k))) {
  const box = $(id);
  box.replaceChildren();
  if (!rows.length) { box.append(el("div", { class: "empty", text: "Sem dados no período" })); return; }
  const max = Math.max(...rows.map((r) => r[1]));
  for (const [k, n, v] of rows) {
    box.append(el("div", { class: "bar", title: `${fmt.format(n)} requests · ${fmt.format(v)} visitantes` }, [
      el("span", { class: "name", text: label(k) }),
      el("span", { class: "num", text: `${fmt.format(n)} · ${fmt.format(v)} vis.` }),
      el("div", { class: "track" }, [el("div", { class: "fill", style: `width:${(n / max) * 100}%` })]),
    ]));
  }
}

function kpis(t) {
  const items = [
    ["Requests", fmt.format(t.requests), ""],
    ["Visitantes únicos", fmt.format(t.visitors), "IPs distintos (anonimizados)"],
    ["Perfis do GitHub", fmt.format(t.usernames), "usernames distintos"],
    ["Erros", fmt.format(t.errors), t.requests ? ((t.errors / t.requests) * 100).toFixed(1) + "% das requests" : ""],
    ["Tempo médio", t.avg_ms + " ms", "p95: " + t.p95_ms + " ms"],
  ];
  $("kpis").replaceChildren(...items.map(([l, v, s]) =>
    el("div", { class: "card kpi" }, [el("div", { class: "label", text: l }), el("div", { class: "value", text: v }), el("div", { class: "sub", text: s })])));
}

function series(data) {
  const pts = new Map(data.series.map((r) => [r[0], r]));
  const now = data.generated_at, start = now - { "24h": 86400, "7d": 604800, "30d": 2592000, "90d": 7776000 }[data.range];
  const b = data.bucket, off = data.tz_offset;
  const labels = [], req = [], vis = [], err = [];
  for (let t = Math.floor((start + off) / b) * b - off; t <= now; t += b) {
    const r = pts.get(t) || [t, 0, 0, 0];
    const d = new Date((t + off) * 1000);
    labels.push(b === 3600
      ? `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} ${String(d.getUTCHours()).padStart(2, "0")}h`
      : `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
    req.push(r[1]); vis.push(r[2]); err.push(r[3]);
  }
  const cfg = {
    type: "bar",
    data: { labels, datasets: [
      { type: "bar", label: "Requests", data: req, backgroundColor: "#26a641", borderRadius: 2, order: 2 },
      { type: "line", label: "Visitantes", data: vis, borderColor: "#58a6ff", backgroundColor: "#58a6ff", pointRadius: 0, tension: .3, order: 1 },
      { type: "line", label: "Erros", data: err, borderColor: "#f85149", backgroundColor: "#f85149", pointRadius: 0, tension: .3, order: 0 },
    ] },
    options: {
      maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { labels: { color: "#8b949e", boxWidth: 10 } } },
      scales: {
        x: { ticks: { color: "#8b949e", maxRotation: 0, autoSkipPadding: 16 }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { color: "#8b949e", precision: 0 }, grid: { color: "#21262d" } },
      },
    },
  };
  if (chart) chart.destroy();
  chart = new Chart($("series"), cfg);
}

function recent(rows, off) {
  $("recent").replaceChildren(...rows.map((r) => {
    const [ts, status, ms, user, w, h, given, client, platform, osv, country, region, city, via, bg, color, shape] = r;
    const d = new Date((ts + off) * 1000);
    const when = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} ` +
      `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}:${String(d.getUTCSeconds()).padStart(2, "0")}`;
    const place = country === "BR" ? (city ? `${city} · ${region || "?"}` : region ? stateName(region) : "Brasil") : "Outro";
    return el("tr", {}, [
      el("td", { text: when }),
      el("td", { class: status >= 400 ? "err" : "", text: String(status) }),
      el("td", { text: String(ms) }),
      el("td", { text: user || "—" }),
      el("td", { text: `${w}×${h}${given ? "" : " (padrão)"}` }),
      el("td", { text: client || "—" }),
      el("td", { text: [platform, osv].filter(Boolean).join(" · ") || "—" }),
      el("td", { text: place }),
      el("td", { text: `${bg}/${color}/${shape}` }),
      el("td", {}, [el("span", { class: "pill", text: via })]),
    ]);
  }));
}

async function load() {
  document.querySelectorAll("#ranges button").forEach((b) => b.classList.toggle("on", b.dataset.r === range));
  try {
    // location.origin never carries user:pass, which fetch() would reject.
    const res = await fetch(`${location.origin}/dashboard/api/stats?range=${encodeURIComponent(range)}`, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    kpis(data.totals);
    series(data);
    bars("countries", data.countries, countryName);
    bars("states", data.states, stateName);
    bars("cities", data.cities);
    bars("devices", data.devices);
    bars("clients", data.clients);
    bars("os_versions", data.os_versions);
    bars("usernames", data.usernames, (k) => (k ? "@" + k : "—"));
    bars("backgrounds", data.backgrounds);
    bars("colors", data.colors);
    bars("shapes", data.shapes);
    bars("languages", data.languages);
    bars("statuses", data.statuses);
    bars("via", data.via, (k) => (k === "vercel" ? "Via gitcalendar-image.vercel.app" : "Acesso direto à VPS"));
    recent(data.recent, data.tz_offset);
    $("meta").textContent = "Atualizado às " + new Date().toLocaleTimeString("pt-BR") + " · atualiza a cada 60 s";
  } catch (e) {
    $("meta").textContent = "Falha ao carregar: " + e.message;
  }
}

$("ranges").addEventListener("click", (e) => {
  const r = e.target.dataset && e.target.dataset.r;
  if (r) { range = r; localStorageSet("range", r); load(); }
});
load();
setInterval(load, 60000);
</script>
</body>
</html>
"""
