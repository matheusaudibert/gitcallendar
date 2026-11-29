# dashboard-ui

The private usage dashboard served by the API at `/dashboard`, built with
[beUI](https://beui.dev) components (React + Tailwind v4 + Motion).

```bash
npm install
npm run dev:full  # local dev: backend + Vite with hot reload, fake data — login audi / dev
npm run build     # writes the build to ../app/static/dashboard (commit it; the server only serves it)
```

`npm run dev:full` starts the FastAPI backend on :8765 (Python from `../.venv`,
throwaway password `dev`, its own `../data/dev-analytics.db` refilled with fake
requests on each start) and Vite on http://localhost:5173/dashboard/, which
proxies `/dashboard/api` to it. Edits under `src/` show up instantly; nothing
touches production. `npm run dev` runs Vite alone, if the backend is already up.

To ship: `npm run build`, commit `app/static/dashboard`, push, deploy on Coolify.

beUI components are copy-paste source under `src/components`. Add more with
`node scripts/beui-add.mjs <slug>` (reads https://beui.dev/r/<slug>.json), then
install the npm dependencies it prints. The beUI agent skill lives in
`../.claude/skills/beui`.
