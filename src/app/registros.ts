// Gastos (apartado propio) y registros simples (Sanidad, Parto con entrada opcional al inventario en $0, Leche, Potrero, Nota).
import * as D from '../dominio.ts';
import { registrar, uuid, deshacerOp, type Fila } from './db.ts';
import { C, finanzas, escribe } from './contexto.ts';
import { $, esc, plata, kgs, hoy, num, dineroEnVivo, centavosDe, aPesos, exigir, protegido, chips, campo, plataCampo, limpio, nf1 } from './util.ts';
import { aCent, disponibles, fincasActivas, catsActivas, coloresSugeridos, type AnimalV } from './modelo.ts';
import { imagenColor } from './colores_ui.ts';

const LUPA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';

const TIPOS_GASTO = ['Sanidad', 'Sal', 'Pasto', 'Jornales', 'Flete', 'Comisión', 'Otro'];
const TIPOS_REG = ['Sanidad', 'Parto', 'Leche', 'Potrero', 'Nota'] as const;

let G = { modo: 'gasto' as 'gasto' | 'abono', fecha: hoy(), tipo: 'Sanidad', otro: '', valor: '', nota: '', fincaId: '', loteId: '', ventaId: '', filtro: '' };
let R = { tipo: 'Sanidad' as (typeof TIPOS_REG)[number], fecha: hoy(), desc: '', cant: '', fincaId: '', animalId: '', q: '',
  filtro: '', sumarInv: true, criaCat: 'HL', criaNum: '', criaPeso: '', criaColor: '' };

export async function gastos() {
  const M = C.M!, S = C.S!;
  const fincas = fincasActivas(M), lotes = [...new Map(M.detalles.map((d) => [d.loteId, d.lote])).entries()];
  const ventas = M.datos.ventas.filter((v) => !v.deleted_at).sort((a, b) => String(b.fecha_venta).localeCompare(String(a.fecha_venta)));
  const todosG = M.datos.gastos.filter((g) => !g.deleted_at);
  const todosA = M.datos.abonos.filter((a) => !a.deleted_at);
  const totalG = todosG.reduce((n, g) => n + aCent(g.valor), 0);
  const totalA = todosA.reduce((n, a) => n + aCent(a.valor), 0);
  const saldoPend = totalG - totalA;

  const listaG = G.filtro ? todosG.filter((g) => g.tipo === G.filtro) : todosG;
  const res = D.resumirGastos(listaG.map((g) => ({ tipo: String(g.tipo), valor: aCent(g.valor) })));
  const tiposPresentes = [...new Set(todosG.map((g) => String(g.tipo)))];
  const movs: (Fila & { _t: 'Gasto' | 'Abono' })[] = [
    ...listaG.map((g) => ({ ...g, _t: 'Gasto' as const } as Fila & { _t: 'Gasto' })),
    ...(G.filtro ? [] : todosA.map((a) => ({ ...a, _t: 'Abono' as const, tipo: 'Abono' } as Fila & { _t: 'Abono' }))),
  ];
  movs.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || b.id.localeCompare(a.id));
  const ab = G.modo === 'abono';

  $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">Cuentas</p><h1>Gastos</h1></div><span class="pastilla">${movs.length} movimiento${movs.length === 1 ? '' : 's'}</span></div>
  <div class="hero"><div class="sub">${G.filtro ? `Gastos · ${esc(G.filtro)}` : 'Saldo pendiente'}</div><div class="num" style="font-size:2.1rem">${plata(G.filtro ? res.total : saldoPend)}</div>
    <div class="sub">Gastos ${plata(totalG)} · abonado ${plata(totalA)}</div>
    <div class="cats">${[...res.porTipo].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, v]) => `<span>${esc(t)} ${plata(v)}</span>`).join('')}</div></div>
  <p class="sub">Los gastos se consultan aparte: no se restan a los animales ni a la utilidad de ventas.</p>
  ${finanzas() ? `<div class="segmento dos-cols" role="tablist"><button type="button" role="tab" data-gmod="gasto" aria-selected="${!ab}" class="${ab ? '' : 'on'}">Nuevo gasto</button><button type="button" role="tab" data-gmod="abono" aria-selected="${ab}" class="${ab ? 'on' : ''}">Nuevo abono</button></div>
  <div class="card">
    ${ab ? '' : `<label>Tipo</label>${chips('data-gt', TIPOS_GASTO, G.tipo)}${G.tipo === 'Otro' ? campo('got', '¿Qué tipo de gasto?', G.otro, 'placeholder="Ej. Cercas"') : ''}`}
    <div class="dos"><div><label for="gf">Fecha</label><input id="gf" type="date" value="${esc(G.fecha)}"></div><div>${plataCampo('gv', ab ? 'Valor abonado' : 'Valor', G.valor)}</div></div>
    ${campo('gn', ab ? 'Nota del abono (opcional)' : 'Nota (opcional)', G.nota, ab ? '' : 'placeholder="Ej. 10 bultos de sal"')}
    ${ab ? '' : `<details style="margin-top:8px"><summary class="sub">Asociar a finca, compra o venta (opcional)</summary>
      ${fincas.length ? `<label for="gfi">Finca</label><select id="gfi"><option value="">Ninguna</option>${fincas.map((f) => `<option value="${esc(f.id)}" ${G.fincaId === f.id ? 'selected' : ''}>${esc(f.nombre)}</option>`).join('')}</select>` : ''}
      ${lotes.length ? `<label for="glo">Lote de compra</label><select id="glo"><option value="">Ninguno</option>${lotes.map(([id, n]) => `<option value="${esc(id)}" ${G.loteId === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
      ${ventas.length ? `<label for="gve">Venta</label><select id="gve"><option value="">Ninguna</option>${ventas.map((v) => `<option value="${esc(v.id)}" ${G.ventaId === v.id ? 'selected' : ''}>${esc(v.nombre_venta)} (${esc(v.fecha_venta)})</option>`).join('')}</select>` : ''}
    </details>`}
    <div class="err" role="alert"></div><button class="pri" id="gg">${ab ? 'Guardar abono' : 'Guardar gasto'}</button></div>` : ''}
  ${tiposPresentes.length > 1 ? `<h2>Filtrar gastos</h2>${chips('data-gf', ['', ...tiposPresentes], G.filtro, (x) => x || 'Todos')}` : ''}
  <div class="seccion-cab"><h2>Movimientos</h2><span class="sub">${movs.length} registro${movs.length === 1 ? '' : 's'}</span></div>
  ${movs.map((g) => {
    const esAb = g._t === 'Abono';
    const dets = [g.fecha, g.finca_id ? M.fincaNombre(g.finca_id) : '',
      g.compra_lote_id ? M.detalles.find((d) => d.loteId === g.compra_lote_id)?.lote ?? '' : '',
      g.venta_id ? ventas.find((v) => v.id === g.venta_id)?.nombre_venta ?? '' : ''].filter(Boolean);
    return `<div class="card"><div class="fila" style="border:0;padding:0;margin:0;box-shadow:none">
      <span><b>${esc(g.tipo)}</b>${g.nota ? ': ' + esc(g.nota) : ''}<br><span class="sub">${esc(dets.join(' · '))}</span></span>
      <b class="n">${esAb ? '−' : ''}${plata(aCent(g.valor))}</b></div>
      ${finanzas() ? `<button class="sec" data-ang="${esc(g.id)}" data-antab="${esAb ? 'abonos_gasto' : 'gastos'}" style="color:var(--bad)">Anular</button>` : ''}</div>`;
  }).join('') || '<p class="sub">Todavía no hay movimientos.</p>'}`;

  const leer = () => {
    const gf = document.getElementById('gf') as HTMLInputElement | null; if (gf) G.fecha = gf.value;
    const gv = document.getElementById('gv') as HTMLInputElement | null; if (gv) G.valor = gv.value;
    const gn = document.getElementById('gn') as HTMLInputElement | null; if (gn) G.nota = gn.value;
    const got = document.getElementById('got') as HTMLInputElement | null; if (got) G.otro = got.value;
    const gfi = document.getElementById('gfi') as HTMLSelectElement | null; if (gfi) G.fincaId = gfi.value;
    const glo = document.getElementById('glo') as HTMLSelectElement | null; if (glo) G.loteId = glo.value;
    const gve = document.getElementById('gve') as HTMLSelectElement | null; if (gve) G.ventaId = gve.value;
  };
  const gvEl = document.getElementById('gv') as HTMLInputElement | null; if (gvEl) gvEl.oninput = () => { dineroEnVivo(gvEl); G.valor = gvEl.value; };
  document.querySelectorAll<HTMLElement>('[data-gmod]').forEach((b) => (b.onclick = () => { leer(); G.modo = b.dataset.gmod as 'gasto' | 'abono'; void gastos(); }));
  document.querySelectorAll<HTMLElement>('[data-gt]').forEach((b) => (b.onclick = () => { leer(); G.tipo = b.dataset.gt!; void gastos(); }));
  document.querySelectorAll<HTMLElement>('[data-gf]').forEach((b) => (b.onclick = () => { leer(); G.filtro = b.dataset.gf!; void gastos(); }));

  const gg = document.getElementById('gg');
  if (gg) gg.onclick = protegido(async () => {
    leer();
    const valor = centavosDe(G.valor);
    exigir(G.fecha, 'Elija la fecha');
    if (ab) {
      exigir(!Number.isNaN(valor) && valor > 0, 'Escriba el valor abonado');
      exigir(valor <= saldoPend, 'El abono es mayor que el saldo pendiente');
      const seq = await registrar([{ tabla: 'abonos_gasto', fila: { id: uuid(), organizacion_id: S.orgId, fecha: G.fecha, valor: aPesos(valor), ...limpio({ nota: G.nota.trim() }), deleted_at: null } as Fila }]);
      G.valor = ''; G.nota = '';
      C.toast(`Abono guardado: ${plata(valor)}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    } else {
      const tipo = G.tipo === 'Otro' ? (G.otro.trim() || 'Otro') : G.tipo;
      exigir(!Number.isNaN(valor) && valor >= 0, 'Escriba el valor del gasto');
      const seq = await registrar([{ tabla: 'gastos', fila: { id: uuid(), organizacion_id: S.orgId, fecha: G.fecha, tipo, valor: aPesos(valor),
        ...limpio({ nota: G.nota.trim(), finca_id: G.fincaId, compra_lote_id: G.loteId, venta_id: G.ventaId }), deleted_at: null } as Fila }]);
      G.valor = ''; G.nota = ''; G.otro = ''; G.fincaId = ''; G.loteId = ''; G.ventaId = '';
      C.toast(`Gasto guardado: ${tipo} · ${plata(valor)}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    }
    await C.cargar(); await gastos(); C.subir();
  });

  document.querySelectorAll<HTMLElement>('[data-ang]').forEach((b) => (b.onclick = protegido(async () => {
    if (!confirm('¿Anular este movimiento?')) return;
    const tabla = b.dataset.antab === 'abonos_gasto' ? 'abonos_gasto' : 'gastos';
    const seq = await registrar([{ tabla, fila: { id: b.dataset.ang!, organizacion_id: S.orgId, deleted_at: new Date().toISOString() } as Fila }]);
    C.toast('Movimiento anulado', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await gastos(); C.subir();
  })));
}

export async function registros(tipoInicial?: string) {
  const M = C.M!, S = C.S!, fincas = fincasActivas(M), cats = catsActivas(M).map((c) => String(c.codigo));
  if (tipoInicial && (TIPOS_REG as readonly string[]).includes(tipoInicial)) R.tipo = tipoInicial as (typeof TIPOS_REG)[number];
  const disp = disponibles(M), selAn = R.animalId ? M.porId.get(R.animalId) : undefined;
  const resAn = R.q ? D.buscarAnimales(disp.map((a) => ({ ...a, estado: 'Disponible' })), { numero: R.q }).slice(0, 8) as unknown as AnimalV[] : [];
  if (!R.fincaId && fincas[0]) R.fincaId = fincas[0].id;
  if (!cats.includes(R.criaCat) && cats[0]) R.criaCat = cats[0];

  const todos = M.datos.registros.filter((r) => !r.deleted_at).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || b.id.localeCompare(a.id));
  const lista = R.filtro ? todos.filter((r) => r.tipo === R.filtro) : todos;

  $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">Libreta</p><h1>Registros</h1></div><span class="pastilla">${lista.length} anotaci${lista.length === 1 ? 'ón' : 'ones'}</span></div><p class="sub">Libreta de sanidad, partos, leche, potreros y notas.</p>
  ${escribe() ? `<div class="card">
    <label>Tipo</label>${chips('data-rt', [...TIPOS_REG], R.tipo)}
    <div class="dos"><div><label for="rf">Fecha</label><input id="rf" type="date" value="${esc(R.fecha)}"></div>
      <div><label for="rcan">Cantidad (opcional)</label><input id="rcan" inputmode="decimal" autocomplete="off" value="${esc(R.cant)}" placeholder="${R.tipo === 'Leche' ? 'Litros' : R.tipo === 'Parto' ? 'Crías' : 'Ej. dosis'}"></div></div>
    ${campo('rd', R.tipo === 'Parto' ? 'Observación / madre (opcional)' : 'Qué pasó', R.desc)}
    ${R.tipo === 'Parto' ? `<label class="check" style="margin-top:10px;display:flex;gap:10px;align-items:center"><input type="checkbox" id="rsuminv" ${R.sumarInv ? 'checked' : ''} style="width:22px;min-height:22px;flex:none">Sumar cría al inventario con valor $0</label>
      ${R.sumarInv ? `<label>Categoría de la cría</label>${chips('data-rcat', cats, R.criaCat, (c) => c === 'HL' ? 'HL (Hembra)' : c === 'ML' ? 'ML (Macho)' : c)}
        ${fincas.length > 1 ? `<label for="rcfi">Finca</label><select id="rcfi">${fincas.map((f) => `<option value="${esc(f.id)}" ${R.fincaId === f.id ? 'selected' : ''}>${esc(f.nombre)}</option>`).join('')}</select>` : ''}
        <div class="dos"><div>${campo('rcn', 'Chapeta cría (opcional)', R.criaNum)}</div><div><label for="rcp">Peso kg ${R.criaNum.trim() ? '(obligatorio)' : '(opcional)'}</label><input id="rcp" inputmode="decimal" autocomplete="off" value="${esc(R.criaPeso)}"></div></div>
        <label>Color (si lleva chapeta)</label>${chips('data-rcol', coloresSugeridos(M), R.criaColor)}` : ''}` : ''}
    ${!(R.tipo === 'Parto' && R.sumarInv) ? `${fincas.length > 1 ? `<label for="rfi">Finca (opcional)</label><select id="rfi"><option value="">Ninguna</option>${fincas.map((f) => `<option value="${esc(f.id)}" ${R.fincaId === f.id ? 'selected' : ''}>${esc(f.nombre)}</option>`).join('')}</select>` : ''}` : ''}
    <label>${R.tipo === 'Parto' ? 'Madre con chapeta (opcional)' : 'Animal relacionado (opcional)'}</label>
    ${selAn ? `<div class="fila fila-animal" style="--ca:${imagenColor(selAn.color)}"><span class="arete">${esc(selAn.numero)}</span><span>${esc(selAn.color)} · ${esc(selAn.cat)}</span><button class="x" id="r-clr" aria-label="Quitar">×</button></div>`
      : `<div class="campo-busqueda"><span class="campo-icono" aria-hidden="true">${LUPA}</span><input id="rq" type="search" autocomplete="off" autocapitalize="off" value="${esc(R.q)}" placeholder="Buscar chapeta…"></div><div id="rres">${resAn.map((a) => `<button type="button" class="fila fila-animal" data-ra="${esc(a.id)}" style="--ca:${imagenColor(a.color)}"><span class="arete">${esc(a.numero)}</span><span>${esc(a.color)} · ${esc(a.cat)}</span><b class="n">Elegir</b></button>`).join('')}</div>`}
    <div class="err" role="alert"></div><button class="pri" id="rg">Guardar registro</button></div>` : ''}
  <div class="seccion-cab"><h2>Anotaciones</h2><span class="sub">${lista.length} registro${lista.length === 1 ? '' : 's'}</span></div>${chips('data-rf', ['', ...TIPOS_REG], R.filtro, (x) => x || 'Todos')}
  <div style="margin-top:8px">${lista.map((r) => {
    const a = r.animal_id ? M.porId.get(r.animal_id) : null;
    return `<div class="card"><div class="fila" style="border:0;padding:0;margin:0;box-shadow:none">
      <span><b>${esc(r.tipo)}</b>${r.cantidad != null ? ` · ${nf1.format(Number(r.cantidad))}` : ''}${r.descripcion ? `<br>${esc(r.descripcion)}` : ''}<br><span class="sub">${esc(r.fecha)}${r.finca_id ? ' · ' + esc(M.fincaNombre(r.finca_id)) : ''}${a ? ' · chapeta ' + esc(a.numero) : ''}</span></span></div>
      <div class="dos" style="margin-top:6px">${a ? `<button class="sec" data-a="${esc(a.id)}">Ver animal</button>` : '<span></span>'}${escribe() ? `<button class="sec" data-anr="${esc(r.id)}" style="color:var(--bad)">Anular</button>` : ''}</div></div>`;
  }).join('') || '<p class="sub">No hay registros todavía.</p>'}</div>`;

  const leer = () => {
    const rf = document.getElementById('rf') as HTMLInputElement | null; if (rf) R.fecha = rf.value;
    const rd = document.getElementById('rd') as HTMLInputElement | null; if (rd) R.desc = rd.value;
    const rcan = document.getElementById('rcan') as HTMLInputElement | null; if (rcan) R.cant = rcan.value;
    const rfi = document.getElementById('rfi') as HTMLSelectElement | null; if (rfi) R.fincaId = rfi.value;
    const rcfi = document.getElementById('rcfi') as HTMLSelectElement | null; if (rcfi) R.fincaId = rcfi.value;
    const rcn = document.getElementById('rcn') as HTMLInputElement | null; if (rcn) R.criaNum = rcn.value;
    const rcp = document.getElementById('rcp') as HTMLInputElement | null; if (rcp) R.criaPeso = rcp.value;
  };
  document.querySelectorAll<HTMLElement>('[data-rt]').forEach((b) => (b.onclick = () => { leer(); R.tipo = b.dataset.rt as (typeof TIPOS_REG)[number]; void registros(); }));
  document.querySelectorAll<HTMLElement>('[data-rf]').forEach((b) => (b.onclick = () => { leer(); R.filtro = b.dataset.rf!; void registros(); }));
  document.querySelectorAll<HTMLElement>('[data-rcat]').forEach((b) => (b.onclick = () => { R.criaCat = b.dataset.rcat!; document.querySelectorAll('[data-rcat]').forEach((x) => x.classList.toggle('on', x === b)); }));
  document.querySelectorAll<HTMLElement>('[data-rcol]').forEach((b) => (b.onclick = () => { R.criaColor = R.criaColor === b.dataset.rcol! ? '' : b.dataset.rcol!; document.querySelectorAll('[data-rcol]').forEach((x) => x.classList.toggle('on', x === b && !!R.criaColor)); }));
  const sumChk = document.getElementById('rsuminv') as HTMLInputElement | null;
  if (sumChk) sumChk.onchange = () => { leer(); R.sumarInv = sumChk.checked; void registros(); };
  const rcnEl = document.getElementById('rcn') as HTMLInputElement | null;
  if (rcnEl) rcnEl.oninput = () => { R.criaNum = rcnEl.value; const lbl = document.querySelector('label[for="rcp"]'); if (lbl) lbl.textContent = `Peso kg ${R.criaNum.trim() ? '(obligatorio)' : '(opcional)'}`; };

  const rq = document.getElementById('rq') as HTMLInputElement | null;
  if (rq) rq.oninput = () => { R.q = rq.value; leer(); void registros().then(() => { const el = $<HTMLInputElement>('#rq'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }); };
  document.querySelectorAll<HTMLElement>('[data-ra]').forEach((b) => (b.onclick = () => { leer(); R.animalId = b.dataset.ra!; R.q = ''; void registros(); }));
  const clr = document.getElementById('r-clr'); if (clr) clr.onclick = () => { R.animalId = ''; void registros(); };

  const rg = document.getElementById('rg');
  if (rg) rg.onclick = protegido(async () => {
    leer(); exigir(R.fecha, 'Elija la fecha');
    const cant = R.cant.trim() ? num(R.cant) : undefined;
    exigir(cant === undefined || (Number.isFinite(cant) && cant >= 0), 'Cantidad inválida');
    const esPartoInv = R.tipo === 'Parto' && R.sumarInv;
    const desc = R.desc.trim();
    exigir(R.tipo === 'Parto' || desc, 'Escriba la descripción');

    const cambios: { tabla: any; fila: Fila }[] = [];
    let regAnimalId = R.animalId || undefined;
    let descFinal = desc;

    if (esPartoInv) {
      const fincaId = R.fincaId || fincas[0]?.id; exigir(fincaId, 'Elija la finca');
      const ch = R.criaNum.trim(), peso = R.criaPeso.trim() ? num(R.criaPeso) : 0;
      exigir(!R.criaPeso.trim() || peso > 0, 'Peso inválido');
      exigir(!ch || peso > 0, 'Para ponerle chapeta a la cría escriba también el peso en kg');
      if (ch && M.animales.some((a) => a.numero.toLowerCase() === ch.toLowerCase() && a.estado === 'Disponible')
        && !confirm(`Ya hay una chapeta ${ch} en inventario. ¿Agregar otra igual?`)) return;

      const anio = R.fecha.slice(0, 4), nombreLote = `Nacimientos ${anio}`;
      const loteExist = M.datos.compras.find((c) => !c.deleted_at && c.nombre_lote === nombreLote && c.finca_id === fincaId);
      const loteId = loteExist ? loteExist.id : uuid();
      if (!loteExist) {
        cambios.push({ tabla: 'compras_lote', fila: { id: loteId, organizacion_id: S.orgId, finca_id: fincaId, nombre_lote: nombreLote,
          fecha_compra: R.fecha, flete_total: 0, observaciones: 'Crías nacidas en la finca', deleted_at: null } as Fila });
      }
      // Cada nacimiento crea su propio detalle (cabezas_compradas = 1) para evitar colisiones offline entre dispositivos.
      const detId = uuid();
      cambios.push({ tabla: 'compra_detalle_categoria', fila: { id: detId, organizacion_id: S.orgId, compra_lote_id: loteId, categoria: R.criaCat,
        cabezas_compradas: 1, kg_totales_compra: peso, precio_kg_compra: 0, flete_asignado: 0, precio_kg_finca: 0, valor_total_compra: 0, deleted_at: null } as Fila });
      if (ch) {
        const anId = uuid();
        cambios.push({ tabla: 'animales', fila: { id: anId, organizacion_id: S.orgId, detalle_categoria_id: detId, finca_inicial_id: fincaId,
          numero: ch, color: R.criaColor || 'Sin especificar', categoria: R.criaCat, peso_ingreso: peso, peso_estimado: false, costo_ingreso: 0, deleted_at: null } as Fila });
        if (!regAnimalId) regAnimalId = anId;
      }
      if (!descFinal) descFinal = [R.criaCat, R.criaColor, ch ? 'chapeta ' + ch : 'sin chapeta', peso ? kgs(peso) : '', selAn ? 'madre ' + selAn.numero : ''].filter(Boolean).join(' · ');
    }

    cambios.push({ tabla: 'registros', fila: { id: uuid(), organizacion_id: S.orgId, fecha: R.fecha, tipo: R.tipo, descripcion: descFinal,
      ...limpio({ cantidad: cant ?? (esPartoInv ? 1 : undefined), finca_id: R.fincaId, animal_id: regAnimalId }), deleted_at: null } as Fila });

    const seq = await registrar(cambios);
    const tipoG = R.tipo; R.desc = ''; R.cant = ''; R.animalId = ''; R.criaNum = ''; R.criaPeso = ''; R.criaColor = '';
    C.toast(esPartoInv ? 'Parto registrado y sumado al inventario ($0)' : `Registro guardado: ${tipoG}`,
      async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await registros(); C.subir();
  });

  document.querySelectorAll<HTMLElement>('[data-anr]').forEach((b) => (b.onclick = protegido(async () => {
    if (!confirm('¿Anular este registro?')) return;
    const seq = await registrar([{ tabla: 'registros', fila: { id: b.dataset.anr!, organizacion_id: S.orgId, deleted_at: new Date().toISOString() } as Fila }]);
    C.toast('Registro anulado', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await registros(); C.subir();
  })));
}

export async function cambios() {
  const lista = C.M!.datos.auditoria.filter((x) => !x.deleted_at)
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || b.id.localeCompare(a.id));
  $('#vista').innerHTML = `<button class="enlace" data-ir="mas">← Volver a Más</button><div class="paso-cab"><div><p class="kicker">Auditoría</p><h1>Bitácora de cambios</h1></div><span class="pastilla">${lista.length} cambio${lista.length === 1 ? '' : 's'}</span></div><p class="sub">Correcciones de compras, diferencias aceptadas y unificación de colores.</p>
  ${lista.map((x) => `<div class="card"><b>${esc(x.que)}</b> <span class="sub">${esc(x.fecha)}</span><br>Antes: ${esc(x.antes)}<br>Después: ${esc(x.despues)}<br><span class="sub">Motivo: ${esc(x.motivo)}</span></div>`).join('') || '<p class="sub">Todavía no hay cambios registrados.</p>'}`;
}
