// The app is a shell that loads from the site, so the service worker has to know
// every file the build produced — including the chunks a screen only asks for
// later, like the login page after a session check fails. A list written here at
// build time is that knowledge: the worker caches the whole thing on install, so
// no lazily-imported chunk is ever missing offline.
import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const STATIC = ".vercel/output/static";
const OUTPUT = join(STATIC, "sw-assets.json");
const SKIP = new Set(["/sw.js", "/sw-assets.json"]);

function walk(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const info = statSync(path);
    if (info.isDirectory()) {
      found.push(...walk(path));
      continue;
    }
    const url = "/" + relative(STATIC, path).split(sep).join("/");
    if (SKIP.has(url) || url.endsWith(".map")) continue;
    found.push(url);
  }
  return found;
}

let files = [];
try {
  files = walk(STATIC).sort();
} catch {
  console.error("[sw-manifest] no build output at", STATIC);
  process.exit(0);
}

mkdirSync(STATIC, { recursive: true });
writeFileSync(OUTPUT, JSON.stringify(files, null, 0));
console.log(`[sw-manifest] ${files.length} files listed for offline use`);
