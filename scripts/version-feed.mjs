/**
 * Writes public/version.json for the current package version.
 *
 * The app's own updater asks this file first: it lives on the same domain the app is
 * served from, so it costs one cached CDN request and can never be rate limited the
 * way the GitHub API can. The GitHub release API stays as a fallback.
 */
import { readFile, writeFile } from "node:fs/promises";

// The Android manifest is the one place a version is written for this app, so the
// feed reads it there instead of keeping a second number that can drift.
const gradle = await readFile(new URL("../android/app/build.gradle", import.meta.url), "utf8");
const found = /versionName\s+"([^"]+)"/.exec(gradle);
const version = found ? found[1].trim() : "";
if (!version) {
  console.error("[version-feed] no versionName in android/app/build.gradle");
  process.exit(1);
}
const apk = `https://github.com/mhmadelbdry-del/Masroofi/releases/download/v${version}/masareefy-${version}.apk`;
const feed = { versionName: version, apkUrl: apk, notes: "" };
await writeFile(new URL("../public/version.json", import.meta.url), `${JSON.stringify(feed)}\n`, "utf8");
console.log(`[version-feed] public/version.json → ${version}`);
