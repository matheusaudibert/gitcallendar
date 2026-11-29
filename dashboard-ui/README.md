# dashboard-ui

The private usage dashboard served by the API at `/dashboard`, built with
[beUI](https://beui.dev) components (React + Tailwind v4 + Motion).

```bash
npm install
npm run dev     # http://localhost:5173/dashboard/ — proxies /dashboard/api to uvicorn on :8765
npm run build   # writes the build to ../app/static/dashboard (commit it; the server only serves it)
```

beUI components are copy-paste source under `src/components`. Add more with
`node scripts/beui-add.mjs <slug>` (reads https://beui.dev/r/<slug>.json), then
install the npm dependencies it prints. The beUI agent skill lives in
`../.claude/skills/beui`.
