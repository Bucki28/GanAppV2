#!/usr/bin/env bash
# Aplica esquema v2 + v3 + carga_inicial.sql en un PostgreSQL temporal y verifica cabezas y valor contra el Excel.
# Uso: bash tests/probar_carga.sh <cabezas_esperadas> <valor_esperado>
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
D=$(mktemp -d); chmod 755 "$D"; mkdir "$D/data"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D" "$D/data"
run "$BIN/initdb -D $D/data -U postgres >/dev/null"
run "$BIN/pg_ctl -D $D/data -o '-k $D -p 5498 -c listen_addresses=' -l $D/log -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $D/data -m fast stop >/dev/null"; rm -rf "$D"' EXIT
P="psql -h $D -p 5498 -U postgres -v ON_ERROR_STOP=1 -q -t -A"
for f in tests/00_stub_supabase.sql; do $P -f "$f"; done
$P -c "ALTER TABLE auth.users ADD COLUMN email text; INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-0000000000aa','CAMBIAR@CORREO.COM');"
$P -f sql/esquema_v2.sql; $P -f sql/v3_fotos.sql; $P -f carga/carga_inicial.sql
echo "Resumen: $($P -c "SELECT (SELECT count(*) FROM compras_lote)||' lotes, '||(SELECT count(*) FROM compra_detalle_categoria)||' detalles, '||count(*)||' animales, '||sum(peso_ingreso)||' kg, '||sum(costo_ingreso)||' costo, '||(SELECT count(*) FROM ventas)||' ventas' FROM animales")"
$P -c "SELECT count(*) FROM compras_lote" >/dev/null
$P -f carga/reiniciar_carga.sql; $P -f carga/carga_inicial.sql          # recarga: debe repetirse sin errores
echo "Luis de la Costa: $($P -c "SELECT cabezas_compradas||' cab, '||kg_totales_compra||' kg, '||valor_total_compra FROM compra_detalle_categoria d JOIN compras_lote c ON c.id=d.compra_lote_id WHERE c.nombre_lote LIKE 'LuisDeLaCosta%'")  chapetas=$($P -c "SELECT count(*) FROM animales a JOIN compra_detalle_categoria d ON d.id=a.detalle_categoria_id JOIN compras_lote c ON c.id=d.compra_lote_id WHERE c.nombre_lote LIKE 'LuisDeLaCosta%'")"
echo "Mesetas: $($P -c "SELECT string_agg(categoria||':'||cabezas_compradas||'/'||valor_total_compra, ' | ' ORDER BY categoria, valor_total_compra) FROM compra_detalle_categoria d JOIN compras_lote c ON c.id=d.compra_lote_id WHERE c.nombre_lote='Mesetasfabian9jul25'")"
R=$($P -c "SELECT sum(cabezas_disponibles)||' '||sum(valor_saldo_disponible) FROM v_saldo_categoria")
echo "Estados: $($P -c "SELECT string_agg(estado||'='||n, ', ') FROM (SELECT estado, count(*) n FROM v_animales GROUP BY 1) x")"
echo "En la base: $R   Esperado: $1 $2"
[ "$R" = "$1 $2" ] && echo "CARGA: CUADRA" || { echo "CARGA: NO CUADRA"; exit 1; }
