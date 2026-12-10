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
import { manejo, htmlLoteManejoAnimal, activarLoteManejoAnimal, grupoDeAnimal } from './manejo.ts';
import { informe as informePantalla } from './informe.ts';

// ---------- utilidades ----------
// Iconos SVG inline (offline-first) con las formas de Material Symbols Outlined que usa Stitch.
const ico = (d: string) => `<svg width="24" height="24" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">${d}</svg>`;
const I = {
  inicio: ico('<path d="M240-200h120v-240h240v240h120v-360L480-740 240-560v360Zm-80 80v-480l320-240 320 240v480H520v-240h-80v240H160Zm320-350Z"/>'),
  buscar: ico('<path d="M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z"/>'),
  lotes: ico('<path d="M120-520v-320h320v320H120Zm0 400v-320h320v320H120Zm400-400v-320h320v320H520Zm0 400v-320h320v320H520ZM200-600h160v-160H200v160Zm400 0h160v-160H600v160Zm0 400h160v-160H600v160Zm-400 0h160v-160H200v160Zm400-400Zm0 240Zm-240 0Zm0-240Z"/>'),
  mas: ico('<path d="M120-240v-80h720v80H120Zm0-200v-80h720v80H120Zm0-200v-80h720v80H120Z"/>'),
  vender: ico('<path d="M440-160v-487L216-423l-56-57 320-320 320 320-56 57-224-224v487h-80Z"/>'),
  comprar: ico('<path d="M440-800v487L216-537l-56 57 320 320 320-320-56-57-224 224v-487h-80Z"/>'),
  pesar: ico('<path d="M80-80q0-111 29.5-189.5T185-400q46-52 103-80.5T400-520v-120q-137-17-228.5-84.5T80-880h800q0 88-91.5 155.5T560-640v120q55 11 112 39.5T775-400q46 52 75.5 130.5T880-80H640v-80h155q-18-152-113.5-220T480-448q-106 0-201.5 68T165-160h155v80H80Zm562-659.5Q713-764 755-800H205q42 36 113 60.5T480-715q91 0 162-24.5ZM480-80q-33 0-56.5-23.5T400-160q0-17 6.5-31t17.5-25q24-24 81-50.5T640-320q-28 78-54 135t-50 81q-11 11-25 17.5T480-80Zm0-635Z"/>'),
  nacer: ico('<path d="M216-176q-45-45-70.5-104T120-402q0-63 24-124.5T222-642q35-35 86.5-60t122-39.5Q501-756 591.5-759t202.5 7q8 106 5 195t-16.5 160.5q-13.5 71.5-38 125T684-182q-53 53-112.5 77.5T450-80q-65 0-127-25.5T216-176Zm112-16q29 17 59.5 24.5T450-160q46 0 91-18.5t86-59.5q18-18 36.5-50.5t32-85Q709-426 716-500.5t2-177.5q-49-2-110.5-1.5T485-670q-61 9-116 29t-90 55q-45 45-62 89t-17 85q0 59 22.5 103.5T262-246q42-80 111-153.5T534-520q-72 63-125.5 142.5T328-192Zm0 0Zm0 0Z"/>'),
  reporte: ico('<path d="M320-240h320v-80H320v80Zm0-160h320v-80H320v80ZM240-80q-33 0-56.5-23.5T160-160v-640q0-33 23.5-56.5T240-880h320l240 240v480q0 33-23.5 56.5T720-80H240Zm280-520v-200H240v640h480v-440H520ZM240-800v200-200 640-640Z"/>'),
  foto: ico('<path d="M480-260q75 0 127.5-52.5T660-440q0-75-52.5-127.5T480-620q-75 0-127.5 52.5T300-440q0 75 52.5 127.5T480-260Zm0-80q-42 0-71-29t-29-71q0-42 29-71t71-29q42 0 71 29t29 71q0 42-29 71t-71 29ZM160-120q-33 0-56.5-23.5T80-200v-480q0-33 23.5-56.5T160-760h126l74-80h240l74 80h126q33 0 56.5 23.5T880-680v480q0 33-23.5 56.5T800-120H160Zm0-80h640v-480H638l-73-80H395l-73 80H160v480Zm320-240Z"/>'),
  gastos: ico('<path d="M560-440q-50 0-85-35t-35-85q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35ZM280-320q-33 0-56.5-23.5T200-400v-320q0-33 23.5-56.5T280-800h560q33 0 56.5 23.5T920-720v320q0 33-23.5 56.5T840-320H280Zm80-80h400q0-33 23.5-56.5T840-480v-160q-33 0-56.5-23.5T760-720H360q0 33-23.5 56.5T280-640v160q33 0 56.5 23.5T360-400Zm440 240H120q-33 0-56.5-23.5T40-240v-440h80v440h680v80ZM280-400v-320 320Z"/>'),
  registros: ico('<path d="M348.5-291.5Q360-303 360-320t-11.5-28.5Q337-360 320-360t-28.5 11.5Q280-337 280-320t11.5 28.5Q303-280 320-280t28.5-11.5Zm0-160Q360-463 360-480t-11.5-28.5Q337-520 320-520t-28.5 11.5Q280-497 280-480t11.5 28.5Q303-440 320-440t28.5-11.5Zm0-160Q360-623 360-640t-11.5-28.5Q337-680 320-680t-28.5 11.5Q280-657 280-640t11.5 28.5Q303-600 320-600t28.5-11.5ZM440-280h240v-80H440v80Zm0-160h240v-80H440v80Zm0-160h240v-80H440v80ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0-560v560-560Z"/>'),
  traslados: ico('<path d="M280-160 80-360l200-200 56 57-103 103h287v80H233l103 103-56 57Zm400-240-56-57 103-103H440v-80h287L624-743l56-57 200 200-200 200Z"/>'),
  bajas: ico('<path d="m792-282-58-56 26-26v-232L596-760H364l-26 26-56-58 48-48h300l210 210v298l-48 50ZM520-552v-128h-80v48l80 80ZM820-28 678-170l-48 50H330L120-332v-298l48-48L28-820l56-56L876-84l-56 56ZM536-536ZM364-200h232l26-26-396-396-26 26v232l164 164Zm87.5-91.5Q440-303 440-320t11.5-28.5Q463-360 480-360t28.5 11.5Q520-337 520-320t-11.5 28.5Q497-280 480-280t-28.5-11.5ZM424-424Z"/>'),
  ventas: ico('<path d="m136-240-56-56 296-298 160 160 208-206H640v-80h240v240h-80v-104L536-320 376-480 136-240Z"/>'),
  trending: ico('<path d="m136-240-56-56 296-298 160 160 208-206H640v-80h240v240h-80v-104L536-320 376-480 136-240Z"/>'),
  movimientos: ico('<path d="M320-440v-287L217-624l-57-56 200-200 200 200-57 56-103-103v287h-80ZM600-80 400-280l57-56 103 103v-287h80v287l103-103 57 56L600-80Z"/>'),
  colores: ico('<path d="M480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-83 32.5-156t88-127Q256-817 330-848.5T488-880q80 0 151 27.5t124.5 76q53.5 48.5 85 115T880-518q0 115-70 176.5T640-280h-74q-9 0-12.5 5t-3.5 11q0 12 15 34.5t15 51.5q0 50-27.5 74T480-80Zm0-400Zm-177 23q17-17 17-43t-17-43q-17-17-43-17t-43 17q-17 17-17 43t17 43q17 17 43 17t43-17Zm120-160q17-17 17-43t-17-43q-17-17-43-17t-43 17q-17 17-17 43t17 43q17 17 43 17t43-17Zm200 0q17-17 17-43t-17-43q-17-17-43-17t-43 17q-17 17-17 43t17 43q17 17 43 17t43-17Zm120 160q17-17 17-43t-17-43q-17-17-43-17t-43 17q-17 17-17 43t17 43q17 17 43 17t43-17ZM480-160q9 0 14.5-5t5.5-13q0-14-15-33t-15-57q0-42 29-67t71-25h70q66 0 113-38.5T800-518q0-121-92.5-201.5T488-800q-136 0-232 93t-96 227q0 133 93.5 226.5T480-160Z"/>'),
  usuarios: ico('<path d="M40-160v-112q0-34 17.5-62.5T104-378q62-31 126-46.5T360-440q66 0 130 15.5T616-378q29 15 46.5 43.5T680-272v112H40Zm720 0v-120q0-44-24.5-84.5T666-434q51 6 96 20.5t84 35.5q36 20 55 44.5t19 53.5v120H760ZM247-527q-47-47-47-113t47-113q47-47 113-47t113 47q47 47 47 113t-47 113q-47 47-113 47t-113-47Zm466 0q-47 47-113 47-11 0-28-2.5t-28-5.5q27-32 41.5-71t14.5-81q0-42-14.5-81T544-792q14-5 28-6.5t28-1.5q66 0 113 47t47 113q0 66-47 113ZM120-240h480v-32q0-11-5.5-20T580-306q-54-27-109-40.5T360-360q-56 0-111 13.5T140-306q-9 5-14.5 14t-5.5 20v32Zm296.5-343.5Q440-607 440-640t-23.5-56.5Q393-720 360-720t-56.5 23.5Q280-673 280-640t23.5 56.5Q327-560 360-560t56.5-23.5ZM360-240Zm0-400Z"/>'),
  config: ico('<path d="m370-80-16-128q-13-5-24.5-12T307-235l-119 50L78-375l103-78q-1-7-1-13.5v-27q0-6.5 1-13.5L78-585l110-190 119 50q11-8 23-15t24-12l16-128h220l16 128q13 5 24.5 12t22.5 15l119-50 110 190-103 78q1 7 1 13.5v27q0 6.5-2 13.5l103 78-110 190-118-50q-11 8-23 15t-24 12L590-80H370Zm70-80h79l14-106q31-8 57.5-23.5T639-327l99 41 39-68-86-65q5-14 7-29.5t2-31.5q0-16-2-31.5t-7-29.5l86-65-39-68-99 42q-22-23-48.5-38.5T533-694l-13-106h-79l-14 106q-31 8-57.5 23.5T321-633l-99-41-39 68 86 64q-5 15-7 30t-2 32q0 16 2 31t7 30l-86 65 39 68 99-42q22 23 48.5 38.5T427-266l13 106Zm42-180q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Zm-2-140Z"/>'),
  informe: ico('<path d="M280-280h80v-280h-80v280Zm160 0h80v-400h-80v400Zm160 0h80v-160h-80v160ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0-560v560-560Z"/>'),
  historial: ico('<path d="M480-120q-138 0-240.5-91.5T122-440h82q14 104 92.5 172T480-200q117 0 198.5-81.5T760-480q0-117-81.5-198.5T480-760q-69 0-129 32t-101 88h110v80H120v-240h80v94q51-64 124.5-99T480-840q75 0 140.5 28.5t114 77q48.5 48.5 77 114T840-480q0 75-28.5 140.5t-77 114q-48.5 48.5-114 77T480-120Zm112-192L440-464v-216h80v184l128 128-56 56Z"/>'),
  chevron: ico('<path d="M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z"/>'),
  sol: ico('<path d="M565-395q35-35 35-85t-35-85q-35-35-85-35t-85 35q-35 35-35 85t35 85q35 35 85 35t85-35Zm-226.5 56.5Q280-397 280-480t58.5-141.5Q397-680 480-680t141.5 58.5Q680-563 680-480t-58.5 141.5Q563-280 480-280t-141.5-58.5ZM200-440H40v-80h160v80Zm720 0H760v-80h160v80ZM440-760v-160h80v160h-80Zm0 720v-160h80v160h-80ZM256-650l-101-97 57-59 96 100-52 56Zm492 496-97-101 53-55 101 97-57 59Zm-98-550 97-101 59 57-100 96-56-52ZM154-212l101-97 55 53-97 101-59-57Zm326-268Z"/>'),
  luna: ico('<path d="M480-120q-150 0-255-105T120-480q0-150 105-255t255-105q14 0 27.5 1t26.5 3q-41 29-65.5 75.5T444-660q0 90 63 153t153 63q55 0 101-24.5t75-65.5q2 13 3 26.5t1 27.5q0 150-105 255T480-120Zm0-80q88 0 158-48.5T740-375q-20 5-40 8t-40 3q-123 0-209.5-86.5T364-660q0-20 3-40t8-40q-78 32-126.5 102T200-480q0 116 82 198t198 82Zm-10-270Z"/>'),
  nube: ico('<path d="m414-280 226-226-58-58-169 169-84-84-57 57 142 142ZM260-160q-91 0-155.5-63T40-377q0-78 47-139t123-78q25-92 100-149t170-57q117 0 198.5 81.5T760-520q69 8 114.5 59.5T920-340q0 75-52.5 127.5T740-160H260Zm0-80h480q42 0 71-29t29-71q0-42-29-71t-71-29h-60v-80q0-83-58.5-141.5T480-720q-83 0-141.5 58.5T280-520h-20q-58 0-99 41t-41 99q0 58 41 99t99 41Zm220-240Z"/>'),
  nubeSube: ico('<path d="M260-160q-91 0-155.5-63T40-377q0-78 47-139t123-78q25-92 100-149t170-57q117 0 198.5 81.5T760-520q69 8 114.5 59.5T920-340q0 75-52.5 127.5T740-160H520q-33 0-56.5-23.5T440-240v-206l-64 62-56-56 160-160 160 160-56 56-64-62v206h220q42 0 71-29t29-71q0-42-29-71t-71-29h-60v-80q0-83-58.5-141.5T480-720q-83 0-141.5 58.5T280-520h-20q-58 0-99 41t-41 99q0 58 41 99t99 41h100v80H260Zm220-280Z"/>'),
  nubeOff: ico('<path d="M792-56 686-160H260q-92 0-156-64T40-380q0-77 47.5-137T210-594q3-8 6-15.5t6-16.5L56-792l56-56 736 736-56 56ZM260-240h346L284-562q-2 11-3 21t-1 21h-20q-58 0-99 41t-41 99q0 58 41 99t99 41Zm185-161Zm419 191-58-56q17-14 25.5-32.5T840-340q0-42-29-71t-71-29h-60v-80q0-83-58.5-141.5T480-720q-27 0-52 6.5T380-693l-58-58q35-24 74.5-36.5T480-800q117 0 198.5 81.5T760-520q69 8 114.5 59.5T920-340q0 39-15 72.5T864-210ZM593-479Z"/>'),
  alerta: ico('<path d="m40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm330.5-51.5Q520-263 520-280t-11.5-28.5Q497-320 480-320t-28.5 11.5Q440-297 440-280t11.5 28.5Q463-240 480-240t28.5-11.5ZM440-360h80v-200h-80v200Zm40-100Z"/>'),
  ojo: ico('<path d="M607.5-372.5Q660-425 660-500t-52.5-127.5Q555-680 480-680t-127.5 52.5Q300-575 300-500t52.5 127.5Q405-320 480-320t127.5-52.5Zm-204-51Q372-455 372-500t31.5-76.5Q435-608 480-608t76.5 31.5Q588-545 588-500t-31.5 76.5Q525-392 480-392t-76.5-31.5ZM214-281.5Q94-363 40-500q54-137 174-218.5T480-800q146 0 266 81.5T920-500q-54 137-174 218.5T480-200q-146 0-266-81.5ZM480-500Zm207.5 160.5Q782-399 832-500q-50-101-144.5-160.5T480-720q-113 0-207.5 59.5T128-500q50 101 144.5 160.5T480-280q113 0 207.5-59.5Z"/>'),
  ojoOff: ico('<path d="m644-428-58-58q9-47-27-88t-93-32l-58-58q17-8 34.5-12t37.5-4q75 0 127.5 52.5T660-500q0 20-4 37.5T644-428Zm128 126-58-56q38-29 67.5-63.5T832-500q-50-101-143.5-160.5T480-720q-29 0-57 4t-55 12l-62-62q41-17 84-25.5t90-8.5q151 0 269 83.5T920-500q-23 59-60.5 109.5T772-302Zm20 246L624-222q-35 11-70.5 16.5T480-200q-151 0-269-83.5T40-500q21-53 53-98.5t73-81.5L56-792l56-56 736 736-56 56ZM222-624q-29 26-53 57t-41 67q50 101 143.5 160.5T480-280q20 0 39-2.5t39-5.5l-36-38q-11 3-21 4.5t-21 1.5q-75 0-127.5-52.5T300-500q0-11 1.5-21t4.5-21l-84-82Zm319 93Zm-151 75Z"/>'),
  offline: ico('<path d="M320-280h320v-80H320v80Zm118-120 226-226-57-55-169 169-86-86-56 56 142 142Zm42 320q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z"/>') };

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
  if (t.includes('venta')) return I.trending;
  if (t.includes('baja') || t.includes('muerte')) return I.bajas;
  return I.registros;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function fechaTexto(iso: string) {
  const d = String(iso ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return d || 'sin fecha';
  const [y, m, day] = d.split('-');
  return `${day} ${MESES[Number(m) - 1] ?? ''} ${y}`;
}
function fechaDia(iso: string) {
  const d = String(iso ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return d || '—';
  if (d === hoy()) return 'Hoy';
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1); ayer.setMinutes(ayer.getMinutes() - ayer.getTimezoneOffset());
  if (d === ayer.toISOString().slice(0, 10)) return 'Ayer';
  return fechaTexto(d);
}

// La actividad se agrupa por fecha y tipo: "Se vendieron 20 animales · 09 dic 2026".
function actividadReciente(m: Modelo) {
  type Ev = { fecha: string; clase: string; icono: string; titulo: string; detalle: string; n: number; valor: number; orden: number };
  const ev: Ev[] = [];
  const cab = new Map<string, number>(), val = new Map<string, number>();
  for (const l of m.datos.ventaDet) if (!l.deleted_at) {
    const id = String(l.venta_id);
    cab.set(id, (cab.get(id) ?? 0) + Number(l.cantidad_cabezas ?? 0));
    val.set(id, (val.get(id) ?? 0) + Number(l.valor_venta ?? 0));
  }
  for (const r of m.datos.registros) if (!r.deleted_at) {
    const tipo = String(r.tipo ?? 'Registro');
    ev.push({ fecha: String(r.fecha ?? ''), clase: 'reg:' + tipo, icono: iconoEvento(tipo), titulo: tipo, detalle: String(r.descripcion ?? ''), n: 1, valor: 0, orden: 4 });
  }
  for (const p of m.datos.pesajes) if (!p.deleted_at) {
    const a = p.animal_id ? m.porId.get(String(p.animal_id)) : null;
    ev.push({ fecha: String(p.fecha ?? ''), clase: 'pesaje', icono: I.pesar, titulo: 'Pesaje', detalle: a ? `${a.numero} · ${a.cat}` : '', n: 1, valor: Number(p.peso_kg) || 0, orden: 2 });
  }
  for (const v of m.datos.ventas) if (!v.deleted_at) {
    const id = String(v.id);
    ev.push({ fecha: String(v.fecha_venta ?? ''), clase: 'venta', icono: I.trending, titulo: 'Venta', detalle: String(v.nombre_venta ?? ''), n: cab.get(id) ?? 1, valor: val.get(id) ?? 0, orden: 1 });
  }
  for (const b of m.datos.bajas) if (!b.deleted_at) ev.push({ fecha: String(b.fecha ?? ''), clase: 'baja', icono: I.bajas, titulo: 'Baja', detalle: String(b.motivo ?? ''), n: Number(b.cantidad_cabezas ?? 1), valor: 0, orden: 3 });

  const grupos = new Map<string, { fecha: string; clase: string; icono: string; titulo: string; detalles: string[]; n: number; k: number; valor: number; orden: number }>();
  for (const e of ev) {
    if (!e.fecha) continue;
    const fecha = e.fecha.slice(0, 10), clave = fecha + '|' + e.clase;
    const g = grupos.get(clave) ?? { fecha, clase: e.clase, icono: e.icono, titulo: e.titulo, detalles: [], n: 0, k: 0, valor: 0, orden: e.orden };
    g.n += e.n; g.k += 1; g.valor += e.valor;
    if (e.detalle && !g.detalles.includes(e.detalle) && g.detalles.length < 2) g.detalles.push(e.detalle);
    grupos.set(clave, g);
  }
  const cuantos = (n: number, uno: string, varios: string) => `${nf.format(n)} ${n === 1 ? uno : varios}`;
  return [...grupos.values()].map((g) => {
    let titulo = g.titulo, detalle = g.detalles.join(' · ');
    if (g.clase === 'venta') {
      titulo = g.n === 1 ? 'Se vendió 1 animal' : `Se vendieron ${nf.format(g.n)} animales`;
      detalle = `${cuantos(g.k, 'venta', 'ventas')}${g.valor ? ' · ' + plata(g.valor) : g.detalles[0] ? ' · ' + g.detalles[0] : ''}`;
    } else if (g.clase === 'pesaje') {
      titulo = g.k === 1 ? 'Pesaje registrado' : 'Pesajes registrados';
      detalle = `${cuantos(g.n, 'animal', 'animales')} · promedio ${kgs(g.n ? g.valor / g.n : 0)}`;
    } else if (g.clase === 'baja') {
      titulo = g.k === 1 ? 'Baja registrada' : 'Bajas registradas';
      detalle = `${cuantos(g.n, 'animal', 'animales')}${g.detalles[0] ? ' · ' + g.detalles[0] : ''}`;
    } else {
      titulo = g.titulo + (g.k > 1 ? ` (${nf.format(g.k)})` : '');
      detalle = (g.k > 1 ? cuantos(g.k, 'registro', 'registros') : '') + (g.k > 1 && g.detalles[0] ? ' · ' : '') + (g.detalles[0] ?? '');
    }
    return { icono: g.icono, titulo, detalle, dia: fechaDia(g.fecha), fecha: g.fecha, orden: g.orden };
  }).sort((a, b) => b.fecha.localeCompare(a.fecha) || a.orden - b.orden).slice(0, 6);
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
// El esqueleto vive en index.html para que la primera pintura ya lo muestre;
// aquí se guarda una copia y se reutiliza mientras se descargan los datos.
const ESQ = { topbar: '', vista: '', nav: '' };
function capturarEsqueleto() {
  ESQ.topbar = document.getElementById('topbar')?.innerHTML ?? '';
  ESQ.vista = document.getElementById('vista')?.innerHTML ?? '';
  ESQ.nav = document.getElementById('nav')?.innerHTML ?? '';
}
function pintarEsqueleto(texto = 'Cargando los datos de la ganadería…') {
  document.body.classList.remove('login-activo');
  const t = document.getElementById('topbar');
  if (t) { t.hidden = false; t.innerHTML = ESQ.topbar; }
  const v = document.getElementById('vista');
  if (v) {
    v.innerHTML = ESQ.vista;
    v.setAttribute('aria-busy', 'true');
    const aviso = v.querySelector<HTMLElement>('[role="status"]');
    if (aviso) aviso.textContent = texto;
  }
  const n = document.getElementById('nav');
  if (n) n.innerHTML = ESQ.nav;
  const b = document.getElementById('barra');
  if (b) b.hidden = true;
  scrollTo(0, 0);
}

async function pantallaIngreso(msg = '') {
  pintarTopbar();
  $('nav').innerHTML = '';
  $('#vista').removeAttribute('aria-busy');
  const barra = document.getElementById('barra');
  if (barra) barra.hidden = true;
  document.body.classList.add('login-activo');
  const oscuro = document.documentElement.dataset.tema === 'oscuro' || (!document.documentElement.dataset.tema && matchMedia('(prefers-color-scheme: dark)').matches);
  const enLinea = navigator.onLine;
  $('#vista').innerHTML = `<div class="login">
  <header class="login-barra">
    <span class="sub">Control ganadero · PWA</span>
    <div class="login-acciones">
      <button type="button" class="icono-boton" data-tema-login aria-label="Cambiar tema claro u oscuro" title="Cambiar tema">${oscuro ? I.sol : I.luna}</button>
      <span class="chip-estado" role="status">${enLinea ? I.nube : I.nubeOff}<span>${enLinea ? 'En línea' : 'Sin señal'}</span></span>
    </div>
  </header>
  <main class="login-centro">
    <section class="login-marca">
      <p class="kicker">Gestión de fincas</p>
      <h1>GanApp</h1>
      <p class="sub">Ganado en finca · inventario y cuentas al día</p>
    </section>
    <section class="card login-card" aria-label="Formulario de acceso">
      <h2>Iniciar sesión</h2>
      <p class="sub">Ingresa con tu cuenta de finca</p>
      <form id="login">
        <label for="em">Correo electrónico</label><input id="em" type="email" inputmode="email" autocomplete="username" placeholder="correo@tufinca.com" required>
        <label for="pw">Contraseña</label>
        <div class="campo-pw"><input id="pw" type="password" autocomplete="current-password" placeholder="••••••••" required><button type="button" class="ver-pw" data-ver-pw aria-label="Mostrar contraseña" title="Mostrar contraseña">${I.ojo}</button></div>
        <div class="login-recuperar"><button type="button" class="enlace" data-recuperar>Recuperar contraseña</button></div>
        <div class="err" role="alert">${esc(msg)}</div>
        <div id="aviso-login" class="bien" role="status" hidden></div>
        <button class="pri" type="submit">Ingresar a la finca</button>
      </form>
      <div class="login-offline">${I.offline}<p>La primera vez necesitas señal para descargar los datos. Luego podrás trabajar sin internet desde el celular.</p></div>
    </section>
  </main>
  <footer class="login-pie"><p class="sub">Acceso por roles · Propietario, Administrador, Operario y Consulta</p></footer>
  </div>`;

  const temaBtn = $('[data-tema-login]');
  temaBtn.onclick = () => {
    const antesOscuro = document.documentElement.dataset.tema === 'oscuro' || (!document.documentElement.dataset.tema && matchMedia('(prefers-color-scheme: dark)').matches);
    setTema(antesOscuro ? 'claro' : 'oscuro');
    temaBtn.innerHTML = document.documentElement.dataset.tema === 'oscuro' ? I.sol : I.luna;
  };
  const pw = $<HTMLInputElement>('#pw'), ver = $('[data-ver-pw]');
  ver.onclick = () => {
    const oculto = pw.type === 'password';
    pw.type = oculto ? 'text' : 'password';
    ver.innerHTML = oculto ? I.ojoOff : I.ojo;
    ver.setAttribute('aria-label', oculto ? 'Ocultar contraseña' : 'Mostrar contraseña');
    ver.setAttribute('title', oculto ? 'Ocultar contraseña' : 'Mostrar contraseña');
    pw.focus();
  };
  const aviso = $('#aviso-login');
  $('[data-recuperar]').onclick = async () => {
    const em = $<HTMLInputElement>('#em').value.trim();
    aviso.hidden = false;
    if (!em) { aviso.className = 'aviso'; aviso.textContent = 'Escriba su correo y vuelva a tocar «Recuperar contraseña».'; $<HTMLInputElement>('#em').focus(); return; }
    aviso.className = 'bien'; aviso.textContent = 'Enviando el enlace…';
    const { error } = await supabase.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname }).catch(() => ({ error: true }));
    aviso.className = error ? 'aviso' : 'bien';
    aviso.textContent = error ? 'No se pudo enviar el enlace. Revise la conexión e intente de nuevo.' : `Le enviamos un enlace a ${em}. Revise también la carpeta de spam.`;
  };
  $<HTMLFormElement>('#login').onsubmit = async (e) => {
    e.preventDefault(); aviso.hidden = true; const err = $('#login .err'); err.textContent = 'Ingresando…';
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
  document.body.classList.remove('login-activo');
  pintarEsqueleto(primera ? 'Descargando los datos de la ganadería…' : 'Abriendo los datos de la finca…');
  if (primera) { const r = await sincronizar(); if (r.error || r.sinRed) { C.S = S = null; await meta.set('sesion', undefined); return pantallaIngreso(r.error ? 'No se pudieron descargar los datos: ' + r.error : 'Sin señal: la primera vez necesita internet.'); } }
  await cargar(); ir('inicio');
  if (!primera) void sincronizar().then(refrescar);
}
async function refrescar() { await cargar(); if (!document.activeElement || !(document.activeElement as HTMLElement).matches('input,textarea')) await pintar(); await actualizarBarra(); }

// ---------- pintar ----------
async function pintar() {
  if (!S || !M) return;
  document.body.classList.remove('login-activo');
  $('#vista').removeAttribute('aria-busy');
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
    <div class="tiles">${puede() ? `<button data-pesar>${I.pesar}Pesar</button>` : ''}${finanzas() ? `<button data-ir="vender">${I.vender}Vender</button><button data-ir="comprar">${I.comprar}Comprar</button><button data-ir="ventas">${I.trending}Ventas</button>` : ''}${puede() ? `<button data-ir="registros" data-reg="Parto">${I.nacer}Nacimiento</button>` : ''}${finanzas() ? `<button data-ir="gastos">${I.gastos}Gastos</button>` : ''}<button data-ir="movimientos">${I.movimientos}Movimientos</button><button data-ir="lotes">${I.lotes}Compras</button></div>
    ${act.length ? `<section aria-label="Actividad reciente"><div class="seccion-cab"><h2>Actividad reciente</h2><span class="sub">Agrupada por fecha</span></div><div class="actividad">${act.map((x) => `<div class="actividad-item"><div class="izq">${x.icono}<div><b>${esc(x.titulo)}</b><div class="sub">${esc(x.detalle)}</div></div></div><time datetime="${esc(x.fecha)}">${esc(x.dia)}</time></div>`).join('')}</div></section>` : ''}
    <h2>Compras en inventario</h2>${compras.length ? `<p class="sub">De la llegada más reciente a la más antigua.</p>${grupos.map((g) => `<h3>${esc(g.cat)} · ${nf.format(g.total)}</h3>${g.lista.map((d) => `<button class="fila" data-l="${esc(d.loteId)}"><span>${esc(d.lote)}<br><span class="sub">${esc(d.fecha)} · ${nf.format(d.sinChapeta)} sin chapeta · ${plata(d.valor)}</span></span><b class="n">${nf.format(d.disponibles)}</b></button>`).join('')}`).join('')}` : '<p class="sub">No hay compras con inventario.</p>'}
    ${conf.length ? `<div class="aviso">Hay ${conf.length} registro(s) que el servidor rechazó. Revíselos en Más.</div>` : ''}
    ${rev.length ? `<h2>Por revisar (${rev.length})</h2><p class="sub">Toque un lote para corregirlo.</p>${rev.map((d) => `<button class="fila" data-l="${esc(d.loteId)}"><span><b>${esc(d.lote)} · ${esc(d.cat)}</b><br><span class="sub">${esc(d.observ)}</span></span></button>`).join('')}` : ''}`;
  },

  async buscar() {
    const m = M!, f = V.f, disp = disponibles(m);
    const presentes = new Set(disp.map((a) => a.color)), rap = coloresRapidos();
    const quick = rap.filter((c) => presentes.has(c)), hayOtros = [...presentes].some((c) => !rap.includes(c));
    const fincas = m.datos.fincas.filter((x) => !x.deleted_at);
    const ult = new Map<string, { kg: number; fecha: string }>();
    for (const p of m.datos.pesajes) if (!p.deleted_at && p.animal_id) {
      const id = String(p.animal_id), fecha = String(p.fecha ?? ''), prev = ult.get(id);
      if (!prev || fecha >= prev.fecha) ult.set(id, { kg: Number(p.peso_kg) || 0, fecha });
    }
    const pesoDe = (a: AnimalV) => ult.get(a.id)?.kg ?? a.pesoIngreso;
    $('#vista').innerHTML = `<div class="paso-cab"><div><p class="kicker">${V.pesar ? 'Pesaje' : 'Búsqueda'}</p><h1>${V.pesar ? 'Pesar: busque el animal' : 'Buscar en la manga'}</h1></div><span class="pastilla">${nf.format(disp.length)} disponibles</span></div>
    <label for="bn">Buscar animal</label>
    <div class="campo-busqueda">
      <span class="campo-icono" aria-hidden="true">${I.buscar}</span>
      <input id="bn" type="search" value="${esc(f.numero)}" autocomplete="off" autocapitalize="off" aria-label="Buscar animal por chapeta, color o lote" placeholder="Chapeta (ej. 02-? o 145), color o lote…">
      <button type="button" class="campo-comodin" data-q aria-label="Agregar comodín de letra ilegible" title="Agregar ?">?</button>
    </div>
    <p class="busqueda-hint" id="bhint">Usa ? como comodín para una letra ilegible.</p>
    <label>Color</label><div class="chips"><button type="button" data-col="" class="${!f.color ? 'on' : ''}">Todos (${nf.format(disp.length)})</button>${[...quick, ...(hayOtros ? ['*'] : [])].map((c) => `<button type="button" data-col="${esc(c)}" class="${f.color.toLowerCase() === c.toLowerCase() ? 'on' : ''}">${esc(c === '*' ? 'Otros' : c)}</button>`).join('')}</div>
    <details class="filtros"><summary><span>Filtros de peso y finca</span><span class="flecha">${I.chevron}</span></summary>
      <div class="dos"><div><label for="bmin">Peso mín.</label><input id="bmin" inputmode="decimal" value="${esc(f.min)}"></div><div><label for="bmax">Peso máx.</label><input id="bmax" inputmode="decimal" value="${esc(f.max)}"></div></div>
      ${fincas.length > 1 ? `<label for="bf">Finca</label><select id="bf"><option value="">Todas</option>${fincas.map((x) => `<option value="${esc(x.id)}" ${f.finca === x.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>` : ''}
    </details>
    <div id="res"></div>`;
    // Diferencia contra el peso de compra: verde si ganó, rojo si perdió.
    const deltaDe = (a: AnimalV) => {
      const pes = ult.get(a.id), dif = pes && a.pesoIngreso ? pes.kg - a.pesoIngreso : 0;
      return dif ? `<span class="delta ${dif > 0 ? 'pos' : 'neg'}">${dif > 0 ? '+' : '−'}${kgs(Math.abs(dif))}</span>` : '';
    };
    const destacado = (a: AnimalV) => {
      const grupo = grupoDeAnimal(a.id)?.nombre;
      return `<section class="ficha ficha-rapida" aria-label="Ficha rápida del animal">
      <div class="ficha-cab">
        <span class="pelaje" aria-hidden="true" style="--ca:${imagenColor(a.color)}"></span>
        <div class="ficha-datos">
          <div class="ficha-chapeta"><span class="arete">${esc(a.numero)}</span><span class="tag">${esc(a.cat)}</span></div>
          <p class="ficha-linea">${esc(a.color)} · ${esc(a.lote)}</p>
          <p class="sub">${grupo ? 'Manejo: ' + esc(String(grupo)) : 'Ingreso'} · ${esc(fechaTexto(a.fechaCompra ?? ''))}</p>
        </div>
        <div class="ficha-peso"><b>${kgs(pesoDe(a))}</b>${deltaDe(a)}</div>
      </div>
      <button class="pri" data-a="${esc(a.id)}">${V.pesar ? 'Registrar nuevo pesaje' : 'Ver ficha completa'}</button>
    </section>`;
    };
    const resultado = (a: AnimalV) => {
      const pes = ult.get(a.id);
      return `<button class="fila fila-coincidencia" data-a="${esc(a.id)}"><span class="pelaje" aria-hidden="true" style="--ca:${imagenColor(a.color)}"></span><span class="coincidencia-datos"><b class="chapeta-linea">Chapeta ${esc(a.numero)}</b><span class="sub">${esc(a.cat)} · ${esc(a.color)} · ${esc(a.lote)}</span></span><span class="coincidencia-peso"><b>${kgs(pes?.kg ?? a.pesoIngreso)}</b>${deltaDe(a)}</span></button>`;
    };
    const res = () => {
      const lista = f.color === '*' ? disp.filter((a) => !rap.includes(a.color)) : disp;
      const r = D.buscarAnimales(lista.map((a) => ({ ...a, fincaId: a.fincaId, estado: 'Disponible' })), { numero: f.numero, color: f.color && f.color !== '*' ? f.color : undefined, pesoMin: f.min ? num(f.min) : undefined, pesoMax: f.max ? num(f.max) : undefined, fincaId: f.finca || undefined }) as unknown as AnimalV[];
      const hint = $('#bhint');
      if (hint) hint.textContent = `Usa ? como comodín · ${nf.format(r.length)} coincidencia${r.length === 1 ? '' : 's'} en el celular`;
      const cont = $('#res'); if (!cont) return;
      if (!r.length) { cont.innerHTML = `<div class="vacio"><div class="izq">${I.buscar}<span>No hay animales que coincidan. Pruebe otra chapeta, color o lote.</span></div></div>`; return; }
      const primero = r[0], resto = r.slice(1, 60);
      cont.innerHTML = `${primero ? destacado(primero) : ''}${resto.length ? `<section aria-label="Otras coincidencias"><div class="seccion-cab"><h2>Otras coincidencias${f.numero ? ` para “${esc(f.numero)}”` : ''}</h2><span class="sub">${nf.format(r.length - 1)} más</span></div>${resto.map(resultado).join('')}</section>` : ''}${r.length > 60 ? `<p class="sub">Se muestran 60 de ${nf.format(r.length)}.</p>` : ''}`;
    };
    res();
    const sync = () => { f.numero = $<HTMLInputElement>('#bn').value; f.min = $<HTMLInputElement>('#bmin').value; f.max = $<HTMLInputElement>('#bmax').value; f.finca = $<HTMLSelectElement | any>('#bf')?.value ?? ''; res(); };
    ['#bn', '#bmin', '#bmax', '#bf'].forEach((s) => { const e = $(s); if (e) e.oninput = sync; });
    document.querySelectorAll<HTMLElement>('[data-col]').forEach((b) => (b.onclick = () => { const col = b.dataset.col ?? ''; f.color = (f.color ?? '').toLowerCase() === col.toLowerCase() ? '' : col; document.querySelectorAll<HTMLElement>('[data-col]').forEach((x) => x.classList.toggle('on', (x.dataset.col ?? '').toLowerCase() === (f.color ?? '').toLowerCase())); res(); }));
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
          <p class="sub">${esc(m.fincaNombre(a.fincaId))} · Ingreso ${esc(fechaTexto(a.fechaCompra ?? ''))}${dias ? ` · ${dias} días` : ''}</p>
        </div>
        <div class="ficha-peso"><b>${u ? kgs(u.kg) : '—'}</b><span>${u ? 'último peso' : 'sin pesajes'}</span></div>
      </div>
    </section>
    ${a.estado !== 'Disponible' ? `<div class="aviso">Este animal ya salió: ${esc(a.estado)}.</div>` : ''}
    <div class="card"><div class="metricas">
      <div class="metrica"><span class="sub">Costo</span><b>${plata(a.costo)}</b></div>
      <div class="metrica"><span class="sub">Peso de compra</span><b>${kgs(a.pesoIngreso)}${a.pesoEstimado ? ' (est.)' : ''}</b></div>
      <div class="metrica"><span class="sub">Ganancia diaria</span><b>${gdp}</b></div>
    </div>${a.senas ? par('Señas', esc(a.senas)) : ''}</div>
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
    const por = new Map<string, { nombre: string; fecha: string; comp: number; disp: number; valor: number; conCh: number; sinCh: number; cats: Set<string> }>();
    for (const d of m.detalles) {
      const x = por.get(d.loteId) ?? { nombre: d.lote, fecha: d.fecha, comp: 0, disp: 0, valor: 0, conCh: 0, sinCh: 0, cats: new Set<string>() };
      x.comp += d.comprados; x.disp += d.saldo.disponibles; x.valor += d.saldo.valor;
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
    <div class="orden-lotes"><label>Ordenar por</label><div class="chips">${opt('fecha', 'Fecha')}${opt('nombre', 'Nombre')}${opt('cantidad', 'Cantidad')}${opt('categoria', 'Categoría')}</div></div>
    ${l.map(([id, x]) => { const cats = [...x.cats].sort(catOrden); return `<article class="card lote-card"><div class="lote-cab"><div><b>${esc(x.nombre)}</b><p class="sub">${esc(x.fecha)} · ${nf.format(x.conCh)} con chapeta${x.sinCh ? ` · ${nf.format(x.sinCh)} sin chapeta` : ''}</p></div><span class="mono">${nf.format(x.comp)} cab</span></div><div class="lote-valor"><span class="sub">Valor disponible</span><b>${plata(x.valor)}</b></div><div class="lote-pie"><span class="sub">${nf.format(x.disp)} disponibles${cats.length ? ' · ' : ''}<span class="tags">${cats.map((c) => `<span class="tag">${esc(c)}</span>`).join('')}</span></span><button type="button" class="mini-btn" data-l="${esc(id)}">Ver chapetas</button></div></article>`; }).join('') || '<p class="sub">No hay lotes.</p>'}`;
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
      ${op('ventas', I.trending, 'Historial de ventas', 'Ventas registradas y su utilidad')}
      ${op('movimientos', I.movimientos, 'Movimientos', 'Entradas y salidas del inventario')}
      ${op('manejo', I.lotes, 'Lotes de manejo', 'Cabeza, medio y cola')}
    </div></section>
    <section class="grupo-op"><h2>Catálogos y control</h2><div class="lista-op">
      ${op('colores', I.colores, 'Colores', 'Pelajes usados en planillas y búsqueda')}
      ${op('cambios', I.reporte, 'Bitácora de cambios', 'Auditoría de ediciones y anulaciones')}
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
  capturarEsqueleto();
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
