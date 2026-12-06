# Pendientes para llegar al prototipo completo y salir a producción

Este documento compara el **prototipo HTML** (*Ganado en Finca*) contra la **app PWA actual** ([src/app/](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/src/app/main.ts)) y la base de datos ([sql/esquema_v2.sql](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/sql/esquema_v2.sql)), detallando todo lo que falta, qué requiere cambios en SQL y qué decisiones quedan por definir.

---

## 1. Funcionalidades del prototipo que aún faltan en la app

### 1.1 Lotes de manejo (`Cabeza`, `Medio`, `Cola`)
- **En el prototipo:** Existen grupos de manejo (*Cabeza*, *Medio*, *Cola*) independientes de la compra. Permiten meter animales **con chapeta** y cantidades **sin chapeta** de distintas compras, ver sus kg totales y lanzar una venta filtrada directamente desde ese grupo (*Vender con chapeta de este lote* / *Vender sin chapeta de este lote*).
- **En la app actual:** La pestaña `Lotes` muestra únicamente los **lotes de compra** (`compras_lote`), porque [sql/esquema_v2.sql](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/sql/esquema_v2.sql) no tiene tablas de lotes de manejo.
- **Qué falta para tenerlo:** Crear una migración SQL (ej. `sql/v4_lotes_manejo.sql`) con tablas `lotes_manejo` y `lote_manejo_items` (con RLS y soporte en `sincronizar()`), más su sincronización en Dexie y la UI en `Lotes` / `Vender` / ficha del animal.

### 1.2 Lectura de planillas de pesaje desde foto con IA (OCR)
- **En el prototipo:** En *Comprar*, se puede tomar o subir una foto de una planilla escrita a mano; la IA extrae `chapeta | color | peso`, marca las dudas, compara contra el total escrito en la hoja (`total_cabezas`, `total_kg`), permite ampliar la foto para comparar y exige confirmar *"Comparé la tabla con la foto"*.
- **En la app actual:** Solo existe carga por texto pegado o archivo `.csv`/`.tsv`/`.txt` con revisión fila por fila ([src/app/compra.ts](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/src/app/compra.ts)). El prototipo usaba `window.claude`, que no existe en una PWA instalada en el celular.
- **Qué falta para tenerlo:** Desplegar una **Supabase Edge Function** que reciba la imagen comprimida, llame a un modelo de visión (Gemini / Claude / OpenAI) con una API key guardada como secreto en Supabase, y devuelva el JSON estructurado para alimentar el panel de revisión que ya tiene `compra.ts`.

### 1.3 Modo *"Sumando cada animal"* al comprar
- **En el prototipo:** Al registrar una compra se puede elegir entre:
  - *Sumando cada animal* (agrega los animales y la app calcula automáticamente `cabezas` y `kg totales`).
  - *Escribiendo el total* (digita cabezas y kg globales).
- **En la app actual:** El Paso 1 de [src/app/compra.ts](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/src/app/compra.ts) siempre pide digitar `cabezas` y `kg totales` antes de pasar al Paso 2.
- **Qué falta:** No requiere cambios en SQL; solo permitir en `compra.ts` que la línea entre en modo *"Sumando cada animal"* calculando cabezas y kg desde la lista del Paso 2.

### 1.4 Abonos a gastos y saldo pendiente
- **En el prototipo:** El apartado de `Gastos` muestra el **Saldo pendiente** (`gastos − abonos`) y permite registrar tanto *Nuevo gasto* como *Nuevo abono* (validando que el abono no supere el saldo).
- **En la app actual:** [src/app/registros.ts](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/src/app/registros.ts) implementa únicamente la tabla `gastos` de [sql/esquema_v2.sql](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/sql/esquema_v2.sql#L206-L222).
- **Qué falta:** Si se quiere llevar cartera de gastos/abonos, añadir una tabla `abonos_gasto` (o una columna `es_abono` en `gastos`) mediante migración SQL y actualizar `registros.ts`.

### 1.5 Bitácora auditable de cambios (`Cambios`)
- **En el prototipo:** Cada corrección de compra, diferencia de kg aceptada al comprar o unificación de color queda guardada en una lista cronológica (*Más → Cambios*) con `fecha`, `qué`, `antes`, `después` y `motivo`.
- **En la app actual:** Las correcciones de compra anexan el motivo al campo `observaciones` de `compras_lote`, pero no existe una tabla dedicada de auditoría en [sql/esquema_v2.sql](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/sql/esquema_v2.sql).
- **Qué falta:** Si se requiere historial separado, crear tabla `auditoria_cambios` en SQL (solo `INSERT`/`SELECT` por RLS) y mostrarla en *Más*.

### 1.6 Colores de selección rápida personalizables y filtro *"Otros"* en Buscar
- **En el prototipo:** En *Colores* se puede marcar/desmarcar qué colores aparecen como botones rápidos en los formularios, y en *Buscar* los colores poco frecuentes se agrupan bajo el botón `"Otros"`.
- **En la app actual:** [src/app/config.ts](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/src/app/config.ts) permite ver los conteos y **unificar/corregir** colores en inventario, pero la lista de botones rápidos toma los 8 colores fijos + los más usados en inventario (`coloresSugeridos`).
- **Qué falta:** Guardar la preferencia de colores rápidos en `meta` (local) o en `organizaciones` (si se quiere compartir entre celulares), y agregar el chip `"Otros"` en `buscar` ([src/app/main.ts](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/src/app/main.ts)).

### 1.7 Botón permanente *"Deshacer último"* en Más
- **En el prototipo:** Además del aviso temporal (`toast`), hay un botón fijo *Deshacer último* en *Más*.
- **En la app actual:** `Deshacer` aparece en el `toast` durante 9 segundos tras guardar (y solo funciona mientras la operación siga en `_outbox` sin haberse subido).
- **Qué falta:** Añadir un botón en *Más* que tome la última operación `pendiente` de `db._outbox` y llame a `deshacerOp(seq)` (si aún no se ha subido).

### 1.8 Permiso del rol `operario` en Nacimientos al inventario
- **En la app actual:** Por las reglas RLS de [sql/esquema_v2.sql](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/sql/esquema_v2.sql#L440-L442), solo `propietario` y `administrador` pueden insertar en `compras_lote` y `compra_detalle_categoria`. Por eso el `operario` hoy solo guarda el evento `Parto` en `registros`, sin sumar la cría al inventario en `$0`.
- **Qué falta (si desea que el operario también sume crías):** Crear una función RPC `SECURITY DEFINER` (ej. `registrar_parto_inventario(...)`) en un script SQL `v4` que valide el rol `operario` y cree el lote/detalle en `$0`.

---

## 2. Lo que falta de configuración, pruebas y puesta en producción

### 2.1 Gestión de miembros / usuarios en la app
- [especificacion_v2.md](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/especificacion_v2.md#L110) contempla *Configuración: fincas, categorías, usuarios*.
- Actualmente fincas y categorías ya están en [src/app/config.ts](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/src/app/config.ts), pero el alta de miembros (`propietario`, `administrador`, `operario`, `consulta`) se hace por SQL en Supabase según [LEEME_SUPABASE.md](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/LEEME_SUPABASE.md#L12-L20).

### 2.2 Pruebas en entorno con PostgreSQL y Playwright
- En este equipo Windows se ejecutaron y pasaron `npm run typecheck`, `npm test` (21 pruebas) y `npm run build`, pero **no** se han ejecutado aún las pruebas contra PostgreSQL ni navegador real porque faltan `psql` y `playwright` en el equipo:
  - `bash tests/probar_sql.sh` (corre `01_pruebas.sql`, `02_fotos.sql` y `03_etapa3.sql`).
  - `bash tests/probar_carga.sh 321 677807662.00`.
  - `python3 tests/ui_prueba.py`, `python3 tests/ui_etapa2.py` y `python3 tests/ui_etapa3.py`.

### 2.3 Validación contra su Supabase real y publicación PWA
1. Verificar en el proyecto Supabase (`yxlittrstobhtaynfckf`) la carga inicial ([carga/carga_inicial.sql](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/carga/carga_inicial.sql)) y las políticas de [sql/v3_fotos.sql](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/sql/v3_fotos.sql).
2. Probar en celular real: login con señal, descarga inicial, operación sin señal (compras, ventas, traslados, bajas, gastos, registros, fotos) y sincronización al recuperar señal.
3. Activar GitHub Pages (`.github/workflows/publicar.yml`) y el workflow semanal `.github/workflows/mantener-activo.yml`.

---

## 3. Preguntas abiertas para definir el siguiente paso

1. **Cambios en la base de datos (`sql/v4_*.sql`):** ¿Quiere ampliar el esquema de Supabase para agregar **Lotes de manejo (`Cabeza`/`Medio`/`Cola`)**, **Abonos a gastos** y **Bitácora de cambios**, o prefiere dejar [sql/esquema_v2.sql](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/sql/esquema_v2.sql) sin cambios?
2. **Lectura de fotos de planillas con IA:** ¿Desea implementarla mediante una Edge Function de Supabase (usando su propia API key de Gemini o Claude), o prefiere trabajar solo con pegado de Excel / CSV?
3. **Rol `operario` en Nacimientos:** ¿El operario debe poder sumar la cría al inventario (`$0`) directamente desde la finca, o solo registrar el parto informativo?
4. **Compra *"Sumando cada animal"*:** ¿Quiere que agreguemos este modo en el formulario de [src/app/compra.ts](file:///d:/Descargas/Ganaderia/AppWeb/ganaderia_git2/ganaderia/src/app/compra.ts) para no tener que digitar cabezas y kg totales manualmente en el Paso 1?
5. **Usuarios desde la app:** ¿Desea pantalla en *Configuración* para ver/activar/desactivar miembros y cambiar su rol (propietario), o prefiere seguir haciéndolo desde el SQL Editor de Supabase?
