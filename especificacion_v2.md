# Especificación Técnica y de Negocio: Sistema de Gestión Ganadera (Offline-First PWA) — v2

## 0. Qué cambió frente a la v1

| Problema en v1 | Solución en v2 |
|---|---|
| Atado a una finca (`finca = 'SanCarlos'`) | Organizaciones (ganaderías), fincas, usuarios y roles |
| Sin seguridad por filas: en Supabase las tablas podían quedar expuestas con la llave pública | RLS en todas las tablas; sin acceso anónimo |
| Saldos guardados: dos celulares sin señal se pisan el saldo | Saldos calculados desde los movimientos |
| La venta en bloque promediaba incluyendo animales con chapeta y podía dejar saldo negativo | Promedio solo sobre el bloque sin chapeta |
| Marcar `Muerto` no descontaba inventario | Tabla `bajas` con costo descontado |
| El mismo animal podía venderse dos veces | Índice único y validaciones en el servidor |
| Borrados físicos que no se sincronizan | Anulación con `deleted_at` |
| Redondeo del precio/kg descuadraba totales | Reparto exacto al centavo |
| Sin registro de gastos | Tabla `gastos`, en un apartado propio |
| Sin movimiento entre fincas | Tabla `traslados` |

Ejemplo del error de saldo: lote de 2 cabezas por 3.000.000; una tiene chapeta con costo 2.000.000. La v1 descontaba 1.500.000 al vender la otra en bloque; al vender luego la de chapeta el saldo quedaba en -500.000.

## 1. Visión general
PWA para inventario, compras, pesajes, traslados, bajas, gastos y ventas de ganado bovino, para **cualquier ganadería con una o varias fincas**. La usarán distintos ganaderos, cada uno con sus datos aislados. Funciona 100 % sin conexión (IndexedDB con Dexie.js) y sincroniza con Supabase cuando hay señal.

**Valores iniciales configurables:** moneda `COP`, zona horaria `America/Bogota`, categorías `ML`, `HL`, `VC`, `TO` (cada ganadería puede agregar otras). El color es texto con sugerencias (Blanco, Rojo, Moro, Amarillo, Negro, Barcino, Pinto…). `documento_transporte` es opcional y sirve para la guía de movilización u otro soporte.

## 2. Usuarios y permisos

| Rol | Ver | Pesajes, chapetas, bajas, traslados | Compras, ventas, gastos, catálogos | Usuarios |
|---|---|---|---|---|
| Propietario | Todo | Sí | Sí | Sí |
| Administrador | Todo | Sí | Sí | Solo ver |
| Operario | Todo (incluye costos) | Sí, y registros | No | No |
| Consulta | Todo | No | No | No |

Un usuario puede pertenecer a varias ganaderías. Se crea una con `crear_organizacion(nombre, primera_finca)`.

## 3. Reglas de negocio

### 3.1 Inventario híbrido
Cada compra tiene detalles por categoría. Cada cabeza está **con chapeta** (registro en `animales`) o **en bloque** (solo cuenta en el detalle). El número de chapeta **no es único**; la llave es un UUID creado en el dispositivo. La categoría actual del animal puede cambiar (HL → VC) sin alterar la contabilidad de la compra.

### 3.2 Compra y flete
- Flete de cada línea = flete total × kg de la línea / kg del viaje, repartido en centavos sin residuo.
- Valor del detalle = kg × precio de compra + flete asignado.
- Precio/kg en finca = valor del detalle / kg (4 decimales). El valor total es la cifra oficial.
- En la carga inicial, un lote sin kg conocidos se guarda con 0 kg; deben completarse antes de asignarle chapetas.

### 3.3 Costo de cada chapeta
| Caso | Costo | Peso de ingreso |
|---|---|---|
| Carga completa en la compra | Valor del detalle repartido por peso; suma exacta. Tolerancia de 2 % entre suma de pesos y kg comprados | El digitado |
| Parcial, con peso de compra | peso × precio/kg en finca | El digitado |
| Posterior, sin peso de compra | Promedio actual del bloque | Promedio de compra, `peso_estimado = true` |
| Última cabeza del bloque (parcial o posterior) | Todo el valor restante del bloque | Según el caso |

En el caso posterior, el peso medido ese día se guarda en `pesajes_control`.

### 3.4 Saldos (nunca se almacenan)
- Cabezas disponibles = compradas − cabezas vendidas − bajas
- Valor disponible = valor del detalle − costos descontados
- Sin chapeta = disponibles − animales disponibles con chapeta
- Valor sin chapeta = valor disponible − suma de sus costos

### 3.5 Ventas y bajas
- **Con chapeta:** 1 cabeza; se descuenta su costo exacto.
- **En bloque:** máximo las cabezas sin chapeta. Costo = valor sin chapeta × n / cabezas sin chapeta; si salen todas, se descuenta todo el restante.
- Se indica la finca de salida.
- **Utilidad de la venta** = ingreso − costo base. Los gastos (sal, vacunas, pasto, jornales, fletes de salida) se consultan en su apartado: no se restan por animal ni por venta.
- **Baja** (muerte, hurto, extravío, consumo, otro): descuenta igual que una venta; el costo es pérdida.
- **Anular** una venta: en una sola operación se marcan cabecera y líneas. Una compra con movimientos no se puede anular.

### 3.6 Pesajes y GDP
GDP = (peso actual − peso de ingreso) / días desde la compra. Si no hay al menos un día, no se muestra. Con `peso_estimado`, mostrar el aviso y preferir la GDP entre los dos últimos pesajes reales.

### 3.7 Búsqueda en manga
Número parcial, `?` por cada carácter ilegible, color sin distinguir tildes ni mayúsculas, rango de peso y finca. Las coincidencias exactas salen primero.

## 4. Modelo de datos

| Grupo | Tablas |
|---|---|
| Acceso | `organizaciones`, `miembros` |
| Catálogos | `fincas`, `categorias` |
| Compras e inventario | `compras_lote`, `compra_detalle_categoria`, `animales`, `pesajes_control` |
| Movimientos | `ventas`, `venta_detalle`, `bajas`, `traslados` |
| Apartados | `gastos`, `registros` (sanidad, partos, leche, potreros, notas) |

Vistas: `v_animales` (estado y finca actual), `v_saldo_categoria`, `v_bloque_finca`, `v_resumen_venta`.

## 5. Sincronización offline
1. Cada acción del usuario (ej. una venta con sus líneas) se guarda en Dexie y en `_sync_outbox` **en la misma transacción local**.
2. Entrada de la cola: `{ id, creado_en, cambios: [{tabla, fila}], estado, error }`.
3. Subida en orden, con `rpc('sincronizar', { p_cambios })`. Cada operación entra completa o no entra; reintentar es seguro. Una fila nueva va completa; una modificación puede llevar solo `id` y las columnas que cambian.
4. **Error de red:** reintentar. **Rechazo del servidor** (`SIN_EXISTENCIAS`, `uq_venta_animal`, etc.): marcar como conflicto, mostrarlo en una bandeja y dejar que el usuario corrija. Las operaciones que dependan de ella quedan en espera.
5. Bajada: por tabla, filas con `updated_at` mayor que el último cursor **menos 5 minutos** (cubre transacciones que terminan fuera de orden), paginada por (`updated_at`, `id`) y aplicada por upsert. No pisar filas con cambios locales pendientes.
6. Si dos dispositivos editan el mismo registro, gana el último que sincroniza.
7. Dinero: en la app, centavos enteros; al enviar, dividir entre 100.
8. Primer ingreso y renovación de sesión requieren señal. La app debe abrir y trabajar con la sesión guardada aunque haya vencido; solo la sincronización la exige.
9. Pedir `navigator.storage.persist()`, mostrar siempre el número de operaciones pendientes y ofrecer exportar respaldo. El navegador puede borrar datos locales no persistentes.

### Esquema local sugerido (Dexie)
Mismas tablas con índices `id, organizacion_id, updated_at`, más: `animales: detalle_categoria_id, numero, color, peso_ingreso`; `venta_detalle`, `bajas`, `traslados`: `detalle_categoria_id, animal_id`; `_sync_outbox: ++seq, estado`; `_sync_cursor: tabla`. Las vistas se calculan en la app con las funciones de `src/dominio.ts`.

## 6. Pantallas (V1)
1. **Inicio e inventario:** selector de ganadería y finca (incluye "Todas"), cabezas, valor, distribución por categoría, búsqueda en manga, lotes en bloque, estado de sincronización.
2. **Compra (2 pasos):** viaje, finca receptora y categorías con flete prorrateado en vivo; luego chapetas (opcional o parcial).
3. **Venta:** pestañas por chapeta y en bloque, precios sugeridos por categoría, gastos y resumen de utilidad.
4. **Ficha del animal:** pesajes, GDP, historial de traslados, registrar baja.
5. **Traslados, gastos y registros** (formulario simple: tipo, fecha, descripción; finca, animal y cantidad opcionales).
6. **Pendientes y conflictos de sincronización.**
7. **Configuración:** fincas, categorías, usuarios.

Diseño móvil, botones grandes, uso con una mano y alto contraste para sol directo.

### Regla de diseño: registrar rápido
- Acciones principales visibles al abrir: **Pesar, Vender, Comprar, Registrar**.
- Carga continua de animales: guardar deja listo el siguiente; se conservan lote, categoría y finca.
- Teclado numérico para chapeta y peso; color y categoría con botones (evita "Blanco", "blanca", "Amarsilla").
- Fecha de hoy por defecto; solo lo indispensable es obligatorio.
- Venta: elegir chapeta, digitar peso, siguiente. El precio por kg se define una vez por categoría.
- Deshacer el último registro.

## 7. Arquitectura
React + TypeScript + Vite + Tailwind CSS · `vite-plugin-pwa` (Workbox) · Dexie.js · Supabase (PostgreSQL, PostgREST, Auth).

## 8. Fuera de la V1 (candidatas)
Ganado en compañía o al aumento con reparto de utilidades, planes de pago, módulos completos de potreros, sanidad, reproducción y leche (en V1 solo registros simples), fotos del animal, lectura de chapetas electrónicas, reportes en Excel/PDF, repartición automática de gastos de finca por animal.

## 9. Limitaciones conocidas
- El esquema es para una base nueva; no migra datos de la v1. El inventario actual se carga como saldo inicial; el historial de ventas aún no.
- El servidor valida existencias y costos de salidas; no recalcula el prorrateo del flete ni el valor de venta.
- No se valida en el servidor que la finca de salida de un animal con chapeta sea su finca actual.
- No hay cobro de suscripciones.
- No hay flujo de invitación de usuarios: el propietario agrega al usuario por su ID de Auth.

## 10. Adición v3: fotos, socio de consulta y consulta semanal

- **Fotos** (`sql/v3_fotos.sql`, `src/fotos.ts`): cada foto se liga a un animal, un lote de compra o una venta. Se comprime en el celular (WebP, lado mayor 1600 px, objetivo 350 KB, tope duro 1 MB) y se sube a un bucket **privado** `fotos`, en la carpeta de su ganadería: `<organizacion_id>/<id_foto>.webp`.
- **Sin retención:** se guardan todas y no se borran ni se reemplazan. No existe política de borrado ni de actualización sobre el bucket, y la tabla `fotos` no tiene permiso DELETE. "Anular" una foto marca la fila (`deleted_at`) y conserva el archivo.
- **Enlaces temporales:** las fotos se muestran con enlaces firmados de 5 minutos (`crearEnlaces`), reutilizados mientras estén vigentes.
- **Socio de consulta:** ve inventario, cuentas (costos y utilidades) y fotos; no escribe nada. Se agrega con el SQL de `LEEME_SUPABASE.md`.
- **Fotos sin señal:** el archivo y la fila quedan en una cola local (`_fotos_pendientes` en Dexie). `procesarCola` sube primero el archivo y luego sincroniza la fila; es seguro reintentar.
- **Consulta semanal contra la pausa:** `ping()` es una función pública que solo devuelve la hora del servidor; `.github/workflows/mantener-activo.yml` la llama cada lunes y falla (con aviso por correo) si no responde 200.
