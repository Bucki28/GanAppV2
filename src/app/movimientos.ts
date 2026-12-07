// Movimientos de inventario (entradas y salidas por fecha) y estadísticas de engorde.
import * as D from '../dominio.ts';
import { C } from './contexto.ts';
import { $, esc, plata, kgs, chips, nf1 } from './util.ts';
import { aCent } from './modelo.ts';
import { rotuloMotivo } from './bajas.ts';

let filtroMov = 'Todo';

export interface ItemEstadistica {
  kc: number | null;
  kv: number | null;
  fc: string;
  fv: string;
  costo: number | null;
  venta: number | null;
}

const prom = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
const suma = (l: number[]) => l.reduce((a, b) => a + b, 0);

/** Calcula promedios de engorde y dinero para un conjunto de salidas (venta o lote). */
export function calcularEstadisticas(items: ItemEstadistica[]) {
  const conPeso = items.filter((x) => x.kc && x.kv);
  const conDias = conPeso.filter((x) => x.fc && D.diasEntre(x.fc, x.fv) > 0);
  const conPlata = items.filter((x) => x.costo !== null && x.venta !== null);
  return {
    n: items.length,
    conPeso: conPeso.length,
    entrada: prom(conPeso.map((x) => x.kc!)),
    salida: prom(conPeso.map((x) => x.kv!)),
    ganados: prom(conPeso.map((x) => x.kv! - x.kc!)),
    dias: prom(conDias.map((x) => D.diasEntre(x.fc, x.fv))),
    gdp: prom(conDias.map((x) => D.gdp(x.kc!, x.fc, x.kv!, x.fv)!)),
    conPlata: conPlata.length,
    venta: suma(conPlata.map((x) => x.venta!)),
    costo: suma(conPlata.map((x) => x.costo!)),
    utilidad: suma(conPlata.map((x) => x.venta! - x.costo!)),
  };
}

export const kgo = (n: number | null) => (n == null ? '—' : kgs(Math.round(n)));
export const dec2 = (n: number | null) => (n == null ? '—' : n.toFixed(2).replace('.', ','));

export async function movimientos() {
  const M = C.M!;
  interface Mov { f: string; t: 'Entrada' | 'Salida'; titulo: string; n: number; kg?: number; cuerpo: string; loteId?: string; ventaId?: string }
  const m: Mov[] = [];

  // Entradas: compras / nacimientos agrupados por compra_lote
  const compDet = new Map<string, typeof M.detalles>();
  for (const d of M.detalles) {
    const l = compDet.get(d.loteId) ?? []; l.push(d); compDet.set(d.loteId, l);
  }
  for (const [loteId, ds] of compDet) {
    const cab = suma(ds.map((d) => d.comprados)), kg = suma(ds.map((d) => d.kg)), val = suma(ds.map((d) => d.valor));
    const fecha = ds[0]!.fecha, nombre = ds[0]!.lote;
    m.push({
      f: fecha, t: 'Entrada', titulo: nombre, n: cab, kg: kg || undefined, loteId,
      cuerpo: ds.map((d) => `<p><b>${esc(d.cat)}</b>: ${d.comprados} cab${d.kg ? ' · ' + kgs(d.kg) : ''} · ${plata(d.valor)}</p>`).join('')
        + (val === 0 ? '<p class="sub">Ingreso sin valor ($0).</p>' : ''),
    });
  }

  // Salidas: ventas
  for (const v of M.datos.ventas.filter((x) => !x.deleted_at)) {
    const ls = M.datos.ventaDet.filter((x) => !x.deleted_at && x.venta_id === v.id);
    if (!ls.length) continue;
    const por = new Map<string, typeof ls>();
    for (const l of ls) {
      const d = M.detalles.find((x) => x.id === l.detalle_categoria_id);
      const k = d ? `${d.lote} · ${d.cat}` : '?';
      const arr = por.get(k) ?? []; arr.push(l); por.set(k, arr);
    }
    const cab = suma(ls.map((x) => x.cantidad_cabezas));
    const kg = suma(ls.map((x) => Number(x.peso_salida_total)));
    const ing = suma(ls.map((x) => aCent(x.valor_venta)));
    const cost = suma(ls.map((x) => aCent(x.costo_base_descontado)));
    m.push({
      f: String(v.fecha_venta), t: 'Salida', titulo: String(v.nombre_venta), n: cab, kg: kg || undefined, ventaId: v.id,
      cuerpo: [...por.entries()].map(([k, xs]) => {
        const ch = xs.map((x) => (x.animal_id ? `chapeta ${esc(M.porId.get(x.animal_id)?.numero ?? '?')}` : `${x.cantidad_cabezas} sin chapeta`)).join(', ');
        return `<p><b>${esc(k)}</b>: ${suma(xs.map((x) => x.cantidad_cabezas))} cab · costo ${plata(suma(xs.map((x) => aCent(x.costo_base_descontado))))}<br><span class="sub">${ch}</span></p>`;
      }).join('') + (ing ? `<p>Venta ${plata(ing)} · ${ing - cost < 0 ? 'pérdida' : 'utilidad'} ${plata(ing - cost)}</p>` : '<p class="sub">Sin precio registrado.</p>'),
    });
  }

  // Salidas: bajas
  for (const b of M.datos.bajas.filter((x) => !x.deleted_at)) {
    const d = M.detalles.find((x) => x.id === b.detalle_categoria_id);
    const a = b.animal_id ? M.porId.get(b.animal_id) : null;
    m.push({
      f: String(b.fecha), t: 'Salida', titulo: `Baja: ${rotuloMotivo(b.motivo)}`, n: b.cantidad_cabezas, loteId: d?.loteId,
      cuerpo: `<p>${esc(d?.lote ?? '?')} (${esc(d?.cat ?? '')}) · ${a ? 'chapeta ' + esc(a.numero) : b.cantidad_cabezas + ' sin chapeta'} · costo ${plata(aCent(b.costo_base_descontado))}</p>${b.nota ? `<p class="sub">${esc(b.nota)}</p>` : ''}`,
    });
  }

  const filtrados = m.filter((x) => filtroMov === 'Todo' || x.t === filtroMov)
    .sort((a, b) => b.f.localeCompare(a.f) || a.t.localeCompare(b.t) || a.titulo.localeCompare(b.titulo));

  let dia = '';
  $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">Inventario</p><h1>Movimientos</h1></div><span class="pastilla">${filtrados.length} registro${filtrados.length === 1 ? '' : 's'}</span></div>
  ${chips('data-mv', ['Todo', 'Entrada', 'Salida'], filtroMov, (x) => (x === 'Todo' ? 'Todos' : x + 's'))}
  <p class="sub">Toque un movimiento para ver de qué lote salió o entró cada animal.</p>
  ${filtrados.map((x) => {
    const rot = x.f || 'Sin fecha', cab = rot !== dia ? `<h2>${esc((dia = rot))}</h2>` : '';
    return cab + `<details class="card"><summary><span class="${x.t === 'Entrada' ? 'in' : 'out'}">${x.t === 'Entrada' ? '+' : '−'}${x.n}</span><span><b>${esc(x.titulo)}</b><br><span class="sub">${x.t}${x.kg ? ' · ' + kgs(Math.round(x.kg)) : ''}</span></span></summary>${x.cuerpo}${x.loteId ? `<button class="sec" data-l="${esc(x.loteId)}">Ver el lote</button>` : ''}${x.ventaId ? `<button class="sec" data-vt="${esc(x.ventaId)}">Ver la venta completa</button>` : ''}</details>`;
  }).join('') || '<p class="sub">No hay movimientos.</p>'}`;

  document.querySelectorAll<HTMLElement>('[data-mv]').forEach((b) => (b.onclick = () => { filtroMov = b.dataset.mv!; void movimientos(); }));
  document.querySelectorAll<HTMLElement>('[data-vt]').forEach((b) => (b.onclick = () => C.ir('venta', { id: b.dataset.vt })));
  void nf1;
}
