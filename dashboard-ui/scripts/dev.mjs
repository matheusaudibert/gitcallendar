// Local dashboard development: one command, hot reload, fake data.
//
//   npm run dev:full  ->  http://localhost:5173/dashboard/   (login: audi / dev)
//
// Starts the FastAPI backend on :8765 with a throwaway password and its own
// SQLite file (../data/dev-analytics.db, refilled with fake requests on each
// start), then Vite, which proxies /dashboard/api to it. Nothing here touches
// production; ship with `npm run build` + commit + deploy.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(ui, "..");
const win = process.platform === "win32";

const venvPython = path.join(root, ".venv", win ? "Scripts/python.exe" : "bin/python");
const python = existsSync(venvPython) ? venvPython : win ? "python" : "python3";

const env = {
  ...process.env,
  DASHBOARD_PASSWORD: "dev",
  ANALYTICS_DB_PATH: path.join(root, "data", "dev-analytics.db"),
  ORIGIN_SECRET: "dev",
  PYTHONUTF8: "1",
};

const seed = spawnSync(python, [path.join(ui, "scripts", "seed-dev-db.py")], { cwd: root, env, stdio: "inherit" });
if (seed.status !== 0) {
  console.error("[dev] Falha ao criar os dados falsos. Rode: .venv\\Scripts\\pip install -r requirements.txt");
  process.exit(1);
}

const children = [
  spawn(python, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8765", "--reload", "--reload-dir", "app"], {
    cwd: root,
    env,
    stdio: "inherit",
  }),
  spawn(win ? "npx.cmd" : "npx", ["vite", "--open", "/dashboard/"], { cwd: ui, stdio: "inherit", shell: win }),
];

const stop = () => {
  for (const child of children) if (!child.killed) child.kill();
  process.exit();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of children) child.on("exit", stop);
