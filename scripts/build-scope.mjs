#!/usr/bin/env node
// Build the Scope-hosted browser runtime, not the upstream site or desktop app.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const env = {
  ...process.env,
  VITE_SCOPE_MODEL: "1",
  VITE_WEB_DEMO: "0",
  VITE_BASE: "./",
  SAWHORSE_TEST_HOOKS: "0",
  SAWHORSE_SOURCEMAP: "0",
  SAWHORSE_NO_WSL: "1",
};
delete env.TAURI_ENV_PLATFORM;
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (args) => {
  const result = spawnSync(npm, args, { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};
run(["run", "build:all"]);

// Retain upstream licensing and provenance in the distributed runtime.
const licenses = path.join(root, "dist", "licenses");
mkdirSync(licenses, { recursive: true });
for (const name of ["LICENSE-MIT", "LICENSE-APACHE"]) copyFileSync(path.join(root, name), path.join(licenses, name));
copyFileSync(path.join(root, "docs", "THIRD-PARTY.md"), path.join(licenses, "THIRD-PARTY.md"));
writeFileSync(path.join(licenses, "SCOPE-MODEL.txt"), "Scope Model is a modified browser build of Sawhorse (MIT OR Apache-2.0).\nUpstream: https://github.com/sawhorse3d/sawhorse\nFork: https://github.com/RepoDC91/sawhorse\n");
console.log("Scope Model browser artifact: dist/");
