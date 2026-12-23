#!/usr/bin/env node
// Read-only static hosting for the Scope-owned browser artifact. No model data,
// identity, cookies, API, or cross-origin fetch endpoints are hosted here.
import { createReadStream } from "node:fs";
import { stat, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_PARENT = "https://model.scope.cloud";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json", ".wasm": "application/wasm",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".webm": "video/webm", ".mp4": "video/mp4", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
};

export function parseParentOrigins(value = DEFAULT_PARENT) {
  const origins = value.split(",").map((v) => v.trim()).filter(Boolean);
  if (!origins.length) throw new Error("SCOPE_FRAME_ANCESTORS requires at least one exact HTTPS origin");
  for (const origin of origins) {
    let url;
    try { url = new URL(origin); } catch { throw new Error("Invalid frame ancestor origin"); }
    if (url.protocol !== "https:" || origin !== url.origin || !/^[a-z0-9.-]+$/i.test(url.hostname) ||
        url.username || url.password || url.hostname.includes("*")) {
      throw new Error("Each frame ancestor must be an exact HTTPS origin, with no wildcard, path or credentials");
    }
  }
  return [...new Set(origins)];
}

export async function createScopeHost({
  dir = fileURLToPath(new URL("../dist", import.meta.url)),
  port = 8080,
  host = "0.0.0.0",
  ancestors = process.env.SCOPE_FRAME_ANCESTORS,
} = {}) {
  const root = await realpath(dir);
  const index = await stat(path.join(root, "index.html"));
  if (!index.isFile()) throw new Error("Scope build missing index.html");
  const parentOrigins = parseParentOrigins(ancestors);
  const headers = {
    "Content-Security-Policy": "frame-ancestors " + parentOrigins.join(" "),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cache-Control": "no-store",
  };
  const reply = (req, res, status, body, extra = {}) => {
    res.writeHead(status, { ...headers, "Content-Type": "text/plain; charset=utf-8", ...extra });
    res.end(req.method === "HEAD" ? undefined : body);
  };
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return reply(req, res, 405, "Method not allowed", { Allow: "GET, HEAD" });
    }
    let requested;
    try {
      const raw = (req.url ?? "").split("?")[0];
      if (!raw.startsWith("/") || raw.startsWith("//")) throw new Error("invalid target");
      requested = decodeURIComponent(raw);
      if (requested.includes("\\") || /[\u0000-\u001f\u007f]/.test(requested) ||
          requested.split("/").some((part) => part.startsWith("."))) throw new Error("unsafe path");
    } catch { return reply(req, res, 400, "Bad request"); }

    if (requested === "/healthz") return reply(req, res, 200, "ok");
    const target = path.resolve(root, requested === "/" ? "index.html" : requested.slice(1));
    if (!target.startsWith(root + path.sep)) return reply(req, res, 404, "Not found");
    try {
      const actual = await realpath(target);
      if (!actual.startsWith(root + path.sep)) return reply(req, res, 404, "Not found");
      const file = await stat(actual);
      if (!file.isFile()) return reply(req, res, 404, "Not found");
      res.writeHead(200, {
        ...headers,
        "Content-Type": TYPES[path.extname(actual).toLowerCase()] ?? "application/octet-stream",
        "Content-Length": file.size,
      });
      if (req.method === "HEAD") return res.end();
      const stream = createReadStream(actual);
      stream.on("error", () => res.destroy());
      res.on("close", () => stream.destroy());
      stream.pipe(res);
    } catch {
      if (res.headersSent) res.destroy();
      else reply(req, res, 404, "Not found");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  return {
    server, port: server.address().port,
    close: () => new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve())),
  };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.PORT ?? "8080");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  const running = await createScopeHost({ port });
  console.log("Scope Model static runtime listening on port " + running.port);
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => {
    running.close().then(() => process.exit(0), () => process.exit(1));
  });
}
