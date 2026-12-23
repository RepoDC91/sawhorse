# Scope Model V1: build the browser-only runtime, not Pascal or the desktop app.
FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl build-essential pkg-config git && rm -rf /var/lib/apt/lists/*
ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo
ENV PATH="/opt/cargo/bin:$PATH"
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable --target wasm32-unknown-unknown
RUN npm install --global wasm-pack@0.15.0
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN node scripts/build-scope.mjs

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/scripts/scope-host.mjs ./scripts/scope-host.mjs
USER node
EXPOSE 8080
CMD ["node", "scripts/scope-host.mjs"]
