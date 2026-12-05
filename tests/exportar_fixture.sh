#!/usr/bin/env bash
# Carga esquema + v3 + carga inicial en un PostgreSQL temporal y guarda cada tabla como JSON (lo que devolvería Supabase).
# Uso: bash tests/exportar_fixture.sh <carpeta_salida>
set -euo pipefail
cd "$(dirname "$0")/.."; OUT=$(realpath -m "$1"); mkdir -p "$OUT"
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
D=$(mktemp -d); chmod 755 "$D"; mkdir "$D/data"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D" "$D/data"
run "$BIN/initdb -D $D/data -U postgres >/dev/null"
run "$BIN/pg_ctl -D $D/data -o '-k $D -p 5497 -c listen_addresses=' -l $D/log -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $D/data -m fast stop >/dev/null"; rm -rf "$D"' EXIT
P="psql -h $D -p 5497 -U postgres -v ON_ERROR_STOP=1 -q -t -A"
$P -f tests/00_stub_supabase.sql
$P -c "ALTER TABLE auth.users ADD COLUMN email text; INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-0000000000aa','CAMBIAR@CORREO.COM');"
$P -f sql/esquema_v2.sql >/dev/null; $P -f sql/v3_fotos.sql >/dev/null; $P -f carga/carga_inicial.sql >/dev/null
for t in fincas categorias compras_lote compra_detalle_categoria animales pesajes_control ventas venta_detalle bajas traslados gastos registros fotos; do
  $P -c "SELECT coalesce(json_agg(x ORDER BY updated_at, id),'[]') FROM $t x" > "$OUT/$t.json"
done
echo "Fixture en $OUT"
