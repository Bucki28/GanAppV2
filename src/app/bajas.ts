// Bajas de ganado (Muerte, Hurto, Extravío, Consumo, Otro): por chapeta y en bloque, más historial y anulación.
import * as D from '../dominio.ts';
import { registrar, uuid, deshacerOp, type Fila } from './db.ts';
import { C, escribe } from './contexto.ts';
import { $, esc, plata, hoy, num, aPesos, exigir, protegido, chips, campo, par, limpio } from './util.ts';
import { disponibles, fincasActivas, aCent, type AnimalV } from './modelo.ts';
import { imagenColor } from './colores_ui.ts';

const LUPA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';

export const MOTIVOS: readonly [string, string][] = [
  ['Muerte', 'Muerte'],
  ['Hurto', 'Hurto'],
  ['Extravio', 'Extravío'],
  ['Consumo', 'Consumo'],
  ['Otro', 'Otro'],
];
export const rotuloMotivo = (m: string) => MOTIVOS.find(([k]) => k === m)?.[1] ?? m;

let B = { modo: 'chapeta' as 'chapeta' | 'bloque', q: '', animalId: '', detId: '', fincaId: '', n: '', motivo: 'Muerte', fecha: hoy(), nota: '' };

/** Sección "Dar de baja" embebida en la ficha del animal. */
export function htmlBajaAnimal(a: AnimalV): string {
  if (!escribe() || a.estado !== 'Disponible') return '';
  return `<h2>Dar de baja</h2><div class="card" id="baja-box">
    <label>Motivo</label>${chips('data-bm', MOTIVOS.map(([k]) => k), '', rotuloMotivo)}
    <div id="baja-form" hidden>
      <div class="dos"><div><label for="bfec">Fecha</label><input id="bfec" type="date" value="${hoy()}"></div>
      <div>${campo('bnot', 'Nota (opcional)')}</div></div>
      <div class="aviso" id="baja-aviso"></div>
      <div class="err" role="alert"></div>
      <button class="pri" id="baja-ok">Confirmar baja</button>
    </div></div>`;
}

/** Activa los eventos de baja en la ficha del animal. */
export function activarBajaAnimal(a: AnimalV) {
  const box = document.getElementById('baja-box'); if (!box) return;
  let motivo = '';
  box.querySelectorAll<HTMLElement>('[data-bm]').forEach((b) => (b.onclick = () => {
    motivo = b.dataset.bm!;
    box.querySelectorAll('[data-bm]').forEach((x) => x.classList.toggle('on', x === b));
    $('#baja-form').hidden = false;
    $('#baja-aviso').innerHTML = `¿Dar de baja la chapeta <b>${esc(a.numero)}</b> por <b>${esc(rotuloMotivo(motivo).toLowerCase())}</b>? Se descuenta ${plata(a.costo)} del inventario.`;
  }));
  const ok = document.getElementById('baja-ok'); if (!ok) return;
  ok.onclick = protegido(async () => {
    exigir(motivo, 'Elija el motivo de la baja');
    const fecha = $<HTMLInputElement>('#bfec').value, nota = $<HTMLInputElement>('#bnot').value.trim();
    exigir(fecha, 'Elija la fecha');
    const S = C.S!;
    const seq = await registrar([{ tabla: 'bajas', fila: { id: uuid(), organizacion_id: S.orgId, detalle_categoria_id: a.detId, finca_id: a.fincaId,
      animal_id: a.id, fecha, motivo, cantidad_cabezas: 1, costo_base_descontado: aPesos(a.costo), ...limpio({ nota }), deleted_at: null } as Fila }]);
    C.toast(`Baja registrada: ${a.numero} (${rotuloMotivo(motivo)})`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await C.pintar(); C.subir();
  });
}

export async function bajas() {
  const M = C.M!, S = C.S!;
  const disp = disponibles(M), sel = B.animalId ? M.porId.get(B.animalId) : undefined;
  const res = B.q ? D.buscarAnimales(disp.map((a) => ({ ...a, estado: 'Disponible' })), { numero: B.q }).slice(0, 12) as unknown as AnimalV[] : [];
  const bloques = M.detalles.filter((d) => d.saldo.sinChapeta > 0);
  const detSel = B.detId ? bloques.find((d) => d.id === B.detId) : undefined;
  const fincasBloque = detSel ? [...(M.bloque.get(detSel.id) ?? [])].filter(([, n]) => n > 0) : [];
  if (detSel && (!B.fincaId || !fincasBloque.some(([f]) => f === B.fincaId))) B.fincaId = fincasBloque[0]?.[0] ?? '';

  const historial = M.datos.bajas.filter((b) => !b.deleted_at)
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || b.id.localeCompare(a.id));

  $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">Pérdidas</p><h1>Bajas</h1></div><span class="pastilla">${historial.length} registro${historial.length === 1 ? '' : 's'}</span></div><p class="sub">Muerte, hurto, extravío, consumo u otro. Descuenta cabezas y costo como pérdida.</p>
  ${escribe() ? `<div class="segmento dos-cols" role="tablist"><button type="button" role="tab" data-bmod="chapeta" aria-selected="${B.modo === 'chapeta'}" class="${B.modo === 'chapeta' ? 'on' : ''}">Por chapeta</button><button type="button" role="tab" data-bmod="bloque" aria-selected="${B.modo === 'bloque'}" class="${B.modo === 'bloque' ? 'on' : ''}">En bloque</button></div>
  ${B.modo === 'chapeta' ? `<div class="card">
    ${sel && sel.estado === 'Disponible' ? `<div class="fila fila-animal" style="--ca:${imagenColor(sel.color)}"><span class="arete">${esc(sel.numero)}</span><span><b>${esc(sel.color)} · ${esc(sel.cat)}</b><br><span class="sub">${esc(sel.lote)} · ${esc(M.fincaNombre(sel.fincaId))} · costo ${plata(sel.costo)}</span></span><button class="x" id="b-clr" aria-label="Cambiar">×</button></div>`
      : `<label for="bq">Buscar chapeta disponible</label><div class="campo-busqueda"><span class="campo-icono" aria-hidden="true">${LUPA}</span><input id="bq" type="search" autocomplete="off" autocapitalize="off" value="${esc(B.q)}" placeholder="Ej. 12-4"></div><div id="bres">${res.map((a) => `<button class="fila fila-animal" data-ba="${esc(a.id)}" style="--ca:${imagenColor(a.color)}"><span class="arete">${esc(a.numero)}</span><span>${esc(a.color)} · ${esc(a.cat)}<br><span class="sub">${esc(a.lote)} · ${esc(M.fincaNombre(a.fincaId))}</span></span><b class="n">Elegir</b></button>`).join('') || (B.q ? '<p class="sub">Sin coincidencias.</p>' : '')}</div>`}
    <label>Motivo</label>${chips('data-bmot', MOTIVOS.map(([k]) => k), B.motivo, rotuloMotivo)}
    <div class="dos"><div><label for="bf">Fecha</label><input id="bf" type="date" value="${esc(B.fecha)}"></div><div>${campo('bn', 'Nota (opcional)', B.nota)}</div></div>
    <div class="err" role="alert"></div><button class="pri" id="bgc">Registrar baja</button></div>`
  : `<div class="card"><p class="sub">Elija el lote del que salen las cabezas sin chapeta.</p>
    ${bloques.map((d) => `<button class="fila ${B.detId === d.id ? 'on' : ''}" data-bdet="${esc(d.id)}"><span>${esc(d.lote)} · ${esc(d.cat)}<br><span class="sub">${d.saldo.sinChapeta} sin chapeta · ${plata(d.saldo.valorSinChapeta)}</span></span><b class="n">${d.saldo.sinChapeta}</b></button>`).join('') || '<p class="sub">No hay cabezas sin chapeta.</p>'}
    ${detSel ? `${fincasBloque.length > 1 ? `<label for="bfi">Finca (${fincasBloque.map(([f, n]) => `${M.fincaNombre(f)}: ${n}`).join(', ')})</label><select id="bfi">${fincasBloque.map(([f, n]) => `<option value="${esc(f)}" ${B.fincaId === f ? 'selected' : ''}>${esc(M.fincaNombre(f))} (${n})</option>`).join('')}</select>` : `<p class="sub">Finca: <b>${esc(M.fincaNombre(B.fincaId))}</b> (${fincasBloque[0]?.[1] ?? 0} sin chapeta)</p>`}
      <label for="bcab">Cabezas</label><input id="bcab" inputmode="numeric" autocomplete="off" value="${esc(B.n)}">
      <label>Motivo</label>${chips('data-bmot', MOTIVOS.map(([k]) => k), B.motivo, rotuloMotivo)}
      <div class="dos"><div><label for="bf">Fecha</label><input id="bf" type="date" value="${esc(B.fecha)}"></div><div>${campo('bn', 'Nota (opcional)', B.nota)}</div></div>
      <div id="bprev"></div><div class="err" role="alert"></div><button class="pri" id="bgb">Registrar baja en bloque</button>` : ''}</div>`}` : '<div class="aviso">Su rol es de solo consulta.</div>'}
  <div class="seccion-cab"><h2>Historial</h2><span class="sub">${historial.length} registro${historial.length === 1 ? '' : 's'}</span></div>
  ${historial.map((b) => {
    const a = b.animal_id ? M.porId.get(b.animal_id) : null;
    const d = M.detalles.find((x) => x.id === b.detalle_categoria_id);
    return `<div class="card"><div class="fila" style="border:0;padding:0;margin:0;box-shadow:none">
      <span class="arete">${esc(a ? a.numero : `${b.cantidad_cabezas} cab`)}</span>
      <span><b>${esc(rotuloMotivo(b.motivo))}</b> · ${esc(b.fecha)}<br><span class="sub">${esc(d?.lote ?? '?')} · ${esc(d?.cat ?? '')} · ${esc(M.fincaNombre(b.finca_id))}</span></span>
      <b class="n">${plata(aCent(b.costo_base_descontado))}</b></div>
      ${b.nota ? `<p class="sub">${esc(b.nota)}</p>` : ''}
      <div class="dos" style="margin-top:6px">${a ? `<button class="sec" data-a="${esc(a.id)}">Ver animal</button>` : '<span></span>'}${escribe() ? `<button class="sec" data-anb="${esc(b.id)}" style="color:var(--bad)">Anular baja</button>` : ''}</div></div>`;
  }).join('') || '<p class="sub">Todavía no hay bajas registradas.</p>'}`;

  const leerComun = () => {
    const f = document.getElementById('bf') as HTMLInputElement | null; if (f) B.fecha = f.value;
    const n = document.getElementById('bn') as HTMLInputElement | null; if (n) B.nota = n.value;
  };
  document.querySelectorAll<HTMLElement>('[data-bmod]').forEach((b) => (b.onclick = () => { leerComun(); B.modo = b.dataset.bmod as 'chapeta' | 'bloque'; void bajas(); }));
  document.querySelectorAll<HTMLElement>('[data-bmot]').forEach((b) => (b.onclick = () => { B.motivo = b.dataset.bmot!; document.querySelectorAll('[data-bmot]').forEach((x) => x.classList.toggle('on', x === b)); }));

  const q = document.getElementById('bq') as HTMLInputElement | null;
  if (q) q.oninput = () => { B.q = q.value; leerComun(); void bajas().then(() => { const el = $<HTMLInputElement>('#bq'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }); };
  document.querySelectorAll<HTMLElement>('[data-ba]').forEach((b) => (b.onclick = () => { leerComun(); B.animalId = b.dataset.ba!; B.q = ''; void bajas(); }));
  const clr = document.getElementById('b-clr'); if (clr) clr.onclick = () => { B.animalId = ''; void bajas(); };

  const gc = document.getElementById('bgc');
  if (gc) gc.onclick = protegido(async () => {
    leerComun();
    const a = B.animalId ? M.porId.get(B.animalId) : undefined;
    exigir(a && a.estado === 'Disponible', 'Elija un animal disponible');
    exigir(B.fecha, 'Elija la fecha');
    if (!confirm(`¿Registrar baja de la chapeta ${a!.numero} por ${rotuloMotivo(B.motivo).toLowerCase()}? Se descuenta ${plata(a!.costo)}.`)) return;
    const seq = await registrar([{ tabla: 'bajas', fila: { id: uuid(), organizacion_id: S.orgId, detalle_categoria_id: a!.detId, finca_id: a!.fincaId,
      animal_id: a!.id, fecha: B.fecha, motivo: B.motivo, cantidad_cabezas: 1, costo_base_descontado: aPesos(a!.costo), ...limpio({ nota: B.nota.trim() }), deleted_at: null } as Fila }]);
    const numA = a!.numero; B.animalId = ''; B.nota = '';
    C.toast(`Baja guardada: ${numA}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await bajas(); C.subir();
  });

  document.querySelectorAll<HTMLElement>('[data-bdet]').forEach((b) => (b.onclick = () => { leerComun(); B.detId = b.dataset.bdet!; B.fincaId = ''; B.n = ''; void bajas(); }));
  const fi = document.getElementById('bfi') as HTMLSelectElement | null; if (fi) fi.onchange = () => { B.fincaId = fi.value; prevBloque(); };
  const cabIn = document.getElementById('bcab') as HTMLInputElement | null;
  const prevBloque = () => {
    const el = document.getElementById('bprev'); if (!el || !detSel) return;
    const n = Number(cabIn?.value ?? B.n), hay = M.bloque.get(detSel.id)?.get(B.fincaId) ?? 0;
    if (!Number.isInteger(n) || n <= 0) { el.innerHTML = ''; return; }
    if (n > hay) { el.innerHTML = `<div class="aviso">Solo hay ${hay} cabezas sin chapeta en ${esc(M.fincaNombre(B.fincaId))}.</div>`; return; }
    const costo = D.costoBloque(detSel.saldo, n);
    el.innerHTML = `<div class="card">${par('Cabezas', String(n))}${par('Costo descontado', plata(costo))}</div>`;
  };
  if (cabIn) { cabIn.oninput = () => { B.n = cabIn.value; prevBloque(); }; prevBloque(); }

  const gb = document.getElementById('bgb');
  if (gb) gb.onclick = protegido(async () => {
    leerComun(); exigir(detSel, 'Elija un lote');
    const n = num(B.n), hay = M.bloque.get(detSel!.id)?.get(B.fincaId) ?? 0;
    exigir(Number.isInteger(n) && n > 0, 'Escriba cuántas cabezas');
    exigir(B.fincaId && n <= hay, `Solo hay ${hay} cabezas sin chapeta en esa finca`);
    exigir(B.fecha, 'Elija la fecha');
    const costo = D.costoBloque(detSel!.saldo, n);
    if (!confirm(`¿Registrar baja de ${n} cabeza(s) sin chapeta de ${detSel!.lote} (${plata(costo)})?`)) return;
    const seq = await registrar([{ tabla: 'bajas', fila: { id: uuid(), organizacion_id: S.orgId, detalle_categoria_id: detSel!.id, finca_id: B.fincaId,
      animal_id: null, fecha: B.fecha, motivo: B.motivo, cantidad_cabezas: n, costo_base_descontado: aPesos(costo), ...limpio({ nota: B.nota.trim() }), deleted_at: null } as Fila }]);
    B.detId = ''; B.n = ''; B.nota = '';
    C.toast(`Baja en bloque guardada (${n} cab)`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await bajas(); C.subir();
  });

  document.querySelectorAll<HTMLElement>('[data-anb]').forEach((b) => (b.onclick = protegido(async () => {
    if (!confirm('¿Anular esta baja? Las cabezas volverán al inventario.')) return;
    const seq = await registrar([{ tabla: 'bajas', fila: { id: b.dataset.anb!, organizacion_id: S.orgId, deleted_at: new Date().toISOString() } as Fila }]);
    C.toast('Baja anulada', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await bajas(); C.subir();
  })));
  void fincasActivas;
}
