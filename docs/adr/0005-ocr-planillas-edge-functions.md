# ADR-0005: Digitalización de Planillas de Pesaje vía Supabase Edge Functions
- Estado: Aceptado
- Fecha: 2026-12-08
- Decisores: Product Owner, Architect

## Contexto
Durante las jornadas de compra y pesaje de ganado en finca, es habitual registrar animales y pesos en planillas de papel manuscritas. La digitación manual de cientos de filas en el teléfono móvil en campo es propensa a errores y demoras. Se requiere un mecanismo para fotografiar la planilla, transcribir los datos automáticamente (chapeta, color, peso) y permitir al usuario validar y corregir los datos antes de ingresarlos al inventario.

## Opciones consideradas
1. **Edge Function en Supabase con modelo de visión multimodal (Gemini / Claude) (Opción elegida)**
   - *Pros:*
     - Altísima precisión interpretando escritura manuscrita, números tachados o tablas rústicas de pesaje.
     - Compresión de imagen previa en el dispositivo móvil antes del envío para minimizar el consumo de datos celulares.
     - Las claves de API del proveedor de visión (Google AI Studio / Anthropic) permanecen resguardadas de forma segura como secretos de Supabase (`supabase secrets set`), sin exponerse en el cliente.
     - La Edge Function autentica la sesión del usuario (`JWT`) antes de realizar la invocación a la IA.
   - *Contras:*
     - Requiere conectividad a internet en el momento específico en que se toma y envía la foto de la planilla (no opera offline).
2. **Reconocimiento óptico de caracteres local en el navegador (Tesseract.js / modelo ligero ONNX)**
   - *Pros:*
     - Funciona completamente sin conexión a internet.
   - *Contras:*
     - Precisión extremadamente baja o nula para escritura manuscrita en español sobre cuadrículas de papel.
     - Elevado consumo de memoria RAM y CPU en el teléfono móvil, riesgo de cierre del navegador por falta de memoria.

## Decisión
Adoptar la **Opción 1: Supabase Edge Function (`supabase/functions/leer-planilla/index.ts`) con modelos de visión multimodal (Gemini 2.5 Flash por defecto / Claude Sonnet)**. En campo sin señal, el usuario tiene la opción de guardar las fotos para su transcripción posterior al recuperar cobertura, o ingresar los datos mediante pegado de texto/CSV o registro manual directo.

## Consecuencias
- **Positivas:**
  - Reducción drástica del tiempo de carga de lotes de animales comprados o pesados.
  - Mayor confiabilidad en la transcripción de pesos y números de chapeta.
  - Protección de secretos y control de cuotas en el backend.
- **Negativas:**
  - Dependencia de señal celular o Wi-Fi para procesar la foto de la planilla (la app advierte claramente este requisito en la UI).

## Verificación / fuentes
- Código de la Edge Function: `supabase/functions/leer-planilla/index.ts`.
- Módulo cliente de compra: `src/app/compra.ts`, `src/comprimir_navegador.ts`.
- Documentación de configuración: `LEEME_SUPABASE.md`.
