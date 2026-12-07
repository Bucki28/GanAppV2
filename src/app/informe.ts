// Informe de métricas: inventario, ventas, gastos, producción, tendencia y alertas.
// Todo se calcula en memoria con los datos ya cargados; no toca la base.
import * as D from '../dominio.ts';
import { C } from './contexto.ts';
import { $, esc, plata, kgs, nf, nf1, hoy, chips, par, dato } from './util.ts';
import { disponibles, fincasActivas, catsActivas, aCent, gdpAnimal, type AnimalV } from './modelo.ts';
import { calcularEstadisticas } from './movimientos.ts';
import { rotuloMotivo } from './bajas.ts';

const PERIODOS = ['7', '30', '90', '365'];
let dias = 30;

const suma = (l: number[]) => l.reduce((a, b) => a + b, 0);
const prom = (l: number[]) => (l.length ? suma(l) / l.length : null);
const n1 = (n: number | null) => (n == null ? '—' : n.toFixed(1).replace('.', ','));
const n2 = (n: number | null) => (n == null ? '—' : n.toFixed(2).replace('.', ','));

function desdeHace(n: number): string {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}
const enPeriodo = (fecha: unknown, desde: string, hasta: string) => {
  const f = String(fecha ?? '');
  return !!f && f >= desde && f <= hasta;
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export async function informe() {
  const M = C.M!, S = C.S!;
  const hasta = hoy(), desde = desdeHace(dias);
  const disp = disponibles(M);

  // Último peso conocido de cada animal (o el de ingreso si nunca se pesó).
  const pesos = new Map<string, { fecha: string; kg: number }[]>();
  for (const p of M.datos.pesajes) {
    if (p.deleted_at || !p.animal_id) continue;
    const l = pesos.get(p.animal_id) ?? [];
    l.push({ fecha: String(p.fecha), kg: Number(p.peso_kg) });
    pesos.set(p.animal_id, l);
  }
  const ultimo = (a: AnimalV) => {
    const l = pesos.get(a.id);
    return l?.length ? l.reduce((u, x) => (x.fecha >= u.fecha ? x : u), l[0]!) : { fecha: '', kg: a.pesoIngreso };
  };

  const gdps = disp.map((a) => gdpAnimal(a, pesos.get(a.id) ?? []).valor).filter((x): x is number => x != null);
  const gdpProm = prom(gdps);
  const sinChapeta = M.detalles.reduce((n, d) => n + d.saldo.sinChapeta, 0);
  const valorCabeza = M.cabezas > 0 ? M.valor / M.cabezas : 0;

  // Inventario por categoría. Los kg del bloque sin chapeta se estiman con el promedio del lote.
  const porCat = new Map<string, { disp: number; con: number; kg: number; valor: number }>();
  for (const d of M.detalles) {
    const x = porCat.get(d.cat) ?? { disp: 0, con: 0, kg: 0, valor: 0 };
    x.disp += d.saldo.disponibles; x.valor += d.saldo.valor;
    if (d.saldo.sinChapeta > 0 && d.comprados > 0) x.kg += d.saldo.sinChapeta * (d.kg / d.comprados);
    porCat.set(d.cat, x);
  }
  for (const a of disp) {
    const x = porCat.get(a.cat) ?? { disp: 0, con: 0, kg: 0, valor: 0 };
    x.con++; x.kg += ultimo(a).kg;
    porCat.set(a.cat, x);
  }
  const kgEnPie = suma([...porCat.values()].map((x) => x.kg));
  const ordenCat = catsActivas(M).map((c) => String(c.codigo));
  const idxCat = (c: string) => { const i = ordenCat.indexOf(c); return i < 0 ? 99 : i; };
  const filasCat = [...porCat.entries()].filter(([, x]) => x.disp || x.valor || x.con)
    .sort((a, b) => idxCat(a[0]) - idxCat(b[0]) || a[0].localeCompare(b[0]));

  // Inventario y gastos por finca.
  const gastosPer = M.datos.gastos.filter((g) => !g.deleted_at && enPeriodo(g.fecha, desde, hasta));
  const gastosFinca = new Map<string, number>();
  for (const g of gastosPer) if (g.finca_id) gastosFinca.set(g.finca_id, (gastosFinca.get(g.finca_id) ?? 0) + aCent(g.valor));
  const fincas = fincasActivas(M);
  const filasFinca = fincas.map((f) => {
    const id = String(f.id);
    const con = disp.filter((a) => a.fincaId === id).length;
    return { nombre: String(f.nombre), con, sin: M.sinChapetaPorFinca.get(id) ?? 0, gastos: gastosFinca.get(id) ?? 0 };
  }).filter((f) => f.con || f.sin || f.gastos);

  // Ventas del periodo.
  const ventasPer = M.datos.ventas.filter((v) => !v.deleted_at && enPeriodo(v.fecha_venta, desde, hasta));
  const idsV = new Set(ventasPer.map((v) => v.id));
  const ventaPorId = new Map(ventasPer.map((v) => [v.id, v]));
  const lineas = M.datos.ventaDet.filter((x) => !x.deleted_at && idsV.has(x.venta_id));
  const cabV = suma(lineas.map((x) => Number(x.cantidad_cabezas ?? 0)));
  const kgV = suma(lineas.map((x) => Number(x.peso_salida_total ?? 0)));
  const ingresoV = suma(lineas.map((x) => aCent(x.valor_venta)));
  const costoV = suma(lineas.map((x) => aCent(x.costo_base_descontado)));
  const utilV = ingresoV - costoV;
  const margen = ingresoV > 0 ? (utilV / ingresoV) * 100 : null;
  const precioKg = kgV > 0 ? ingresoV / kgV : null;
  const est = calcularEstadisticas(lineas.map((x) => {
    const a = x.animal_id ? M.porId.get(x.animal_id) : null;
    const v = ventaPorId.get(x.venta_id);
    const det = M.detalles.find((d) => d.id === x.detalle_categoria_id);
    return { kc: a ? a.pesoIngreso : null, kv: Number(x.peso_salida_total), fc: det?.fecha ?? '', fv: v ? String(v.fecha_venta) : '',
      costo: aCent(x.costo_base_descontado), venta: Number(x.valor_venta) ? aCent(x.valor_venta) : null };
  }));

  // Bajas del periodo.
  const bajasPer = M.datos.bajas.filter((b) => !b.deleted_at && enPeriodo(b.fecha, desde, hasta));
  const cabB = suma(bajasPer.map((b) => Number(b.cantidad_cabezas ?? 0)));
  const costoB = suma(bajasPer.map((b) => aCent(b.costo_base_descontado)));
  const porMotivo = new Map<string, number>();
  for (const b of bajasPer) { const m = rotuloMotivo(String(b.motivo)); porMotivo.set(m, (porMotivo.get(m) ?? 0) + Number(b.cantidad_cabezas ?? 0)); }

  // Gastos y abonos del periodo.
  const resG = D.resumirGastos(gastosPer.map((g) => ({ tipo: String(g.tipo), valor: aCent(g.valor) })));
  const abonado = suma(M.datos.abonos.filter((a) => !a.deleted_at && enPeriodo(a.fecha, desde, hasta)).map((a) => aCent(a.valor)));

  // Producción del periodo.
  const regsPer = M.datos.registros.filter((r) => !r.deleted_at && enPeriodo(r.fecha, desde, hasta));
  const leche = suma(regsPer.filter((r) => r.tipo === 'Leche').map((r) => Number(r.cantidad ?? 0)));
  const partos = regsPer.filter((r) => r.tipo === 'Parto').length;
  const sanidad = regsPer.filter((r) => r.tipo === 'Sanidad').length;

  // Tendencia de los últimos 6 meses.
  const base = new Date(); base.setMinutes(base.getMinutes() - base.getTimezoneOffset()); base.setDate(1);
  const buckets = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(base.getFullYear(), base.getMonth() - (5 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { key, label: `${MESES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, ventas: 0, utilidad: 0, gastos: 0 };
  });
  const bmap = new Map(buckets.map((b) => [b.key, b]));
  const mesVenta = new Map(M.datos.ventas.filter((v) => !v.deleted_at).map((v) => [v.id, String(v.fecha_venta).slice(0, 7)]));
  for (const x of M.datos.ventaDet) {
    if (x.deleted_at) continue;
    const b = bmap.get(mesVenta.get(x.venta_id) ?? ''); if (!b) continue;
    b.ventas += aCent(x.valor_venta); b.utilidad += aCent(x.valor_venta) - aCent(x.costo_base_descontado);
  }
  for (const g of M.datos.gastos) {
    if (g.deleted_at) continue;
    const b = bmap.get(String(g.fecha).slice(0, 7)); if (b) b.gastos += aCent(g.valor);
  }

  // Alertas.
  const lotesIncompletos = new Set(M.detalles.filter((d) => d.kg === 0 || d.valor === 0).map((d) => d.loteId));
  const porRevisar = new Set(M.detalles.filter((d) => d.observ?.trim()).map((d) => d.loteId));
  const limitePeso = desdeHace(90);
  const sinPesaje = disp.filter((a) => {
    const u = ultimo(a);
    if (u.fecha) return u.fecha < limitePeso;
    // Sin pesajes: solo alertar si ya lleva más de 90 días en la finca.
    return !a.fechaCompra || D.diasEntre(a.fechaCompra, hasta) > 90;
  }).length;

  const alerta = (n: number, texto: string, ir?: string) => ir
    ? `<button class="fila" data-ir="${ir}"><span>${texto}</span><b class="n">${nf.format(n)}</b></button>`
    : `<div class="fila"><span>${texto}</span><b class="n">${nf.format(n)}</b></div>`;
  const totalAlertas = lotesIncompletos.size + porRevisar.size + sinPesaje + sinChapeta;

  const rango = dias === 365 ? 'último año' : `últimos ${dias} días`;

  $('#vista').innerHTML = `<button class="enlace" data-ir="mas">← Volver a Más</button>
  <div class="paso-cab"><div><p class="kicker">Métricas</p><h1>Informe</h1></div><span class="pastilla">${rango}</span></div>
  <p class="sub">${esc(S.orgNombre)} · desde ${esc(desde)}</p>
  ${chips('data-per', PERIODOS, String(dias), (x) => (x === '365' ? 'Año' : x + ' días'))}

  <h2>Inventario</h2>
  <div class="hero"><div class="sub">Cabezas en inventario</div><div class="num">${nf.format(M.cabezas)}</div><div class="sub">${nf.format(M.cabezas - sinChapeta)} con chapeta · ${nf.format(sinChapeta)} sin chapeta</div><div class="big" style="margin-top:10px">${plata(M.valor)}</div><div class="sub">valor del inventario (costo)</div></div>
  <div class="dos" style="margin-top:8px">${dato('Valor por cabeza', plata(valorCabeza))}${dato('Kg en pie', kgs(Math.round(kgEnPie * 10) / 10))}</div>
  <div class="dos" style="margin-top:8px">${dato('GDP promedio', gdpProm == null ? '—' : n2(gdpProm) + ' kg/día')}${dato('Animales sin chapeta', nf.format(sinChapeta))}</div>
  <p class="sub" style="margin-top:6px">Los kg incluyen una estimación del ganado sin chapeta (promedio del lote).</p>

  <h2>Inventario por categoría</h2>
  <div class="card tabla-caja"><table class="tabla"><thead><tr><th>Categoría</th><th>Disp.</th><th>Con chapeta</th><th>Kg</th><th>Valor</th></tr></thead><tbody>
    ${filasCat.map(([c, x]) => `<tr><td><b>${esc(c)}</b></td><td>${nf.format(x.disp)}</td><td>${nf.format(x.con)}</td><td>${kgs(Math.round(x.kg))}</td><td>${plata(x.valor)}</td></tr>`).join('') || '<tr><td colspan="5" class="sub">Sin animales.</td></tr>'}
  </tbody></table></div>

  ${fincas.length > 1 ? `<h2>Inventario por finca</h2>
  <div class="card tabla-caja"><table class="tabla"><thead><tr><th>Finca</th><th>Con chapeta</th><th>Sin chapeta</th><th>Gastos periodo</th></tr></thead><tbody>
    ${filasFinca.map((f) => `<tr><td>${esc(f.nombre)}</td><td>${nf.format(f.con)}</td><td>${nf.format(f.sin)}</td><td>${plata(f.gastos)}</td></tr>`).join('') || '<tr><td colspan="4" class="sub">Sin datos.</td></tr>'}
  </tbody></table></div>` : ''}

  <h2>Ventas del periodo</h2>
  <div class="dos">${dato('Cabezas vendidas', nf.format(cabV))}${dato('Kg vendidos', kgs(Math.round(kgV * 10) / 10))}</div>
  <div class="dos" style="margin-top:8px">${dato('Ingresos', plata(ingresoV))}${dato('Utilidad', plata(utilV))}</div>
  <div class="card">${par('Costo de lo vendido', plata(costoV))}${par('Margen', margen == null ? '—' : n1(margen) + ' %')}${par('Precio promedio por kg', precioKg == null ? '—' : plata(precioKg))}${par('GDP de los vendidos', est.gdp == null ? '—' : n2(est.gdp) + ' kg/día')}${par('Kg ganados (prom.)', est.ganados == null ? '—' : n1(est.ganados) + ' kg')}${par('Días en finca (prom.)', est.dias == null ? '—' : Math.round(est.dias) + ' días')}</div>

  ${bajasPer.length ? `<h2>Bajas del periodo</h2>
  <div class="dos">${dato('Cabezas', nf.format(cabB))}${dato('Costo perdido', plata(costoB))}</div>
  <div class="card">${[...porMotivo].sort((a, b) => b[1] - a[1]).map(([m, n]) => par(m, nf.format(n) + ' cab')).join('')}</div>` : ''}

  <h2>Gastos del periodo</h2>
  <div class="dos">${dato('Gastos', plata(resG.total))}${dato('Abonado', plata(abonado))}</div>
  ${resG.porTipo.size ? `<div class="card">${[...resG.porTipo].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, v]) => par(t, plata(v))).join('')}</div>` : '<p class="sub">Sin gastos registrados en el periodo.</p>'}

  ${leche || partos || sanidad ? `<h2>Producción del periodo</h2>
  <div class="dos">${dato('Leche', nf1.format(leche) + ' L')}${dato('Partos', nf.format(partos))}</div>
  ${sanidad ? `<div class="card">${par('Aplicaciones de sanidad', nf.format(sanidad))}</div>` : ''}` : ''}

  <h2>Resultado del periodo</h2>
  <div class="hero"><div class="sub">Utilidad de ventas − gastos</div><div class="num">${plata(utilV - resG.total)}</div><div class="sub">Utilidad ventas ${plata(utilV)} · gastos ${plata(resG.total)}</div></div>
  <p class="sub">La utilidad de ventas ya descuenta el costo de compra; los gastos se restan una sola vez aquí. Los abonos pueden cubrir gastos de otros periodos.</p>

  <h2>Tendencia (6 meses)</h2>
  <div class="card tabla-caja"><table class="tabla"><thead><tr><th>Mes</th><th>Ventas</th><th>Gastos</th><th>Resultado</th></tr></thead><tbody>
    ${buckets.map((b) => { const r = b.utilidad - b.gastos; return `<tr><td>${esc(b.label)}</td><td>${plata(b.ventas)}</td><td>${plata(b.gastos)}</td><td class="${r >= 0 ? 'pos' : 'neg'}">${plata(r)}</td></tr>`; }).join('')}
  </tbody></table></div>

  <h2>Alertas</h2>
  ${totalAlertas ? `<div class="card">
    ${lotesIncompletos.size ? alerta(lotesIncompletos.size, 'Lotes con kg o valor incompletos', 'lotes') : ''}
    ${porRevisar.size ? alerta(porRevisar.size, 'Lotes con observaciones por revisar', 'inicio') : ''}
    ${sinPesaje ? alerta(sinPesaje, 'Animales sin pesaje en los últimos 90 días') : ''}
    ${sinChapeta ? alerta(sinChapeta, 'Animales sin chapeta') : ''}
  </div><p class="sub">Un lote sin valor puede ser intencional (crías en $0).</p>` : '<div class="card"><b>Sin alertas pendientes.</b></div>'}`;

  document.querySelectorAll<HTMLElement>('[data-per]').forEach((b) => (b.onclick = () => { dias = Number(b.dataset.per); void informe(); }));
}
