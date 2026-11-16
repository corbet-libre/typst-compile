---
kind: idea
nodes:
  - typst-compile-service
summary: "Service contract: POST /compile, GET /health; bounded in-memory compile cache keyed by source+format. Final PDFs are one canonical Typst document — explicit warning against split-and-stitch."
links:
  idea:
    - typst-client-side-default
  implementation:
    - typst-compile-cache
    - typst-compile-dotkeeper-state
    - typst-compile-server
    - typst-compile-service-pkg
---
# Typst Compile Service

Koyeb-hosted HTTP renderer for headless CareerVector flows. Browser users use
client-side Typst WASM; MCP/agent paths call this service when they need a PDF.

Document fonts come from the shared `@corbet-labs/ctypst` package (the single
source tree for font bytes); no font copies live in this repository.

## Endpoints

- `POST /compile` with `{ "source": "...", "format": "pdf" }` returns PDF bytes.
- `POST /compile` with `{ "source": "...", "format": "svg" }` returns `{ svg, pages }`.
- `GET /health` returns compiler, queue, and cache stats.

## Caching

The service keeps Typst warm and uses a bounded in-memory compile cache:

- `COMPILE_CACHE_MAX_ENTRIES` default `32`
- `COMPILE_CACHE_MAX_BYTES` default `67108864`

Set a cache limit to `0` to disable that cache.

`/compile` is cached by exact source and output format.

Final PDFs are still compiled as one canonical Typst document. Do not split and
stitch server PDFs unless Typst semantics for counters, references, and global
layout state are explicitly preserved.

## Validation

Run before deploying:

```sh
npm run check
npm test
```

## Production

Koyeb service `typst` follows the `master` branch of
`corbet-labs/typst-compile` and deploys each push automatically. Its public
readiness endpoint is
`https://typst-corbet-consulting-992944d3.koyeb.app/health`.

## Auth and deployment

`POST /compile` needs `Authorization: Bearer <key>`; keys come from `TYPST_SERVICE_KEY` (comma-separated, min 16 chars; the server refuses to start without one). `GET /health` is open and returns only `{status:"ok"}`. The image is built by `.forgejo/workflows/image.yml` and deployed declaratively from the CareerVector repo (`infra/tofu/koyeb-typst`). It scales to zero when idle.
