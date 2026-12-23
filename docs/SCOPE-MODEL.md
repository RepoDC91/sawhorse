# Scope Model V1 — browser runtime

This branch is the Scope-owned fork of Sawhorse, at upstream commit `cc722c66d4aca6c180f44d5a7fc257d6b688445f`.
The original Pascal architectural runtime is a separate project. Do not deploy this branch
over the Pascal editor domain.

## Build and test

Node 24.15+, Rust stable with the wasm32-unknown-unknown target, wasm-pack 0.15.0:

```sh
npm ci
npm test -- src/lib/scopeBuild.test.ts
node scripts/build-scope.mjs
npx playwright install --with-deps chromium
node scripts/scope-smoke.mjs
```

Deploy only the resulting `dist/` static folder to a dedicated Scope editor origin.
Do not run the upstream Pages site workflow: it assembles Sawhorse's own public site
and writes a CNAME for sawhorse3d.com.

## Candidate scope

- Distinct Scope branding and millimetres on fresh sessions; user preferences and
  native .shz file units still take precedence.
- Keep upstream modelling, local .shz open/save, imports, exports and recovery intact.
- Disable external render services and third-party plugin execution in the Scope build;
  production CSP restricts connections to the editor origin. Native plugin document
  data remains preserved.
- Keep upstream source, copyright and licence notices. Review all bundled dependencies'
  distribution notices before customer release.

## Production gates

The build is local-file-only; it does not implement Scope project saving or account
isolation. Do not pass Scope credentials or project IDs to this runtime yet. Before
customer release use a dedicated origin separate from other apps, server-enforced
project authorisation, per-workspace/file persistence and recovery isolation, a
validated two-way host bridge, and an HTTP CSP frame-ancestors allowlist for the actual
Scope shell. Do not enable external renders or plugins without explicit review.

## Railway preview deployment (separate service)

The root multi-stage Dockerfile builds and serves only the Scope browser runtime.
The final image runs as an unprivileged user with a read-only HTTP interface.
The service honours Railway's PORT variable and provides GET /healthz.
It needs no database, volume, credentials, or runtime API.

Create a **new** Railway service from RepoDC91/sawhorse, branch scope-model-v1,
root directory /, using the root Dockerfile. Set the HTTP health check to /healthz.
Do not change the existing scope-model-runtime service or editor.model.scope.cloud.
Generate a Railway preview URL first; verify before configuring the separate proposed
custom domain sawhorse.model.scope.cloud. The default HTTP frame-ancestors
allowlist is exactly https://model.scope.cloud. For a Base44 branch preview, add
only its explicitly verified HTTPS ancestor origins via SCOPE_FRAME_ANCESTORS
(comma-separated, no paths, wildcards, or credentials); remove preview origins
before the customer release. The browser bundle also retains its local-only CSP.

The CI build, host security tests, browser smoke and container checks are required
before switching the Base44 preview to the new service. Do not transmit project
data or credentials during this local-file-only preview.
