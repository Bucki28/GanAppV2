import * as D from '../dominio.ts';
import { supabase } from '../supabase.ts';
import { comprimirArchivo } from '../comprimir_navegador.ts';
import { crearEnlaces, filaFoto } from '../fotos.ts';
import { db, meta, registrar, uuid, deshacerOp, TABLAS, type Fila } from './db.ts';
import { armar, aCent, disponibles, gdpAnimal, coloresRapidos, setRapidos, catsActivas, type AnimalV, type Modelo } from './modelo.ts';
import { imagenColor } from './colores_ui.ts';
import { sincronizar, pendientes, esRed, guardarFotoLocal } from './sync.ts';
import { $, esc, nf, plata, kgs, hoy, num, hace } from './util.ts';
import { C, finanzas, type Sesion } from './contexto.ts';
import { compra, accionesLote } from './compra.ts';
import { vender, ventas, venta } from './venta.ts';
import { bajas, htmlBajaAnimal, activarBajaAnimal } from './bajas.ts';
import { traslados, htmlTrasladosAnimal, activarTrasladosAnimal } from './traslados.ts';
import { gastos, registros, cambios } from './registros.ts';
import { config, colores, usuarios } from './config.ts';
import { movimientos, calcularEstadisticas, kgo, dec2 } from './movimientos.ts';
import { manejo, htmlLoteManejoAnimal, activarLoteManejoAnimal } from './manejo.ts';
import { informe as informePantalla } from './informe.ts';

// ---------- utilidades ----------
const ico = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = { inicio: ico('<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>'), buscar: ico('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  lotes: ico('<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>'),
  mas: ico('<path d="M5 7h14M5 12h14M5 17h14"/>'), vender: ico('<path d="M12 20V5"/><path d="M6 11l6-6 6 6"/>'), comprar: ico('<path d="M12 4v15"/><path d="M6 13l6 6 6-6"/>'), pesar: ico('<path d="M5 20h14l-2-11H7z"/><circle cx="12" cy="6" r="2.5"/>'),
  nacer: ico('<path d="M12 21v-7"/><path d="M12 14c0-4 3-7 7-7 0 4-3 7-7 7z"/><path d="M12 16c0-4-3-7-7-7 0 4 3 7 7 7z"/>'),
  foto: ico('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  gastos: ico('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>'),
  registros: ico('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
  traslados: ico('<path d="M7 4v14M3 14l4 4 4-4M17 20V6M13 10l4-4 4 4"/>'),
  bajas: ico('<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>'),
  ventas: ico('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'),
  movimientos: ico('<path d="M7 4v14M3 14l4 4 4-4M17 20V6M13 10l4-4 4 4"/>'),
  colores: ico('<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.4.4-2.8 1.9-2.8H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="11" cy="7" r="1"/><circle cx="15.5" cy="7.5" r="1"/>'),
  usuarios: ico('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 5.5a3.5 3.5 0 0 1 0 6.5"/><path d="M18 20a6.5 6.5 0 0 0-2-4.7"/>'),
  config: ico('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  informe: ico('<path d="M4 19V5"/><path d="M4 19h16"/><rect x="7" y="12" width="3" height="4" rx="1"/><rect x="12" y="8" width="3" height="8" rx="1"/><rect x="17" y="10" width="3" height="6" rx="1"/>'),
  chevron: ico('<path d="m9 18 6-6-6-6"/>'),
  sol: ico('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  luna: ico('<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>'),
  nube: ico('<path d="M7 18a4 4 0 0 1 0-8 6 6 0 0 1 11.5-1.5A4.5 4.5 0 0 1 18 18z"/><path d="M9 14l2 2 4-4"/>'),
  nubeSube: ico('<path d="M7 18a4 4 0 0 1 0-8 6 6 0 0 1 11.5-1.5A4.5 4.5 0 0 1 18 18z"/><path d="M12 17v-5"/><path d="M9.5 14.5 12 12l2.5 2.5"/>'),
  nubeOff: ico('<path d="M3 3l18 18"/><path d="M7 18a4 4 0 0 1 0-8 6 6 0 0 1 9.5-4.5"/><path d="M18 18H7"/>'),
  alerta: ico('<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>') };

let toastT: number;
function toast(m: string, deshacer?: () => void | Promise<void>) {
  const t = $('#toast'); t.hidden = false; t.innerHTML = `<span>${esc(m)}</span>${deshacer ? ' <button id="undo" class="sec" style="width:auto;margin:0 0 0 10px;min-height:36px">Deshacer</button>' : ''}`;
  clearTimeout(toastT); toastT = window.setTimeout(() => (t.hidden = true), deshacer ? 9000 : 4500);
  if (deshacer) $('#undo').onclick = async () => { t.hidden = true; await deshacer(); };
}

// ---------- estado ----------
let S: Sesion | null = null, M: Modelo | null = null;
let V: { p: string; id?: string; manejoId?: string; regTipo?: string; ordenLotes?: string; f: { numero: string; color: string; min: string; max: string; finca: string }; agotados: boolean; pesar: boolean } =
  { p: 'inicio', f: { numero: '', color: '', min: '', max: '', finca: '' }, agotados: false, pesar: false };
const puede = () => !!S && ['propietario', 'administrador', 'operario'].includes(S.rol);

// ---------- tema ----------
type Tema = 'auto' | 'claro' | 'oscuro';
const TEMA_KEY = 'ganado:tema';
const temaActual = (): Tema => { const t = localStorage.getItem(TEMA_KEY); return t === 'claro' || t === 'oscuro' ? t : 'auto'; };
function aplicarTema(t: Tema) {
  const el = document.documentElement;
  if (t === 'auto') el.removeAttribute('data-tema'); else el.dataset.tema = t;
  const oscuro = t === 'oscuro' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#0c0f0d' : '#00361e');
  pintarTopbar();
}
function setTema(t: Tema) { try { localStorage.setItem(TEMA_KEY, t); } catch { /* modo privado */ } aplicarTema(t); }
const enlaces = crearEnlaces(supabase as any);

// ---------- barra superior ----------
function pintarTopbar() {
  const el = document.getElementById('topbar');
  if (!el) return;
  if (!S) { el.innerHTML = ''; el.hidden = true; return; }
  el.hidden = false;
  const oscuro = document.documentElement.dataset.tema === 'oscuro' || (!document.documentElement.dataset.tema && matchMedia('(prefers-color-scheme: dark)').matches);
  const enLinea = navigator.onLine;
  el.innerHTML = `<div class="topbar-inner">
    <span class="topbar-org">${esc(S.orgNombre)} · ${esc(S.rol)}</span>
    <div class="topbar-acciones">
      <button type="button" class="icono-boton" data-tema-toggle aria-label="Cambiar tema claro u oscuro" title="Cambiar tema">${oscuro ? I.sol : I.luna}</button>
      <button type="button" class="chip-estado" data-sync="${enLinea ? '1' : '0'}" aria-label="Sincronizar" title="Sincronizar ahora">${enLinea ? I.nube : I.nubeOff}<span>${enLinea ? 'En línea' : 'Sin señal'}</span></button>
    </div></div>`;
}

function iconoEvento(tipo: string) {
  const t = tipo.toLowerCase();
  if (t.includes('pes')) return I.pesar;
  if (t.includes('parto') || t.includes('nac')) return I.nacer;
  if (t.includes('venta')) return I.vender;
  if (t.includes('baja') || t.includes('muerte')) return I.bajas;
  return I.registros;
}

function actividadReciente(m: Modelo) {
  const ev: { fecha: string; titulo: string; detalle: string; icono: string }[] = [];
  for (const r of m.datos.registros) if (!r.deleted_at) ev.push({ fecha: String(r.fecha ?? ''), titulo: String(r.tipo ?? 'Registro'), detalle: String(r.descripcion ?? ''), icono: iconoEvento(String(r.tipo ?? '')) });
  for (const p of m.datos.pesajes) if (!p.deleted_at) { const a = p.animal_id ? m.porId.get(p.animal_id) : null; ev.push({ fecha: String(p.fecha ?? ''), titulo: 'Pesaje' + (a ? ' ' + a.numero : ''), detalle: kgs(Number(p.peso_kg)) + (a ? ' · ' + a.cat : ''), icono: I.pesar }); }
  for (const v of m.datos.ventas) if (!v.deleted_at) ev.push({ fecha: String(v.fecha_venta ?? ''), titulo: 'Venta registrada', detalle: String(v.nombre_venta ?? ''), icono: I.vender });
  for (const b of m.datos.bajas) if (!b.deleted_at) ev.push({ fecha: String(b.fecha ?? ''), titulo: 'Baja', detalle: String(b.motivo ?? ''), icono: I.bajas });
  return ev.filter((x) => x.fecha).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 3);
}

async function cargar(): Promise<Modelo> {
  const g = (t: string) => db.table(t).toArray() as Promise<Fila[]>;
  const [fincas, categorias, compras, detalles, animales, ventas, ventaDet, bajas, traslados, pesajes, gastos, registros, lotesManejo, loteManejoItems, abonos, auditoria, fotos] = (await Promise.all(
    ['fincas', 'categorias', 'compras_lote', 'compra_detalle_categoria', 'animales', 'ventas', 'venta_detalle', 'bajas', 'traslados', 'pesajes_control', 'gastos', 'registros', 'lotes_manejo', 'lote_manejo_items', 'abonos_gasto', 'auditoria_cambios', 'fotos'].map(g))) as Fila[][] as [Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[], Fila[]];
  return (C.M = M = armar({ fincas, categorias, compras, detalles, animales, ventas, ventaDet, bajas, traslados, pesajes, gastos, registros, lotesManejo, loteManejoItems, abonos, auditoria, fotos }));
}
const ir = (p: string, extra: Partial<typeof V> = {}) => { Object.assign(V, extra, { p }); void pintar(); scrollTo(0, 0); };

C.ir = ir as any; C.toast = toast; C.pintar = () => pintar(); C.cargar = () => cargar(); C.subir = () => void sincronizar().then(refrescar);

// ---------- ingreso ----------
async function pantallaIngreso(msg = '') {
  pintarTopbar();
  $('nav').innerHTML = '';
  $('#vista').innerHTML = `<h1>Ganado en Finca</h1><p class="sub">Ingrese con su correo. La primera vez necesita señal.</p>
  <form id="login" class="card"><label for="em">Correo</label><input id="em" type="email" autocomplete="username" required>
  <label for="pw">Contraseña</label><input id="pw" type="password" autocomplete="current-password" required>
  <div class="err" role="alert">${esc(msg)}</div><button class="pri" type="submit">Ingresar</button></form>`;
  $<HTMLFormElement>('#login').onsubmit = async (e) => {
    e.preventDefault(); const err = $('#login .err'); err.textContent = 'Ingresando…';
    const { data, error } = await supabase.auth.signInWithPassword({ email: $<HTMLInputElement>('#em').value.trim(), password: $<HTMLInputElement>('#pw').value });
    if (error || !data.user) { err.textContent = esRed(error) ? 'Sin señal: la primera vez necesita internet.' : 'Correo o contraseña incorrectos.'; return; }
    const { data: mi, error: e2 } = await supabase.from('miembros').select('organizacion_id, rol, activo, organizaciones(nombre)').eq('user_id', data.user.id).eq('activo', true);
    if (e2) { err.textContent = 'No se pudo consultar sus ganaderías.'; await supabase.auth.signOut(); return; }
    if (!mi?.length) {
      $('#vista').innerHTML = `<h1>Bienvenido</h1><p class="sub">Su usuario aún no pertenece a ninguna ganadería. Cree la suya o pídale a un propietario que lo agregue con su correo (${esc(data.user.email ?? '')}).</p>
      <div class="card">${campoOrg()}</div><button class="sec" data-salir-login>Usar otro correo</button>`;
      $('[data-salir-login]').onclick = async () => { await supabase.auth.signOut(); await pantallaIngreso(); };
      $('#org-crear').onclick = async () => {
        const errO = $('#err-org-init'); errO.textContent = '';
        const nom = $<HTMLInputElement>('#ino').value.trim(), fin = $<HTMLInputElement>('#inf').value.trim();
        if (!nom || !fin) { errO.textContent = 'Escriba el nombre de la ganadería y de su primera finca.'; return; }
        const { data: oid, error: e3 } = await supabase.rpc('crear_organizacion', { p_nombre: nom, p_finca: fin });
        if (e3 || !oid) { errO.textContent = e3?.message ?? 'No se pudo crear la ganadería'; return; }
        C.S = S = { email: data.user.email ?? '', orgId: String(oid), orgNombre: nom, rol: 'propietario', userId: data.user.id };
        await meta.set('sesion', S); void navigator.storage?.persist?.(); await entrar(true);
      };
      return;
    }
    const m: any = mi[0];
    C.S = S = { email: data.user.email ?? '', orgId: m.organizacion_id, orgNombre: m.organizaciones?.nombre ?? '', rol: m.rol, userId: data.user.id };
    await meta.set('sesion', S); void navigator.storage?.persist?.();
    await entrar(true);
  };
}
const campoOrg = () => `<label for="ino">Nombre de su ganadería</label><input id="ino" placeholder="Ej. Ganadería El Roble"><label for="inf">Primera finca</label><input id="inf" placeholder="Ej. San Carlos"><div class="err" id="err-org-init" role="alert"></div><button class="pri" id="org-crear">Crear mi ganadería</button>`;

async function entrar(primera: boolean) {
  $('#vista').innerHTML = `<p class="sub">${primera ? 'Descargando los datos de la ganadería…' : 'Abriendo…'}</p>`;
  if (primera) { const r = await sincronizar(); if (r.error || r.sinRed) { C.S = S = null; await meta.set('sesion', undefined); return pantallaIngreso(r.error ? 'No se pudieron descargar los datos: ' + r.error : 'Sin señal: la primera vez necesita internet.'); } }
  await cargar(); ir('inicio');
  if (!primera) void sincronizar().then(refrescar);
}
async function refrescar() { await cargar(); if (!document.activeElement || !(document.activeElement as HTMLElement).matches('input,textarea')) await pintar(); await actualizarBarra(); }

// ---------- pintar ----------
async function pintar() {
  if (!S || !M) return;
  pintarTopbar();
  const marca = ({ animal: 'buscar', lote: 'lotes', manejo: 'lotes', ventas: 'vender', venta: 'vender', compra: 'comprar',
    movimientos: 'inicio', bajas: 'mas', traslados: 'mas', gastos: 'mas', registros: 'mas', config: 'mas', colores: 'mas', cambios: 'mas', usuarios: 'mas', informe: 'mas' } as Record<string, string>)[V.p] ?? V.p;
  const items: [string, string][] = [['inicio', 'Inicio'], ['buscar', 'Buscar'], ['lotes', 'Lotes'], ...(finanzas() ? [['vender', 'Vender'], ['comprar', 'Comprar']] as [string, string][] : []), ['mas', 'Más']];
  $('nav').innerHTML = items.map(([p, t]) =>
    `<button data-ir="${p}" class="${marca === p ? 'on' : ''}">${(I as any)[p] ?? ico('<circle cx="12" cy="12" r="4"/>')}<span>${t}</span></button>`).join('');
  await (PANTALLAS[V.p] ?? PANTALLAS['inicio']!)();
  await actualizarBarra();
}
async function actualizarBarra() {
  pintarTopbar();
  const p = await pendientes(), b = $('#barra'); const sesionVencida = !(await supabase.auth.getSession().catch(() => ({ data: { session: null } }))).data.session;
  const partes = [!navigator.onLine ? 'Sin señal' : '', p.total ? `${p.total} por subir` : '', p.conflictos ? `${p.conflictos} con problema` : '', sesionVencida && navigator.onLine ? 'Sesión vencida' : ''].filter(Boolean);
  b.hidden = !partes.length; b.textContent = partes.join(' · '); b.dataset.t = p.conflictos || sesionVencida ? 'mal' : 'ok';
}
const dato = (t: string, v: string) => `<div class="card"><div class="sub">${t}</div><div class="big">${v}</div></div>`;
const par = (t: string, v: string) => `<div class="par"><span>${t}</span><b>${v}</b></div>`;
const fila = (a: AnimalV, u?: number) => `<button class="fila fila-animal" data-a="${esc(a.id)}" style="--ca:${imagenColor(a.color)}"><span class="arete">${esc(a.numero)}</span><span>${esc(a.color)} · ${esc(a.cat)}<br><span class="sub">${esc(a.lote)}${a.estado !== 'Disponible' ? ' · ' + a.estado : ''}</span></span><b class="n">${kgs(u ?? a.pesoIngreso)}</b></button>`;

const PANTALLAS: Record<string, () => Promise<void> | void> = {
  async inicio() {
    const m = M!;
    const conf = [...(await db._outbox.where('estado').equals('conflicto').toArray())];
    const sin = m.detalles.reduce((n, d) => n + d.saldo.sinChapeta, 0);
    const rev = [...new Map(m.detalles.filter((d) => d.observ?.trim()).map((d) => [d.loteId, d])).values()];

    const porLoteCat = new Map<string, { loteId: string; lote: string; fecha: string; cat: string; disponibles: number; sinChapeta: number; valor: number }>();
    for (const d of m.detalles) {
      if (d.saldo.disponibles <= 0) continue;
      const k = `${d.loteId}|${d.cat}`, x = porLoteCat.get(k) ?? { loteId: d.loteId, lote: d.lote, fecha: d.fecha, cat: d.cat, disponibles: 0, sinChapeta: 0, valor: 0 };
      x.disponibles += d.saldo.disponibles; x.sinChapeta += d.saldo.sinChapeta; x.valor += d.saldo.valor;
      if (d.fecha > x.fecha) x.fecha = d.fecha;
      porLoteCat.set(k, x);
    }
    const compras = [...porLoteCat.values()].sort((a, b) => b.fecha.localeCompare(a.fecha) || a.lote.localeCompare(b.lote));
    const ordenCats = [...new Set([...catsActivas(m).map((c) => String(c.codigo)), ...compras.map((d) => d.cat)])];
    const grupos = ordenCats.map((cat) => {
      const lista = compras.filter((d) => d.cat === cat);
      return { cat, lista, total: lista.reduce((n, d) => n + d.disponibles, 0) };
    }).filter((g) => g.lista.length);
    const catsHero = [...new Set([...catsActivas(m).map((c) => String(c.codigo)), ...m.porCategoria.keys()])].filter((c) => m.porCategoria.has(c));

    const act = actividadReciente(m);
    $('#vista').innerHTML = `
    <div class="hero"><div class="sub">Cabezas en inventario</div><div class="num">${nf.format(m.cabezas)}</div><div class="sub">${nf.format(m.cabezas - sin)} con chapeta · ${nf.format(sin)} sin chapeta</div><div class="big" style="margin-top:12px">${plata(m.valor)}</div><div class="sub">valor del inventario</div>
      <div class="cats">${catsHero.map((c) => `<span>${esc(c)} <b>${nf.format(m.porCategoria.get(c) ?? 0)}</b></span>`).join('')}</div></div>
    <div class="tiles">${puede() ? `<button data-pesar>${I.pesar}Pesar</button>` : ''}${finanzas() ? `<button data-ir="vender">${I.vender}Vender</button><button data-ir="comprar">${I.comprar}Comprar</button><button data-ir="ventas">${I.vender}Ventas</button>` : ''}${puede() ? `<button data-ir="registros" data-reg="Parto">${I.nacer}Nacimiento</button>` : ''}${finanzas() ? `<button data-ir="gastos">${I.gastos}Gastos</button>` : ''}<button data-ir="movimientos">${I.traslados}Movimientos</button><button data-ir="lotes">${I.lotes}Compras</button></div>
    ${act.length ? `<section aria-label="Actividad reciente"><div class="seccion-cab"><h2>Actividad reciente</h2><span class="sub">Últimos movimientos</span></div><div class="actividad">${act.map((x) => `<div class="actividad-item"><div class="izq">${x.icono}<div><b>${esc(x.titulo)}</b><div class="sub">${esc(x.detalle)}</div></div></div><time>${esc(hace(x.fecha))}</time></div>`).join('')}</div></section>` : ''}
    <h2>Compras en inventario</h2>${compras.length ? `<p class="sub">De la llegada más reciente a la más antigua.</p>${grupos.map((g) => `<h3>${esc(g.cat)} · ${nf.format(g.total)}</h3>${g.lista.map((d) => `<button class="fila" data-l="${esc(d.loteId)}"><span>${esc(d.lote)}<br><span class="sub">${esc(d.fecha)} · ${nf.format(d.sinChapeta)} sin chapeta · ${plata(d.valor)}</span></span><b class="n">${nf.format(d.disponibles)}</b></button>`).join('')}`).join('')}` : '<p class="sub">No hay compras con inventario.</p>'}
    ${conf.length ? `<div class="aviso">Hay ${conf.length} registro(s) que el servidor rechazó. Revíselos en Más.</div>` : ''}
    ${rev.length ? `<h2>Por revisar (${rev.length})</h2><p class="sub">Toque un lote para corregirlo.</p>${rev.map((d) => `<button class="fila" data-l="${esc(d.loteId)}"><span><b>${esc(d.lote)} · ${esc(d.cat)}</b><br><span class="sub">${esc(d.observ)}</span></span></button>`).join('')}` : ''}`;
  },

  async buscar() {
    const m = M!, f = V.f, disp = disponibles(m);
    const presentes = new Set(disp.map((a) => a.color)), rap = coloresRapidos();
    const quick = rap.filter((c) => presentes.has(c)), hayOtros = [...presentes].some((c) => !rap.includes(c));
    const fincas = m.datos.fincas.filter((x) => !x.deleted_at);
    $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">${V.pesar ? 'Pesaje' : 'Búsqueda'}</p><h1>${V.pesar ? 'Pesar: busque el animal' : 'Buscar en la manga'}</h1></div></div>
    <label for="bn">Buscar animal</label>
    <div class="campo-busqueda">
      <span class="campo-icono" aria-hidden="true">${I.buscar}</span>
      <input id="bn" type="search" value="${esc(f.numero)}" autocomplete="off" autocapitalize="off" placeholder="Chapeta (ej. 02-? o 145), color o lote…">
      <button type="button" class="campo-comodin" data-q aria-label="Agregar comodín de letra ilegible" title="Agregar ?">?</button>
    </div>
    <p class="busqueda-hint" id="bhint">Usa ? como comodín para una letra ilegible.</p>
    <label>Color</label><div class="chips">${[...quick, ...(hayOtros ? ['*'] : [])].map((c) => `<button type="button" data-col="${esc(c)}" class="${f.color.toLowerCase() === c.toLowerCase() ? 'on' : ''}">${esc(c === '*' ? 'Otros' : c)}</button>`).join('')}</div>
    <div class="dos"><div><label for="bmin">Peso mín.</label><input id="bmin" inputmode="decimal" value="${esc(f.min)}"></div><div><label for="bmax">Peso máx.</label><input id="bmax" inputmode="decimal" value="${esc(f.max)}"></div></div>
    ${fincas.length > 1 ? `<label for="bf">Finca</label><select id="bf"><option value="">Todas</option>${fincas.map((x) => `<option value="${esc(x.id)}" ${f.finca === x.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>` : ''}
    <div id="res"></div>`;
    const res = () => {
      const lista = f.color === '*' ? disp.filter((a) => !rap.includes(a.color)) : disp;
      const r = D.buscarAnimales(lista.map((a) => ({ ...a, fincaId: a.fincaId, estado: 'Disponible' })), { numero: f.numero, color: f.color && f.color !== '*' ? f.color : undefined, pesoMin: f.min ? num(f.min) : undefined, pesoMax: f.max ? num(f.max) : undefined, fincaId: f.finca || undefined });
      const hint = $('#bhint');
      if (hint) hint.textContent = `Usa ? como comodín · ${r.length} coincidencia${r.length === 1 ? '' : 's'} en el celular`;
      $('#res').innerHTML = `<p class="sub">${r.length} coincidencia${r.length === 1 ? '' : 's'}${r.length > 60 ? ' (se muestran 60)' : ''}</p>` + r.slice(0, 60).map((a) => fila(a as unknown as AnimalV)).join('');
    };
    res();
    const sync = () => { f.numero = $<HTMLInputElement>('#bn').value; f.min = $<HTMLInputElement>('#bmin').value; f.max = $<HTMLInputElement>('#bmax').value; f.finca = $<HTMLSelectElement | any>('#bf')?.value ?? ''; res(); };
    ['#bn', '#bmin', '#bmax', '#bf'].forEach((s) => { const e = $(s); if (e) e.oninput = sync; });
    document.querySelectorAll<HTMLElement>('[data-col]').forEach((b) => (b.onclick = () => { f.color = f.color.toLowerCase() === b.dataset.col!.toLowerCase() ? '' : b.dataset.col!; document.querySelectorAll('[data-col]').forEach((x) => x.classList.toggle('on', x === b && !!f.color)); res(); }));
    $('[data-q]').onclick = () => { const e = $<HTMLInputElement>('#bn'); e.value += '?'; e.focus(); sync(); };
  },

  async animal() {
    const m = M!, a = m.porId.get(V.id!); if (!a) return ir('buscar');
    const pes = (m.datos.pesajes.filter((p) => p.animal_id === a.id && !p.deleted_at)).map((p) => ({ fecha: p.fecha as string, kg: Number(p.peso_kg) })).sort((x, y) => y.fecha.localeCompare(x.fecha));
    const regs = m.datos.registros.filter((r) => !r.deleted_at && r.animal_id === a.id).sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)));
    const g = gdpAnimal(a, pes), dias = a.fechaCompra ? D.diasEntre(a.fechaCompra, hoy()) : 0, u = pes[0];
    const gdp = g.valor == null ? '—' : g.valor.toFixed(2).replace('.', ',') + ' kg';
    $('#vista').innerHTML = `<button class="enlace" data-ir="buscar">← Volver a buscar</button>
    <section class="ficha">
      <div class="ficha-cab">
        <div class="ficha-datos">
          <div class="ficha-chapeta"><span class="arete">${esc(a.numero)}</span><span class="tag">${esc(a.cat)}</span></div>
          <p class="ficha-linea">${esc(a.color)} · ${esc(a.lote)}</p>
          <p class="sub">${esc(m.fincaNombre(a.fincaId))} · Ingreso ${esc(a.fechaCompra ?? 'sin fecha')}${dias ? ` · ${dias} días` : ''}</p>
        </div>
        <div class="ficha-peso"><b>${u ? kgs(u.kg) : '—'}</b><span>${u ? 'último peso' : 'sin pesajes'}</span></div>
      </div>
    </section>
    ${a.estado !== 'Disponible' ? `<div class="aviso">Este animal ya salió: ${esc(a.estado)}.</div>` : ''}
    <div class="card"><div class="metricas">
      <div class="metrica"><span class="sub">Costo</span><b>${plata(a.costo)}</b></div>
      <div class="metrica"><span class="sub">Peso de compra</span><b>${kgs(a.pesoIngreso)}${a.pesoEstimado ? ' (est.)' : ''}</b></div>
      <div class="metrica"><span class="sub">Último peso</span><b>${u ? kgs(u.kg) : '—'}</b></div>
      <div class="metrica"><span class="sub">Ganancia diaria</span><b>${gdp}</b></div>
    </div>${par('Días desde la compra', String(dias))}${a.senas ? par('Señas', esc(a.senas)) : ''}</div>
    ${g.aviso ? `<div class="aviso">${esc(g.aviso)}</div>` : ''}
    ${puede() && a.estado === 'Disponible' ? `<h2>Registrar nuevo pesaje</h2><div class="card"><div class="dos"><div><label for="pk">Peso (kg)</label><input id="pk" inputmode="decimal" autocomplete="off" ${V.pesar ? 'autofocus' : ''}></div><div><label for="pf">Fecha</label><input id="pf" type="date" value="${hoy()}"></div></div><div class="err" role="alert"></div><button class="pri" data-guardar-peso>Guardar peso</button></div>` : ''}
    <div class="seccion-cab"><h2>Historial de pesajes</h2><span class="sub">${pes.length} registro${pes.length === 1 ? '' : 's'}</span></div>
    ${pes.length ? `<div class="historial">${pes.map((p) => `<div class="par"><span>${esc(p.fecha)} · Pesaje</span><b>${kgs(p.kg)}</b></div>`).join('')}</div>` : '<p class="sub">Todavía no hay pesajes.</p>'}
    ${htmlLoteManejoAnimal(a)}
    ${htmlTrasladosAnimal(a)}
    ${regs.length ? `<h2>Registros (${regs.length})</h2>${regs.map((r) => `<div class="par"><span>${esc(r.fecha)} · ${esc(r.tipo)}</span><b>${esc(r.descripcion)}</b></div>`).join('')}` : ''}
    ${htmlBajaAnimal(a)}
    <div class="seccion-cab"><h2>Fotos</h2><span class="sub">Opcional · se guarda en WebP</span></div><div id="galeria" class="galeria"></div>${puede() ? `<label class="boton pri">${I.foto}&nbsp;Tomar foto<input type="file" accept="image/*" capture="environment" data-foto="animal:${esc(a.id)}" hidden></label>` : ''}<div class="err" id="errfoto" role="alert"></div>`;
    activarLoteManejoAnimal(a); activarTrasladosAnimal(a); activarBajaAnimal(a);
    await galeria({ animal_id: a.id });
    const gp = $('[data-guardar-peso]'); if (gp) gp.onclick = async () => {
      const err = $('.err'); const kg = num($<HTMLInputElement>('#pk').value), fecha = $<HTMLInputElement>('#pf').value;
      if (!(kg > 0)) { err.textContent = 'Escriba el peso en kg.'; return; }
      if (kg < 50 || kg > 1000) { if (!confirm(`${kg} kg es un peso poco común. ¿Guardar?`)) return; }
      await registrar([{ tabla: 'pesajes_control', fila: { id: uuid(), organizacion_id: S!.orgId, animal_id: a.id, fecha, peso_kg: kg, deleted_at: null } }]);
      toast(`Peso guardado: ${a.numero} · ${kgs(kg)}`); await cargar(); const volver = V.pesar; if (volver) ir('buscar'); else await pintar(); void sincronizar().then(refrescar);
    };
  },

  async lotes() {
    const m = M!;
    const por = new Map<string, { nombre: string; fecha: string; comp: number; disp: number; valor: number; kg: number; conCh: number; sinCh: number; cats: Set<string> }>();
    for (const d of m.detalles) {
      const x = por.get(d.loteId) ?? { nombre: d.lote, fecha: d.fecha, comp: 0, disp: 0, valor: 0, kg: 0, conCh: 0, sinCh: 0, cats: new Set<string>() };
      x.comp += d.comprados; x.disp += d.saldo.disponibles; x.valor += d.saldo.valor; x.kg += Number(d.kg) || 0;
      x.conCh += Number(d.conChapeta) || 0; x.sinCh += Number(d.saldo.sinChapeta) || 0; x.cats.add(d.cat);
      por.set(d.loteId, x);
    }
    const orden = V.ordenLotes ?? 'fecha';
    const ordenCats = catsActivas(m).map((c) => String(c.codigo));
    const indiceCat = (c: string) => { const i = ordenCats.indexOf(c); return i < 0 ? 99 : i; };
    const rankCat = (cs: Set<string>) => Math.min(99, ...[...cs].map(indiceCat));
    const porNombre = (a: string, b: string) => a.localeCompare(b, 'es');
    const l = [...por].filter(([, x]) => V.agotados || x.disp > 0).sort((a, b) => {
      const x = a[1], y = b[1];
      if (orden === 'nombre') return porNombre(x.nombre, y.nombre);
      if (orden === 'cantidad') return y.disp - x.disp || porNombre(x.nombre, y.nombre);
      if (orden === 'categoria') return rankCat(x.cats) - rankCat(y.cats) || porNombre(x.nombre, y.nombre);
      return y.fecha.localeCompare(x.fecha) || porNombre(x.nombre, y.nombre);
    });
    const totalDisp = [...por.values()].reduce((n, x) => n + x.disp, 0);
    const opt = (v: string, t: string) => `<button data-ord="${v}" class="${orden === v ? 'on' : ''}">${t}</button>`;
    const catOrden = (a: string, b: string) => indiceCat(a) - indiceCat(b) || a.localeCompare(b);
    $('#vista').innerHTML = `<div class="paso-cab"><div><h1>Lotes</h1></div><span class="pastilla">${nf.format(totalDisp)} cabezas activas</span></div>
    <div class="segmento dos-cols" role="tablist"><button type="button" role="tab" aria-selected="true" class="on">Compras (${l.length})</button><button type="button" role="tab" data-ir="manejo">De manejo</button></div>
    <div class="chips" style="margin-top:4px"><button data-ag="0" class="${V.agotados ? '' : 'on'}">Con inventario</button><button data-ag="1" class="${V.agotados ? 'on' : ''}">Todos</button></div>
    <label>Ordenar por</label><div class="chips">${opt('fecha', 'Fecha')}${opt('nombre', 'Nombre')}${opt('cantidad', 'Cantidad')}${opt('categoria', 'Categoría')}</div>
    ${l.map(([id, x]) => { const cats = [...x.cats].sort(catOrden); return `<article class="card lote-card"><div class="lote-cab"><div><b>${esc(x.nombre)}</b><p class="sub">${esc(x.fecha)} · ${nf.format(x.conCh)} con chapeta${x.sinCh ? ` · ${nf.format(x.sinCh)} sin chapeta` : ''}</p></div><span class="mono">${x.kg ? kgs(x.kg) : '—'}</span></div><div class="lote-valor"><span class="sub">Valor disponible</span><b>${plata(x.valor)}</b></div><div class="lote-pie"><span class="sub">${nf.format(x.disp)} disponibles${cats.length ? ' · ' : ''}<span class="tags">${cats.map((c) => `<span class="tag">${esc(c)}</span>`).join('')}</span></span><button type="button" class="mini-btn" data-l="${esc(id)}">Ver chapetas</button></div></article>`; }).join('') || '<p class="sub">No hay lotes.</p>'}`;
  },

  async lote() {
    const m = M!, ds = m.detalles.filter((d) => d.loteId === V.id); if (!ds.length) return ir('lotes');
    const as = m.animales.filter((a) => a.loteId === V.id && a.estado === 'Disponible');
    const detIds = new Set(ds.map((d) => d.id));
    const ventasLote = m.datos.ventaDet.filter((x) => !x.deleted_at && detIds.has(x.detalle_categoria_id) && m.datos.ventas.some((v) => v.id === x.venta_id && !v.deleted_at));
    const bajasLote = m.datos.bajas.filter((x) => !x.deleted_at && detIds.has(x.detalle_categoria_id));
    const est = calcularEstadisticas(ventasLote.map((x) => {
      const a = x.animal_id ? m.porId.get(x.animal_id) : null, v = m.datos.ventas.find((y) => y.id === x.venta_id)!;
      return { kc: a ? a.pesoIngreso : null, kv: Number(x.peso_salida_total), fc: ds[0]!.fecha, fv: String(v.fecha_venta), costo: aCent(x.costo_base_descontado), venta: Number(x.valor_venta) ? aCent(x.valor_venta) : null };
    }));
    $('#vista').innerHTML = `<button class="enlace" data-ir="lotes">← Volver a lotes</button><div class="paso-cab"><div><p class="kicker">Lote de compra</p><h1>${esc(ds[0]!.lote)}</h1></div><span class="pastilla">${ds[0]!.fecha}</span></div>
    ${ds[0]!.observ ? `<div class="aviso">${esc(ds[0]!.observ)}</div>` : ''}
    ${ds.map((d) => {
      const enCh = Math.round(m.animales.filter((a) => a.detId === d.id).reduce((n, a) => n + a.pesoIngreso, 0) * 100) / 100;
      const bloqSal = [...m.datos.ventaDet, ...m.datos.bajas].some((x) => !x.deleted_at && !x.animal_id && x.detalle_categoria_id === d.id);
      return `<div class="card"><b>${esc(d.cat)}</b> <span class="sub">${d.comprados} compradas · ${d.kg ? kgs(d.kg) : 'sin kg'}</span>${par('Compra', plata(d.valor))}${par('Precio por kg', d.kg && d.valor ? plata(d.valor / d.kg) : '—')}${par('Disponibles', String(d.saldo.disponibles))}${par('Con chapeta', String(d.conChapeta))}${par('Sin chapeta', String(d.saldo.sinChapeta))}${par('Valor sin chapeta', plata(d.saldo.valorSinChapeta))}${par('Valor disponible', plata(d.saldo.valor))}</div>
      ${d.kg && !bloqSal ? `<div class="bien">Compra: <b>${kgs(d.kg)}</b> · en chapetas: <b>${kgs(enCh)}</b> · diferencia: <b>${kgs(Math.round((d.kg - enCh) * 100) / 100)}</b></div>` : ''}`;
    }).join('')}
    <h2>Con chapeta (${as.length})</h2>${as.map((a) => fila(a)).join('') || '<p class="sub">Ninguna.</p>'}
    ${est.n ? `<h2>Estadísticas de ventas (${est.n} líneas)</h2><div class="dos">${dato('Peso al comprar (prom.)', kgo(est.entrada))}${dato('Peso al vender (prom.)', kgo(est.salida))}</div><div class="dos" style="margin-top:8px">${dato('Kg ganados (prom.)', kgo(est.ganados))}${dato('Ganancia diaria', est.gdp == null ? '—' : dec2(est.gdp) + ' kg')}</div>${est.conPlata ? `<div class="card" style="margin-top:8px">${par('Venta', plata(est.venta))}${par('Costo', plata(est.costo))}${par(est.utilidad < 0 ? 'Pérdida' : 'Utilidad', plata(est.utilidad))}</div>` : ''}` : ''}
    ${ventasLote.length || bajasLote.length ? `<h2>Salidas registradas</h2>${ventasLote.map((x) => { const v = m.datos.ventas.find((y) => y.id === x.venta_id)!, a = x.animal_id ? m.porId.get(x.animal_id) : null; return `<button class="fila" data-vt="${esc(v.id)}"><span class="arete">${esc(a ? a.numero : x.cantidad_cabezas + ' cab')}</span><span>${esc(v.nombre_venta)}<br><span class="sub">${esc(v.fecha_venta)} · costo ${plata(aCent(x.costo_base_descontado))}</span></span><b class="n">${kgs(Number(x.peso_salida_total))}</b></button>`; }).join('')}${bajasLote.map((b) => { const a = b.animal_id ? m.porId.get(b.animal_id) : null; return `<div class="fila"><span class="arete">${esc(a ? a.numero : b.cantidad_cabezas + ' cab')}</span><span>Baja: ${esc(b.motivo)}<br><span class="sub">${esc(b.fecha)} · costo ${plata(aCent(b.costo_base_descontado))}</span></span></div>`; }).join('')}` : ''}
    <h2>Fotos del lote</h2><div id="galeria" class="galeria"></div>${puede() ? `<label class="boton pri">${I.foto}&nbsp;Foto del lote<input type="file" accept="image/*" capture="environment" data-foto="lote:${esc(V.id)}" hidden></label>` : ''}<div class="err" id="errfoto" role="alert"></div>`;
    document.querySelectorAll<HTMLElement>('[data-vt]').forEach((b) => (b.onclick = () => ir('venta', { id: b.dataset.vt })));
    await galeria({ compra_lote_id: V.id! });
    await accionesLote(V.id!);
  },

  async comprar() { await compra(); },
  async vender() { await vender(V.manejoId); V.manejoId = undefined; },
  async ventas() { await ventas(); },
  async venta() { await venta(V.id!); },
  async bajas() { await bajas(); },
  async traslados() { await traslados(); },
  async gastos() { await gastos(); },
  async registros() { const tipo = V.regTipo; V.regTipo = undefined; await registros(tipo); },
  async config() { await config(); },
  async movimientos() { await movimientos(); },
  async colores() { await colores(); },
  async manejo() { await manejo(V.id); },
  async cambios() { await cambios(); },
  async usuarios() { await usuarios(cambiarOrg); },
  async informe() { await informePantalla(); },

  async mas() {
    const p = await pendientes(), ult = await meta.get<string>('ultima_sync');
    const sesion = (await supabase.auth.getSession().catch(() => ({ data: { session: null } }))).data.session;
    const tema = temaActual();
    const op = (ir: string, icon: string, t: string, sub: string) => `<button class="op" data-ir="${ir}"><span class="izq">${icon}<span><b>${t}</b><span class="sub">${sub}</span></span></span><span class="chevron">${I.chevron}</span></button>`;
    $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">Ajustes</p><h1>Más opciones</h1></div><span class="pastilla">${sesion ? 'En línea' : 'PWA sin señal'}</span></div>
    <section class="grupo-op"><h2>Movimientos y cuentas</h2><div class="lista-op">
      ${op('bajas', I.bajas, 'Bajas', 'Mortalidad o pérdida en finca')}
      ${op('traslados', I.traslados, 'Traslados', 'Movimientos entre fincas o lotes')}
      ${op('gastos', I.gastos, 'Gastos y abonos', 'Insumos, nómina y saldos por pagar')}
      ${op('registros', I.registros, 'Registros', 'Historial completo de pesajes y eventos')}
      ${op('ventas', I.ventas, 'Historial de ventas', 'Ventas registradas y su utilidad')}
      ${op('movimientos', I.movimientos, 'Movimientos', 'Entradas y salidas del inventario')}
      ${op('manejo', I.lotes, 'Lotes de manejo', 'Cabeza, medio y cola')}
    </div></section>
    <section class="grupo-op"><h2>Catálogos y control</h2><div class="lista-op">
      ${op('colores', I.colores, 'Colores', 'Pelajes usados en planillas y búsqueda')}
      ${op('cambios', I.movimientos, 'Bitácora de cambios', 'Auditoría de ediciones y anulaciones')}
      ${op('informe', I.informe, 'Informe', 'Resumen de inventario, compras y ganancias')}
      ${op('config', I.config, 'Configuración', 'Fincas, categorías y parámetros')}
    </div></section>
    <section class="grupo-op"><h2>Administración</h2><div class="lista-op">
      ${op('usuarios', I.usuarios, 'Usuarios y ganaderías', 'Roles activos y acceso a la organización')}
    </div></section>
    <section class="grupo-op"><h2>Apariencia</h2><div class="card"><div class="chips">${`<button data-tema-set="auto" class="${tema === 'auto' ? 'on' : ''}">Automático</button><button data-tema-set="claro" class="${tema === 'claro' ? 'on' : ''}">Claro</button><button data-tema-set="oscuro" class="${tema === 'oscuro' ? 'on' : ''}">Oscuro</button>`}</div><p class="sub" style="margin:8px 0 0">Automático sigue el modo claro/oscuro del celular.</p></div></section>
    <section class="grupo-op"><h2>Sincronización y cuenta</h2>
    <div class="card"><b>${esc(S!.email)}</b><p class="sub">${esc(S!.orgNombre)} · ${esc(S!.rol)}${S!.rol === 'consulta' ? ' (solo ver)' : ''}</p>
    ${sesion ? '' : '<div class="aviso">La sesión venció: puede seguir trabajando, pero para sincronizar debe ingresar de nuevo con señal.</div><button class="pri" data-reingreso>Ingresar de nuevo</button>'}</div>
    <div class="card"><b>Sincronización</b><p class="sub">Última: ${hace(ult)} · ${p.total} por subir${p.conflictos ? ` · ${p.conflictos} con problema` : ''}</p><button class="pri" data-sync>Sincronizar ahora</button></div>
    ${p.conflictos ? `<h3>Rechazados por el servidor</h3><p class="sub">Revise y corrija; mientras tanto no se suben.</p>${p.ops.filter((o) => o.estado === 'conflicto').map((o) => `<div class="card"><b>${esc(o.cambios.map((c) => c.tabla).join(', '))}</b><div class="err">${esc(o.error ?? '')}</div><div class="dos"><button data-reintentar="${o.seq}">Reintentar</button><button data-descartar="${o.seq}">Descartar</button></div></div>`).join('')}${p.fotos.filter((f) => f.estado === 'conflicto').map((f) => `<div class="card"><b>Foto</b><div class="err">${esc(f.error ?? '')}</div><div class="dos"><button data-reintentar-foto="${esc(f.id)}">Reintentar</button><button data-descartar-foto="${esc(f.id)}">Descartar</button></div></div>`).join('')}` : ''}
    <div class="dos" style="margin-top:8px"><button class="sec" data-respaldo style="margin-top:0">Respaldo</button><button class="sec" data-desh-ult style="margin-top:0">Deshacer último</button></div>
    <button class="sec" data-salir>Cerrar sesión</button></section>`;
  },
};

// ---------- fotos ----------
async function galeria(filtro: Record<string, string>) {
  const [k, v] = Object.entries(filtro)[0]!;
  const nube = (await db.fotos.where(k).equals(v).toArray()).filter((f) => !f.deleted_at).sort((a, b) => String(b.tomada_en).localeCompare(String(a.tomada_en)));
  const loc = (await db._fotos.toArray()).filter((f) => (f.fila as any)[k] === v);
  const g = $('#galeria'); if (!g) return;
  g.innerHTML = [...loc.map((f) => `<div class="mini"><img src="${URL.createObjectURL(f.foto.blob)}" alt="Foto pendiente"><small>${f.estado === 'pendiente' ? 'Por subir' : 'Problema'}</small></div>`),
    ...nube.map((f) => `<button class="mini" data-ruta="${esc(f.ruta)}"><span class="sub">Cargando…</span></button>`)].join('') || '<p class="sub">Todavía no hay fotos.</p>';
  if (!nube.length) return;
  try {
    const urls = await enlaces(nube.map((f) => f.ruta));
    g.querySelectorAll<HTMLElement>('[data-ruta]').forEach((b) => { const u = urls.get(b.dataset.ruta!); b.innerHTML = u ? `<img src="${esc(u)}" alt="Foto" loading="lazy">` : '<span class="sub">No disponible</span>'; b.dataset.url = u ?? ''; });
  } catch { g.querySelectorAll('[data-ruta]').forEach((b) => (b.innerHTML = '<span class="sub">Disponible con señal</span>')); }
}
async function tomarFoto(input: HTMLInputElement) {
  const file = input.files?.[0]; if (!file) return; const [tipo, id] = input.dataset.foto!.split(':') as [string, string]; const err = $('#errfoto');
  try {
    err.textContent = 'Comprimiendo…'; const c = await comprimirArchivo(file); const fid = uuid();
    const fila = filaFoto({ id: fid, organizacionId: S!.orgId, ...(tipo === 'animal' ? { animalId: id } : { compraLoteId: id }) }, c);
    await guardarFotoLocal({ id: fid, fila, foto: c, estado: 'pendiente' }); err.textContent = ''; toast(`Foto guardada (${Math.round(c.bytes / 1024)} KB)`);
    await (V.p === 'animal' ? galeria({ animal_id: id }) : galeria({ compra_lote_id: id })); await actualizarBarra(); void sincronizar().then(refrescar);
  } catch (e) { err.textContent = 'No se pudo guardar la foto: ' + (e as Error).message; }
  input.value = '';
}
function ampliar(url: string) { const o = document.createElement('div'); o.className = 'visor'; o.innerHTML = `<img src="${esc(url)}" alt="Foto ampliada">`; o.onclick = () => o.remove(); document.body.append(o); }

// ---------- eventos ----------
document.addEventListener('click', async (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-ir],[data-a],[data-l],[data-ag],[data-ord],[data-tema-set],[data-tema-toggle],[data-reg],[data-sync],[data-pesar],[data-ruta],[data-salir],[data-respaldo],[data-desh-ult],[data-reingreso],[data-reintentar],[data-descartar],[data-reintentar-foto],[data-descartar-foto]');
  if (!t || !S) return; const d = t.dataset;
  if (d.reg) ir('registros', { id: undefined, pesar: false, regTipo: d.reg }); else if (d.ir) ir(d.ir, { id: undefined, pesar: false, regTipo: undefined }); else if (d.a) ir('animal', { id: d.a }); else if (d.l) ir('lote', { id: d.l });
  else if (d.ag !== undefined) ir('lotes', { agotados: d.ag === '1' }); else if (d.ord !== undefined) ir('lotes', { ordenLotes: d.ord }); else if (d.temaSet) { setTema(d.temaSet as Tema); await pintar(); } else if (d.temaToggle !== undefined) { const oscuro = document.documentElement.dataset.tema === 'oscuro' || (!document.documentElement.dataset.tema && matchMedia('(prefers-color-scheme: dark)').matches); setTema(oscuro ? 'claro' : 'oscuro'); await pintar(); } else if (d.pesar !== undefined) ir('buscar', { pesar: true });
  else if (d.ruta && d.url) ampliar(d.url);
  else if (d.sync !== undefined) { const etiqueta = t.querySelector('span'); if (etiqueta) etiqueta.textContent = 'Sincronizando…'; t.setAttribute('aria-busy', 'true'); const r = await sincronizar(); await cargar(); toast(r.error ? 'Error: ' + r.error : r.sinRed ? 'Sin señal: queda pendiente' : `Listo: ${r.subidas} subidas, ${r.bajadas} nuevas${r.conflictos ? ', ' + r.conflictos + ' con problema' : ''}`); await pintar(); }
  else if (d.reintentar) { await db._outbox.update(Number(d.reintentar), { estado: 'pendiente', error: undefined }); toast('Quedó en cola'); await pintar(); }
  else if (d.descartar) { if (confirm('¿Descartar este registro? No se podrá recuperar.')) { await descartar(Number(d.descartar)); await cargar(); await pintar(); } }
  else if (d.reintentarFoto) { await db._fotos.update(d.reintentarFoto, { estado: 'pendiente', error: undefined }); await pintar(); }
  else if (d.descartarFoto) { if (confirm('¿Descartar esta foto?')) { await db._fotos.delete(d.descartarFoto); await pintar(); } }
  else if (d.respaldo !== undefined) await respaldo();
  else if (d.deshUlt !== undefined) {
    const ult = (await db._outbox.where('estado').equals('pendiente').sortBy('seq')).at(-1);
    if (!ult) toast('No hay ningún cambio pendiente por deshacer');
    else { await deshacerOp(ult.seq!); await cargar(); await pintar(); toast('Último registro deshecho'); }
  }
  else if (d.reingreso !== undefined) { await pantallaIngreso(); }
  else if (d.salir !== undefined) await salir();
});
document.addEventListener('change', (ev) => { const i = ev.target as HTMLInputElement; if (i.matches?.('[data-foto]')) void tomarFoto(i); });
$('nav').addEventListener('click', () => {});

const descartar = (seq: number) => deshacerOp(seq);
async function respaldo() {
  const out: Record<string, unknown> = { generado: new Date().toISOString(), sesion: S };
  for (const t of [...TABLAS, '_outbox', '_fotos']) out[t] = t === '_fotos' ? (await db._fotos.toArray()).map((f) => ({ ...f, foto: { ...f.foto, blob: '(archivo)' } })) : await db.table(t).toArray();
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' })); a.download = `respaldo-ganado-${hoy()}.json`; a.click();
}
async function salir() {
  const p = await pendientes();
  if (p.total + p.conflictos > 0 && !confirm(`Hay ${p.total + p.conflictos} registros sin subir que se perderían al salir. ¿Salir de todos modos?`)) return;
  await supabase.auth.signOut().catch(() => {});
  await Promise.all([...TABLAS, '_outbox', '_cursor', '_fotos', '_meta'].map((t) => db.table(t).clear())); C.S = S = null; C.M = M = null; await pantallaIngreso();
}

async function cambiarOrg(orgId: string, orgNombre: string, rol: string) {
  const p = await pendientes();
  if (p.total + p.conflictos > 0 && !confirm(`Hay ${p.total + p.conflictos} registros sin subir en ${S!.orgNombre}. ¿Cambiar de ganadería de todos modos?`)) return;
  await Promise.all([...TABLAS, '_outbox', '_cursor', '_fotos'].map((t) => db.table(t).clear()));
  C.S = S = { ...S!, orgId, orgNombre, rol };
  await meta.set('sesion', S); await entrar(true);
}

// ---------- arranque ----------
async function iniciar() {
  aplicarTema(temaActual());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (temaActual() === 'auto') aplicarTema('auto'); });
  setRapidos((await meta.get<string[]>('rapidos')) ?? null);
  C.S = S = (await meta.get<Sesion>('sesion')) ?? null;
  if (!S) return pantallaIngreso();
  await entrar(false);
  window.addEventListener('online', () => void sincronizar().then(refrescar));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void sincronizar().then(refrescar); });
  window.addEventListener('offline', () => void actualizarBarra());
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
void iniciar();
