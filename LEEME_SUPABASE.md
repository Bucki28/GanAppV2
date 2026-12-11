# Puesta en marcha en Supabase (proyecto yxlittrstobhtaynfckf)

Ejecute en **SQL Editor**, en este orden y una sola vez cada uno:

1. `sql/esquema_v2.sql`
2. `sql/v3_fotos.sql` (crea la tabla `fotos`, el bucket privado `fotos`, `ping()`)
3. `sql/v4_prototipo.sql` (lotes de manejo, abonos a gastos, bitácora de cambios, nacimientos `$0` para operario y gestión de miembros por correo)
3. En **Authentication → Users** cree su usuario (propietario). Luego abra `carga/carga_inicial.sql`, cambie `CAMBIAR@CORREO.COM` por ese correo y ejecútelo. Carga el saldo del Excel de diciembre: 20 lotes y 313 cabezas por $677.807.662, más 8 crías propias (lote `CriaVacas3Jun26`, costo 0) = 321 cabezas. Además carga como vendidos, sin precio ni costo, 26 animales (lotes `Historico ...` y 2 crías) para que no se pierdan sus chapetas.
   **Si ya cargó una versión anterior:** ejecute primero `carga/reiniciar_carga.sql` (borra solo esa carga y se niega si ya hay fotos, pesajes, gastos, registros, traslados o bajas) y después el nuevo `carga/carga_inicial.sql`.
   Esta versión une Luis de la Costa en un solo lote de 253 cabezas y separa Mesetas por categoría (como el prototipo); lo demás sigue el Excel de diciembre.
4. Revise `carga/conciliacion_inventario.xlsx`: hoja *Inventario cargado* (lotes sin kg, Mesetas corregido a 8153, crías) y hoja *Cargadas como vendidas* (completar valor y costo si los conoce).

## Agregar al socio de consulta
Cree su usuario en Authentication → Users y ejecute (cambie el correo):

```sql
INSERT INTO miembros (organizacion_id, user_id, rol, activo)
SELECT 'b5f88d8b-af63-5e01-8109-723bf35130a2', id, 'consulta', true
FROM auth.users WHERE email = 'SOCIO@CORREO.COM';
```
Ve inventario, cuentas y fotos; no puede escribir ni subir nada.

## Consulta semanal contra la pausa
1. Suba la carpeta a un repositorio de GitHub (`.github/workflows/mantener-activo.yml` incluido).
2. En la pestaña **Actions** habilite los flujos y ejecute **Mantener Supabase activo** una vez con *Run workflow*: debe quedar verde.
3. Corre solo cada lunes. GitHub apaga los flujos programados tras 60 días sin movimiento en el repositorio; si pasa, vuelva a activarlo en Actions.

## Leer planillas por foto (IA)
En *Comprar → Paso 2* se puede tomar o subir una foto de la planilla. La imagen se comprime en el celular y se envía a la función `leer-planilla`, que transcribe chapetas, colores, pesos, dudas y totales; usted revisa y compara antes de agregar los animales. **Requiere señal** (no funciona sin conexión).

Despliegue una sola vez y configure el proveedor de visión como secreto:

```bash
supabase functions deploy leer-planilla

# Elija uno de los dos proveedores:
supabase secrets set GEMINI_API_KEY=...
# o
supabase secrets set ANTHROPIC_API_KEY=...

# Opcionales (estos son los valores por defecto):
supabase secrets set VISION_PROVIDER=gemini
supabase secrets set GEMINI_MODEL=gemini-3.5-flash-lite
supabase secrets set ANTHROPIC_MODEL=claude-sonnet-4-20250514
```

No use `--no-verify-jwt`: la función valida la sesión del usuario antes de llamar a la IA. La llave del proveedor nunca va en la app: solo como secreto de Supabase. Si la lectura falla, revise **Dashboard → Edge Functions → leer-planilla → Logs** (errores típicos: llave inválida, cuota agotada o imagen borrosa).

## Notas
- La llave `sb_publishable_...` es pública por diseño y ya está en `src/supabase.ts`. Nunca ponga una llave secreta en la app.
- Espacio: con ~350 KB por foto, el 1 GB del plan gratuito alcanza para unas 2.800 fotos. Como no se borra nada, vigile el uso en Storage.
- Pruebas: `npm install`, luego `npm test`, `npm run typecheck`, `bash tests/probar_sql.sh` y `bash tests/probar_carga.sh 321 677807662.00`.

## Publicar la app en el celular (GitHub Pages)
1. En el repositorio: **Settings → Pages → Source: GitHub Actions**.
2. Suba la carpeta a la rama `main`. El flujo *Publicar la app* corre las pruebas, compila y publica; en **Actions** verá el enlace (algo como `https://SU_USUARIO.github.io/SU_REPO/`).
3. Abra ese enlace en el celular **con señal**, ingrese con su correo y espere la descarga de datos. Luego: menú del navegador → *Agregar a la pantalla de inicio*. Desde ahí abre y trabaja sin señal.
4. El socio de consulta hace lo mismo con su propio correo.
La app nueva llega en la segunda apertura después de cada publicación (la primera muestra la anterior mientras descarga la nueva).

Etapa 1 incluye: ingreso, inventario, búsqueda en manga, ficha del animal, pesaje, fotos, lotes, cola sin señal y respaldo. Pruebas de la app: `npm run build`, `bash tests/exportar_fixture.sh ../fixture` y `python3 tests/ui_prueba.py ../fixture` (navegador real con Supabase simulado).

## Etapa 2: comprar y vender
- **Comprar** (propietario y administrador): viaje, flete prorrateado por kg en vivo, categorías y chapetas (completas, parciales o ninguna). Después, desde el lote: *Completar datos* (kg y valor que falten), *Agregar chapeta* (con o sin peso de compra) y *Anular la compra* si no tiene movimientos.
- **Vender**: por chapeta (costo exacto) o en bloque (costo proporcional del bloque sin chapeta; la última cabeza se lleva el residuo). Precio por kg una vez por categoría, con el último precio como sugerencia. Muestra venta, costo y utilidad antes de confirmar. Los gastos no se restan.
- **Historial de ventas** (todos los roles) con detalle por animal y *Anular venta*.
- **Deshacer:** tras guardar una compra, venta o chapeta aparece *Deshacer* mientras no se haya subido.
- Prueba de punta a punta contra el esquema real: `python3 tests/ui_etapa2.py`.

## Etapa 3: traslados, bajas, gastos, registros y catálogos
- **Traslados** (`propietario`, `administrador`, `operario`): por chapeta y en bloque entre fincas, con historial en la ficha del animal y anulación.
- **Bajas** (`propietario`, `administrador`, `operario`): `Muerte`, `Hurto`, `Extravío`, `Consumo` y `Otro`, por chapeta (también desde la ficha del animal) y en bloque, con anulación y *Deshacer*.
- **Gastos** (`propietario`, `administrador`): apartado propio con total, filtro por tipo y vínculo opcional a finca, compra o venta.
- **Registros simples** (`Sanidad`, `Parto`, `Leche`, `Potrero`, `Nota`): en `Parto`, propietario/administrador puede sumar la cría al inventario con valor `$0` (con o sin chapeta) en una sola operación atómica.
- **Fincas y categorías** (`propietario`, `administrador`): crear, editar y anular si no están en uso desde *Más → Fincas y categorías*.
- Pruebas: `npm test`, `bash tests/probar_sql.sh` (incluye `tests/03_etapa3.sql`) y `python3 tests/ui_etapa3.py`.
