// Traslados entre fincas (por chapeta y en bloque), historial en ficha del animal y anulación.
import * as D from '../dominio.ts';
import { registrar, uuid, deshacerOp, type Fila } from './db.ts';
import { C, escribe } from './contexto.ts';
import { $, esc, hoy, num, exigir, protegido, campo, limpio } from './util.ts';
import { disponibles, fincasActivas, type AnimalV } from './modelo.ts';
import { imagenColor } from './colores_ui.ts';

const LUPA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';

let T = { modo: 'chapeta' as 'chapeta' | 'bloque', q: '', animalId: '', detId: '', origenId: '', destinoId: '', n: '', fecha: hoy(), doc: '' };

const fechaHoraDe = (f: string) => (f === hoy() ? new Date().toISOString() : `${f}T12:00:00.000Z`);

/** Historial de traslados y acción rápida dentro de la ficha del animal. */
export function htmlTrasladosAnimal(a: AnimalV): string {
  const M = C.M!, fincas = fincasActivas(M);
  const hist = M.datos.traslados.filter((t) => !t.deleted_at && t.animal_id === a.id)
    .sort((x, y) => String(y.fecha_hora).localeCompare(String(x.fecha_hora)) || y.id.localeCompare(x.id));
  const otros = fincas.filter((f) => f.id !== a.fincaId);
  return `<h2>Traslados (${hist.length})</h2>
  ${escribe() && a.estado === 'Disponible' && otros.length ? `<div class="card" id="tr-an-box">
    <button class="sec" id="tr-abrir" style="margin-top:0">Trasladar a otra finca</button>
    <div id="tr-form" hidden>
      <label for="tr-dest">Finca destino (actual: ${esc(M.fincaNombre(a.fincaId))})</label>
      <select id="tr-dest">${otros.map((f) => `<option value="${esc(f.id)}">${esc(f.nombre)}</option>`).join('')}</select>
      <div class="dos"><div><label for="tr-fec">Fecha</label><input id="tr-fec" type="date" value="${hoy()}"></div><div>${campo('tr-doc', 'Guía (opcional)')}</div></div>
      <div class="err" role="alert"></div><button class="pri" id="tr-ok">Confirmar traslado</button>
    </div></div>` : ''}
  ${hist.map((t) => `<div class="par"><span>${esc(String(t.fecha_hora).slice(0, 10))}${t.documento_transporte ? ' · guía ' + esc(t.documento_transporte) : ''}</span><b>${esc(M.fincaNombre(t.finca_origen_id))} → ${esc(M.fincaNombre(t.finca_destino_id))}</b></div>`).join('') || '<p class="sub">Sin traslados registrados.</p>'}`;
}

/** Activa los eventos de traslado rápido en la ficha del animal. */
export function activarTrasladosAnimal(a: AnimalV) {
  const abrir = document.getElementById('tr-abrir'); if (!abrir) return;
  abrir.onclick = () => { abrir.hidden = true; $('#tr-form').hidden = false; };
  $('#tr-ok').onclick = protegido(async () => {
    const dest = $<HTMLSelectElement>('#tr-dest').value, fecha = $<HTMLInputElement>('#tr-fec').value, doc = $<HTMLInputElement>('#tr-doc').value.trim();
    exigir(dest && dest !== a.fincaId, 'Elija una finca destino distinta a la actual'); exigir(fecha, 'Elija la fecha');
    const S = C.S!;
    const seq = await registrar([{ tabla: 'traslados', fila: { id: uuid(), organizacion_id: S.orgId, detalle_categoria_id: a.detId, animal_id: a.id,
      finca_origen_id: a.fincaId, finca_destino_id: dest, cantidad_cabezas: 1, fecha_hora: fechaHoraDe(fecha), ...limpio({ documento_transporte: doc }), deleted_at: null } as Fila }]);
    C.toast(`Traslado guardado: ${a.numero} → ${C.M!.fincaNombre(dest)}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await C.pintar(); C.subir();
  });
}

export async function traslados() {
  const M = C.M!, S = C.S!, fincas = fincasActivas(M);
  const disp = disponibles(M), sel = T.animalId ? M.porId.get(T.animalId) : undefined;
  const res = T.q ? D.buscarAnimales(disp.map((a) => ({ ...a, estado: 'Disponible' })), { numero: T.q }).slice(0, 12) as unknown as AnimalV[] : [];
  const bloques = M.detalles.filter((d) => d.saldo.sinChapeta > 0);
  const detSel = T.detId ? bloques.find((d) => d.id === T.detId) : undefined;
  const fincasOrigen = detSel ? [...(M.bloque.get(detSel.id) ?? [])].filter(([, n]) => n > 0) : [];
  if (detSel && (!T.origenId || !fincasOrigen.some(([f]) => f === T.origenId))) T.origenId = fincasOrigen[0]?.[0] ?? '';

  const historial = M.datos.traslados.filter((t) => !t.deleted_at)
    .sort((a, b) => String(b.fecha_hora).localeCompare(String(a.fecha_hora)) || b.id.localeCompare(a.id));

  $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">Inventario</p><h1>Traslados</h1></div><span class="pastilla">${historial.length} registro${historial.length === 1 ? '' : 's'}</span></div><p class="sub">Movimiento de ganado entre fincas.</p>
  ${escribe() ? (fincas.length < 2 ? `<div class="aviso">Para trasladar animales necesita al menos 2 fincas.<button class="sec" data-ir="config">Crear finca en Configuración</button></div>`
    : `<div class="segmento dos-cols" role="tablist"><button type="button" role="tab" data-tmod="chapeta" aria-selected="${T.modo === 'chapeta'}" class="${T.modo === 'chapeta' ? 'on' : ''}">Por chapeta</button><button type="button" role="tab" data-tmod="bloque" aria-selected="${T.modo === 'bloque'}" class="${T.modo === 'bloque' ? 'on' : ''}">En bloque</button></div>
    ${T.modo === 'chapeta' ? `<div class="card">
      ${sel && sel.estado === 'Disponible' ? `<div class="fila fila-animal" style="--ca:${imagenColor(sel.color)}"><span class="arete">${esc(sel.numero)}</span><span><b>${esc(sel.color)} · ${esc(sel.cat)}</b><br><span class="sub">${esc(sel.lote)} · en ${esc(M.fincaNombre(sel.fincaId))}</span></span><button class="x" id="t-clr" aria-label="Cambiar">×</button></div>`
        : `<label for="tq">Buscar chapeta disponible</label><div class="campo-busqueda"><span class="campo-icono" aria-hidden="true">${LUPA}</span><input id="tq" type="search" autocomplete="off" autocapitalize="off" value="${esc(T.q)}" placeholder="Ej. 12-4"></div><div id="tres">${res.map((a) => `<button class="fila fila-animal" data-ta="${esc(a.id)}" style="--ca:${imagenColor(a.color)}"><span class="arete">${esc(a.numero)}</span><span>${esc(a.color)} · ${esc(a.cat)}<br><span class="sub">${esc(a.lote)} · ${esc(M.fincaNombre(a.fincaId))}</span></span><b class="n">Elegir</b></button>`).join('') || (T.q ? '<p class="sub">Sin coincidencias.</p>' : '')}</div>`}
      ${sel && sel.estado === 'Disponible' ? `<label for="tdest">Finca destino</label><select id="tdest">${fincas.filter((f) => f.id !== sel.fincaId).map((f) => `<option value="${esc(f.id)}" ${T.destinoId === f.id ? 'selected' : ''}>${esc(f.nombre)}</option>`).join('')}</select>` : ''}
      <div class="dos"><div><label for="tf">Fecha</label><input id="tf" type="date" value="${esc(T.fecha)}"></div><div>${campo('td', 'Guía (opcional)', T.doc)}</div></div>
      <div class="err" role="alert"></div><button class="pri" id="tgc">Registrar traslado</button></div>`
    : `<div class="card"><p class="sub">Elija el lote de donde salen las cabezas sin chapeta.</p>
      ${bloques.map((d) => `<button class="fila ${T.detId === d.id ? 'on' : ''}" data-tdet="${esc(d.id)}"><span>${esc(d.lote)} · ${esc(d.cat)}<br><span class="sub">${d.saldo.sinChapeta} sin chapeta</span></span><b class="n">${d.saldo.sinChapeta}</b></button>`).join('') || '<p class="sub">No hay cabezas sin chapeta.</p>'}
      ${detSel ? `<label for="torig">Finca origen</label><select id="torig">${fincasOrigen.map(([f, n]) => `<option value="${esc(f)}" ${T.origenId === f ? 'selected' : ''}>${esc(M.fincaNombre(f))} (${n})</option>`).join('')}</select>
        <label for="tdest">Finca destino</label><select id="tdest">${fincas.filter((f) => f.id !== T.origenId).map((f) => `<option value="${esc(f.id)}" ${T.destinoId === f.id ? 'selected' : ''}>${esc(f.nombre)}</option>`).join('')}</select>
        <label for="tcab">Cabezas</label><input id="tcab" inputmode="numeric" autocomplete="off" value="${esc(T.n)}">
        <div class="dos"><div><label for="tf">Fecha</label><input id="tf" type="date" value="${esc(T.fecha)}"></div><div>${campo('td', 'Guía (opcional)', T.doc)}</div></div>
        <div class="err" role="alert"></div><button class="pri" id="tgb">Registrar traslado en bloque</button>` : ''}</div>`}`)
  : '<div class="aviso">Su rol es de solo consulta.</div>'}
  <div class="seccion-cab"><h2>Historial</h2><span class="sub">${historial.length} registro${historial.length === 1 ? '' : 's'}</span></div>
  ${historial.map((t) => {
    const a = t.animal_id ? M.porId.get(t.animal_id) : null;
    const d = M.detalles.find((x) => x.id === t.detalle_categoria_id);
    return `<div class="card"><div class="fila" style="border:0;padding:0;margin:0;box-shadow:none">
      <span class="arete">${esc(a ? a.numero : `${t.cantidad_cabezas} cab`)}</span>
      <span><b>${esc(M.fincaNombre(t.finca_origen_id))} → ${esc(M.fincaNombre(t.finca_destino_id))}</b><br><span class="sub">${esc(String(t.fecha_hora).slice(0, 10))} · ${esc(d?.lote ?? '?')} (${esc(d?.cat ?? '')})${t.documento_transporte ? ' · guía ' + esc(t.documento_transporte) : ''}</span></span></div>
      <div class="dos" style="margin-top:6px">${a ? `<button class="sec" data-a="${esc(a.id)}">Ver animal</button>` : '<span></span>'}${escribe() ? `<button class="sec" data-ant="${esc(t.id)}" style="color:var(--bad)">Anular</button>` : ''}</div></div>`;
  }).join('') || '<p class="sub">Todavía no hay traslados.</p>'}`;

  const leer = () => {
    const f = document.getElementById('tf') as HTMLInputElement | null; if (f) T.fecha = f.value;
    const d = document.getElementById('td') as HTMLInputElement | null; if (d) T.doc = d.value;
    const dst = document.getElementById('tdest') as HTMLSelectElement | null; if (dst) T.destinoId = dst.value;
    const cab = document.getElementById('tcab') as HTMLInputElement | null; if (cab) T.n = cab.value;
  };
  document.querySelectorAll<HTMLElement>('[data-tmod]').forEach((b) => (b.onclick = () => { leer(); T.modo = b.dataset.tmod as 'chapeta' | 'bloque'; void traslados(); }));
  const q = document.getElementById('tq') as HTMLInputElement | null;
  if (q) q.oninput = () => { T.q = q.value; leer(); void traslados().then(() => { const el = $<HTMLInputElement>('#tq'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }); };
  document.querySelectorAll<HTMLElement>('[data-ta]').forEach((b) => (b.onclick = () => { leer(); T.animalId = b.dataset.ta!; T.q = ''; T.destinoId = ''; void traslados(); }));
  const clr = document.getElementById('t-clr'); if (clr) clr.onclick = () => { T.animalId = ''; void traslados(); };

  const gc = document.getElementById('tgc');
  if (gc) gc.onclick = protegido(async () => {
    leer();
    const a = T.animalId ? M.porId.get(T.animalId) : undefined;
    exigir(a && a.estado === 'Disponible', 'Elija un animal disponible');
    exigir(T.destinoId && T.destinoId !== a!.fincaId, 'Elija la finca destino'); exigir(T.fecha, 'Elija la fecha');
    const seq = await registrar([{ tabla: 'traslados', fila: { id: uuid(), organizacion_id: S.orgId, detalle_categoria_id: a!.detId, animal_id: a!.id,
      finca_origen_id: a!.fincaId, finca_destino_id: T.destinoId, cantidad_cabezas: 1, fecha_hora: fechaHoraDe(T.fecha), ...limpio({ documento_transporte: T.doc.trim() }), deleted_at: null } as Fila }]);
    const destNom = M.fincaNombre(T.destinoId); T.animalId = ''; T.doc = '';
    C.toast(`Traslado guardado → ${destNom}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await traslados(); C.subir();
  });

  document.querySelectorAll<HTMLElement>('[data-tdet]').forEach((b) => (b.onclick = () => { leer(); T.detId = b.dataset.tdet!; T.origenId = ''; T.destinoId = ''; T.n = ''; void traslados(); }));
  const orig = document.getElementById('torig') as HTMLSelectElement | null;
  if (orig) orig.onchange = () => { T.origenId = orig.value; T.destinoId = ''; void traslados(); };

  const gb = document.getElementById('tgb');
  if (gb) gb.onclick = protegido(async () => {
    leer(); exigir(detSel, 'Elija un lote');
    const n = num(T.n), hay = M.bloque.get(detSel!.id)?.get(T.origenId) ?? 0;
    exigir(Number.isInteger(n) && n > 0, 'Escriba cuántas cabezas');
    exigir(T.origenId && n <= hay, `Solo hay ${hay} cabezas sin chapeta en ${M.fincaNombre(T.origenId)}`);
    exigir(T.destinoId && T.destinoId !== T.origenId, 'Elija una finca destino distinta al origen'); exigir(T.fecha, 'Elija la fecha');
    const seq = await registrar([{ tabla: 'traslados', fila: { id: uuid(), organizacion_id: S.orgId, detalle_categoria_id: detSel!.id, animal_id: null,
      finca_origen_id: T.origenId, finca_destino_id: T.destinoId, cantidad_cabezas: n, fecha_hora: fechaHoraDe(T.fecha), ...limpio({ documento_transporte: T.doc.trim() }), deleted_at: null } as Fila }]);
    const destNom = M.fincaNombre(T.destinoId); T.detId = ''; T.n = ''; T.doc = '';
    C.toast(`Traslado guardado (${n} cab → ${destNom})`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await traslados(); C.subir();
  });

  document.querySelectorAll<HTMLElement>('[data-ant]').forEach((b) => (b.onclick = protegido(async () => {
    const tr = M.datos.traslados.find((x) => x.id === b.dataset.ant); if (!tr) return;
    if (!tr.animal_id) {
      const enDest = M.bloque.get(tr.detalle_categoria_id)?.get(tr.finca_destino_id) ?? 0;
      exigir(enDest >= tr.cantidad_cabezas, `No se puede anular: en ${M.fincaNombre(tr.finca_destino_id)} solo quedan ${enDest} cabezas sin chapeta de ese lote.`);
    }
    if (!confirm('¿Anular este traslado?')) return;
    const seq = await registrar([{ tabla: 'traslados', fila: { id: tr.id, organizacion_id: S.orgId, deleted_at: new Date().toISOString() } as Fila }]);
    C.toast('Traslado anulado', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await traslados(); C.subir();
  })));
}
