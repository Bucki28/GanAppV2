// Sincronización (spec §5). Subir: cola en orden vía rpc('sincronizar'). Bajar: por tabla, con cursor menos 5 minutos.
import { supabase } from '../supabase.ts';
import { db, meta, TABLAS, type Fila, type FotoLocal } from './db.ts';
import { procesarCola, type ColaFotos, type PendienteFoto } from '../fotos.ts';

export const esRed = (e: unknown): boolean => {
  const m = String((e as any)?.message ?? e ?? '');
  if ((e as any)?.code && !/fetch|network/i.test(m)) return false;      // el servidor respondió (rechazo)
  return !navigator.onLine || /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(m);
};

export interface Resultado { subidas: number; conflictos: number; bajadas: number; sinRed: boolean; error?: string }
let corriendo: Promise<Resultado> | null = null;

export function sincronizar(): Promise<Resultado> { return (corriendo ??= ejecutar().finally(() => { corriendo = null; })); }

async function ejecutar(): Promise<Resultado> {
  const r: Resultado = { subidas: 0, conflictos: 0, bajadas: 0, sinRed: false };
  if (!navigator.onLine) { r.sinRed = true; return r; }
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  if (!data.session) { r.sinRed = !navigator.onLine; r.error = r.sinRed ? undefined : 'SESION: vuelva a iniciar sesión para sincronizar'; return r; }
  try {
    const f = await procesarCola(colaFotos, supabase as any, esRed);
    r.subidas += f.subidas; r.conflictos += f.conflictos;
    if (f.detenida) { r.sinRed = true; return r; }
    for (const op of await db._outbox.where('estado').equals('pendiente').sortBy('seq')) {
      const { error } = await supabase.rpc('sincronizar', { p_cambios: op.cambios });
      if (error) {
        if (esRed(error)) { r.sinRed = true; return r; }
        await db._outbox.update(op.seq!, { estado: 'conflicto', error: error.message }); r.conflictos++; continue;
      }
      await db._outbox.delete(op.seq!); r.subidas++;
    }
    r.bajadas = await bajar();
    await meta.set('ultima_sync', new Date().toISOString());
  } catch (e) { if (esRed(e)) r.sinRed = true; else r.error = String((e as any)?.message ?? e); }
  return r;
}

/** Filas que tienen un cambio local sin subir: la bajada no las pisa. */
async function idsPendientes(): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const op of await db._outbox.toArray()) for (const c of op.cambios) ids.add(String(c.fila.id));
  return ids;
}

export async function bajar(): Promise<number> {
  const pend = await idsPendientes(); let total = 0;
  for (const t of TABLAS) {
    const cur = (await db._cursor.get(t))?.ts;
    const desde = cur ? new Date(Date.parse(cur) - 5 * 60_000).toISOString() : null;
    let ult: { ts: string; id: string } | null = null, max = cur ?? '';
    for (;;) {
      let q = supabase.from(t).select('*').order('updated_at').order('id').limit(1000);
      if (ult) q = q.or(`updated_at.gt.${ult.ts},and(updated_at.eq.${ult.ts},id.gt.${ult.id})`);
      else if (desde) q = q.gt('updated_at', desde);
      const { data, error } = await q;
      if (error) throw error;
      const filas = (data ?? []) as Fila[];
      const buenas = filas.filter((f) => !pend.has(f.id));
      if (buenas.length) await db.table(t).bulkPut(buenas);
      total += buenas.length;
      if (filas.length) { const l = filas.at(-1)!; ult = { ts: l.updated_at!, id: l.id }; if (l.updated_at! > max) max = l.updated_at!; }
      if (filas.length < 1000) break;
    }
    if (max) await db._cursor.put({ tabla: t, ts: max });
  }
  return total;
}

// ---- cola de fotos sobre Dexie ----
const colaFotos: ColaFotos = {
  async pendientes() { return (await db._fotos.where('estado').equals('pendiente').toArray()) as PendienteFoto[]; },
  async quitar(id) { const p = await db._fotos.get(id); if (p) await db.transaction('rw', db._fotos, db.fotos, async () => { await db.fotos.put({ ...p.fila, updated_at: new Date().toISOString() } as Fila); await db._fotos.delete(id); }); },
  async marcarConflicto(id, error) { await db._fotos.update(id, { estado: 'conflicto', error }); },
};
export const guardarFotoLocal = (p: FotoLocal) => db._fotos.put(p);

export async function pendientes() {
  const [ops, fotos] = await Promise.all([db._outbox.toArray(), db._fotos.toArray()]);
  return { ops, fotos, total: ops.filter((o) => o.estado === 'pendiente').length + fotos.filter((f) => f.estado === 'pendiente').length,
    conflictos: ops.filter((o) => o.estado === 'conflicto').length + fotos.filter((f) => f.estado === 'conflicto').length };
}
