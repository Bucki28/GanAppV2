// Vender (por chapeta o en bloque), historial de ventas y anulación.
import * as D from '../dominio.ts';
import { registrar, uuid, deshacerOp, type Fila } from './db.ts';
import { C, finanzas } from './contexto.ts';
import { $, esc, plata, kgs, hoy, num, dineroEnVivo, formato, centavosDe, aPesos, exigir, nf } from './util.ts';
import { disponibles, aCent } from './modelo.ts';

interface Bloque { detId: string; fincaId: string; n: string; peso: string }
const nueva = () => ({ destino: '', nombre: '', fecha: hoy(), doc: '', modo: 'chapeta' as 'chapeta' | 'bloque', items: [] as { id: string; peso: string }[], bloques: [] as Bloque[], precios: {} as Record<string, string>, q: '', det: '' });
let W = nueva();
const protegido = (fn: () => void | Promise<void>) => async () => { try { document.querySelectorAll('.err').forEach((m) => (m.textContent = '')); await fn(); } catch (e) { const m = $('.err'); if (m) { m.textContent = (e as Error).message; m.scrollIntoView({ block: 'center' }); } else alert((e as Error).message); } };
const pesoSugerido = (id: string) => { const p = (C.M!.datos.pesajes ?? []).filter((x) => x.animal_id === id && !x.deleted_at).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).at(-1); return p ? String(p.peso_kg) : String(C.M!.porId.get(id)?.pesoIngreso ?? ''); };
/** Último precio por kg con que se vendió cada categoría (para sugerirlo). */
function sugerido(cat: string): string {
  const M = C.M!, ventas = new Map(M.datos.ventas.filter((v) => !v.deleted_at).map((v) => [v.id, v.fecha_venta as string])), det = new Map(M.datos.detalles.map((d) => [d.id, d.categoria as string]));
  const l = M.datos.ventaDet.filter((x) => !x.deleted_at && ventas.has(x.venta_id) && det.get(x.detalle_categoria_id) === cat && Number(x.precio_kg_venta) > 0).sort((a, b) => ventas.get(b.venta_id)!.localeCompare(ventas.get(a.venta_id)!))[0];
  return l ? String(Math.round(Number(l.precio_kg_venta))) : '';
}

/** Arma las líneas de la venta con las reglas de costo (chapeta: costo exacto; bloque: proporcional del bloque). */
function armarLineas() {
  const M = C.M!, out: { fila: Omit<Fila, 'id' | 'organizacion_id' | 'venta_id'>; l: D.LineaVenta }[] = [];
  const saldos = new Map<string, D.Saldo>(), usadas = new Map<string, number>();
  for (const it of W.items) {
    const a = M.porId.get(it.id); exigir(a && a.estado === 'Disponible', 'Una de las chapetas ya no está disponible');
    const peso = num(it.peso); exigir(peso > 0, `Escriba el peso de salida de la chapeta ${a!.numero}`);
    const precio = centavosDe(W.precios[a!.cat] ?? ''); exigir(!Number.isNaN(precio), `Escriba el precio por kg de ${a!.cat}`);
    const l: D.LineaVenta = { cabezas: 1, pesoSalida: peso, precioKg: precio, costo: a!.costo };
    out.push({ l, fila: { detalle_categoria_id: a!.detId, finca_id: a!.fincaId, animal_id: a!.id, cantidad_cabezas: 1 } });
  }
  for (const b of W.bloques) {
    const d = M.detalles.find((x) => x.id === b.detId)!, n = Number(b.n), peso = num(b.peso);
    exigir(Number.isInteger(n) && n > 0, `Escriba cuántas cabezas salen del bloque ${d.cat} de ${d.lote}`); exigir(peso > 0, `Escriba el peso total del bloque ${d.cat} de ${d.lote}`);
    const clave = b.detId + '|' + b.fincaId, hay = (M.bloque.get(b.detId)?.get(b.fincaId) ?? 0) - (usadas.get(clave) ?? 0);
    exigir(n <= hay, `Solo hay ${Math.max(0, hay)} cabezas sin chapeta de ${d.cat} (${d.lote}) en ${M.fincaNombre(b.fincaId)}`);
    const precio = centavosDe(W.precios[d.cat] ?? ''); exigir(!Number.isNaN(precio), `Escriba el precio por kg de ${d.cat}`);
    const s = saldos.get(b.detId) ?? d.saldo, costo = D.costoBloque(s, n);
    saldos.set(b.detId, { ...s, sinChapeta: s.sinChapeta - n, valorSinChapeta: s.valorSinChapeta - costo, disponibles: s.disponibles - n, valor: s.valor - costo }); usadas.set(clave, (usadas.get(clave) ?? 0) + n);
    out.push({ l: { cabezas: n, pesoSalida: peso, precioKg: precio, costo }, fila: { detalle_categoria_id: b.detId, finca_id: b.fincaId, cantidad_cabezas: n } });
  }
  exigir(out.length, 'Agregue al menos un animal o un bloque'); return out;
}
const catsEnCarro = () => [...new Set([...W.items.map((i) => C.M!.porId.get(i.id)?.cat), ...W.bloques.map((b) => C.M!.detalles.find((d) => d.id === b.detId)?.cat)].filter(Boolean) as string[])];

export async function vender() {
  if (!finanzas()) { $('#vista').innerHTML = '<h1>Vender</h1><div class="aviso">Solo el propietario y el administrador registran ventas.</div>'; return; }
  const M = C.M!, fincas = M.datos.fincas.filter((f) => !f.deleted_at);
  const enCarro = new Set(W.items.map((i) => i.id)), disp = disponibles(M).filter((a) => !enCarro.has(a.id));
  const res = D.buscarAnimales(disp.map((a) => ({ ...a, estado: 'Disponible' })), { numero: W.q }).slice(0, W.q ? 12 : 0) as unknown as typeof disp;
  const bloques = M.detalles.filter((d) => d.saldo.sinChapeta > 0 && d.kg >= 0);
  $('#vista').innerHTML = `<h1>Vender</h1><button class="sec" data-ir="ventas" style="margin-top:0">Ver historial de ventas</button>
  <div class="card"><label for="vd">Comprador o destino</label><input id="vd" autocomplete="off" value="${esc(W.destino)}" placeholder="Ej.: Bogotá 19Nov26"><div class="dos"><div><label for="vf">Fecha</label><input id="vf" type="date" value="${esc(W.fecha)}"></div><div><label for="vg">Guía (opcional)</label><input id="vg" autocomplete="off" value="${esc(W.doc)}"></div></div></div>
  <div class="chips"><button data-modo="chapeta" class="${W.modo === 'chapeta' ? 'on' : ''}">Por chapeta</button><button data-modo="bloque" class="${W.modo === 'bloque' ? 'on' : ''}">En bloque (sin chapeta)</button></div>
  ${W.modo === 'chapeta' ? `<label for="vq">Buscar chapeta (use ? por letra ilegible)</label><input id="vq" autocomplete="off" autocapitalize="off" value="${esc(W.q)}"><div id="vres">${res.map((a) => `<button class="fila" data-add="${esc(a.id)}"><span class="arete">${esc(a.numero)}</span><span>${esc(a.color)} · ${esc(a.cat)}<br><span class="sub">${esc(a.lote)}</span></span><b class="n">+ Agregar</b></button>`).join('') || (W.q ? '<p class="sub">Sin coincidencias.</p>' : '')}</div>`
  : `<p class="sub">Elija el lote del que salen las cabezas sin chapeta.</p>${bloques.map((d) => `<button class="fila ${W.det === d.id ? 'on' : ''}" data-det="${esc(d.id)}"><span>${esc(d.lote)} · ${esc(d.cat)}<br><span class="sub">${d.saldo.sinChapeta} sin chapeta · ${plata(d.saldo.valorSinChapeta)}</span></span><b class="n">${d.saldo.sinChapeta}</b></button>`).join('') || '<p class="sub">No hay cabezas sin chapeta.</p>'}
  ${W.det ? (() => { const d = M.detalles.find((x) => x.id === W.det)!, fs = [...(M.bloque.get(W.det) ?? [])].filter(([, n]) => n > 0); return `<div class="card"><b>${esc(d.lote)} · ${esc(d.cat)}</b>${fs.length > 1 ? `<label>Finca de salida</label><select id="bf">${fs.map(([f, n]) => `<option value="${esc(f)}">${esc(M.fincaNombre(f))} (${n})</option>`).join('')}</select>` : ''}<div class="dos"><div><label>Cabezas</label><input id="bn" inputmode="numeric" autocomplete="off"></div><div><label>Peso total (kg)</label><input id="bp" inputmode="decimal" autocomplete="off"></div></div><div class="err" role="alert"></div><button class="pri" id="badd">Agregar al carro</button></div>`; })() : ''}`}
  <h2>En esta venta</h2><div id="carro"></div><div id="precios"></div><div id="resumen"></div><div class="err" role="alert"></div>
  <button class="pri" id="conf">Confirmar venta</button>`;
  void fincas;
  const leer = () => { W.destino = $<HTMLInputElement>('#vd').value; W.fecha = $<HTMLInputElement>('#vf').value; W.doc = $<HTMLInputElement>('#vg').value; };
  document.querySelectorAll<HTMLInputElement>('#vd,#vf,#vg').forEach((e) => (e.oninput = leer));
  document.querySelectorAll<HTMLElement>('[data-modo]').forEach((b) => (b.onclick = () => { leer(); W.modo = b.dataset.modo as 'chapeta' | 'bloque'; void vender(); }));
  const q = document.getElementById('vq') as HTMLInputElement | null; if (q) q.oninput = () => { W.q = q.value; leer(); void vender().then(() => { const n = $<HTMLInputElement>('#vq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); };
  document.querySelectorAll<HTMLElement>('[data-add]').forEach((b) => (b.onclick = () => { leer(); W.items.push({ id: b.dataset.add!, peso: pesoSugerido(b.dataset.add!) }); W.q = ''; void vender(); }));
  document.querySelectorAll<HTMLElement>('[data-det]').forEach((b) => (b.onclick = () => { leer(); W.det = b.dataset.det!; void vender(); }));
  const add = document.getElementById('badd'); if (add) add.onclick = protegido(() => { leer(); const d = M.detalles.find((x) => x.id === W.det)!, fs = [...(M.bloque.get(W.det) ?? [])].filter(([, n]) => n > 0);
    const f = ($('#bf') as HTMLSelectElement | null)?.value ?? fs[0]?.[0]; exigir(f, 'No hay finca con cabezas sin chapeta');
    const n = $<HTMLInputElement>('#bn').value, p = $<HTMLInputElement>('#bp').value; exigir(Number(n) > 0 && num(p) > 0, 'Escriba las cabezas y el peso total');
    W.bloques.push({ detId: d.id, fincaId: f!, n, peso: p }); W.det = ''; void vender(); });
  const pintarCarro = () => {
    $('#carro').innerHTML = W.items.map((it, i) => { const a = M.porId.get(it.id)!; return `<div class="fila"><span class="arete">${esc(a.numero)}</span><span>${esc(a.color)} · ${esc(a.cat)}<br><span class="sub">costo ${plata(a.costo)}</span></span><input data-ip="${i}" inputmode="decimal" value="${esc(it.peso)}" style="width:90px" aria-label="Peso de salida"><button data-qi="${i}" aria-label="Quitar" style="min-width:40px;min-height:40px;padding:0;color:var(--bad)">×</button></div>`; }).join('')
      + W.bloques.map((b, i) => { const d = M.detalles.find((x) => x.id === b.detId)!; return `<div class="fila"><span><b>${esc(b.n)} cab sin chapeta</b><br><span class="sub">${esc(d.lote)} · ${esc(d.cat)}</span></span><input data-bp="${i}" inputmode="decimal" value="${esc(b.peso)}" style="width:90px" aria-label="Peso total"><button data-qb="${i}" aria-label="Quitar" style="min-width:40px;min-height:40px;padding:0;color:var(--bad)">×</button></div>`; }).join('') || '<p class="sub">Todavía no hay nada.</p>';
    $('#precios').innerHTML = catsEnCarro().map((c) => { if (W.precios[c] === undefined) W.precios[c] = sugerido(c); return `<label for="pc${c}">Precio por kg · ${esc(c)}</label><input id="pc${c}" data-pc="${esc(c)}" data-money inputmode="numeric" autocomplete="off" placeholder="$0" value="${formato(W.precios[c])}">`; }).join('');
    document.querySelectorAll<HTMLInputElement>('[data-ip]').forEach((e) => (e.oninput = () => { W.items[Number(e.dataset.ip)]!.peso = e.value; resumen(); }));
    document.querySelectorAll<HTMLInputElement>('[data-bp]').forEach((e) => (e.oninput = () => { W.bloques[Number(e.dataset.bp)]!.peso = e.value; resumen(); }));
    document.querySelectorAll<HTMLInputElement>('[data-pc]').forEach((e) => (e.oninput = () => { dineroEnVivo(e); W.precios[e.dataset.pc!] = e.value; resumen(); }));
    document.querySelectorAll<HTMLElement>('[data-qi]').forEach((b) => (b.onclick = () => { leer(); W.items.splice(Number(b.dataset.qi), 1); void vender(); }));
    document.querySelectorAll<HTMLElement>('[data-qb]').forEach((b) => (b.onclick = () => { leer(); W.bloques.splice(Number(b.dataset.qb), 1); void vender(); }));
  };
  const resumen = () => { try { const r = D.resumirVenta(armarLineas().map((x) => x.l)); $('#resumen').innerHTML = `<div class="card"><b>Resumen</b>${[['Cabezas', String(r.cabezas)], ['Kg', kgs(r.kg)], ['Venta', plata(r.ingresoBruto)], ['Costo base', plata(r.costoBase)], [r.utilidad < 0 ? 'Pérdida' : 'Utilidad', plata(r.utilidad)]].map(([t, v]) => `<div class="par"><span>${t}</span><b>${v}</b></div>`).join('')}<p class="sub">Los gastos (flete de salida, comisiones) se registran aparte y no se restan aquí.</p></div>`; } catch (e) { $('#resumen').innerHTML = `<p class="sub">${esc((e as Error).message)}</p>`; } };
  pintarCarro(); resumen();
  $('#conf').onclick = protegido(async () => {
    leer(); exigir(W.destino.trim(), 'Escriba el comprador o destino'); exigir(W.fecha, 'Elija la fecha');
    const L = armarLineas(), S = C.S!, ventaId = uuid(), r = D.resumirVenta(L.map((x) => x.l));
    if (!confirm(`¿Confirmar la venta de ${r.cabezas} cabezas por ${plata(r.ingresoBruto)}?`)) return;
    const filas: { tabla: any; fila: Fila }[] = [{ tabla: 'ventas', fila: { id: ventaId, organizacion_id: S.orgId, nombre_venta: W.nombre.trim() || W.destino.trim(), comprador_destino: W.destino.trim(), fecha_venta: W.fecha, ...(W.doc.trim() ? { documento_transporte: W.doc.trim() } : {}), deleted_at: null } }];
    for (const x of L) filas.push({ tabla: 'venta_detalle', fila: { id: uuid(), organizacion_id: S.orgId, venta_id: ventaId, ...x.fila, peso_salida_total: x.l.pesoSalida, precio_kg_venta: aPesos(x.l.precioKg), valor_venta: aPesos(D.liquidarLinea(x.l).valorVenta), costo_base_descontado: aPesos(x.l.costo), deleted_at: null } as Fila });
    const seq = await registrar(filas); const destino = W.destino.trim(); const precios = W.precios; W = nueva(); W.precios = precios; await C.cargar();
    C.toast(`Venta guardada: ${destino} · ${r.cabezas} cab · utilidad ${plata(r.utilidad)}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    C.ir('venta', { id: ventaId }); C.subir();
  });
}

// ---------------- historial ----------------
function resumenDe(ventaId: string) {
  const l = C.M!.datos.ventaDet.filter((x) => x.venta_id === ventaId && !x.deleted_at);
  const ingreso = l.reduce((n, x) => n + aCent(x.valor_venta), 0), costo = l.reduce((n, x) => n + aCent(x.costo_base_descontado), 0);
  return { lineas: l, cabezas: l.reduce((n, x) => n + x.cantidad_cabezas, 0), kg: l.reduce((n, x) => n + Number(x.peso_salida_total), 0), ingreso, costo, utilidad: ingreso - costo };
}
const pct = (u: number, c: number) => (c ? ((u / c) * 100).toFixed(1).replace('.', ',') + ' %' : '—');
export async function ventas() {
  const l = C.M!.datos.ventas.filter((v) => !v.deleted_at).sort((a, b) => String(b.fecha_venta).localeCompare(String(a.fecha_venta)) || b.id.localeCompare(a.id));
  $('#vista').innerHTML = `<h1>Ventas</h1>${finanzas() ? '<button class="sec" data-ir="vender" style="margin-top:0">Registrar una venta</button>' : ''}<p class="sub">${l.length} ventas, de la más reciente a la más antigua.</p>
  ${l.map((v) => { const r = resumenDe(v.id); return `<button class="fila" data-vt="${esc(v.id)}"><span><b>${esc(v.nombre_venta)}</b><br><span class="sub">${esc(v.fecha_venta)} · ${r.cabezas} cab · ${kgs(r.kg)}<br>${r.ingreso ? 'Venta ' + plata(r.ingreso) + ' · ' + (r.utilidad < 0 ? 'pérdida ' : 'utilidad ') + plata(r.utilidad) : 'Sin precio registrado'}</span></span><b class="n">${r.cabezas}</b></button>`; }).join('') || '<p class="sub">No hay ventas.</p>'}`;
  document.querySelectorAll<HTMLElement>('[data-vt]').forEach((b) => (b.onclick = () => C.ir('venta', { id: b.dataset.vt })));
}
export async function venta(id: string) {
  const M = C.M!, v = M.datos.ventas.find((x) => x.id === id && !x.deleted_at); if (!v) return C.ir('ventas');
  const r = resumenDe(id), sinPrecio = r.lineas.every((x) => !Number(x.valor_venta));
  $('#vista').innerHTML = `<button class="sec" data-ir="ventas" style="margin-top:0">Todas las ventas</button><h1>${esc(v.nombre_venta)}</h1><p class="sub">${esc(v.fecha_venta)}${v.comprador_destino ? ' · ' + esc(v.comprador_destino) : ''}${v.documento_transporte ? ' · guía ' + esc(v.documento_transporte) : ''}</p>
  ${sinPrecio ? '<div class="aviso">Esta venta no tiene precio ni costo (venta histórica cargada con el inventario).</div>' : ''}
  <div class="card">${[['Cabezas', String(r.cabezas)], ['Kg vendidos', kgs(r.kg)], ['Venta', plata(r.ingreso)], ['Costo base', plata(r.costo)], [r.utilidad < 0 ? 'Pérdida' : 'Utilidad', plata(r.utilidad)], ['Rentabilidad', pct(r.utilidad, r.costo)]].map(([t, x]) => `<div class="par"><span>${t}</span><b>${x}</b></div>`).join('')}</div>
  <h2>Animales (${r.lineas.length} líneas)</h2>${r.lineas.map((x) => { const a = x.animal_id ? M.porId.get(x.animal_id) : null, d = M.detalles.find((y) => y.id === x.detalle_categoria_id); const u = aCent(x.valor_venta) - aCent(x.costo_base_descontado);
    return `<${a ? `button data-a="${esc(a.id)}"` : 'div'} class="fila"><span class="arete">${esc(a ? a.numero : x.cantidad_cabezas + ' cab')}</span><span>${a ? esc(a.color) + ' · ' + esc(a.cat) : 'Sin chapeta · ' + esc(d?.cat ?? '')}<br><span class="sub">${esc(d?.lote ?? '')} · ${Number(x.valor_venta) ? (u < 0 ? 'pérdida ' : 'utilidad ') + plata(u) : 'sin precio'}</span></span><b class="n">${kgs(Number(x.peso_salida_total))}</b></${a ? 'button' : 'div'}>`; }).join('')}
  ${finanzas() ? '<button class="sec" id="anv" style="color:var(--bad)">Anular esta venta</button><div class="err" role="alert"></div>' : ''}`;
  document.querySelectorAll<HTMLElement>('[data-a]').forEach((b) => (b.onclick = () => C.ir('animal', { id: b.dataset.a })));
  const an = document.getElementById('anv'); if (an) an.onclick = protegido(async () => {
    if (!confirm('¿Anular esta venta? Los animales vuelven al inventario.')) return; const ahora = new Date().toISOString(), S = C.S!;
    const seq = await registrar([{ tabla: 'ventas', fila: { id, organizacion_id: S.orgId, deleted_at: ahora } }, ...r.lineas.map((x) => ({ tabla: 'venta_detalle' as const, fila: { id: x.id, organizacion_id: S.orgId, deleted_at: ahora } }))]);
    C.toast('Venta anulada', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); }); await C.cargar(); C.ir('ventas'); C.subir();
  });
  void nf;
}
