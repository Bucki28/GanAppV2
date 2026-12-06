// Comprar en 2 pasos (viaje y categorías; chapetas) y acciones sobre un lote (completar kg, agregar chapeta, anular).
import * as D from '../dominio.ts';
import { registrar, uuid, deshacerOp, type Fila } from './db.ts';
import { C, finanzas, escribe } from './contexto.ts';
import { $, esc, plata, kgs, hoy, num, nf, dineroEnVivo, formato, centavosDe, aPesos, exigir } from './util.ts';

interface Linea { cat: string; cab: string; kg: string; precio: string }
interface Chap { n: string; color: string; peso: string }
const RAPIDOS = ['Blanco', 'Rojo', 'Moro', 'Amarillo', 'Negro', 'Barcino', 'Pinto', 'Pardo'];
const nuevo = () => ({ paso: 1, nombre: '', procedencia: '', fecha: hoy(), finca: '', flete: '', doc: '', obs: '', lineas: [{ cat: '', cab: '', kg: '', precio: '' }] as Linea[], chap: [] as Chap[][], activa: 0, color: '' });
let K = nuevo();
const limpio = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined));
const colores = () => [...new Set([...RAPIDOS, ...(C.M?.animales ?? []).slice(0, 400).map((a) => a.color).filter((c) => c && c !== 'Sin especificar')])].slice(0, 12);
const fincasActivas = () => (C.M?.datos.fincas ?? []).filter((f) => !f.deleted_at);
const ORDEN = ['ML', 'HL', 'VC', 'TO'];
const cats = () => (C.M?.datos.categorias ?? []).filter((c) => !c.deleted_at).map((c) => c.codigo as string).sort((a, b) => (ORDEN.indexOf(a) + 1 || 99) - (ORDEN.indexOf(b) + 1 || 99) || a.localeCompare(b));
const chips = (attr: string, lista: string[], sel: string) => `<div class="chips">${lista.map((c) => `<button type="button" ${attr}="${esc(c)}" class="${sel.toLowerCase() === c.toLowerCase() ? 'on' : ''}">${esc(c)}</button>`).join('')}</div>`;
const campo = (id: string, rot: string, v = '', extra = '') => `<label for="${id}">${rot}</label><input id="${id}" autocomplete="off" value="${esc(v)}" ${extra}>`;
const plataCampo = (id: string, rot: string, v = '') => `<label for="${id}">${rot}</label><input id="${id}" data-money inputmode="numeric" autocomplete="off" placeholder="$0" value="${formato(v)}">`;
const protegido = (fn: () => void | Promise<void>) => async () => { try { document.querySelectorAll('.err').forEach((m) => (m.textContent = '')); await fn(); } catch (e) { const m = $('.err'); if (m) { m.textContent = (e as Error).message; m.scrollIntoView({ block: 'center' }); } else alert((e as Error).message); } };

/** Lo que cuesta cada línea de la compra (flete repartido por kg, sin perder centavos). */
function calcular() {
  const lineas = K.lineas.map((l, i) => {
    exigir(l.cat, `Línea ${i + 1}: elija la categoría`);
    const cab = Number(l.cab), kg = num(l.kg), precioKg = centavosDe(l.precio);
    exigir(Number.isInteger(cab) && cab > 0, `Línea ${i + 1}: escriba las cabezas`);
    exigir(kg > 0, `Línea ${i + 1}: escriba los kg totales`); exigir(precioKg >= 0, `Línea ${i + 1}: escriba el precio por kg`);
    return { categoria: l.cat, cabezas: cab, kg, precioKg };
  });
  const flete = K.flete ? centavosDe(K.flete) : 0;
  return D.prorratearCompra(lineas, Number.isNaN(flete) ? 0 : flete);
}

export async function compra() {
  if (!finanzas()) { $('#vista').innerHTML = '<h1>Comprar</h1><div class="aviso">Solo el propietario y el administrador registran compras.</div>'; return; }
  if (K.paso === 1) paso1(); else paso2();
}

function paso1() {
  const f = fincasActivas(); if (!K.finca && f[0]) K.finca = f[0].id;
  $('#vista').innerHTML = `<h1>Comprar</h1><p class="sub">Paso 1 de 2: el viaje y las categorías</p>
  ${campo('cn', 'Nombre del lote', K.nombre, 'placeholder="Ej.: Lucho 20jun26"')}${campo('cp', 'Procedencia (opcional)', K.procedencia)}
  <div class="dos"><div><label for="cf">Fecha</label><input id="cf" type="date" value="${esc(K.fecha)}"></div><div>${plataCampo('cl', 'Flete total', K.flete)}</div></div>
  ${f.length > 1 ? `<label for="cfi">Finca que recibe</label><select id="cfi">${f.map((x) => `<option value="${esc(x.id)}" ${K.finca === x.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>` : ''}
  ${campo('cd', 'Guía de movilización (opcional)', K.doc)}
  <h2>Categorías del viaje</h2>
  ${K.lineas.map((l, i) => `<div class="card" data-li="${i}"><label>Categoría</label>${chips('data-lc', cats(), l.cat)}
    <div class="dos"><div><label>Cabezas</label><input data-lf="cab" inputmode="numeric" value="${esc(l.cab)}" autocomplete="off"></div><div><label>Kg totales</label><input data-lf="kg" inputmode="decimal" value="${esc(l.kg)}" autocomplete="off"></div></div>
    ${plataCampo(`pk${i}`, 'Precio por kg (sin flete)', l.precio).replace('<input ', '<input data-lf="precio" ')}${K.lineas.length > 1 ? `<button class="sec" data-quitar="${i}">Quitar esta categoría</button>` : ''}</div>`).join('')}
  <button class="sec" id="mas">+ Agregar otra categoría</button>
  <div id="resumen"></div><div class="err" role="alert"></div>
  <button class="pri" id="sig">Seguir: poner chapetas</button><button class="sec" id="solo">Guardar sin chapetas (todo en bloque)</button>`;
  const leer = () => { K.nombre = $<HTMLInputElement>('#cn').value; K.procedencia = $<HTMLInputElement>('#cp').value; K.fecha = $<HTMLInputElement>('#cf').value; K.flete = $<HTMLInputElement>('#cl').value; K.doc = $<HTMLInputElement>('#cd').value;
    const fi = $<HTMLSelectElement>('#cfi'); if (fi) K.finca = fi.value;
    document.querySelectorAll<HTMLElement>('[data-li]').forEach((c) => { const l = K.lineas[Number(c.dataset.li)]!; c.querySelectorAll<HTMLInputElement>('[data-lf]').forEach((i) => ((l as any)[i.dataset.lf!] = i.value)); }); };
  const resumen = () => { try { const r = calcular(); $('#resumen').innerHTML = `<h2>Costo por categoría</h2>${r.map((x) => `<div class="card"><b>${esc(x.categoria)}</b> <span class="sub">${x.cabezas} cab · ${kgs(x.kg)}</span><div class="par"><span>Flete asignado</span><b>${plata(x.fleteAsignado)}</b></div><div class="par"><span>Valor de la compra</span><b>${plata(x.valorTotal)}</b></div><div class="par"><span>Precio por kg en finca</span><b>${plata(Math.round(x.precioKgFinca))}</b></div></div>`).join('')}<div class="par"><span>Total</span><b>${plata(r.reduce((n, x) => n + x.valorTotal, 0))}</b></div>`; } catch { $('#resumen').innerHTML = ''; } };
  document.querySelectorAll<HTMLInputElement>('input,select').forEach((e) => (e.oninput = () => { if (e.dataset.money !== undefined) dineroEnVivo(e); leer(); resumen(); }));
  document.querySelectorAll<HTMLElement>('[data-lc]').forEach((b) => (b.onclick = () => { const i = Number(b.closest<HTMLElement>('[data-li]')!.dataset.li); K.lineas[i]!.cat = b.dataset.lc!; b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); resumen(); }));
  $('#mas').onclick = () => { leer(); K.lineas.push({ cat: '', cab: '', kg: '', precio: '' }); paso1(); };
  document.querySelectorAll<HTMLElement>('[data-quitar]').forEach((b) => (b.onclick = () => { leer(); K.lineas.splice(Number(b.dataset.quitar), 1); paso1(); }));
  const validar = () => { leer(); exigir(K.nombre.trim(), 'Escriba el nombre del lote'); exigir(K.fecha, 'Elija la fecha'); exigir(K.finca, 'Elija la finca'); calcular(); };
  $('#sig').onclick = protegido(() => { validar(); K.chap = K.lineas.map((_, i) => K.chap[i] ?? []); K.activa = 0; K.paso = 2; paso2(); scrollTo(0, 0); });
  $('#solo').onclick = protegido(async () => { validar(); await guardar(); });
  resumen();
}

function paso2() {
  const r = calcular(), i = Math.min(K.activa, r.length - 1), l = r[i]!, rows = K.chap[i] ?? (K.chap[i] = []);
  const conCh = r.map((_, j) => (K.chap[j] ?? []).length);
  $('#vista').innerHTML = `<h1>Chapetas de la compra</h1><p class="sub">Paso 2 de 2: es opcional. Lo que no registre queda en bloque y puede ponerle chapeta después desde el lote.</p>
  <div class="chips">${r.map((x, j) => `<button data-t="${j}" class="${j === i ? 'on' : ''}">${esc(x.categoria)} · ${conCh[j]}/${x.cabezas}</button>`).join('')}</div>
  <div class="card"><b>${esc(l.categoria)}</b> <span class="sub">${l.cabezas} cabezas · ${kgs(l.kg)} · ${plata(l.valorTotal)}</span><p class="sub">Con chapeta: ${rows.length} · sin chapeta: ${l.cabezas - rows.length}</p></div>
  <div class="card"><label for="xn">Chapeta</label><input id="xn" autocomplete="off" autocapitalize="off" placeholder="12-4">
  <label>Color</label>${chips('data-xc', colores(), K.color)}
  <label for="xp">Peso (kg)</label><input id="xp" inputmode="decimal" autocomplete="off"><div class="err" role="alert"></div><button class="pri" id="xa">Agregar y seguir con otro</button></div>
  <details class="card"><summary>Pegar una tabla de Excel (chapeta, color, peso)</summary><textarea id="tt" rows="5" style="width:100%" placeholder="12-4&#9;Blanco&#9;250"></textarea><button class="sec" id="tl">Revisar y agregar</button></details>
  ${rows.map((x, j) => `<div class="fila"><span class="arete">${esc(x.n)}</span><span>${esc(x.color || 'Sin color')}</span><b class="n">${kgs(num(x.peso))}</b><button class="x" data-q="${j}" aria-label="Quitar" style="min-width:40px;min-height:40px;padding:0;color:var(--bad)">×</button></div>`).join('')}
  <div class="dos"><button id="atras">Volver al paso 1</button><button class="pri" id="gc" style="margin-top:0">Guardar compra</button></div><div class="err" role="alert" id="errg"></div>`;
  document.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => (b.onclick = () => { K.activa = Number(b.dataset.t); paso2(); }));
  document.querySelectorAll<HTMLElement>('[data-xc]').forEach((b) => (b.onclick = () => { K.color = K.color.toLowerCase() === b.dataset.xc!.toLowerCase() ? '' : b.dataset.xc!; document.querySelectorAll('[data-xc]').forEach((x) => x.classList.toggle('on', x === b && !!K.color)); }));
  $('#xa').onclick = protegido(() => {
    const n = $<HTMLInputElement>('#xn').value.trim(), p = num($<HTMLInputElement>('#xp').value);
    exigir(n, 'Escriba la chapeta'); exigir(p > 0, 'Escriba el peso en kg'); exigir(rows.length < l.cabezas, `Ya registró las ${l.cabezas} cabezas de esta categoría`);
    if (rows.some((x) => x.n.toLowerCase() === n.toLowerCase()) && !confirm(`Ya agregó una chapeta ${n} en esta compra. ¿Agregar otra igual?`)) return;
    rows.push({ n, color: K.color, peso: String(p) }); paso2(); $<HTMLInputElement>('#xn').focus();
  });
  $('#xp').addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') $('#xa').click(); });
  document.querySelectorAll<HTMLElement>('[data-q]').forEach((b) => (b.onclick = () => { rows.splice(Number(b.dataset.q), 1); paso2(); }));
  $('#tl').onclick = protegido(() => {
    const filas = $<HTMLTextAreaElement>('#tt').value.split(/\r?\n/).filter((x) => x.trim()).map((x) => { let c = x.split(/\t|;|\|/).map((y) => y.trim()); if (c.length === 1) c = x.split(',').map((y) => y.trim()); return c; });
    exigir(filas.length, 'Pegue al menos una fila'); exigir(rows.length + filas.length <= l.cabezas, `Con esa tabla pasaría de las ${l.cabezas} cabezas`);
    const nuevas = filas.map((c, j) => { const n = c[0] ?? '', peso = num(c.at(-1) ?? ''), color = c.length >= 3 ? c[1] ?? '' : ''; exigir(n && peso > 0, `Fila ${j + 1}: falta la chapeta o el peso`); return { n, color, peso: String(peso) }; });
    rows.push(...nuevas); paso2();
  });
  $('#atras').onclick = () => { K.paso = 1; paso1(); };
  $('#gc').onclick = protegido(async () => { await guardar(); });
}

async function guardar() {
  const r = calcular(), S = C.S!, loteId = uuid(), cambios: { tabla: any; fila: Fila }[] = [];
  const flete = K.flete ? centavosDe(K.flete) : 0;
  cambios.push({ tabla: 'compras_lote', fila: { id: loteId, organizacion_id: S.orgId, ...limpio({ finca_id: K.finca, nombre_lote: K.nombre.trim(), procedencia: K.procedencia.trim(), fecha_compra: K.fecha, flete_total: aPesos(Number.isNaN(flete) ? 0 : flete), documento_transporte: K.doc.trim(), observaciones: K.obs }), deleted_at: null } as Fila });
  let animales = 0;
  r.forEach((x, i) => {
    const rows = K.chap[i] ?? [], detId = uuid();
    cambios.push({ tabla: 'compra_detalle_categoria', fila: { id: detId, organizacion_id: S.orgId, compra_lote_id: loteId, categoria: x.categoria, cabezas_compradas: x.cabezas, kg_totales_compra: x.kg,
      precio_kg_compra: aPesos(x.precioKg), flete_asignado: aPesos(x.fleteAsignado), precio_kg_finca: Math.round(x.precioKgFinca) / 100, valor_total_compra: aPesos(x.valorTotal), deleted_at: null } });
    if (!rows.length) return;
    const pesos = rows.map((c) => num(c.peso));
    const costos = rows.length === x.cabezas ? D.costearTodos({ cabezasCompradas: x.cabezas, kgCompra: x.kg, valorTotal: x.valorTotal }, pesos) : D.costearCompra({ cabezasCompradas: x.cabezas, kgCompra: x.kg, valorTotal: x.valorTotal }, pesos).costos;
    rows.forEach((c, j) => { animales++; cambios.push({ tabla: 'animales', fila: { id: uuid(), organizacion_id: S.orgId, detalle_categoria_id: detId, finca_inicial_id: K.finca, numero: c.n, color: c.color || 'Sin especificar', categoria: x.categoria, peso_ingreso: pesos[j]!, peso_estimado: false, costo_ingreso: aPesos(costos[j]!), deleted_at: null } }); });
  });
  const seq = await registrar(cambios); const nombre = K.nombre.trim(); K = nuevo(); await C.cargar();
  C.toast(`Compra guardada: ${nombre}${animales ? ` · ${animales} chapetas` : ''}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
  C.ir('lote', { id: loteId }); C.subir();
}

// ---------------- acciones sobre un lote ----------------
export async function accionesLote(loteId: string) {
  const M = C.M!, ds = M.detalles.filter((d) => d.loteId === loteId); if (!ds.length) return;
  const S = C.S!; const ids = new Set(ds.map((d) => d.id));
  const completar = finanzas() ? ds.filter((d) => d.kg === 0 || d.valor === 0) : [];
  const chap = escribe() ? ds.filter((d) => d.kg > 0 && d.saldo.sinChapeta > 0) : [];
  const conMov = M.animales.some((a) => ids.has(a.detId)) || [...M.datos.ventaDet, ...M.datos.bajas, ...M.datos.traslados].some((x) => ids.has(x.detalle_categoria_id) && !x.deleted_at);
  const puedeAnular = finanzas() && !conMov;
  if (!completar.length && !chap.length && !puedeAnular) return;
  const fincasCon = (d: (typeof ds)[number]) => [...(M.bloque.get(d.id) ?? [])].filter(([, n]) => n > 0).map(([f]) => f);
  $('#vista').insertAdjacentHTML('beforeend', `<h2>Acciones</h2>
  ${completar.map((d) => `<div class="card" data-comp="${esc(d.id)}"><b>Completar datos · ${esc(d.cat)}</b><p class="sub">${d.kg === 0 ? 'Faltan los kg: sin ellos no se pueden poner chapetas. ' : ''}${d.valor === 0 ? 'Falta el valor (o déjelo en $0 si es cría). ' : ''}Las chapetas que ya tengan costo no se recalculan.</p>
    <label>Kg totales</label><input data-k inputmode="decimal" value="${d.kg || ''}" autocomplete="off">${plataCampo('v' + d.id, 'Valor total de la compra', d.valor ? String(d.valor / 100) : '0').replace('<input ', '<input data-v ')}<div class="err" role="alert"></div><button class="pri" data-gc>Guardar</button></div>`).join('')}
  ${chap.map((d) => { const f = fincasCon(d); return `<div class="card" data-ch="${esc(d.id)}"><b>Agregar chapeta · ${esc(d.cat)}</b> <span class="sub">quedan ${d.saldo.sinChapeta} sin chapeta</span>
    <label>Chapeta</label><input data-n autocomplete="off" autocapitalize="off"><label>Color</label>${chips('data-cc', colores(), '')}
    <div class="dos"><div><label>Peso de compra (si lo tiene)</label><input data-pc inputmode="decimal"></div><div><label>Peso de hoy (opcional)</label><input data-ph inputmode="decimal"></div></div>
    ${f.length > 1 ? `<label>Finca</label><select data-f>${f.map((x) => `<option value="${esc(x)}">${esc(M.fincaNombre(x))}</option>`).join('')}</select>` : ''}
    <p class="sub">Sin peso de compra se usa el promedio del lote y el peso de hoy queda como primer pesaje.</p><div class="err" role="alert"></div><button class="pri" data-ga>Agregar chapeta</button></div>`; }).join('')}
  ${puedeAnular ? `<div class="card"><b>Anular la compra</b><p class="sub">Solo se puede si no tiene animales ni movimientos.</p><button class="sec" id="anular" style="color:var(--bad)">Anular esta compra</button></div>` : ''}`);
  const aquí = (b: HTMLElement) => b.closest<HTMLElement>('[data-comp],[data-ch]')!;
  document.querySelectorAll<HTMLInputElement>('[data-v]').forEach((e) => (e.oninput = () => dineroEnVivo(e)));
  document.querySelectorAll<HTMLElement>('[data-cc]').forEach((b) => (b.onclick = () => { const k = aquí(b); k.dataset.color = k.dataset.color?.toLowerCase() === b.dataset.cc!.toLowerCase() ? '' : b.dataset.cc!; k.querySelectorAll('[data-cc]').forEach((x) => x.classList.toggle('on', x === b && !!k.dataset.color)); }));
  document.querySelectorAll<HTMLElement>('[data-gc]').forEach((b) => (b.onclick = protegido(async () => {
    const k = aquí(b), d = ds.find((x) => x.id === k.dataset.comp)!, fila = (M.datos.detalles.find((x) => x.id === d.id))!;
    const kg = num(k.querySelector<HTMLInputElement>('[data-k]')!.value), v = centavosDe(k.querySelector<HTMLInputElement>('[data-v]')!.value);
    exigir(kg > 0, 'Escriba los kg totales'); exigir(!Number.isNaN(v) && v >= 0, 'Escriba el valor total (puede ser $0)');
    const valor = aPesos(v), flete = Number(fila.flete_asignado ?? 0);
    await registrar([{ tabla: 'compra_detalle_categoria', fila: { id: d.id, organizacion_id: S.orgId, kg_totales_compra: kg, valor_total_compra: valor, precio_kg_compra: Math.round(((valor - flete) / kg) * 1e4) / 1e4, precio_kg_finca: Math.round((valor / kg) * 1e4) / 1e4 } }]);
    C.toast('Datos del lote guardados'); await C.cargar(); await C.pintar(); C.subir();
  })));
  document.querySelectorAll<HTMLElement>('[data-ga]').forEach((b) => (b.onclick = protegido(async () => {
    const k = aquí(b), d = ds.find((x) => x.id === k.dataset.ch)!, n = k.querySelector<HTMLInputElement>('[data-n]')!.value.trim();
    exigir(n, 'Escriba la chapeta');
    const pcT = k.querySelector<HTMLInputElement>('[data-pc]')!.value, phT = k.querySelector<HTMLInputElement>('[data-ph]')!.value;
    const pc = pcT.trim() ? num(pcT) : undefined, ph = phT.trim() ? num(phT) : undefined;
    exigir(pc === undefined || pc > 0, 'El peso de compra no es válido'); exigir(ph === undefined || ph > 0, 'El peso de hoy no es válido');
    if (M.animales.some((a) => a.numero.toLowerCase() === n.toLowerCase() && a.estado === 'Disponible') && !confirm(`Ya hay una chapeta ${n} en inventario. ¿Agregar otra igual?`)) return;
    const r = D.asignarChapeta({ cabezasCompradas: d.comprados, kgCompra: d.kg, valorTotal: d.valor }, d.saldo, pc);
    const fincas = fincasCon(d), finca = k.querySelector<HTMLSelectElement>('[data-f]')?.value ?? fincas[0]; exigir(finca, 'No hay finca con cabezas sin chapeta de este lote');
    const id = uuid(), cambios: { tabla: any; fila: Fila }[] = [{ tabla: 'animales', fila: { id, organizacion_id: S.orgId, detalle_categoria_id: d.id, finca_inicial_id: finca!, numero: n, color: k.dataset.color || 'Sin especificar', categoria: d.cat, peso_ingreso: r.pesoIngreso, peso_estimado: r.pesoEstimado, costo_ingreso: aPesos(r.costoIngreso), deleted_at: null } }];
    if (r.pesoEstimado && ph) cambios.push({ tabla: 'pesajes_control', fila: { id: uuid(), organizacion_id: S.orgId, animal_id: id, fecha: hoy(), peso_kg: ph, nota: 'Peso al poner la chapeta', deleted_at: null } });
    const seq = await registrar(cambios);
    C.toast(`Chapeta ${n} agregada · costo ${plata(r.costoIngreso)}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); }); await C.cargar(); await C.pintar(); C.subir();
  })));
  const an = document.getElementById('anular'); if (an) an.onclick = protegido(async () => {
    if (!confirm('¿Anular esta compra? Solo se puede si no tiene movimientos.')) return; const ahora = new Date().toISOString();
    const seq = await registrar([{ tabla: 'compras_lote', fila: { id: loteId, organizacion_id: S.orgId, deleted_at: ahora } }, ...ds.map((d) => ({ tabla: 'compra_detalle_categoria' as const, fila: { id: d.id, organizacion_id: S.orgId, deleted_at: ahora } }))]);
    C.toast('Compra anulada', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); }); await C.cargar(); C.ir('lotes'); C.subir();
  });
  void nf;
}
