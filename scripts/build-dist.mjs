/**
 * Zero-dependency static asset builder for Tauri v2 (../dist).
 * Copies only runtime web/PWA files (including isolated Legacy Vault) so src-tauri/ and node_modules/ are never bundled.
 */

import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(process.cwd());
const dist = resolve(root, "dist");

const ENTRIES = [
  "index.html",
  "manifest.webmanifest",
  "sw.js",
  "styles",
  "assets",
  "src",
  "legacy",
];

if (existsSync(dist)) {
  rmSync(dist, { recursive: true, force: true });
}
mkdirSync(dist, { recursive: true });

for (const entry of ENTRIES) {
  const srcPath = resolve(root, entry);
  const dstPath = resolve(dist, entry);
  if (!existsSync(srcPath)) {
    throw new Error(`Missing required runtime asset: ${entry}`);
  }
  cpSync(srcPath, dstPath, { recursive: true });
}

console.log(`[build-dist] Synced ${ENTRIES.length} entries to ${dist}`);
