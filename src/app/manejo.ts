// Lotes de manejo (Cabeza / Medio / Cola): agrupación operativa sin alterar la contabilidad de compra.
import * as D from '../dominio.ts';
import { registrar, uuid, deshacerOp, type Fila } from './db.ts';
import { C, escribe, finanzas } from './contexto.ts';
import { $, esc, kgs, num, exigir, protegido, campo, dato, chips } from './util.ts';
import { disponibles, type AnimalV } from './modelo.ts';
import { imagenColor } from './colores_ui.ts';

const LUPA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';

const activos = () => (C.M?.datos.lotesManejo ?? []).filter((l) => !l.deleted_at);
const itemsActivos = () => (C.M?.datos.loteManejoItems ?? []).filter((i) => !i.deleted_at);
export const grupoDeAnimal = (animalId: string) => {
  const it = itemsActivos().find((i) => i.animal_id === animalId);
  return it ? activos().find((l) => l.id === it.lote_manejo_id) : undefined;
};
const anotadasSin = (detId: string) => itemsActivos().filter((i) => !i.animal_id && i.detalle_categoria_id === detId).reduce((n, i) => n + Number(i.cantidad_cabezas), 0);

/** Mueve un animal con chapeta a un grupo de manejo (o lo saca si grupoId === ''). */
export async function moverAGrupo(animalId: string, grupoId: string) {
  const S = C.S!, prev = itemsActivos().filter((i) => i.animal_id === animalId);
  const ahora = new Date().toISOString();
  const cambios: { tabla: any; fila: Fila }[] = prev.map((p) => ({ tabla: 'lote_manejo_items', fila: { id: p.id, organizacion_id: S.orgId, deleted_at: ahora } as Fila }));
  if (grupoId) cambios.push({ tabla: 'lote_manejo_items', fila: { id: uuid(), organizacion_id: S.orgId, lote_manejo_id: grupoId, animal_id: animalId, detalle_categoria_id: null, cantidad_cabezas: 1, deleted_at: null } as Fila });
  if (!cambios.length) return;
  const seq = await registrar(cambios);
  C.toast('Grupo actualizado', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
  await C.cargar(); await C.pintar(); C.subir();
}

/** Sección de grupo de manejo en la ficha del animal. */
export function htmlLoteManejoAnimal(a: AnimalV): string {
  const grupos = activos();
  if (!escribe() || a.estado !== 'Disponible' || !grupos.length) return '';
  const actual = grupoDeAnimal(a.id);
  return `<h2>Lote de manejo</h2>${chips('data-gm', ['', ...grupos.map((g) => g.id)], actual?.id ?? '', (id) => (id ? String(grupos.find((g) => g.id === id)!.nombre) : 'Ninguno'))}`;
}

export function activarLoteManejoAnimal(a: AnimalV) {
  document.querySelectorAll<HTMLElement>('[data-gm]').forEach((b) => (b.onclick = protegido(async () => { await moverAGrupo(a.id, b.dataset.gm!); })));
}

let Q = '';
let confBorrar = '';

export async function manejo(id?: string) {
  const M = C.M!, S = C.S!, disp = disponibles(M), grupos = activos(), items = itemsActivos();
  const ultimoPeso = (a: AnimalV) => M.datos.pesajes.filter((p) => !p.deleted_at && p.animal_id === a.id).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha))).at(-1);

  if (!id) {
    confBorrar = '';
    $('#vista').innerHTML = `<button class="enlace" data-ir="lotes">← Ver lotes de compra</button>
    <div class="paso-cab"><div><p class="kicker">Manejo</p><h1>Lotes de manejo</h1></div><span class="pastilla">${grupos.length} grupo${grupos.length === 1 ? '' : 's'}</span></div><p class="sub">Grupos de trabajo (por ejemplo Cabeza, Medio, Cola). No cambian el inventario ni los costos.</p>
    ${grupos.map((g) => {
      const ch = items.filter((i) => i.lote_manejo_id === g.id && i.animal_id && disp.some((a) => a.id === i.animal_id)).length;
      const sc = items.filter((i) => i.lote_manejo_id === g.id && !i.animal_id).reduce((n, i) => n + Number(i.cantidad_cabezas), 0);
      return `<button class="fila" data-mg="${esc(g.id)}"><span><b>${esc(g.nombre)}</b><br><span class="sub">${ch || sc ? `${ch} con chapeta · ${sc} sin chapeta` : 'vacío'}</span></span><b class="n">${ch + sc}</b></button>`;
    }).join('') || '<p class="sub">Todavía no hay grupos creados.</p>'}
    ${escribe() ? `<div class="seccion-cab"><h2>Crear lote de manejo</h2></div>${campo('ln', 'Nombre', '', 'placeholder="Ej. Cabeza"')}
    <div class="chips" style="margin-top:8px">${['Cabeza', 'Medio', 'Cola'].map((n) => `<button type="button" data-sn="${n}">${n}</button>`).join('')}</div>
    <div class="err" role="alert"></div><button class="pri" id="cr">Crear lote</button>` : ''}`;
    document.querySelectorAll<HTMLElement>('[data-mg]').forEach((b) => (b.onclick = () => C.ir('manejo', { id: b.dataset.mg })));
    document.querySelectorAll<HTMLElement>('[data-sn]').forEach((b) => (b.onclick = () => ($<HTMLInputElement>('#ln').value = b.dataset.sn!)));
    const cr = document.getElementById('cr');
    if (cr) cr.onclick = protegido(async () => {
      const n = $<HTMLInputElement>('#ln').value.trim(); exigir(n, 'Escriba el nombre del lote');
      exigir(!grupos.some((x) => String(x.nombre).toLowerCase() === n.toLowerCase()), 'Ya existe un lote con ese nombre');
      const nid = uuid(), seq = await registrar([{ tabla: 'lotes_manejo', fila: { id: nid, organizacion_id: S.orgId, nombre: n, deleted_at: null } as Fila }]);
      C.toast(`Lote creado: ${n}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
      await C.cargar(); C.ir('manejo', { id: nid }); C.subir();
    });
    return;
  }

  const g = grupos.find((x) => x.id === id); if (!g) return C.ir('manejo');
  const mis = items.filter((i) => i.lote_manejo_id === id);
  const anIds = new Set(mis.filter((i) => i.animal_id).map((i) => String(i.animal_id)));
  const ans = disp.filter((a) => anIds.has(a.id));
  const sinRows = mis.filter((i) => !i.animal_id && M.detalles.some((d) => d.id === i.detalle_categoria_id));
  const totalSin = sinRows.reduce((n, i) => n + Number(i.cantidad_cabezas), 0);
  const kgTotal = Math.round(ans.reduce((n, a) => n + Number(ultimoPeso(a)?.peso_kg ?? a.pesoIngreso), 0));
  const opciones = M.detalles.filter((d) => d.saldo.sinChapeta - anotadasSin(d.id) > 0);
  const busq = Q.trim() ? D.buscarAnimales(disp.filter((a) => !anIds.has(a.id)).map((a) => ({ ...a, estado: 'Disponible' })), { numero: Q }).slice(0, 8) as unknown as AnimalV[] : [];

  $('#vista').innerHTML = `<button class="enlace" data-ir="manejo">← Todos los lotes de manejo</button>
  <div class="paso-cab"><div><p class="kicker">Lote de manejo</p><h1>${esc(g.nombre)}</h1></div><span class="pastilla">${ans.length + totalSin} cabezas</span></div>
  <div class="dos">${dato('Cabezas', String(ans.length + totalSin))}${dato('Kg con chapeta', kgs(kgTotal))}</div>
  <div class="dos" style="margin-top:8px">${dato('Con chapeta', String(ans.length))}${dato('Sin chapeta', String(totalSin))}</div>
  ${escribe() ? `<div class="seccion-cab"><h2>Agregar con chapeta</h2></div><div class="campo-busqueda"><span class="campo-icono" aria-hidden="true">${LUPA}</span><input id="lq" type="search" autocomplete="off" autocapitalize="off" value="${esc(Q)}" placeholder="Escriba la chapeta (Ej. 12-4)"></div>
  <div id="lr">${busq.map((a) => `<button class="fila fila-animal" data-add="${esc(a.id)}" style="--ca:${imagenColor(a.color)}"><span class="arete">${esc(a.numero)}</span><span>${esc(a.color)} · ${esc(a.cat)}<br><span class="sub">${esc(a.lote)}</span></span><b class="n">+ Agregar</b></button>`).join('') || (Q.trim() ? '<p class="sub">No hay otra chapeta disponible así.</p>' : '')}</div>
  <h2>Agregar sin chapeta</h2>${opciones.length ? `<label for="sd">De qué compra</label><select id="sd">${opciones.map((d) => `<option value="${esc(d.id)}">${esc(d.lote)} · ${esc(d.cat)} (libres ${d.saldo.sinChapeta - anotadasSin(d.id)})</option>`).join('')}</select>${campo('sc', 'Cuántas cabezas', '', 'inputmode="numeric"')}<div class="err" role="alert"></div><button class="pri" id="sa">Agregar al lote</button>` : '<p class="sub">No quedan cabezas sin chapeta libres.</p>'}` : ''}
  <h2>En este lote</h2>
  ${sinRows.map((i) => { const d = M.detalles.find((x) => x.id === i.detalle_categoria_id)!; return `<div class="fila"><span class="arete">S/C</span><span>${esc(d.lote)} · ${esc(d.cat)}<br><span class="sub">sin chapeta</span></span><b class="n">${i.cantidad_cabezas} cab</b>${escribe() ? `<button class="x" data-q="${esc(i.id)}" aria-label="Sacar">×</button>` : ''}</div>`; }).join('')}
  ${ans.map((a) => { const it = mis.find((i) => i.animal_id === a.id)!; return `<div class="fila fila-animal" style="--ca:${imagenColor(a.color)}"><span class="arete">${esc(a.numero)}</span><span>${esc(a.color)} · ${esc(a.cat)}<br><span class="sub">${esc(a.lote)}</span></span><b class="n">${kgs(Number(ultimoPeso(a)?.peso_kg ?? a.pesoIngreso))}</b>${escribe() ? `<button class="x" data-q="${esc(it.id)}" aria-label="Sacar">×</button>` : ''}</div>`; }).join('')}
  ${ans.length || totalSin ? '' : '<p class="sub">Todavía no hay animales en este lote.</p>'}
  ${finanzas() && ans.length ? `<button class="pri" id="lv">Vender con chapeta de este lote</button>` : ''}
  ${escribe() ? `<button class="sec" id="le" style="color:var(--bad)">${confBorrar === id ? 'Confirmar: eliminar el lote' : 'Eliminar lote'}</button>` : ''}`;

  const lq = document.getElementById('lq') as HTMLInputElement | null;
  if (lq) lq.oninput = () => { Q = lq.value; void manejo(id).then(() => { const el = $<HTMLInputElement>('#lq'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }); };
  document.querySelectorAll<HTMLElement>('[data-add]').forEach((b) => (b.onclick = protegido(async () => { Q = ''; await moverAGrupo(b.dataset.add!, id); })));

  const sa = document.getElementById('sa');
  if (sa) sa.onclick = protegido(async () => {
    const detId = $<HTMLSelectElement>('#sd').value, n = num($<HTMLInputElement>('#sc').value);
    const d = M.detalles.find((x) => x.id === detId)!;
    const libre = d.saldo.sinChapeta - anotadasSin(detId);
    exigir(Number.isInteger(n) && n > 0, 'Escriba cuántas cabezas');
    exigir(n <= libre, `Solo quedan ${libre} libres en esa compra`);
    const prev = sinRows.find((i) => i.detalle_categoria_id === detId);
    const seq = await registrar([{ tabla: 'lote_manejo_items', fila: prev
      ? { id: prev.id, organizacion_id: S.orgId, cantidad_cabezas: Number(prev.cantidad_cabezas) + n } as Fila
      : { id: uuid(), organizacion_id: S.orgId, lote_manejo_id: id, animal_id: null, detalle_categoria_id: detId, cantidad_cabezas: n, deleted_at: null } as Fila }]);
    C.toast(`Agregadas ${n} cab a ${g.nombre}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await manejo(id); C.subir();
  });

  document.querySelectorAll<HTMLElement>('[data-q]').forEach((b) => (b.onclick = protegido(async () => {
    const seq = await registrar([{ tabla: 'lote_manejo_items', fila: { id: b.dataset.q!, organizacion_id: S.orgId, deleted_at: new Date().toISOString() } as Fila }]);
    C.toast('Sacado del lote', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await manejo(id); C.subir();
  })));

  const lv = document.getElementById('lv');
  if (lv) lv.onclick = () => C.ir('vender', { manejoId: id });

  const le = document.getElementById('le');
  if (le) le.onclick = protegido(async () => {
    if (confBorrar !== id) { confBorrar = id; return void manejo(id); }
    const ahora = new Date().toISOString();
    const seq = await registrar([{ tabla: 'lotes_manejo', fila: { id, organizacion_id: S.orgId, deleted_at: ahora } as Fila },
      ...mis.map((i) => ({ tabla: 'lote_manejo_items' as const, fila: { id: i.id, organizacion_id: S.orgId, deleted_at: ahora } as Fila }))]);
    confBorrar = ''; C.toast('Lote eliminado', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); C.ir('manejo'); C.subir();
  });
}
