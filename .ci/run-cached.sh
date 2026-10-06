#!/usr/bin/env bash
# Execute the manifest's checks with content-keyed result reuse.
set -euo pipefail
exec 2>&1
: "${CCID_BIN:?Missing verified ccid job runtime}"
: "${CI_COMMIT_SHA:?Missing verified source revision}"
: "${CI_REPOSITORY_URL:?Missing canonical repository identity}"
: "${CHECKS:?Missing declared check selection}"
if [ "$CHECKS" != "check,test" ]; then
  echo "CHECKS must be exactly 'check,test', got: $CHECKS" >&2
  exit 2
fi
cache_root=${CI_CACHE_ROOT:-${CARGO_HOME:-}}
[[ $cache_root = /* ]] || { echo 'An absolute persistent CI_CACHE_ROOT or CARGO_HOME is required' >&2; exit 2; }
namespace=$(printf '%s' "$CI_REPOSITORY_URL" | sha256sum | cut -c1-24)
state="$cache_root/ccid-cached/$namespace"
mkdir -p "$state"
exec 9>"$state/lock"
flock -w "${CI_TIMEOUT:-2700}" 9
export ARTIFACT_ROOT="${ARTIFACT_ROOT:-$state/release-artifacts}"
mkdir -p "$ARTIFACT_ROOT"
[[ "$ARTIFACT_ROOT" = /* ]] || { echo "ARTIFACT_ROOT must be absolute" >&2; exit 2; }
export SOURCE_SHA256="$(git archive --format=tar HEAD | sha256sum | cut -d ' ' -f 1)"
export CCID_SOURCE_REVISION="$CI_COMMIT_SHA"
tool_source=github:NixOS/nixpkgs/b7c2ada94fe99c15b0dbcf4d11fd7850b957a436
tool_paths=$(nix build --no-link --print-out-paths "$tool_source#moon" "$tool_source#proto" "$tool_source#python3" "$tool_source#nodejs_24")
for path in $tool_paths; do PATH="$path/bin:$PATH"; done
# Bun lockfile v2 needs bun >=1.4.0; the nix pin carries 1.3.13 (max v1).
# Exact 1.4.2 from .prototools pin (reviewed per-repo pattern). Per-repo
# scoped proto install: shared PROTO_HOME is never mutated — install lands in
# $state (this job already holds the per-repo fd 9 state lock exclusively),
# the actual binary is resolved from that scoped home and exported locally.
export BUN_PROTO_HOME="$state/bun-proto"
mkdir -p "$BUN_PROTO_HOME"
PROTO_HOME="$BUN_PROTO_HOME" proto install bun
BUN_BIN="$(find "$BUN_PROTO_HOME" -name bun -type f -not -path '*/shims/*' | head -n 1)"
test -n "$BUN_BIN" && test -x "$BUN_BIN" || { echo "pinned bun binary not resolvable under $BUN_PROTO_HOME" >&2; exit 2; }
test "$("$BUN_BIN" --version)" = "1.4.2" || { echo "bun drifted: $("$BUN_BIN" --version), want 1.4.2" >&2; exit 2; }
export PATH="$(dirname "$BUN_BIN"):$PATH"
for path in $tool_paths; do PATH="$path/bin:$PATH"; done
export CI_JOBS="${CI_JOBS:-2}"
"$CCID_BIN" render --repo "$PWD" --check
moon --version
moon_version="$(moon --version)"
grep -q '2\.4\.6' <<<"$moon_version" || { echo "moon drifted: $moon_version, want 2.4.6" >&2; exit 2; }
proto --version
proto_version="$(proto --version)"
grep -q '0\.59\.0' <<<"$proto_version" || { echo "proto drifted: $proto_version, want 0.59.0" >&2; exit 2; }
node --version
bun --version
python3 --version
"$CCID_BIN" cached --repo "$PWD" --check check
test -s ".ccid/results/check.jsonl"
"$CCID_BIN" cached --repo "$PWD" --check test
test -s ".ccid/results/test.jsonl"