# ADR-0001: Arquitectura Frontend y Persistencia Offline-First
- Estado: Aceptado
- Fecha: 2026-12-08
- Decisores: Product Owner, Architect

## Contexto
La aplicación `GanApp` está diseñada para la gestión ganadera en campo (fincas, potreros y corrales), donde la conectividad a internet es intermitente o nula durante la mayor parte de la jornada. Se requiere que todas las operaciones críticas (consulta de inventario, pesajes, compras, ventas, traslados, bajas y fotos) funcionen de forma inmediata en el dispositivo móvil sin depender de red, sincronizándose de forma transparente cuando se recupere la señal.

## Opciones consideradas
1. **TypeScript Vanilla + Dexie.js (IndexedDB) + esbuild + Service Worker PWA (Opción elegida)**
   - *Pros:*
     - Cero sobrecarga de runtime o virtual DOM, rendimiento máximo y tiempos de carga instantáneos en dispositivos móviles de gama media/baja.
     - Persistencia estructurada directa con transacciones ACID locales mediante Dexie.js 4 sobre IndexedDB nativo.
     - Empaquetado ultrarrápido y liviano mediante esbuild sin dependencias complejas.
     - Funciona como PWA instalable en iOS y Android con caché offline garantizada vía Service Worker (`sw.js`).
   - *Contras:*
     - Manipulación directa del DOM y renderizado mediante templates literales, lo que requiere disciplina en la organización modular del código de vistas.
2. **Framework SPA reactivo (Svelte / Vue / React con Vite y Workbox)**
   - *Pros:*
     - Componentización declarativa y gestión reactiva del estado visual.
     - Ecosistema maduro de componentes de UI prediseñados.
   - *Contras:*
     - Requiere reescribir toda la base de código actual implementada en `src/app/`.
     - Mayor peso del bundle inicial y consumo de memoria en navegadores móviles.
     - Capas adicionales de abstracción sobre el ciclo de vida del Service Worker y almacenamiento.

## Decisión
Adoptar la **Opción 1: TypeScript Vanilla con Dexie.js para IndexedDB, empaquetado con esbuild y Service Worker nativo PWA**. La base de código actual (`src/app/`) continuará organizándose modularmente por dominios de negocio (`compra.ts`, `venta.ts`, `traslados.ts`, `bajas.ts`, `registros.ts`, `informe.ts`, `manejo.ts`).

## Consecuencias
- **Positivas:**
  - Máxima autonomía operativa en campo sin señal.
  - Tiempos de respuesta inmediatos en mangas y corrales al buscar animales y pesar.
  - El proyecto mantiene una huella de dependencias muy reducida y fácil de auditar.
- **Negativas:**
  - Los componentes de interfaz deben gestionar su propio ciclo de vida y eventos del DOM sin soporte de un framework reactivo.

## Verificación / fuentes
- Archivos en repositorio: `package.json`, `src/app/main.ts`, `src/app/db.ts`, `web/sw.js`, `web/manifest.webmanifest`.
- Verificado mediante compilación con `npm run build` y ejecución de suite de pruebas con `npm test`.
