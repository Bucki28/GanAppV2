// Base local (IndexedDB). Es la fuente de la pantalla: la app trabaja siempre contra ella y sincroniza aparte.
import { Dexie, type Table } from 'dexie';
import type { FilaFoto, FotoComprimida } from '../fotos.ts';

export type Fila = { id: string; organizacion_id: string; updated_at?: string; deleted_at?: string | null; [k: string]: any };
export const TABLAS = ['fincas', 'categorias', 'compras_lote', 'compra_detalle_categoria', 'animales', 'pesajes_control',
  'ventas', 'venta_detalle', 'bajas', 'traslados', 'gastos', 'registros',
  'lotes_manejo', 'lote_manejo_items', 'abonos_gasto', 'auditoria_cambios', 'fotos'] as const;
export type Tabla = (typeof TABLAS)[number];

export interface Salida { seq?: number; id: string; creado_en: string; cambios: { tabla: Tabla; fila: Record<string, unknown> }[];
  previas?: { tabla: Tabla; id: string; fila: Fila | null }[];
  estado: 'pendiente' | 'conflicto'; error?: string }
export interface FotoLocal { id: string; fila: FilaFoto; foto: FotoComprimida; estado: 'pendiente' | 'conflicto'; error?: string }
export interface Meta { k: string; v: any }

class GanDB extends Dexie {
  fincas!: Table<Fila, string>; categorias!: Table<Fila, string>; compras_lote!: Table<Fila, string>;
  compra_detalle_categoria!: Table<Fila, string>; animales!: Table<Fila, string>; pesajes_control!: Table<Fila, string>;
  ventas!: Table<Fila, string>; venta_detalle!: Table<Fila, string>; bajas!: Table<Fila, string>; traslados!: Table<Fila, string>;
  gastos!: Table<Fila, string>; registros!: Table<Fila, string>;
  lotes_manejo!: Table<Fila, string>; lote_manejo_items!: Table<Fila, string>;
  abonos_gasto!: Table<Fila, string>; auditoria_cambios!: Table<Fila, string>;
  fotos!: Table<Fila, string>;
  _outbox!: Table<Salida, number>; _cursor!: Table<{ tabla: string; ts: string }, string>;
  _fotos!: Table<FotoLocal, string>; _meta!: Table<Meta, string>;
  constructor() {
    super('ganapp');
    this.version(1).stores({
      fincas: 'id, organizacion_id', categorias: 'id, organizacion_id', compras_lote: 'id, organizacion_id',
      compra_detalle_categoria: 'id, compra_lote_id', animales: 'id, detalle_categoria_id, numero',
      pesajes_control: 'id, animal_id', ventas: 'id', venta_detalle: 'id, detalle_categoria_id, animal_id',
      bajas: 'id, detalle_categoria_id, animal_id', traslados: 'id, detalle_categoria_id, animal_id',
      gastos: 'id', registros: 'id', fotos: 'id, animal_id, compra_lote_id',
      _outbox: '++seq, estado', _cursor: 'tabla', _fotos: 'id, estado', _meta: 'k',
    });
    this.version(2).stores({
      lotes_manejo: 'id, organizacion_id', lote_manejo_items: 'id, lote_manejo_id, animal_id, detalle_categoria_id',
      abonos_gasto: 'id, organizacion_id', auditoria_cambios: 'id, organizacion_id',
    });
  }
}
export const db = new GanDB();

export const meta = {
  async get<T = any>(k: string): Promise<T | undefined> { return (await db._meta.get(k))?.v; },
  async set(k: string, v: unknown) { await db._meta.put({ k, v }); },
};

export const uuid = (): string => crypto.randomUUID();

/** Guarda una fila nueva o cambiada en la base local y la deja en la cola de subida, en la MISMA transacción. */
export async function registrar(cambios: { tabla: Tabla; fila: Fila }[]): Promise<number> {
  return db.transaction('rw', [db.table('_outbox'), ...new Set(cambios.map((c) => db.table(c.tabla)))], async () => {
    const ahora = new Date().toISOString(); const previas: NonNullable<Salida['previas']> = [];
    for (const c of cambios) {
      const previa = (await db.table(c.tabla).get(c.fila.id)) as Fila | undefined;
      if (!previas.some((p) => p.tabla === c.tabla && p.id === c.fila.id)) previas.push({ tabla: c.tabla, id: c.fila.id, fila: previa ?? null });
      await db.table(c.tabla).put({ ...previa, ...c.fila, updated_at: ahora });
    }
    return db._outbox.add({ id: uuid(), creado_en: ahora, estado: 'pendiente', previas,
      cambios: cambios.map((c) => ({ tabla: c.tabla, fila: limpiar(c.fila) })) });
  });
}

/** Quita una operación que todavía no se ha subido y deja la base local como estaba antes. Devuelve false si ya se subió. */
export async function deshacerOp(seq: number): Promise<boolean> {
  const op = await db._outbox.get(seq); if (!op) return false;
  const tablas = [...new Set((op.previas ?? op.cambios.map((c) => ({ tabla: c.tabla }))).map((p) => p.tabla))];
  await db.transaction('rw', [db._outbox, ...tablas.map((t) => db.table(t))], async () => {
    for (const p of op.previas ?? op.cambios.map((c) => ({ tabla: c.tabla, id: String(c.fila.id), fila: null as Fila | null })))
      p.fila ? await db.table(p.tabla).put(p.fila) : await db.table(p.tabla).delete(p.id);
    await db._outbox.delete(seq);
  });
  return true;
}

/** Lo que se envía al servidor: sin las marcas de tiempo que pone él. */
const limpiar = (f: Record<string, unknown>) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'updated_at' && k !== 'created_at'));
