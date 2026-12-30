#!/bin/sh
set -eu
export RELAY_ROOT="$(pwd)"
mkdir -p -m 700 .private
RELAY_WORK=$(mktemp -d "$RELAY_ROOT/.private/handoff-XXXXXX")
export RELAY_WORK
echo "Working directory: $RELAY_WORK"
sdp=${SDP_CHECKOUT:-"$RELAY_WORK/sdp"}
if [ ! -d "$sdp" ]; then
  git clone --quiet --depth 1 --branch 7.2.0 https://github.com/stellar/stellar-disbursement-platform-backend.git "$sdp"
fi
test "$(git -C "$sdp" rev-parse HEAD)" = 3388d1b50da7eb416e6f79e5d7d8bd432d641788
test -z "$(git -C "$sdp" status --porcelain)"
if [ -n "${RELAY_VERIFY_DIR:-}" ]; then
 cp "$RELAY_VERIFY_DIR/plan.json" "$RELAY_VERIFY_DIR/ids.json" "$RELAY_WORK/"
elif [ "${RELAY_LIVE:-0}" != 1 ]; then
 node --input-type=module -e 'import {key} from "./stellar.mjs";process.chdir(process.env.RELAY_WORK);key("owner")'
fi
# A Go overlay leaves the pinned upstream checkout untouched.
export SDP_CHECKOUT="$sdp"
node --input-type=module -e 'import {resolve} from "node:path"; console.log(JSON.stringify({Replace:{[resolve(process.env.SDP_CHECKOUT,"internal/serve/httphandler/relay_test.go")]:resolve("tests/sdp/relay_test.go")}}))' > "$RELAY_WORK/overlay.json"
export PGPASSWORD="$(openssl rand -hex 20)"
container=$(docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$PGPASSWORD" postgres:16-alpine)
trap 'docker stop "$container" >/dev/null' EXIT
export PGHOST=127.0.0.1 PGUSER=postgres PGSSLMODE=disable
PGPORT=$(docker port "$container" 5432/tcp | head -1 | cut -d: -f2)
export PGPORT
test -n "$PGPORT"
for i in $(seq 1 40); do
 if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
 sleep 1
done
cd "$sdp"
go test -count=1 -overlay="$RELAY_WORK/overlay.json" -run '^TestRelayHandoff$' -v ./internal/serve/httphandler
