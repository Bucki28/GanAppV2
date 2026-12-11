// Edge Function: transcribe una foto de planilla ganadera con visión (Gemini o Claude).
//
// Seguridad:
//  - Exige el JWT del usuario autenticado (Authorization: Bearer <access_token>).
//  - La llave del proveedor de visión vive en un secreto de Supabase, nunca en la app.
//
// Secretos (elegir uno):
//   supabase secrets set GEMINI_API_KEY=...
//   supabase secrets set ANTHROPIC_API_KEY=...
// Opcionales:
//   VISION_PROVIDER=gemini|claude   GEMINI_MODEL=gemini-3.5-flash-lite   ANTHROPIC_MODEL=claude-sonnet-4-20250514
//
// Despliegue:
//   supabase functions deploy leer-planilla
// (No usar --no-verify-jwt: la función debe validar el usuario.)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const PROMPT = `Eres un transcriptor experto de planillas ganaderas en Colombia. Recibes UNA foto de una planilla escrita a mano o impresa donde se anotan animales comprados: chapeta (número), color y peso en kg. También puede haber columnas adicionales y totales al final.

TAREA: transcribe EXACTAMENTE lo que ves. No inventes, no completes y no corrijas datos. Si algo es ilegible o dudoso, anótalo en "dudas".

REGLAS:
1. Devuelve SOLO un objeto JSON válido. Sin markdown, sin \`\`\`json, sin explicaciones.
2. Estructura exacta:
{
  "filas": [
    { "chapeta": "texto tal como aparece", "color": "texto", "peso": 250, "dudas": "" }
  ],
  "total_cabezas": 30,
  "total_kg": 7500,
  "tachadas": 2,
  "notas": ""
}
3. "chapeta": copia el número tal cual, conservando guiones, letras y ceros (ej. "12-4", "A-07", "1?4"). Si no se lee, deja "" y explica en "dudas".
4. "color": copia el color tal como está escrito. Si es abreviatura, normalízalo a uno de: Blanco, Negro, Rojo, Moro, Amarillo, Barcino, Pinto, Pardo, Café, Osco. Si no estás seguro, deja el texto original y anótalo en "dudas".
5. "peso": número en kg, sin unidades ni separadores de miles. Si el peso está en otra unidad, conviértelo a kg y anótalo en "dudas". Si no se lee, usa null y explica en "dudas".
6. "dudas": cadena corta en español con lo que debe revisar una persona (ej. "peso borroso", "chapeta parece 12-4 o 12-1"). Si la fila está clara, usa "".
7. "filas": incluye SOLO las filas de animales. NO incluyas encabezados, totales, firmas ni filas tachadas.
8. "tachadas": número entero de filas claramente tachadas/eliminadas que NO incluiste en "filas".
9. "total_cabezas" y "total_kg": copia los totales escritos en la hoja (suelen estar al final). Si no aparecen o no se leen, usa null. No los calcules tú.
10. "notas": cualquier observación general útil (ej. "hay una mancha que tapa 3 filas"). Si no hay, "".
11. No agregues campos extra. No devuelvas texto fuera del JSON.`;

const MIME_OK = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 4_000_000;

function base64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x4000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  }
  return btoa(bin);
}

/** Convierte "1.234,5", "1,234.5" o 1234.5 a número. Devuelve null si no hay número. */
function numero(x: unknown): number | null {
  if (x == null || x === '') return null;
  if (typeof x === 'number') return Number.isFinite(x) ? x : null;
  let s = String(x).trim().replace(/\s/g, '').replace(/[^\d.,-]/g, '');
  if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function interpretar(texto: string) {
  const limpio = texto.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = limpio.indexOf('{'), b = limpio.lastIndexOf('}');
  const cuerpo = a >= 0 && b > a ? limpio.slice(a, b + 1) : limpio;
  const j = JSON.parse(cuerpo);
  const crudas = Array.isArray(j.filas) ? j.filas : Array.isArray(j.rows) ? j.rows : [];
  const filas = crudas.map((r: any) => ({
    chapeta: String(r?.chapeta ?? r?.n ?? '').trim(),
    color: String(r?.color ?? '').trim(),
    peso: numero(r?.peso ?? r?.kg ?? r?.peso_kg),
    dudas: String(r?.dudas ?? r?.duda ?? '').trim(),
  })).filter((r: any) => r.chapeta || r.color || r.peso != null);
  const tach = j.tachadas ?? j.chapetas_tachadas;
  return {
    filas,
    total_cabezas: numero(j.total_cabezas ?? j.totalCabezas),
    total_kg: numero(j.total_kg ?? j.totalKg),
    tachadas: Array.isArray(tach) ? tach.length : (numero(tach) ?? 0),
    notas: String(j.notas ?? '').trim(),
  };
}

async function transcribir(b64: string, mime: string) {
  const gemini = Deno.env.get('GEMINI_API_KEY');
  const anthropic = Deno.env.get('ANTHROPIC_API_KEY');
  const proveedor = (Deno.env.get('VISION_PROVIDER') ?? (gemini ? 'gemini' : anthropic ? 'claude' : '')).toLowerCase();

  if (proveedor === 'gemini') {
    if (!gemini) throw new Error('Falta configurar el secreto GEMINI_API_KEY');
    const modelo = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${gemini}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [
          { text: PROMPT },
          { inline_data: { mime_type: mime, data: b64 } },
        ] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 16384 },
      }),
    });
    const j: any = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = String(j?.error?.message ?? res.status);
      if (j?.error?.status === 'NOT_FOUND' || (/no longer available/i.test(msg) && /model/i.test(msg))) {
        throw new Error(`El modelo de Gemini configurado (${modelo}) ya no está disponible para su llave. Cambie el secreto GEMINI_MODEL en Supabase (por ejemplo: gemini-3.5-flash-lite).`);
      }
      throw new Error(`Gemini: ${msg}`);
    }
    const texto = (j?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
    if (!texto) throw new Error('Gemini no devolvió texto');
    return { texto, proveedor: 'gemini', modelo };
  }

  if (proveedor === 'claude') {
    if (!anthropic) throw new Error('Falta configurar el secreto ANTHROPIC_API_KEY');
    const modelo = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-4-20250514';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': anthropic, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: modelo,
        max_tokens: 16384,
        temperature: 0,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: mime, data: b64 } },
          { type: 'text', text: PROMPT },
        ] }],
      }),
    });
    const j: any = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`Claude: ${j?.error?.message ?? res.status}`);
    const texto = (j?.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
    if (!texto) throw new Error('Claude no devolvió texto');
    return { texto, proveedor: 'claude', modelo };
  }

  throw new Error('Falta configurar GEMINI_API_KEY o ANTHROPIC_API_KEY en los secretos de Supabase');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'No autorizado' }, 401);

  const token = auth.slice('Bearer '.length).trim();
  if (!token) return json({ error: 'No autorizado' }, 401);
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if (!url || !anon) return json({ error: 'Supabase sin configurar' }, 500);

  const supabase = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Valida el JWT del usuario; sin sesión válida no se gasta la llamada al proveedor de visión.
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) return json({ error: 'Sesión inválida o vencida' }, 401);

  let form: FormData;
  try { form = await req.formData(); } catch { return json({ error: 'Envíe la imagen como formulario' }, 400); }
  const foto = form.get('foto');
  if (!(foto instanceof File)) return json({ error: 'Falta la imagen de la planilla' }, 400);
  if (!MIME_OK.has(foto.type)) return json({ error: `Formato no soportado: ${foto.type || 'desconocido'}` }, 415);
  if (foto.size > MAX_BYTES) return json({ error: 'La imagen es demasiado grande' }, 413);

  try {
    const b64 = base64(new Uint8Array(await foto.arrayBuffer()));
    const t0 = Date.now();
    const { texto, proveedor, modelo } = await transcribir(b64, foto.type);
    const data = interpretar(texto);
    return json({ ok: true, ...data, proveedor, modelo, ms: Date.now() - t0 });
  } catch (e) {
    return json({ error: (e as Error).message || 'No se pudo leer la planilla' }, 502);
  }
});
