import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createScopeHost, parseParentOrigins } from "./scope-host.mjs";

test("frame ancestors are exact, fail closed and deduplicate", () => {
  assert.deepEqual(parseParentOrigins(), ["https://model.scope.cloud"]);
  assert.deepEqual(parseParentOrigins("https://model.scope.cloud, https://preview.example.com,https://model.scope.cloud"),
    ["https://model.scope.cloud", "https://preview.example.com"]);
  for (const invalid of ["", "*", "https://*.example.com", "http://example.com",
    "https://example.com/path", "https://example.com/", "https://example.com;script-src", "https://user@example.com",
    "https://example.com\nhttps://other.com"]) {
    assert.throws(() => parseParentOrigins(invalid), invalid);
  }
});

test("static host serves typed assets only; no writable routes or traversal", async () => {
  const temp = await mkdtemp(path.join(tmpdir(), "scope-host-"));
  let running;
  try {
    const dir = path.join(temp, "dist");
    await mkdir(path.join(dir, "assets"), { recursive: true });
    await writeFile(path.join(dir, "index.html"), "<title>Scope Model</title>");
    await writeFile(path.join(dir, "assets", "kernel.wasm"), Buffer.from([0, 97, 115, 109]));
    await writeFile(path.join(temp, "private.txt"), "must not serve");
    await symlink(path.join(temp, "private.txt"), path.join(dir, "escape.txt"));
    running = await createScopeHost({ dir, port: 0, host: "127.0.0.1", ancestors: "https://model.scope.cloud" });
    const origin = "http://127.0.0.1:" + running.port;
    const index = await fetch(origin + "/?autosave=0");
    assert.equal(index.status, 200);
    assert.equal(index.headers.get("content-security-policy"), "frame-ancestors https://model.scope.cloud");
    assert.equal(index.headers.get("x-content-type-options"), "nosniff");
    assert.equal(index.headers.get("cache-control"), "no-store");
    assert.match(await index.text(), /Scope Model/);
    const wasm = await fetch(origin + "/assets/kernel.wasm");
    assert.equal(wasm.headers.get("content-type"), "application/wasm");
    assert.equal((await wasm.arrayBuffer()).byteLength, 4);
    const head = await fetch(origin + "/assets/kernel.wasm", { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    assert.equal(await (await fetch(origin + "/healthz")).text(), "ok");
    assert.equal((await fetch(origin + "/escape.txt")).status, 404);
    assert.equal((await fetch(origin + "/not-found")).status, 404);
    assert.equal((await fetch(origin + "/healthz", { method: "POST" })).status, 405);
    const rawRequest = (p) => new Promise((resolve, reject) => {
      const req = request({ hostname: "127.0.0.1", port: running.port, path: p }, (res) => {
        res.resume(); resolve(res.statusCode);
      });
      req.once("error", reject); req.end();
    });
    for (const p of ["/%2e%2e/private.txt", "/%2eenv", "/%5cprivate.txt", "/%00", "/%zz", "//private.txt"]) {
      assert.equal(await rawRequest(p), 400, p);
    }
  } finally {
    await running?.close();
    await rm(temp, { recursive: true, force: true });
  }
});
