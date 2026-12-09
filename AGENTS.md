# GanApp
> Contexto confirmado del proyecto. No se rellena nada por suposición; decisiones arquitectónicas registradas vía ADR.

- Repositorio: https://github.com/Bucki28/GanAppV2 (desplegado en GitHub Pages con github.io)
- Descripción: PWA Offline-First para administración ganadera (inventario, compras, ventas, traslados, bajas, gastos, pesajes, trazabilidad por chapetas y lectura de planillas por IA), con persistencia local en Dexie y sincronización a Supabase.
- Stack: PWA Offline-First (TypeScript vanilla, Dexie.js 4 para IndexedDB local, esbuild) con backend Supabase (PostgreSQL, Auth, RLS, Storage, Edge Functions). Despliegue estático en GitHub Pages.
- Base de datos: PostgreSQL en Supabase (multi-inquilino con RLS) en nube + Dexie (IndexedDB) en cliente para offline-first.
- Mockups HTML: `D:\Descargas\Ganaderia\AppWeb\MejorasClaude\stitch_export.html` (referencia de UI destino)
- Comandos: install `npm install` · dev `npx serve web` · build `npm run build` · lint `npm run typecheck` · test `npm test` (adicionales: `npm run test:sql`, `npm run test:ui`)
- Modelo de ramas: Trunk-based development (desarrollo enfocado en `main` o ramas de vida corta con Conventional Commits)
- Datos sensibles / normativa: Datos comerciales y financieros de ganado (compras, ventas, márgenes, costos), datos personales de usuarios (correos, roles), llaves API en backend; normatividad colombiana de ganadería comercial y Ley 1581 (Habeas Data).
- ADRs: ver docs/adr/README.md
