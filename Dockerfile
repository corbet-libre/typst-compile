FROM oven/bun:1-slim

WORKDIR /app

# Fonts and the Typst wasm arrive via the npm package @corbet-labs/ctypst (exact version, locked).
COPY package.json bun.lock* ./
RUN bun install --production --frozen-lockfile

COPY server.js cache.js auth.js ./

# Koyeb exposes PORT; TYPST_SERVICE_KEY is injected from a Koyeb secret (the server refuses to start without it).
EXPOSE 8000
USER bun
CMD ["bun", "server.js"]
