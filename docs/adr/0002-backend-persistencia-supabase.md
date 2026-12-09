# ADR-0002: Backend y Persistencia en Supabase
- Estado: Aceptado
- Fecha: 2026-12-08
- Decisores: Product Owner, Architect

## Contexto
`GanApp` requiere un backend en la nube para consolidar los datos de las distintas fincas y usuarios, autenticar miembros según su rol (`propietario`, `administrador`, `operario`, `consulta`), aislar datos entre organizaciones (multi-tenant), almacenar fotografías de ganado y soportar funciones de procesamiento backend como la lectura de planillas.

## Opciones consideradas
1. **Supabase BaaS (PostgreSQL con Row Level Security + Supabase Auth + Storage + Edge Functions) (Opción elegida)**
   - *Pros:*
     - Base de datos relacional PostgreSQL con integridad referencial completa y funciones almacenadas.
     - Multi-tenancy y seguridad robusta implementada a nivel de fila (RLS) directamente en la base de datos, imposibilitando que usuarios no autorizados lean o modifiquen datos ajenos.
     - Storage privado integrado para fotografías de animales comprimidas en cliente.
     - Capa gratuita generosa sin costo mensual de infraestructura para la escala prevista.
     - Funciones serverless (Deno/Edge Functions) para tareas especializadas (OCR con visión).
   - *Contras:*
     - Cierto acoplamiento con las librerías cliente `@supabase/supabase-js`.
     - Proyectos en el tier gratuito pueden pausarse tras inactividad prolongada (mitigado con flujo programado de mantenimiento).
2. **Backend Autoalojado (Node.js/Fastify o Go + PostgreSQL puro + MinIO S3)**
   - *Pros:*
     - Independencia completa de proveedores de nube y control total sobre el servidor y sistema operativo.
   - *Contras:*
     - Costo recurrente de servidor VPS o hosting dedicado.
     - Mayor carga de mantenimiento operativo: actualizaciones de SO, parches de seguridad, copias de seguridad de BD y configuración de certificados SSL.

## Decisión
Adoptar la **Opción 1: Supabase gestionado con PostgreSQL, RLS, Storage y Edge Functions**. Toda la lógica de control de acceso por rol y organización reside en las políticas de seguridad de PostgreSQL (`sql/esquema_v2.sql`, `sql/v3_fotos.sql`, `sql/v4_prototipo.sql`).

## Consecuencias
- **Positivas:**
  - Despliegue inmediato sin costos de infraestructura para el prototipo y etapas iniciales de producción.
  - La seguridad de acceso a los datos financieros y de inventario está garantizada por el motor PostgreSQL mediante RLS.
  - Almacenamiento seguro de fotografías vinculado a las tablas relacionales.
- **Negativas:**
  - Se debe supervisar la cuota de almacenamiento de fotos (plan de 1 GB) y la actividad semanal del proyecto Supabase.

## Verificación / fuentes
- Archivos de esquema: `sql/esquema_v2.sql`, `sql/v3_fotos.sql`, `sql/v4_prototipo.sql`.
- Configuración y guía: `LEEME_SUPABASE.md`, `src/supabase.ts`.
