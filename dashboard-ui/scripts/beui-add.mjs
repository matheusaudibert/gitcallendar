// Installs beUI components straight from the public registry (https://beui.dev/r),
// the same JSON the shadcn CLI reads: writes each item's files under src/ and
// follows registryDependencies. Used because `shadcn add` can't run npm on
// this Windows setup. Usage: node scripts/beui-add.mjs card tabs bar-chart ...
// Then install the printed npm dependencies.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");
const seen = new Set();
const deps = new Set();
const written = [];
const conflicts = [];

function itemUrl(ref) {
  if (/^https?:\/\//.test(ref)) return ref;
  return `https://beui.dev/r/${ref.replace(/^@beui\//, "")}.json`;
}

async function install(ref) {
  const url = itemUrl(ref);
  if (seen.has(url)) return;
  seen.add(url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const item = await res.json();
  if (item.type === "registry:theme") return; // theme CSS lives in src/index.css
  for (const d of item.dependencies ?? []) deps.add(d);
  for (const dep of item.registryDependencies ?? []) await install(dep);
  for (const file of item.files ?? []) {
    const rel = (file.target ?? file.path).replace(/^@/, "");
    const dest = path.join(src, rel);
    let existing = null;
    try {
      existing = await readFile(dest, "utf8");
    } catch {}
    if (existing === file.content) continue;
    if (existing !== null && !seen.has(`overwrite:${rel}`)) conflicts.push(`${rel} (from ${item.name}, replaced)`);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, file.content);
    written.push(rel);
  }
}

for (const ref of process.argv.slice(2)) await install(ref);
console.log(`wrote ${written.length} files`);
if (conflicts.length) console.log("differing shared files replaced:\n  " + conflicts.join("\n  "));
console.log("npm dependencies: " + [...deps].sort().join(" "));
