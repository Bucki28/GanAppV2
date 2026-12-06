// Vistas calculadas en la app (los saldos nunca se guardan). Mismas reglas que las vistas SQL.
import * as D from '../dominio.ts';
import type { Fila } from './db.ts';

export const aCent = (x: unknown): number => Math.round(Number(x ?? 0) * 100);
export interface Datos { fincas: Fila[]; categorias: Fila[]; compras: Fila[]; detalles: Fila[]; animales: Fila[]; ventas: Fila[];
  ventaDet: Fila[]; bajas: Fila[]; traslados: Fila[]; pesajes: Fila[]; gastos: Fila[]; registros: Fila[];
  lotesManejo: Fila[]; loteManejoItems: Fila[]; abonos: Fila[]; auditoria: Fila[]; fotos: Fila[] }

export interface AnimalV { id: string; numero: string; color: string; cat: string; pesoIngreso: number; pesoEstimado: boolean; costo: number;
  detId: string; loteId: string; lote: string; fechaCompra: string; fincaId: string; estado: 'Disponible' | 'Vendido' | 'Muerto' | 'Baja'; senas?: string }
export interface DetalleV { id: string; loteId: string; lote: string; fecha: string; cat: string; comprados: number; kg: number; valor: number;
  saldo: D.Saldo; conChapeta: number; observ?: string }
export interface Modelo { animales: AnimalV[]; detalles: DetalleV[]; porId: Map<string, AnimalV>; fincaNombre: (id: string) => string;
  cabezas: number; valor: number; porCategoria: Map<string, number>; sinChapetaPorFinca: Map<string, number>; bloque: Map<string, Map<string, number>>; datos: Datos }

const vivos = (l: Fila[]) => l.filter((r) => !r.deleted_at);

export function armar(d: Datos): Modelo {
  const compras = new Map(vivos(d.compras).map((c) => [c.id, c]));
  const ventasOk = new Set(vivos(d.ventas).map((v) => v.id));
  const vd = vivos(d.ventaDet).filter((l) => ventasOk.has(l.venta_id));
  const bajas = vivos(d.bajas), tras = vivos(d.traslados);
  const salidas = new Map<string, D.Salida[]>(); const estado = new Map<string, AnimalV['estado']>();
  const meter = (detId: string, s: D.Salida) => { const l = salidas.get(detId) ?? []; l.push(s); salidas.set(detId, l); };
  for (const l of vd) { meter(l.detalle_categoria_id, { animalId: l.animal_id ?? undefined, cabezas: l.cantidad_cabezas, costo: aCent(l.costo_base_descontado) }); if (l.animal_id) estado.set(l.animal_id, 'Vendido'); }
  for (const b of bajas) { meter(b.detalle_categoria_id, { animalId: b.animal_id ?? undefined, cabezas: b.cantidad_cabezas, costo: aCent(b.costo_base_descontado) });
    if (b.animal_id && !estado.has(b.animal_id)) estado.set(b.animal_id, b.motivo === 'Muerte' ? 'Muerto' : 'Baja'); }
  const ultimoTraslado = new Map<string, Fila>();
  for (const t of tras.filter((t) => t.animal_id).sort((a, b) => String(a.fecha_hora).localeCompare(String(b.fecha_hora)) || a.id.localeCompare(b.id))) ultimoTraslado.set(t.animal_id, t);

  const det = new Map(vivos(d.detalles).map((x) => [x.id, x]));
  const animales: AnimalV[] = vivos(d.animales).flatMap((a) => {
    const dt = det.get(a.detalle_categoria_id); if (!dt) return [];
    const c = compras.get(dt.compra_lote_id);
    return [{ id: a.id, numero: a.numero, color: a.color, cat: a.categoria, pesoIngreso: Number(a.peso_ingreso), pesoEstimado: !!a.peso_estimado,
      costo: aCent(a.costo_ingreso), detId: dt.id, loteId: dt.compra_lote_id, lote: c?.nombre_lote ?? '?', fechaCompra: c?.fecha_compra ?? '',
      fincaId: ultimoTraslado.get(a.id)?.finca_destino_id ?? a.finca_inicial_id, estado: estado.get(a.id) ?? 'Disponible', senas: a.senas ?? undefined }];
  });
  const porDet = new Map<string, AnimalV[]>(); for (const a of animales) { const l = porDet.get(a.detId) ?? []; l.push(a); porDet.set(a.detId, l); }

  const detalles: DetalleV[] = [...det.values()].filter((x) => compras.has(x.compra_lote_id)).map((x) => {
    const c = compras.get(x.compra_lote_id)!, as = porDet.get(x.id) ?? [];
    const dm: D.Detalle = { cabezasCompradas: x.cabezas_compradas, kgCompra: Number(x.kg_totales_compra), valorTotal: aCent(x.valor_total_compra) };
    const saldo = D.calcularSaldo(dm, as.map((a) => ({ id: a.id, pesoIngreso: a.pesoIngreso, costoIngreso: a.costo })), salidas.get(x.id) ?? []);
    return { id: x.id, loteId: c.id, lote: c.nombre_lote, fecha: c.fecha_compra, cat: x.categoria, comprados: x.cabezas_compradas, kg: dm.kgCompra,
      valor: dm.valorTotal, saldo, conChapeta: as.filter((a) => a.estado === 'Disponible').length, observ: c.observaciones ?? undefined };
  }).sort((a, b) => b.fecha.localeCompare(a.fecha) || a.lote.localeCompare(b.lote));

  const porCategoria = new Map<string, number>(); let cabezas = 0, valor = 0;
  for (const x of detalles) { cabezas += x.saldo.disponibles; valor += x.saldo.valor; if (x.saldo.disponibles > 0) porCategoria.set(x.cat, (porCategoria.get(x.cat) ?? 0) + x.saldo.disponibles); }

  // cabezas SIN chapeta por detalle y finca (igual que v_bloque_finca)
  const bloque = new Map<string, Map<string, number>>();
  const sumar = (dt: string, f: string, n: number) => { const m = bloque.get(dt) ?? new Map<string, number>(); m.set(f, (m.get(f) ?? 0) + n); bloque.set(dt, m); };
  for (const x of det.values()) { const c = compras.get(x.compra_lote_id); if (c) sumar(x.id, c.finca_id, x.cabezas_compradas); }
  for (const a of vivos(d.animales)) sumar(a.detalle_categoria_id, a.finca_inicial_id, -1);
  for (const l of vd) if (!l.animal_id) sumar(l.detalle_categoria_id, l.finca_id, -l.cantidad_cabezas);
  for (const b of bajas) if (!b.animal_id) sumar(b.detalle_categoria_id, b.finca_id, -b.cantidad_cabezas);
  for (const t of tras) if (!t.animal_id) { sumar(t.detalle_categoria_id, t.finca_origen_id, -t.cantidad_cabezas); sumar(t.detalle_categoria_id, t.finca_destino_id, t.cantidad_cabezas); }
  const sin = new Map<string, number>(); for (const m of bloque.values()) for (const [f, n] of m) sin.set(f, (sin.get(f) ?? 0) + n);

  const fincas = new Map(vivos(d.fincas).map((f) => [f.id, f.nombre as string]));
  return { animales, detalles, porId: new Map(animales.map((a) => [a.id, a])), fincaNombre: (id) => fincas.get(id) ?? '?', cabezas, valor, porCategoria, sinChapetaPorFinca: sin, bloque, datos: d };
}

export const disponibles = (m: Modelo) => m.animales.filter((a) => a.estado === 'Disponible');
export const fincasActivas = (m: Modelo) => m.datos.fincas.filter((f) => !f.deleted_at).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
const ORDEN_CAT = ['ML', 'HL', 'VC', 'TO'];
export const catsActivas = (m: Modelo) => m.datos.categorias.filter((c) => !c.deleted_at)
  .sort((a, b) => (ORDEN_CAT.indexOf(a.codigo) + 1 || 99) - (ORDEN_CAT.indexOf(b.codigo) + 1 || 99) || String(a.codigo).localeCompare(String(b.codigo)));
const RAPIDOS_DEF = ['Blanco', 'Rojo', 'Moro', 'Amarillo', 'Negro', 'Barcino', 'Pinto', 'Pardo'];
let rapidosCustom: string[] | null = null;
export const setRapidos = (lista: string[] | null) => { rapidosCustom = lista; };
export const coloresRapidos = () => rapidosCustom ?? RAPIDOS_DEF;
export const coloresSugeridos = (m?: Modelo | null) =>
  [...new Set([...coloresRapidos(), ...(m?.animales ?? []).slice(0, 400).map((a) => a.color).filter((c) => c && c !== 'Sin especificar')])].slice(0, 14);

/** Ganancia diaria. Con peso estimado se prefiere la de los dos últimos pesajes reales (spec §3.6). */
export function gdpAnimal(a: AnimalV, pesajes: { fecha: string; kg: number }[]): { valor: number | null; aviso?: string } {
  const p = [...pesajes].sort((x, y) => x.fecha.localeCompare(y.fecha));
  if (a.pesoEstimado) {
    if (p.length >= 2) { const u = p.at(-1)!, v = p.at(-2)!; return { valor: D.gdp(v.kg, v.fecha, u.kg, u.fecha) }; }
    return { valor: p.length ? D.gdp(a.pesoIngreso, a.fechaCompra, p.at(-1)!.kg, p.at(-1)!.fecha) : null, aviso: 'Peso de ingreso estimado (promedio del lote): la ganancia es aproximada.' };
  }
  const u = p.at(-1); return { valor: u ? D.gdp(a.pesoIngreso, a.fechaCompra, u.kg, u.fecha) : null };
}
