# ADR-0003: Estrategia de Sincronización y Cola Outbox
- Estado: Aceptado
- Fecha: 2026-12-08
- Decisores: Product Owner, Architect

## Contexto
Dado que las operaciones de campo se ejecutan sin conexión a internet, los cambios realizados localmente (creación de lotes, altas de animales, ventas, traslados, pesajes, bajas y fotos) deben registrarse de forma atómica en el dispositivo y posteriormente replicarse hacia PostgreSQL en Supabase sin duplicidades, inconsistencias contables o pérdida de información.

## Opciones consideradas
1. **Cola local de Outbox secuencial e idempotente en Dexie (Opción elegida)**
   - *Pros:*
     - Cada operación se almacena localmente en la tabla `_outbox` de Dexie con un identificador único (UUID v4) y orden cronológico estricto (`seq`).
     - Soporta la funcionalidad de "Deshacer" mientras la operación no haya sido sincronizada con el servidor.
     - Sincronización secuencial y transaccional: si falla una transacción por falta de red, la cola reintenta exactamente desde el punto pendiente.
     - Reglas de negocio contables claras (trazabilidad de costos, residuos y mermas calculadas al momento de la operación).
   - *Contras:*
     - Operaciones concurrentes conflictivas en múltiples dispositivos sobre el mismo animal (ej. venta simultánea) deben ser mitigadas mediante validaciones en Supabase al procesar el lote.
2. **Replicación mediante CRDTs o librerías de sync cliente-servidor (PowerSync / ElectricSQL)**
   - *Pros:*
     - Resolución matemática automática de conflictos a nivel de celda o fila.
   - *Contras:*
     - Complejidad alta de integración con la base de datos existente y esquemas relacionales con claves foráneas cruzadas.
     - Dificultad para modelar reglas contables estrictas de ganadería (ej. inventario de animales sin chapeta vendidos en bloque proporcional con residuo en última cabeza).

## Decisión
Adoptar la **Opción 1: Cola local de Outbox (`db._outbox`) en Dexie con replicación secuencial hacia Supabase**. Los identificadores principales son UUID generados en el cliente para garantizar unicidad independientemente de la conectividad.

## Consecuencias
- **Positivas:**
  - Garantía de consistencia en el orden de aplicación de los eventos ganaderos (un animal no puede venderse o trasladarse antes de registrar su compra o nacimiento).
  - Experiencia de usuario ágil y con soporte nativo de reversión/deshacer antes de subir datos.
- **Negativas:**
  - El módulo de sincronización (`src/app/sync.ts`) debe controlar cuidadosamente los estados de red, reintentos exponenciales y reporte de errores al usuario.

## Verificación / fuentes
- Archivos fuente: `src/app/sync.ts`, `src/app/db.ts`, `tests/dominio.test.ts`.
