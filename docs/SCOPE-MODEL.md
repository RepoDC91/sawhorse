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
