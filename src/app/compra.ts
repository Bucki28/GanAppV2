// Comprar en 2 pasos (viaje y categorías; chapetas) y acciones sobre un lote (completar kg, agregar chapeta, anular).
import * as D from '../dominio.ts';
import { supabase } from '../supabase.ts';
import { comprimirArchivo } from '../comprimir_navegador.ts';
import { registrar, uuid, deshacerOp, type Fila } from './db.ts';
import { C, finanzas, escribe } from './contexto.ts';
import { imagenColor } from './colores_ui.ts';
import { $, esc, plata, kgs, hoy, num, nf, dineroEnVivo, formato, centavosDe, aPesos, exigir } from './util.ts';

interface Linea { cat: string; cab: string; kg: string; precio: string; modo?: 'total' | 'sumar' }
interface Chap { n: string; color: string; peso: string }
interface FilaTabla { n: string; color: string; peso: string; dudas?: string; ok?: boolean }
interface Tabla { i: number; texto: string; filas: FilaTabla[]; foto?: string; totalCab?: number | null; totalKg?: number | null; tachadas?: number; notas?: string; comparada?: boolean; proveedor?: string }
type Metodo = 'manual' | 'foto' | 'texto' | 'csv';
const RAPIDOS = ['Blanco', 'Rojo', 'Moro', 'Amarillo', 'Negro', 'Barcino', 'Pinto', 'Pardo'];
const nuevo = () => ({ paso: 1, nombre: '', procedencia: '', fecha: hoy(), finca: '', flete: '', doc: '', obs: '', lineas: [{ cat: '', cab: '', kg: '', precio: '', modo: 'sumar' as Linea['modo'] }] as Linea[], chap: [] as Chap[][], ok: [] as boolean[], tabla: null as Tabla | null, activa: 0, color: '', metodo: 'manual' as Metodo, borrador: { n: '', peso: '' } });

// Iconos Material Symbols Outlined (inline para seguir funcionando sin conexión).
const icoC = (d: string) => `<svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">${d}</svg>`;
const IC = {
  add: icoC('<path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/>'),
  quitar: icoC('<path d="M200-440v-80h560v80H200Z"/>'),
  check: icoC('<path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/>'),
  adelante: icoC('<path d="M647-440H160v-80h487L423-744l57-57 320 320-320 320-57-57 224-224Z"/>'),
  atras: icoC('<path d="m313-440 224 224-57 56-320-320 320-320 57 56-224 224h487v80H313Z"/>'),
  editar: icoC('<path d="M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z"/>'),
  foto: icoC('<path d="M480-260q75 0 127.5-52.5T660-440q0-75-52.5-127.5T480-620q-75 0-127.5 52.5T300-440q0 75 52.5 127.5T480-260Zm0-80q-42 0-71-29t-29-71q0-42 29-71t71-29q42 0 71 29t29 71q0 42-29 71t-71 29ZM160-120q-33 0-56.5-23.5T80-200v-480q0-33 23.5-56.5T160-760h126l74-80h240l74 80h126q33 0 56.5 23.5T880-680v480q0 33-23.5 56.5T800-120H160Zm0-80h640v-480H638l-73-80H395l-73 80H160v480Zm320-240Z"/>'),
  pegar: icoC('<path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h168q13-36 43.5-58t68.5-22q38 0 68.5 22t43.5 58h168q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm80-80h400v-80H280v80Zm0-160h400v-80H280v80Zm0-160h400v-80H280v80Zm200-190q13 0 21.5-8.5T510-820q0-13-8.5-21.5T480-850q-13 0-21.5 8.5T450-820q0 13 8.5 21.5T480-790ZM200-200v-560 560Z"/>'),
  subir: icoC('<path d="M440-200h80v-167l64 64 56-57-160-160-160 160 57 57 63-64v167ZM240-80q-33 0-56.5-23.5T160-160v-640q0-33 23.5-56.5T240-880h320l240 240v480q0 33-23.5 56.5T720-80H240Zm280-520v-200H240v640h480v-440H520ZM240-800v200-200 640-640Z"/>'),
  alerta: icoC('<path d="m40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm330.5-51.5Q520-263 520-280t-11.5-28.5Q497-320 480-320t-28.5 11.5Q440-297 440-280t11.5 28.5Q463-240 480-240t28.5-11.5ZM440-360h80v-200h-80v200Zm40-100Z"/>'),
};
let K = nuevo();
const NORMAL_COL: Record<string, string> = { blanca: 'Blanco', blanco: 'Blanco', amarilla: 'Amarillo', amarillo: 'Amarillo', amarsilla: 'Amarillo', roja: 'Rojo', rojo: 'Rojo', negra: 'Negro', negro: 'Negro', moro: 'Moro', mora: 'Moro', barcino: 'Barcino', barcina: 'Barcino', cafe: 'Café', 'café': 'Café', pinto: 'Pinto', pinta: 'Pinto', pardo: 'Pardo', parda: 'Pardo', osco: 'Osco', osca: 'Osco' };
const normColor = (t: string) => { const s = t.trim(); return NORMAL_COL[s.toLowerCase()] ?? s; };
const redondo = (n: number) => Math.round(n * 100) / 100;
const pesoFila = (f: FilaTabla) => { const p = num(f.peso); return Number.isFinite(p) ? p : 0; };
const kgFilas = (filas: FilaTabla[]) => redondo(filas.reduce((n, f) => n + pesoFila(f), 0));
/** Suelta la foto de la tabla anterior (si era un object URL) para no dejar memoria colgada. */
function cerrarTabla() { const f = K.tabla?.foto; if (f?.startsWith('blob:')) URL.revokeObjectURL(f); K.tabla = null; }
const numeroONull = (x: unknown) => { if (x == null || x === '') return null; const n = typeof x === 'number' ? x : num(String(x)); return Number.isFinite(n) ? n : null; };
const limpio = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined));
const colores = () => [...new Set([...RAPIDOS, ...(C.M?.animales ?? []).slice(0, 400).map((a) => a.color).filter((c) => c && c !== 'Sin especificar')])].slice(0, 12);
const fincasActivas = () => (C.M?.datos.fincas ?? []).filter((f) => !f.deleted_at);
const ORDEN = ['ML', 'HL', 'VC', 'TO'];
const cats = () => (C.M?.datos.categorias ?? []).filter((c) => !c.deleted_at).map((c) => c.codigo as string).sort((a, b) => (ORDEN.indexOf(a) + 1 || 99) - (ORDEN.indexOf(b) + 1 || 99) || a.localeCompare(b));
const chips = (attr: string, lista: string[], sel: string) => `<div class="chips">${lista.map((c) => `<button type="button" ${attr}="${esc(c)}" class="${sel.toLowerCase() === c.toLowerCase() ? 'on' : ''}">${esc(c)}</button>`).join('')}</div>`;
const campo = (id: string, rot: string, v = '', extra = '') => `<label for="${id}">${rot}</label><input id="${id}" autocomplete="off" value="${esc(v)}" ${extra}>`;
const plataCampo = (id: string, rot: string, v = '') => `<label for="${id}">${rot}</label><input id="${id}" data-money inputmode="numeric" autocomplete="off" placeholder="$0" value="${formato(v)}">`;
const protegido = (fn: () => void | Promise<void>, selector = '.err') => async () => { try { document.querySelectorAll(selector).forEach((m) => (m.textContent = '')); await fn(); } catch (e) { const m = $(selector); if (m) { m.textContent = (e as Error).message; m.scrollIntoView({ block: 'center' }); } else alert((e as Error).message); } };

/** Lo que cuesta cada línea de la compra (flete repartido por kg, sin perder centavos). */
function calcular(permitirSumarVacio = false) {
  const lineas = K.lineas.map((l, i) => {
    exigir(l.cat, `Línea ${i + 1}: elija la categoría`);
    const sumar = l.modo === 'sumar', rows = K.chap[i] ?? [];
    const cab = sumar ? rows.length : Number(l.cab);
    const kg = sumar ? redondo(rows.reduce((n, x) => n + num(x.peso), 0)) : num(l.kg);
    const precioKg = centavosDe(l.precio);
    if (sumar && permitirSumarVacio && cab === 0) {
      exigir(precioKg >= 0, `Línea ${i + 1}: escriba el precio por kg`);
      return { categoria: l.cat, cabezas: 1, kg: 1, precioKg };
    }
    exigir(Number.isInteger(cab) && cab > 0, sumar ? `Línea ${i + 1}: agregue al menos un animal en el paso 2` : `Línea ${i + 1}: escriba las cabezas`);
    exigir(kg > 0, sumar ? `Línea ${i + 1}: agregue los pesos en el paso 2` : `Línea ${i + 1}: escriba los kg totales`);
    exigir(precioKg >= 0, `Línea ${i + 1}: escriba el precio por kg`);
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
  const todoBloque = K.lineas.every((l) => l.modo === 'total');
  $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">Paso 1 de 2 · El viaje</p><h1>Comprar</h1></div><span class="pastilla">${esc(C.S!.rol)}</span></div>
  <div class="segmento dos-cols" role="tablist" aria-label="Pasos de la compra">
    <button type="button" class="on" data-paso="1" role="tab" aria-selected="true">1. Datos del viaje</button>
    <button type="button" data-paso="2" role="tab" aria-selected="false">2. Poner chapetas</button>
  </div>
  <div class="err" id="err-paso" role="alert"></div>
  <div class="card">${campo('cn', 'Nombre del lote', K.nombre, 'placeholder="Ej.: Lucho 20jun26"')}${campo('cp', 'Procedencia (opcional)', K.procedencia)}
  <div class="dos"><div><label for="cf">Fecha</label><input id="cf" type="date" value="${esc(K.fecha)}"></div><div>${plataCampo('cl', 'Flete total', K.flete)}</div></div>
  ${f.length ? `<label for="cfi">Finca que recibe</label><select id="cfi">${f.map((x) => `<option value="${esc(x.id)}" ${K.finca === x.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>` : ''}
  ${campo('cd', 'Guía de movilización (opcional)', K.doc)}</div>
  <div class="seccion-cab"><div><h2>Categorías del viaje</h2><span class="sub">${K.lineas.length} categoría${K.lineas.length === 1 ? '' : 's'}</span></div><button type="button" class="pill-mini" id="mas">${IC.add} Otra categoría</button></div>
  ${K.lineas.map((l, i) => {
    const sumar = l.modo !== 'total', rows = K.chap[i] ?? [];
    return `<div class="card" data-li="${i}"><div class="cat-cab"><h2>Categoría ${i + 1}</h2>${K.lineas.length > 1 ? `<button type="button" class="x" data-quitar="${i}" aria-label="Quitar categoría">×</button>` : ''}</div>
    <label>Categoría</label>${chips('data-lc', cats(), l.cat)}
    ${plataCampo(`pk${i}`, 'Precio por kg (sin flete)', l.precio).replace('<input ', '<input data-lf="precio" ')}
    <button type="button" class="toggle-bloque ${sumar ? '' : 'on'}" data-ltoggle="${i}" role="switch" aria-checked="${!sumar}">
      <span class="toggle-texto"><b>Sin chapetas</b><small>${sumar ? 'Ingresar cantidad y kg totales' : 'En bloque · cabezas y kg totales'}</small></span>
      <span class="switch" aria-hidden="true"></span>
    </button>
    ${sumar ? `<p class="sub">${rows.length ? `${rows.length} animal(es) · ${kgs(redondo(rows.reduce((n, x) => n + num(x.peso), 0)))}` : 'Las cabezas y kg se sumarán en el paso 2 al agregar los animales.'}</p>`
      : `<div class="dos bloque-campos"><div><label>Cabezas</label><input data-lf="cab" inputmode="numeric" value="${esc(l.cab)}" autocomplete="off"></div><div><label>Kg totales</label><input data-lf="kg" inputmode="decimal" value="${esc(l.kg)}" autocomplete="off"></div></div>`}
    </div>`;
  }).join('')}
  <div id="resumen"></div>
  <div class="acciones-compra"><button class="pri" id="sig">${todoBloque ? `${IC.check} Guardar compra` : `Seguir: poner chapetas ${IC.adelante}`}</button></div>`;
  const leer = () => { K.nombre = $<HTMLInputElement>('#cn').value; K.procedencia = $<HTMLInputElement>('#cp').value; K.fecha = $<HTMLInputElement>('#cf').value; K.flete = $<HTMLInputElement>('#cl').value; K.doc = $<HTMLInputElement>('#cd').value;
    const fi = $<HTMLSelectElement>('#cfi'); if (fi) K.finca = fi.value;
    document.querySelectorAll<HTMLElement>('[data-li]').forEach((c) => { const l = K.lineas[Number(c.dataset.li)]!; c.querySelectorAll<HTMLInputElement>('[data-lf]').forEach((i) => ((l as any)[i.dataset.lf!] = i.value)); }); };
  const resumen = () => { try { if (K.lineas.some((l, i) => l.modo !== 'total' && !(K.chap[i]?.length))) { $('#resumen').innerHTML = '<p class="sub">El costo se calcula al cargar los animales en el paso 2.</p>'; return; } const r = calcular(); $('#resumen').innerHTML = `<h2>Costo por categoría</h2>${r.map((x) => `<div class="card"><b>${esc(x.categoria)}</b> <span class="sub">${x.cabezas} cab · ${kgs(x.kg)}</span><div class="par"><span>Flete asignado</span><b>${plata(x.fleteAsignado)}</b></div><div class="par"><span>Valor de la compra</span><b>${plata(x.valorTotal)}</b></div><div class="par"><span>Precio por kg en finca</span><b>${plata(Math.round(x.precioKgFinca))}</b></div></div>`).join('')}<div class="par"><span>Total</span><b>${plata(r.reduce((n, x) => n + x.valorTotal, 0))}</b></div>`; } catch { $('#resumen').innerHTML = ''; } };
  document.querySelectorAll<HTMLInputElement>('input,select').forEach((e) => (e.oninput = () => { if (e.dataset.money !== undefined) dineroEnVivo(e); leer(); resumen(); }));
  document.querySelectorAll<HTMLElement>('[data-lc]').forEach((b) => (b.onclick = () => { const i = Number(b.closest<HTMLElement>('[data-li]')!.dataset.li); K.lineas[i]!.cat = b.dataset.lc!; b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); resumen(); }));
  document.querySelectorAll<HTMLElement>('[data-ltoggle]').forEach((b) => (b.onclick = () => { leer(); const i = Number(b.dataset.ltoggle); const l = K.lineas[i]!; l.modo = l.modo === 'total' ? 'sumar' : 'total'; paso1(); }));
  $('#mas').onclick = () => { leer(); K.lineas.push({ cat: '', cab: '', kg: '', precio: '', modo: 'sumar' }); paso1(); };
  document.querySelectorAll<HTMLElement>('[data-quitar]').forEach((b) => (b.onclick = () => { leer(); K.lineas.splice(Number(b.dataset.quitar), 1); paso1(); }));
  const validar = (permitirSumar = false) => {
    leer(); exigir(K.nombre.trim(), 'Escriba el nombre del lote');
    exigir(!(C.M?.datos.compras ?? []).some((c) => !c.deleted_at && String(c.nombre_lote).toLowerCase() === K.nombre.trim().toLowerCase()), 'Ya existe un lote de compra con ese nombre');
    exigir(K.fecha, 'Elija la fecha'); exigir(K.finca, 'Elija la finca'); calcular(permitirSumar);
  };
  const irPaso2 = () => { validar(true); K.chap = K.lineas.map((_, i) => K.chap[i] ?? []); K.activa = 0; K.paso = 2; paso2(); scrollTo(0, 0); };
  document.querySelectorAll<HTMLElement>('[data-paso]').forEach((b) => (b.onclick = () => {
    if (b.dataset.paso === '1') { K.paso = 1; paso1(); scrollTo(0, 0); return; }
    protegido(irPaso2, '#err-paso')();
  }));
  $('#sig').onclick = protegido(async () => {
    leer();
    if (K.lineas.every((l) => l.modo === 'total')) { validar(false); await guardar(); return; }
    irPaso2();
  }, '#err-paso');
  resumen();
}

function leerTabla(texto: string): { n: string; color: string; peso: string }[] {
  const filas = texto.split(/\r?\n/).filter((l) => l.replace(/[|;,\t ]/g, ''));
  const sep = ['\t', '|', ';', ','].find((s) => filas.some((l) => l.includes(s))) ?? '\t';
  const t = filas.map((l) => {
    let c = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ''));
    if (sep === '|') { if (c[0] === '') c = c.slice(1); if (c.at(-1) === '') c = c.slice(0, -1); }
    return c;
  });
  if (t.length && t[0]!.some((x) => /chapeta|n[uú]mero|color|peso/i.test(x))) {
    const h = t.shift()!.map((x) => x.toLowerCase()), pos = (re: RegExp) => h.findIndex((x) => re.test(x));
    const [ic, icol, ip] = [pos(/chapeta|n[uú]m/), pos(/color/), pos(/peso|kg/)];
    return t.map((c) => ({ n: c[ic] ?? '', color: normColor(c[icol] ?? ''), peso: c[ip] ?? '' }));
  }
  return t.map((c) => {
    if (c.length >= 3) return { n: c[0] ?? '', color: normColor(c[1] ?? ''), peso: c[2] ?? '' };
    const f = { n: '', color: '', peso: '' };
    if (c.length && Number.isFinite(num(c.at(-1) ?? ''))) f.peso = c.pop()!;
    for (const x of c) { if (NORMAL_COL[x.toLowerCase()]) f.color = normColor(x); else f.n = x; }
    return f;
  });
}

/** Compara lo transcrito con los totales escritos en la hoja (si la IA los leyó). */
function comparacion(tbl: Tabla): string {
  const cab = tbl.filas.length, kg = kgFilas(tbl.filas);
  const tc = tbl.totalCab ?? null, tk = tbl.totalKg ?? null, tach = tbl.tachadas ?? 0;
  const dCab = tc == null ? null : cab - tc;
  const dKg = tk == null ? null : redondo(kg - tk);
  const cabOk = tc == null || dCab === 0 || (tach > 0 && cab + tach === tc);
  const kgOk = tk == null || (dKg != null && Math.abs(dKg) <= Math.max(1, tk * 0.005));
  const n = (x: number) => nf.format(x);
  const dif = (x: number) => (x > 0 ? '+' : '') + nf.format(x);
  return `<div class="par"><span>Cabezas en la tabla</span><b>${n(cab)}</b></div>
  <div class="par"><span>Cabezas escritas en la hoja</span><b>${tc == null ? 'no se leyó' : n(tc)}</b></div>
  ${dCab == null ? '' : `<div class="par"><span>Diferencia de cabezas</span><b>${dif(dCab)}${tach && dCab !== 0 && cab + tach === tc ? ` (cuadra con ${tach} tachada${tach === 1 ? '' : 's'})` : ''}</b></div>`}
  <div class="par"><span>Kg en la tabla</span><b>${kgs(kg)}</b></div>
  <div class="par"><span>Kg escritos en la hoja</span><b>${tk == null ? 'no se leyó' : kgs(tk)}</b></div>
  ${dKg == null ? '' : `<div class="par"><span>Diferencia de kg</span><b>${dKg > 0 ? '+' : ''}${kgs(dKg)}</b></div>`}
  ${tach ? `<div class="par"><span>Filas tachadas</span><b>${n(tach)} (no se agregan)</b></div>` : ''}
  <div class="${cabOk && kgOk ? 'bien' : 'aviso'}">${tc == null && tk == null
    ? 'La IA no leyó totales en la hoja: compare la foto con la tabla antes de agregar.'
    : cabOk && kgOk
      ? 'Las sumas cuadran con la hoja. Aun así, compare la foto con la tabla.'
      : `Revise la foto: ${!cabOk ? 'las cabezas no cuadran' : ''}${!cabOk && !kgOk ? ' y ' : ''}${!kgOk ? 'los kg no cuadran' : ''}.`}</div>`;
}

/** Saca el mensaje útil de un error de Edge Function (la función responde { error }). */
async function mensajeIA(error: unknown, data: unknown): Promise<string> {
  const d = data as { error?: unknown } | null;
  if (d?.error) return String(d.error);
  const ctx = (error as { context?: Response } | null)?.context;
  if (ctx && typeof ctx.json === 'function') {
    try { const j = await ctx.clone().json() as { error?: unknown }; if (j?.error) return String(j.error); } catch { /* respuesta sin JSON */ }
  }
  const msg = (error as { message?: unknown } | null)?.message;
  return msg ? String(msg) : 'No se pudo leer la planilla';
}

function revisarFila(f: { n: string; color: string; peso: string }, todas: { n: string }[], ya: Chap[]) {
  const p = num(f.peso), mal = !(p > 0), avisos: string[] = [], ch = f.n.trim().toLowerCase();
  if (mal) avisos.push('Falta el peso o no es un número'); else if (p < 50 || p > 800) avisos.push('Peso poco común: confírmelo');
  if (!ch || ch === '-') avisos.push('Sin chapeta');
  else {
    if (todas.filter((x) => x.n.trim().toLowerCase() === ch).length > 1) avisos.push('Chapeta repetida en la tabla');
    if (ya.some((x) => x.n.trim().toLowerCase() === ch)) avisos.push('Ya agregada en esta compra');
    const e = (C.M?.animales ?? []).filter((a) => a.estado === 'Disponible' && a.numero.toLowerCase() === ch);
    if (e.length) avisos.push(`Ya hay una chapeta ${f.n.trim()} en inventario (${e.map((a) => a.color).join(', ')})`);
  }
  if (!f.color.trim()) avisos.push('Sin color');
  return { mal, avisos };
}

function paso2() {
  const r = calcular(true), i = Math.min(K.activa, r.length - 1), l = r[i]!, rows = K.chap[i] ?? (K.chap[i] = []);
  const sumar = K.lineas[i]?.modo !== 'total';
  const conCh = r.map((_, j) => (K.chap[j] ?? []).length);
  const sumaPesos = redondo(rows.reduce((n, x) => n + num(x.peso), 0));
  const dif = redondo(l.kg - sumaPesos);
  const tbl = K.tabla?.i === i ? K.tabla : null;
  const dudasTbl = tbl?.filas ? tbl.filas.filter((f) => f.dudas && !f.ok).length : 0;
  const total = { cab: 0, kg: 0 };
  r.forEach((_, j) => {
    const ln = K.lineas[j]!;
    if (ln.modo !== 'total') { const rr = K.chap[j] ?? []; total.cab += rr.length; total.kg += rr.reduce((n, c) => n + num(c.peso), 0); }
    else { total.cab += Number(ln.cab) || 0; total.kg += num(ln.kg) || 0; }
  });
  const flete = K.flete ? centavosDe(K.flete) : 0;
  const finca = fincasActivas().find((f) => f.id === K.finca)?.nombre ?? 'la finca';
  const fecha = K.fecha ? K.fecha.split('-').reverse().join('/') : '';
  const catsPrecio = r.map((x) => `${esc(x.categoria)} (${plata(x.precioKg)}/kg)`).join(' · ');
  const tabs: [Metodo, string, string][] = [['manual', 'Manual', IC.editar], ['foto', 'Foto IA', IC.foto], ['texto', 'Pegar', IC.pegar], ['csv', 'CSV', IC.subir]];
  const otraTabla = K.tabla && K.tabla.i !== i ? K.tabla : null;

  $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">Paso 2 de 2 · Poner chapetas</p><h1>Registrar animales</h1></div><button type="button" class="pill-mini" id="editar">${IC.editar} Editar viaje</button></div>
  <div class="card resumen-compra resumen-viaje"><div class="fila-res"><div><b>${esc(K.nombre || 'Compra')}</b><div class="sub">${catsPrecio}</div></div><span class="mono">${nf.format(total.cab)} cab · ${kgs(redondo(total.kg))}</span></div>
    <p class="sub">Flete ${plata(Number.isNaN(flete) ? 0 : flete)} · Recibe ${esc(finca)}${fecha ? ` · ${esc(fecha)}` : ''}</p></div>
  ${otraTabla ? `<div class="aviso">Tiene una tabla sin agregar en ${esc(r[otraTabla.i]?.categoria ?? 'otra categoría')}. <button type="button" class="enlace" data-ir-tabla="${otraTabla.i}">Volver a esa categoría</button></div>` : ''}
  <div class="seccion-cab"><h2>Categoría</h2><span class="sub">${sumar ? 'Animal por animal' : `En bloque · ${l.cabezas} cab`}</span></div>
  <div class="chips">${r.map((x, j) => `<button type="button" data-t="${j}" class="${j === i ? 'on' : ''}">${esc(x.categoria)} · ${K.lineas[j]?.modo !== 'total' ? `${conCh[j]} cab` : `${x.cabezas} cab`}</button>`).join('')}</div>
  <div class="seccion-cab"><h2>Cargar planilla</h2><span class="sub">Manual, foto IA, texto o CSV</span></div>
  <div class="segmento cuatro-cols metodos" role="tablist" aria-label="Cómo cargar los animales">
    ${tabs.map(([m, t, ic]) => `<button type="button" data-metodo="${m}" class="${K.metodo === m ? 'on' : ''}" role="tab" aria-selected="${K.metodo === m}">${ic}<span>${t}</span></button>`).join('')}
  </div>
  <section class="card panel-modo" id="panel-manual" ${K.metodo === 'manual' ? '' : 'hidden'}>
    <div class="fila-res"><b>Registrar animal en la app</b><span class="mono">${conCh[i]} registrados</span></div>
    <p class="sub">${sumar ? 'Agregue cada animal para sumar cabezas y kg.' : `Opcional: quedan ${Math.max(0, l.cabezas - rows.length)} sin chapeta de ${l.cabezas}.`}</p>
    <div class="dos"><div><label for="xn">Chapeta</label><input id="xn" autocomplete="off" autocapitalize="off" placeholder="12-4" value="${esc(K.borrador.n)}"></div><div><label for="xp">Peso (kg)</label><input id="xp" inputmode="decimal" autocomplete="off" placeholder="355" value="${esc(K.borrador.peso)}"></div></div>
    <label>Color del animal</label>
    <div class="chips">${colores().map((c) => `<button type="button" data-xc="${esc(c)}" class="chip-color ${K.color.toLowerCase() === c.toLowerCase() ? 'on' : ''}"><span class="punto" style="--ca:${imagenColor(c)}"></span>${esc(c)}</button>`).join('')}</div>
    <div class="err" role="alert"></div>
    <button class="pri" id="xa">${IC.add} Agregar a la lista</button>
  </section>
  <section class="card panel-modo" id="panel-foto" ${K.metodo === 'foto' ? '' : 'hidden'}>
    ${tbl?.foto ? `<img class="foto-planilla" src="${esc(tbl.foto)}" alt="Foto de la planilla de pesaje">` : ''}
    <div class="barra-foto">
      <p class="sub" style="margin:0">${tbl?.foto ? 'Planilla leída con IA (leer-planilla)' : 'Tome o elija una foto de la planilla. La IA transcribe chapetas, colores y pesos; usted revisa y compara antes de agregarlos.'}</p>
      <label class="boton sec" for="tcam" style="width:auto;margin:0">${tbl?.foto ? 'Tomar otra' : 'Cargar desde una foto (IA)'}</label>
    </div>
    ${tbl?.foto ? `<div class="barra-hoja"><span class="${dudasTbl ? 'aviso-mini' : 'ok-mini'}">${dudasTbl ? `${IC.alerta} ${dudasTbl} duda${dudasTbl === 1 ? '' : 's'} por revisar` : 'Planilla leída: revise la tabla'}</span>${tbl.totalKg != null ? `<span class="mono">Hoja: ${kgs(tbl.totalKg)}</span>` : ''}</div>` : ''}
    <input type="file" id="tcam" accept="image/*" hidden>
    <div class="err" id="tcam-err" role="alert"></div>
  </section>
  <section class="card panel-modo" id="panel-texto" ${K.metodo === 'texto' ? '' : 'hidden'}>
    <p class="sub">Pegue filas desde Excel o WhatsApp. Una fila por animal: chapeta, color y peso.</p>
    <textarea id="tt" rows="5" style="width:100%" placeholder="12-4&#9;Blanco&#9;250">${esc(tbl?.texto ?? '')}</textarea>
    <button class="sec" id="tl">${IC.pegar} Revisar la tabla</button>
    <div class="err" id="texto-err" role="alert"></div>
  </section>
  <section class="card panel-modo" id="panel-csv" ${K.metodo === 'csv' ? '' : 'hidden'}>
    <label class="dropzone" for="tfile">${IC.subir}<b>Seleccionar archivo .csv</b><span class="sub">Columnas esperadas: chapeta, color, peso_kg</span></label>
    <input type="file" id="tfile" accept=".csv,.txt,.tsv" hidden>
    <div class="err" id="csv-err" role="alert"></div>
  </section>
  ${tbl?.filas ? `<div class="card" id="trev"><div class="fila-res"><b>Revise antes de agregar (${tbl.filas.length})</b><span class="mono">${tbl.totalKg != null ? `Hoja: ${kgs(tbl.totalKg)}` : `Tabla: ${kgs(kgFilas(tbl.filas))}`}</span></div>
    <div class="barra-hoja"><span class="${dudasTbl ? 'aviso-mini' : 'ok-mini'}">${dudasTbl ? `${dudasTbl} duda${dudasTbl === 1 ? '' : 's'} por revisar` : 'Sin dudas pendientes'}</span><span class="mono">${kgs(kgFilas(tbl.filas))} en la tabla</span></div>
    ${tbl.foto ? `<img class="foto" id="tfotoimg" src="${esc(tbl.foto)}" alt="Foto de la planilla: toque para ampliar">` : ''}
    ${tbl.proveedor ? `<p class="sub">Leído con ${esc(tbl.proveedor)}. Compare la foto con la tabla.</p>` : ''}
    ${tbl.notas ? `<p class="sub">Nota de la IA: ${esc(tbl.notas)}</p>` : ''}
    ${tbl.filas.some((f) => !f.color.trim()) ? `<label>Poner color a las filas sin color</label>${chips('data-tc', colores(), '')}` : ''}
    <div class="rev-cab" aria-hidden="true"><span>Chapeta</span><span>Color</span><span>Peso</span><span></span></div>
    <div id="tr">${tbl.filas.map((f, j) => `<div class="rev" data-j="${j}"><input aria-label="Chapeta fila ${j + 1}" data-tf="n" data-j="${j}" value="${esc(f.n)}" placeholder="Chapeta"><input aria-label="Color fila ${j + 1}" data-tf="color" data-j="${j}" value="${esc(f.color)}" placeholder="Color"><input aria-label="Peso fila ${j + 1}" data-tf="peso" data-j="${j}" value="${esc(f.peso)}" placeholder="Peso" inputmode="decimal"><button class="x" data-tq="${j}" aria-label="Quitar fila">×</button>${f.dudas && !f.ok ? `<button class="sec revisar" data-tok="${j}">Ya revisé esta fila: está bien</button>` : ''}<small></small></div>`).join('')}</div>
    <div id="ts"></div><div id="tcmp"></div>
    ${tbl.foto ? `<label class="check"><input type="checkbox" id="tcmpck" ${tbl.comparada ? 'checked' : ''}>Comparé la tabla con la foto</label>` : ''}
    <div class="err" role="alert"></div><button class="pri" id="ta">Agregar estos animales</button><button class="sec" id="tx">Cancelar tabla</button></div>` : ''}
  ${rows.length ? `<div class="seccion-cab"><h2>Animales cargados</h2><span class="sub">${rows.length} · ${kgs(sumaPesos)}</span></div>` : '<p class="sub">Todavía no hay animales cargados en esta categoría.</p>'}
  ${rows.map((x, j) => `<div class="fila fila-animal" style="--ca:${imagenColor(x.color)}"><span class="arete">${esc(x.n)}</span><span>${esc(x.color || 'Sin color')}</span><b class="n">${kgs(num(x.peso))}</b><button class="x" data-q="${j}" aria-label="Quitar">×</button></div>`).join('')}
  ${!sumar && rows.length === l.cabezas ? (dif === 0 ? `<div class="bien">Los pesos cuadran: ${kgs(sumaPesos)}.</div>`
    : `<div class="aviso">Los animales suman <b>${kgs(sumaPesos)}</b> y el total es <b>${kgs(l.kg)}</b>: ${dif > 0 ? 'faltan' : 'sobran'} <b>${kgs(Math.abs(dif))}</b>. Puede corregir un peso o confirmar.<label class="check"><input type="checkbox" id="kok" ${K.ok[i] ? 'checked' : ''}>Dejar así: pago por ${kgs(l.kg)} y el costo se reparte según el peso de cada animal</label></div>`) : ''}
  <div class="seccion-cab"><h2>Confirmar compra</h2><span class="sub">${nf.format(total.cab)} cab · ${kgs(redondo(total.kg))}</span></div>
  <div class="dos"><button id="atras">${IC.atras} Volver al paso 1</button><button class="pri" id="gc" style="margin-top:0">${IC.check} Confirmar y guardar ${nf.format(total.cab)} ${total.cab === 1 ? 'animal' : 'animales'}</button></div><div class="err" role="alert" id="errg"></div>`;

  const xnInp = $<HTMLInputElement>('#xn'), xpInp = $<HTMLInputElement>('#xp');
  xnInp.oninput = () => { K.borrador.n = xnInp.value; };
  xpInp.oninput = () => { K.borrador.peso = xpInp.value; };
  document.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => (b.onclick = () => { K.activa = Number(b.dataset.t); paso2(); }));
  document.querySelectorAll<HTMLElement>('[data-metodo]').forEach((b) => (b.onclick = () => { K.metodo = b.dataset.metodo as Metodo; paso2(); }));
  const irTabla = document.querySelector<HTMLElement>('[data-ir-tabla]');
  if (irTabla) irTabla.onclick = () => { K.activa = Number(irTabla.dataset.irTabla); K.metodo = K.tabla?.foto ? 'foto' : 'texto'; paso2(); };
  document.querySelectorAll<HTMLElement>('[data-xc]').forEach((b) => (b.onclick = () => { K.color = K.color.toLowerCase() === b.dataset.xc!.toLowerCase() ? '' : b.dataset.xc!; document.querySelectorAll('[data-xc]').forEach((x) => x.classList.toggle('on', x === b && !!K.color)); }));
  $('#xa').onclick = protegido(() => {
    const n = xnInp.value.trim(), p = num(xpInp.value);
    exigir(n, 'Escriba la chapeta'); exigir(p > 0, 'Escriba el peso en kg'); exigir(sumar || rows.length < l.cabezas, `Ya registró las ${l.cabezas} cabezas de esta categoría`);
    if (rows.some((x) => x.n.toLowerCase() === n.toLowerCase()) && !confirm(`Ya agregó una chapeta ${n} en esta compra. ¿Agregar otra igual?`)) return;
    rows.push({ n, color: K.color, peso: String(p) }); K.ok[i] = false; K.borrador = { n: '', peso: '' }; K.metodo = 'manual'; paso2(); $<HTMLInputElement>('#xn').focus();
  });
  xpInp.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') $('#xa').click(); });
  document.querySelectorAll<HTMLElement>('[data-q]').forEach((b) => (b.onclick = () => { rows.splice(Number(b.dataset.q), 1); K.ok[i] = false; paso2(); }));
  const kok = document.getElementById('kok') as HTMLInputElement | null; if (kok) kok.onchange = () => { K.ok[i] = kok.checked; };

  const tl = document.getElementById('tl');
  if (tl) tl.onclick = protegido(() => {
    const txt = $<HTMLTextAreaElement>('#tt').value; const filas = leerTabla(txt);
    exigir(filas.length, 'No encontré filas válidas'); exigir(sumar || rows.length + filas.length <= l.cabezas, `Con esa tabla pasaría de las ${l.cabezas} cabezas`);
    cerrarTabla(); K.tabla = { i, texto: txt, filas }; K.metodo = 'texto'; paso2();
  }, '#texto-err');
  const tfile = document.getElementById('tfile') as HTMLInputElement | null;
  if (tfile) tfile.onchange = () => {
    const file = tfile.files?.[0]; tfile.value = ''; if (!file) return;
    const err = document.getElementById('csv-err'); if (err) err.textContent = '';
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const txt = String(rd.result ?? ''), filas = leerTabla(txt);
        exigir(filas.length, 'No encontré filas válidas'); exigir(sumar || rows.length + filas.length <= l.cabezas, `Con esa tabla pasaría de las ${l.cabezas} cabezas`);
        cerrarTabla(); K.tabla = { i, texto: txt, filas }; K.metodo = 'csv'; paso2();
      } catch (e) { if (err) { err.textContent = (e as Error).message; err.scrollIntoView({ block: 'center' }); } }
    };
    rd.readAsText(file);
  };
  const tcam = document.getElementById('tcam') as HTMLInputElement | null;
  if (tcam) tcam.onchange = async () => {
    const file = tcam.files?.[0]; tcam.value = '';
    if (!file) return;
    const err = document.getElementById('tcam-err');
    const boton = document.querySelector<HTMLLabelElement>('label[for="tcam"]');
    const textoBoton = boton?.textContent ?? 'Cargar desde una foto (IA)';
    if (err) err.textContent = '';
    if (!navigator.onLine) { if (err) err.textContent = 'Necesita conexión a internet para leer la planilla con IA'; return; }
    if (boton) { boton.textContent = 'Leyendo la planilla…'; boton.style.pointerEvents = 'none'; boton.style.opacity = '.6'; }
    try {
      const comp = await comprimirArchivo(file);
      if (!document.body.contains(tcam)) return;
      const fd = new FormData();
      fd.append('foto', comp.blob, `planilla.${comp.ext}`);
      const { data, error } = await supabase.functions.invoke('leer-planilla', { body: fd, timeout: 120_000 });
      if (!document.body.contains(tcam)) return;
      if (error) throw new Error(await mensajeIA(error, data));
      const d = data as { error?: string; filas?: unknown[]; total_cabezas?: unknown; total_kg?: unknown; tachadas?: unknown; notas?: unknown; proveedor?: unknown; modelo?: unknown } | null;
      if (d?.error) throw new Error(d.error);
      const filas = (Array.isArray(d?.filas) ? d.filas : []).map((x) => {
        const f = (x ?? {}) as { chapeta?: unknown; n?: unknown; color?: unknown; peso?: unknown; dudas?: unknown };
        return { n: String(f.chapeta ?? f.n ?? '').trim(), color: normColor(String(f.color ?? '').trim()),
          peso: f.peso == null || f.peso === '' ? '' : String(f.peso), dudas: String(f.dudas ?? '').trim() };
      }).filter((f) => f.n || f.color || f.peso);
      exigir(filas.length, 'La IA no reconoció filas de animales. Intente con una foto más clara y derecha.');
      cerrarTabla();
      K.tabla = { i, texto: '', filas, foto: URL.createObjectURL(comp.blob),
        totalCab: numeroONull(d?.total_cabezas), totalKg: numeroONull(d?.total_kg),
        tachadas: Math.max(0, Math.round(numeroONull(d?.tachadas) ?? 0)),
        notas: String(d?.notas ?? '').trim(),
        proveedor: [d?.proveedor, d?.modelo].filter(Boolean).map(String).join(' · ') || 'IA' };
      K.metodo = 'foto'; paso2();
    } catch (e) {
      if (err) { err.textContent = (e as Error).message || 'No se pudo leer la planilla'; err.scrollIntoView({ block: 'center' }); }
      if (boton) { boton.textContent = textoBoton; boton.style.pointerEvents = ''; boton.style.opacity = ''; }
    }
  };

  if (tbl?.filas) {
    const verTabla = () => {
      let mal = 0, av = 0, ok = 0, tot = 0;
      tbl.filas!.forEach((f, j) => {
        const rv = revisarFila(f, tbl.filas!, rows), el = document.querySelector<HTMLElement>(`.rev[data-j="${j}"]`)!;
        const pendiente = !!f.dudas && !f.ok;
        el.className = 'rev' + (rv.mal ? ' mal' : rv.avisos.length || pendiente ? ' ojo' : '') + (pendiente ? ' duda' : '');
        el.querySelector('small')!.textContent = [pendiente ? `Duda de la IA: ${f.dudas}` : f.dudas && f.ok ? `Duda revisada: ${f.dudas}` : '', ...rv.avisos].filter(Boolean).join(' · ');
        if (rv.mal) mal++; else if (rv.avisos.length || pendiente) av++; else ok++;
        tot += pesoFila(f);
      });
      const dudas = tbl.filas!.filter((f) => f.dudas && !f.ok).length;
      $('#ts').innerHTML = `<div class="${mal || av ? 'aviso' : 'bien'}">Completas: ${ok} · con aviso: ${av} · por corregir: ${mal}${dudas ? ` · ${dudas} duda(s) sin revisar` : ''}. Peso total: ${kgs(redondo(tot))}</div>`;
      const cmp = document.getElementById('tcmp'); if (cmp) cmp.innerHTML = comparacion(tbl);
    };
    verTabla();
    const foto = document.getElementById('tfotoimg');
    if (foto) foto.onclick = () => foto.classList.toggle('grande');
    const olvidarComparacion = () => {
      if (!tbl.foto || !tbl.comparada) return;
      tbl.comparada = false;
      const c = document.getElementById('tcmpck') as HTMLInputElement | null; if (c) c.checked = false;
    };
    document.querySelectorAll<HTMLInputElement>('[data-tf]').forEach((inp) => (inp.oninput = () => { (tbl.filas![Number(inp.dataset.j)] as any)[inp.dataset.tf!] = inp.value; olvidarComparacion(); verTabla(); }));
    document.querySelectorAll<HTMLElement>('[data-tc]').forEach((b) => (b.onclick = () => { tbl.filas!.forEach((f) => { if (!f.color.trim()) f.color = b.dataset.tc!; }); tbl.comparada = false; paso2(); }));
    document.querySelectorAll<HTMLElement>('[data-tq]').forEach((b) => (b.onclick = () => { tbl.filas!.splice(Number(b.dataset.tq), 1); tbl.comparada = false; if (!tbl.filas!.length) cerrarTabla(); paso2(); }));
    document.querySelectorAll<HTMLElement>('[data-tok]').forEach((b) => (b.onclick = () => { const f = tbl.filas![Number(b.dataset.tok)]!; f.ok = true; paso2(); }));
    const ck = document.getElementById('tcmpck') as HTMLInputElement | null;
    if (ck) ck.onchange = () => { tbl.comparada = ck.checked; };
    $('#tx').onclick = () => { cerrarTabla(); paso2(); };
    $('#ta').onclick = protegido(() => {
      exigir(!tbl.filas!.some((f) => revisarFila(f, tbl.filas!, rows).mal), 'Corrija o quite las filas en rojo');
      exigir(!tbl.filas!.some((f) => f.dudas && !f.ok), 'Revise las filas con dudas: toque "Ya revisé esta fila: está bien"');
      if (tbl.foto) {
        const c = document.getElementById('tcmpck') as HTMLInputElement | null;
        tbl.comparada = !!c?.checked;
        exigir(tbl.comparada, 'Marque "Comparé la tabla con la foto" antes de agregar');
      }
      exigir(sumar || rows.length + tbl.filas!.length <= l.cabezas, `Con esa tabla pasaría de las ${l.cabezas} cabezas`);
      const nuevas = tbl.filas!.map((f) => ({ n: f.n.trim() || '-', color: normColor(f.color), peso: String(num(f.peso)) }));
      cerrarTabla();
      rows.push(...nuevas); K.ok[i] = false; paso2();
    }, '#trev .err');
  }
  $('#atras').onclick = () => { K.paso = 1; paso1(); };
  const editar = document.getElementById('editar');
  if (editar) editar.onclick = () => { K.paso = 1; paso1(); };
  $('#gc').onclick = protegido(async () => {
    exigir(!K.tabla?.filas, 'Hay una tabla sin agregar: agréguela o cancélela');
    exigir(!K.borrador.n.trim() && !K.borrador.peso.trim(), 'Hay un animal escrito sin agregar: toque "Agregar a la lista" o borre los campos');
    await guardar();
  }, '#errg');
}

async function guardar() {
  const r = calcular(), S = C.S!, loteId = uuid(), cambios: { tabla: any; fila: Fila }[] = [];
  const flete = K.flete ? centavosDe(K.flete) : 0;
  cambios.push({ tabla: 'compras_lote', fila: { id: loteId, organizacion_id: S.orgId, ...limpio({ finca_id: K.finca, nombre_lote: K.nombre.trim(), procedencia: K.procedencia.trim(), fecha_compra: K.fecha, flete_total: aPesos(Number.isNaN(flete) ? 0 : flete), documento_transporte: K.doc.trim(), observaciones: K.obs }), deleted_at: null } as Fila });
  let animales = 0;
  r.forEach((x, i) => {
    const rows = K.chap[i] ?? [], detId = uuid();
    const pesos = rows.map((c) => num(c.peso));
    if (rows.length === x.cabezas) {
      const dif = redondo(x.kg - pesos.reduce((a, b) => a + b, 0));
      exigir(dif === 0 || K.ok[i], `Los pesos de ${x.categoria} no cuadran con ${kgs(x.kg)}: corríjalos o marque "Dejar así"`);
      if (dif !== 0) {
        cambios.push({ tabla: 'auditoria_cambios', fila: { id: uuid(), organizacion_id: S.orgId, fecha: hoy(), que: K.nombre.trim(),
          antes: `animales ${kgs(redondo(x.kg - dif))}`, despues: `total pagado ${kgs(x.kg)}`, motivo: 'Diferencia de kg aceptada al comprar', deleted_at: null } as Fila });
      }
    }
    cambios.push({ tabla: 'compra_detalle_categoria', fila: { id: detId, organizacion_id: S.orgId, compra_lote_id: loteId, categoria: x.categoria, cabezas_compradas: x.cabezas, kg_totales_compra: x.kg,
      precio_kg_compra: aPesos(x.precioKg), flete_asignado: aPesos(x.fleteAsignado), precio_kg_finca: Math.round(x.precioKgFinca) / 100, valor_total_compra: aPesos(x.valorTotal), deleted_at: null } });
    if (!rows.length) return;
    const costos = rows.length === x.cabezas ? D.costearTodos({ cabezasCompradas: x.cabezas, kgCompra: x.kg, valorTotal: x.valorTotal }, pesos, 1) : D.costearCompra({ cabezasCompradas: x.cabezas, kgCompra: x.kg, valorTotal: x.valorTotal }, pesos).costos;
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
  if (!finanzas() && !chap.length) return;
  const fincasCon = (d: (typeof ds)[number]) => [...(M.bloque.get(d.id) ?? [])].filter(([, n]) => n > 0).map(([f]) => f);
  $('#vista').insertAdjacentHTML('beforeend', `<h2>Acciones</h2>
  ${completar.map((d) => `<div class="card" data-comp="${esc(d.id)}"><b>Completar datos · ${esc(d.cat)}</b><p class="sub">${d.kg === 0 ? 'Faltan los kg: sin ellos no se pueden poner chapetas. ' : ''}${d.valor === 0 ? 'Falta el valor (o déjelo en $0 si es cría). ' : ''}Las chapetas que ya tengan costo no se recalculan.</p>
    <label>Kg totales</label><input data-k inputmode="decimal" value="${d.kg || ''}" autocomplete="off">${plataCampo('v' + d.id, 'Valor total de la compra', d.valor ? String(d.valor / 100) : '0').replace('<input ', '<input data-v ')}<div class="err" role="alert"></div><button class="pri" data-gc>Guardar</button></div>`).join('')}
  ${chap.map((d) => { const f = fincasCon(d); return `<div class="card" data-ch="${esc(d.id)}"><b>Agregar chapeta · ${esc(d.cat)}</b> <span class="sub">quedan ${d.saldo.sinChapeta} sin chapeta</span>
    <label>Chapeta</label><input data-n autocomplete="off" autocapitalize="off"><label>Color</label>${chips('data-cc', colores(), '')}
    <div class="dos"><div><label>Peso de compra (si lo tiene)</label><input data-pc inputmode="decimal"></div><div><label>Peso de hoy (opcional)</label><input data-ph inputmode="decimal"></div></div>
    ${f.length > 1 ? `<label>Finca</label><select data-f>${f.map((x) => `<option value="${esc(x)}">${esc(M.fincaNombre(x))}</option>`).join('')}</select>` : ''}
    <p class="sub">Sin peso de compra se usa el promedio del lote y el peso de hoy queda como primer pesaje.</p><div class="err" role="alert"></div><button class="pri" data-ga>Agregar chapeta</button></div>`; }).join('')}
  ${puedeAnular ? `<div class="card"><b>Anular la compra</b><p class="sub">Solo se puede si no tiene animales ni movimientos.</p><button class="sec" id="anular" style="color:var(--bad)">Anular esta compra</button></div>` : ''}
  ${finanzas() ? (() => { const c = M.datos.compras.find((x) => x.id === loteId)!; return `<div class="card" data-editlote><b>Editar datos del lote</b><p class="sub">Nombre, fecha, procedencia, guía y observaciones.</p>
    <label for="eln">Nombre del lote</label><input id="eln" data-elf="nombre" value="${esc(c.nombre_lote)}" autocomplete="off">
    <div class="dos"><div><label for="elf">Fecha de compra</label><input id="elf" type="date" data-elf="fecha" value="${esc(c.fecha_compra)}"></div><div><label for="elp">Procedencia</label><input id="elp" data-elf="procedencia" value="${esc(c.procedencia ?? '')}" autocomplete="off"></div></div>
    <label for="eld">Guía de movilización</label><input id="eld" data-elf="documento" value="${esc(c.documento_transporte ?? '')}" autocomplete="off">
    <label for="elo">Observaciones</label><input id="elo" data-elf="observaciones" value="${esc(c.observaciones ?? '')}" autocomplete="off">
    <div class="err" role="alert"></div><button class="pri" data-elg>Guardar datos del lote</button></div>`; })() : ''}
  ${finanzas() ? `<div class="card"><b>Corregir datos de la compra</b><p class="sub">Cambie categoría, cabezas, kg o valor si hubo un error.</p>
    ${ds.map((d) => `<details style="margin-top:8px" data-edit="${esc(d.id)}"><summary><b>Editar ${esc(d.cat)}</b> <span class="sub">${d.comprados} cab · ${kgs(d.kg)} · ${plata(d.valor)}</span></summary>
      <label>Categoría</label>${chips('data-ecat', cats(), d.cat)}
      <div class="dos"><div><label>Cabezas</label><input data-ecab inputmode="numeric" value="${d.comprados}"></div><div><label>Kg totales</label><input data-ekg inputmode="decimal" value="${d.kg}"></div></div>
      ${plataCampo('ev' + d.id, 'Valor total', d.valor ? String(d.valor / 100) : '0').replace('<input ', '<input data-ev ')}
      <label>Motivo del cambio (obligatorio)</label><input data-emot autocomplete="off" placeholder="Ej. Ajuste de inventario">
      ${d.observ ? '<label class="check" style="margin-top:8px"><input type="checkbox" data-eres>Con esto queda resuelto el aviso</label>' : ''}
      <div class="err" role="alert"></div><button class="pri" data-egu>Guardar corrección</button></details>`).join('')}</div>` : ''}`);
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
    if (d.saldo.sinChapeta === 1 && !confirm(`Es la última cabeza sin chapeta. Recibe todo el valor que queda, ${plata(d.saldo.valorSinChapeta)}. ¿Confirmar y guardar?`)) return;
    const fincas = fincasCon(d), finca = k.querySelector<HTMLSelectElement>('[data-f]')?.value ?? fincas[0]; exigir(finca, 'No hay finca con cabezas sin chapeta de este lote');
    const id = uuid(), cambios: { tabla: any; fila: Fila }[] = [{ tabla: 'animales', fila: { id, organizacion_id: S.orgId, detalle_categoria_id: d.id, finca_inicial_id: finca!, numero: n, color: k.dataset.color || 'Sin especificar', categoria: d.cat, peso_ingreso: r.pesoIngreso, peso_estimado: r.pesoEstimado, costo_ingreso: aPesos(r.costoIngreso), deleted_at: null } }];
    if (r.pesoEstimado && ph) cambios.push({ tabla: 'pesajes_control', fila: { id: uuid(), organizacion_id: S.orgId, animal_id: id, fecha: hoy(), peso_kg: ph, nota: 'Peso al poner la chapeta', deleted_at: null } });
    const seq = await registrar(cambios);
    C.toast(`Chapeta ${n} agregada · costo ${plata(r.costoIngreso)}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); }); await C.cargar(); await C.pintar(); C.subir();
  })));
  document.querySelectorAll<HTMLElement>('[data-elg]').forEach((b) => (b.onclick = protegido(async () => {
    const box = b.closest<HTMLElement>('[data-editlote]')!, c = M.datos.compras.find((x) => x.id === loteId)!;
    const leer = (k: string) => box.querySelector<HTMLInputElement>(`[data-elf="${k}"]`)!.value.trim();
    const nombre = leer('nombre'), fecha = leer('fecha'), procedencia = leer('procedencia'), documento = leer('documento'), observaciones = leer('observaciones');
    exigir(nombre, 'Escriba el nombre del lote');
    exigir(fecha, 'Elija la fecha de compra');
    exigir(fecha <= hoy(), 'La fecha no puede ser futura');
    const antes = [c.nombre_lote, c.fecha_compra, c.procedencia].filter(Boolean).join(' · ');
    const despues = [nombre, fecha, procedencia].filter(Boolean).join(' · ');
    await registrar([
      { tabla: 'compras_lote', fila: { id: loteId, organizacion_id: S.orgId, nombre_lote: nombre, fecha_compra: fecha, procedencia: procedencia || null, documento_transporte: documento || null, observaciones: observaciones || null } as Fila },
      { tabla: 'auditoria_cambios', fila: { id: uuid(), organizacion_id: S.orgId, fecha: hoy(), que: `Lote ${nombre}`, antes, despues, motivo: 'Edición de datos del lote', deleted_at: null } as Fila },
    ]);
    C.toast('Datos del lote guardados'); await C.cargar(); await C.pintar(); C.subir();
  })));
  document.querySelectorAll<HTMLElement>('[data-ecat]').forEach((b) => (b.onclick = () => {
    const box = b.closest<HTMLElement>('[data-edit]')!;
    box.dataset.cat = b.dataset.ecat!;
    box.querySelectorAll('[data-ecat]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  document.querySelectorAll<HTMLInputElement>('[data-ev]').forEach((e) => (e.oninput = () => dineroEnVivo(e)));
  document.querySelectorAll<HTMLElement>('[data-egu]').forEach((b) => (b.onclick = protegido(async () => {
    const box = b.closest<HTMLElement>('[data-edit]')!, d = ds.find((x) => x.id === box.dataset.edit)!, fila = M.datos.detalles.find((x) => x.id === d.id)!;
    const cat = box.dataset.cat || d.cat, cab = num(box.querySelector<HTMLInputElement>('[data-ecab]')!.value), kg = num(box.querySelector<HTMLInputElement>('[data-ekg]')!.value);
    const valC = centavosDe(box.querySelector<HTMLInputElement>('[data-ev]')!.value), motivo = box.querySelector<HTMLInputElement>('[data-emot]')!.value.trim();
    const res = box.querySelector<HTMLInputElement>('[data-eres]')?.checked;
    exigir(Number.isInteger(cab) && cab > 0, 'Las cabezas deben ser un entero positivo');
    exigir(kg >= 0, 'Kg inválidos'); exigir(!Number.isNaN(valC) && valC >= 0, 'Escriba el valor (puede ser $0)');
    exigir(motivo, 'Escriba el motivo del cambio');

    const as = M.animales.filter((a) => a.detId === d.id);
    const salidas = [...M.datos.ventaDet, ...M.datos.bajas].filter((x) => !x.deleted_at && x.detalle_categoria_id === d.id);
    const s = D.calcularSaldo({ cabezasCompradas: cab, kgCompra: kg, valorTotal: valC }, as.map((a) => ({ id: a.id, pesoIngreso: a.pesoIngreso, costoIngreso: a.costo })),
      salidas.map((x) => ({ animalId: x.animal_id ?? undefined, cabezas: x.cantidad_cabezas, costo: Math.round(Number(x.costo_base_descontado) * 100) })));
    exigir(s.sinChapeta >= 0, 'Hay más animales con chapeta o salidas que esas cabezas');

    const cambios: { tabla: any; fila: Fila }[] = [];
    const cambiaVal = valC !== d.valor;
    if (cambiaVal && s.sinChapeta === 0 && as.length > 0) {
      exigir(!salidas.length, 'Esta compra ya tiene salidas y no quedan cabezas sin chapeta: no se puede cambiar el valor');
      const nuevosCostos = D.repartir(valC, as.map((a) => a.pesoIngreso));
      as.forEach((a, idx) => cambios.push({ tabla: 'animales', fila: { id: a.id, organizacion_id: S.orgId, costo_ingreso: aPesos(nuevosCostos[idx]!) } as Fila }));
    } else {
      exigir(s.valorSinChapeta >= 0 && s.valor >= 0, 'El valor es menor que lo ya asignado a chapetas y salidas');
    }

    const valor = aPesos(valC), flete = Number(fila.flete_asignado ?? 0);
    cambios.push({ tabla: 'compra_detalle_categoria', fila: { id: d.id, organizacion_id: S.orgId, categoria: cat, cabezas_compradas: cab, kg_totales_compra: kg,
      valor_total_compra: valor, precio_kg_compra: kg > 0 ? Math.round(((Math.max(0, valor - flete)) / kg) * 1e4) / 1e4 : 0,
      precio_kg_finca: kg > 0 ? Math.round((valor / kg) * 1e4) / 1e4 : 0 } as Fila });
    const loteRow = M.datos.compras.find((c) => c.id === loteId);
    const obsPrev = String(loteRow?.observaciones ?? '');
    const obsNew = res ? null : (obsPrev ? `${obsPrev} | ${hoy()}: ${motivo}` : `${hoy()}: ${motivo}`);
    cambios.push({ tabla: 'compras_lote', fila: { id: loteId, organizacion_id: S.orgId, observaciones: obsNew } as Fila });
    cambios.push({ tabla: 'auditoria_cambios', fila: { id: uuid(), organizacion_id: S.orgId, fecha: hoy(), que: d.lote,
      antes: `${d.cat}, ${d.comprados} cab, ${kgs(d.kg)}, ${plata(d.valor)}`,
      despues: `${cat}, ${cab} cab, ${kgs(kg)}, ${plata(valC)}`, motivo, deleted_at: null } as Fila });

    const seq = await registrar(cambios);
    C.toast('Corrección guardada', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await C.pintar(); C.subir();
  })));
  const an = document.getElementById('anular'); if (an) an.onclick = protegido(async () => {
    if (!confirm('¿Anular esta compra? Solo se puede si no tiene movimientos.')) return; const ahora = new Date().toISOString();
    const seq = await registrar([{ tabla: 'compras_lote', fila: { id: loteId, organizacion_id: S.orgId, deleted_at: ahora } }, ...ds.map((d) => ({ tabla: 'compra_detalle_categoria' as const, fila: { id: d.id, organizacion_id: S.orgId, deleted_at: ahora } }))]);
    C.toast('Compra anulada', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); }); await C.cargar(); C.ir('lotes'); C.subir();
  });
  void nf;
}
