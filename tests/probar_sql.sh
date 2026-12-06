#!/usr/bin/env bash
# Levanta un PostgreSQL temporal, aplica el esquema y corre las pruebas.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
D=$(mktemp -d); chmod 755 "$D"; mkdir "$D/data"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D" "$D/data"
run "$BIN/initdb -D $D/data -U postgres >/dev/null"
run "$BIN/pg_ctl -D $D/data -o '-k $D -p 5499 -c listen_addresses=' -l $D/log -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $D/data -m fast stop >/dev/null"; rm -rf "$D"' EXIT
for f in tests/00_stub_supabase.sql sql/esquema_v2.sql sql/v3_fotos.sql sql/v4_prototipo.sql tests/01_pruebas.sql tests/02_fotos.sql tests/03_etapa3.sql; do
  psql -h "$D" -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -t -f "$f"
done
echo "SQL: TODAS LAS PRUEBAS PASARON"
