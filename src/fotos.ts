// Fotos: compresión, subida y enlaces temporales. Sin dependencias del navegador ni de supabase-js:
// el codificador y el cliente se inyectan (así se prueba en Node).
//
// Reglas (ver sql/v3_fotos.sql):
//  * Se guardan TODAS las fotos, comprimidas en el celular; nunca se borran ni se reemplazan.
//  * El bucket es privado: se muestran con enlaces firmados que vencen en minutos.
//  * Primero se sube el archivo y luego se sincroniza la fila `fotos`, para que nadie vea una fila sin imagen.

export const LADO_MAX = 1600;                 // px del lado mayor
export const OBJETIVO_BYTES = 350_000;        // se busca quedar por debajo
export const LIMITE_BYTES = 1_048_576;        // límite duro del bucket y de la tabla
export const SEGUNDOS_ENLACE = 300;           // vida de un enlace temporal

export function calcularTamano(ancho: number, alto: number, ladoMax = LADO_MAX) {
  if (!(ancho > 0 && alto > 0)) throw new Error('Imagen sin dimensiones');
  const k = Math.min(1, ladoMax / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * k), alto: Math.round(alto * k) };
}

export type Ext = 'webp' | 'jpg';
export const rutaFoto = (organizacionId: string, fotoId: string, ext: Ext) => `${organizacionId}/${fotoId}.${ext}`;

/** Codifica la imagen original a `ancho` x `alto` con la calidad dada (0-1). */
export type Codificador = (ancho: number, alto: number, calidad: number) => Promise<Blob>;

export interface FotoComprimida { blob: Blob; ancho: number; alto: number; ext: Ext; bytes: number }

/**
 * Baja calidad y luego tamaño hasta quedar bajo OBJETIVO_BYTES. Si ni así cabe, lanza error
 * antes de guardar nada (el límite del servidor es LIMITE_BYTES).
 */
export async function comprimir(origen: { ancho: number; alto: number }, codificar: Codificador): Promise<FotoComprimida> {
  const calidades = [0.75, 0.62, 0.5, 0.4];
  const lados = [LADO_MAX, 1280, 1024];
  let mejor: FotoComprimida | undefined;
  for (const lado of lados) {
    const { ancho, alto } = calcularTamano(origen.ancho, origen.alto, lado);
    for (const q of calidades) {
      const blob = await codificar(ancho, alto, q);
      const ext: Ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
      const f = { blob, ancho, alto, ext, bytes: blob.size };
      if (!mejor || f.bytes < mejor.bytes) mejor = f;
      if (f.bytes <= OBJETIVO_BYTES) return f;
    }
  }
  if (mejor && mejor.bytes <= LIMITE_BYTES) return mejor;
  throw new Error('No se pudo comprimir la foto por debajo de 1 MB');
}

// ---------- Nube (estructuras mínimas de supabase-js) ----------
export interface ClienteStorage {
  storage: { from(bucket: string): {
    upload(ruta: string, cuerpo: Blob, op: { contentType: string; upsert: boolean }): Promise<{ error: { message: string; statusCode?: string | number } | null }>;
    createSignedUrls(rutas: string[], segundos: number): Promise<{ data: { path: string | null; signedUrl: string; error: string | null }[] | null; error: { message: string } | null }>;
  } };
}
export interface ClienteRpc {
  rpc(fn: 'sincronizar', args: { p_cambios: unknown }): Promise<{ error: { message: string } | null }>;
}

const yaExiste = (e: { message: string; statusCode?: string | number }) =>
  String(e.statusCode) === '409' || /already exists|duplicate/i.test(e.message);

/** Sube el archivo. Si ya estaba (reintento tras cortarse la señal) se considera hecho. */
export async function subirArchivo(c: ClienteStorage, ruta: string, f: FotoComprimida): Promise<void> {
  const { error } = await c.storage.from('fotos').upload(ruta, f.blob, {
    contentType: f.ext === 'webp' ? 'image/webp' : 'image/jpeg', upsert: false });
  if (error && !yaExiste(error)) throw new Error(`SUBIDA_FALLIDA: ${error.message}`);
}

export interface FilaFoto {
  id: string; organizacion_id: string; animal_id?: string; compra_lote_id?: string; venta_id?: string;
  tomada_en: string; ruta: string; bytes: number; ancho: number; alto: number; nota?: string;
}

export function filaFoto(p: { id: string; organizacionId: string; animalId?: string; compraLoteId?: string; ventaId?: string;
  nota?: string; tomadaEn?: Date }, f: FotoComprimida): FilaFoto {
  if (!p.animalId && !p.compraLoteId && !p.ventaId) throw new Error('La foto debe ir ligada a un animal, un lote o una venta');
  const fila: FilaFoto = { id: p.id, organizacion_id: p.organizacionId, tomada_en: (p.tomadaEn ?? new Date()).toISOString(),
    ruta: rutaFoto(p.organizacionId, p.id, f.ext), bytes: f.bytes, ancho: f.ancho, alto: f.alto };
  if (p.animalId) fila.animal_id = p.animalId;
  if (p.compraLoteId) fila.compra_lote_id = p.compraLoteId;
  if (p.ventaId) fila.venta_id = p.ventaId;
  if (p.nota) fila.nota = p.nota;
  return fila;
}

/** Cola local de fotos (en la app: tabla Dexie `_fotos_pendientes`). */
export interface PendienteFoto { id: string; fila: FilaFoto; foto: FotoComprimida; estado: 'pendiente' | 'conflicto'; error?: string }
export interface ColaFotos {
  pendientes(): Promise<PendienteFoto[]>;
  quitar(id: string): Promise<void>;
  marcarConflicto(id: string, error: string): Promise<void>;
}
export class ErrorRed extends Error {}

/**
 * Procesa la cola en orden. Error de red: se detiene y reintenta luego (el archivo y la fila son idempotentes).
 * Rechazo del servidor: queda como conflicto y sigue con la siguiente.
 */
export async function procesarCola(cola: ColaFotos, c: ClienteStorage & ClienteRpc, esRed: (e: unknown) => boolean): Promise<{ subidas: number; conflictos: number; detenida: boolean }> {
  let subidas = 0, conflictos = 0;
  for (const p of await cola.pendientes()) {
    if (p.estado !== 'pendiente') continue;
    try {
      await subirArchivo(c, p.fila.ruta, p.foto);
      const { error } = await c.rpc('sincronizar', { p_cambios: [{ tabla: 'fotos', fila: p.fila }] });
      if (error) throw new Error(error.message);
      await cola.quitar(p.id); subidas++;
    } catch (e) {
      if (esRed(e)) return { subidas, conflictos, detenida: true };
      await cola.marcarConflicto(p.id, e instanceof Error ? e.message : String(e)); conflictos++;
    }
  }
  return { subidas, conflictos, detenida: false };
}

// ---------- Enlaces temporales ----------
export interface Reloj { ahora(): number }
const relojReal: Reloj = { ahora: () => Date.now() };

/** Entrega enlaces firmados reutilizando los vigentes (con margen de 30 s) para no pedir de nuevo al repintar. */
export function crearEnlaces(c: ClienteStorage, segundos = SEGUNDOS_ENLACE, reloj: Reloj = relojReal) {
  const memoria = new Map<string, { url: string; vence: number }>();
  return async function enlaces(rutas: string[]): Promise<Map<string, string>> {
    const t = reloj.ahora(), salida = new Map<string, string>(), faltan: string[] = [];
    for (const r of new Set(rutas)) {
      const m = memoria.get(r);
      if (m && m.vence - 30_000 > t) salida.set(r, m.url); else faltan.push(r);
    }
    if (faltan.length) {
      const { data, error } = await c.storage.from('fotos').createSignedUrls(faltan, segundos);
      if (error || !data) throw new Error(`ENLACE_FALLIDO: ${error?.message ?? 'sin datos'}`);
      for (const d of data) if (d.path && d.signedUrl && !d.error) {
        memoria.set(d.path, { url: d.signedUrl, vence: t + segundos * 1000 }); salida.set(d.path, d.signedUrl);
      }
    }
    return salida;
  };
}
