# ADR-0004: Estrategia de Integración de Maqueta Destino stitch_export.html
- Estado: Aceptado
- Fecha: 2026-12-08
- Decisores: Product Owner, Architect

## Contexto
Se cuenta con una maqueta HTML/CSS de referencia en la ruta `D:\Descargas\Ganaderia\AppWeb\MejorasClaude\stitch_export.html` que define la apariencia visual y flujos interactivos deseados para `GanApp` (interfaz de manga de trabajo, inventario, compra/venta, lotes de manejo y colores de UI). Actualmente la app en `web/` y `src/app/` tiene una implementación funcional previa que debe converger hacia el diseño de la maqueta de referencia sin romper la lógica existente ni las pruebas automáticas.

## Opciones consideradas
1. **Migración incremental por módulos y extracción de tokens de diseño (Opción elegida)**
   - *Pros:*
     - Descomposición ordenada: primero se extraen las variables CSS/tokens (paleta de colores, tipografía, espaciados, componentes de formulario y tarjetas) e integran en `web/style.css`.
     - Permite transformar e integrar pantallas una a una (ej. Manga/Búsqueda → Ficha Animal → Compras → Ventas → Lotes) manteniendo la aplicación siempre funcional y ejecutable.
     - Permite correr `npm test` y pruebas UI tras cada módulo actualizado.
   - *Contras:*
     - Durante la transición pueden coexistir temporalmente elementos visuales nuevos junto a vistas anteriores pendientes de actualización.
2. **Sustitución directa en bloque (Big Bang)**
   - *Pros:*
     - Se reemplaza todo el HTML y CSS en un solo paso.
   - *Contras:*
     - Rompe inmediatamente los selectores de eventos, IDs y lógica de renderizado en `src/app/*.ts`.
     - Deja la app inoperativa e intestable durante todo el período de re-empalme.
     - Dificulta identificar regresiones y errores de funcionalidad.

## Decisión
Adoptar la **Opción 1: Migración incremental módulo a módulo con extracción previa de tokens de diseño**. 
Las etapas de trabajo se planificarán delegando al agente `ui-ux` la extracción de estilos y componentes visuales, y al agente `coder` la conexión con los controladores TypeScript de `src/app/`.

## Consecuencias
- **Positivas:**
  - El repositorio permanece en estado desplegable y funcional en la rama `main` en todo momento (conforme a *Trunk-based development*).
  - Facilita revisiones y pruebas continuas por parte del usuario.
- **Negativas:**
  - Requiere planificar cuidadosamente el orden de módulos para asegurar coherencia visual progresiva.

## Verificación / fuentes
- Archivo maqueta de origen: `D:\Descargas\Ganaderia\AppWeb\MejorasClaude\stitch_export.html`.
- Archivos destino: `web/index.html`, `web/style.css`, `src/app/colores_ui.ts`.
