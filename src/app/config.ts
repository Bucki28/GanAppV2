// Configuración básica: fincas y categorías (crear, editar y anular si no están en uso).
import { registrar, uuid, deshacerOp, meta, type Fila } from './db.ts';
import { supabase } from '../supabase.ts';
import { C, finanzas, escribe } from './contexto.ts';
import { $, esc, exigir, protegido, campo, limpio, chips } from './util.ts';
import { disponibles, fincasActivas, catsActivas, coloresSugeridos, coloresRapidos, setRapidos } from './modelo.ts';
import { colorMuestra } from './colores_ui.ts';

let E: { fincaId?: string; catId?: string } = {};

export async function config() {
  const M = C.M!, S = C.S!;
  const fincas = fincasActivas(M), cats = catsActivas(M), disp = disponibles(M);

  const enUsoFinca = (id: string) =>
    M.datos.compras.some((x) => !x.deleted_at && x.finca_id === id)
    || M.datos.animales.some((x) => !x.deleted_at && x.finca_inicial_id === id)
    || M.datos.ventaDet.some((x) => !x.deleted_at && x.finca_id === id)
    || M.datos.bajas.some((x) => !x.deleted_at && x.finca_id === id)
    || M.datos.traslados.some((x) => !x.deleted_at && (x.finca_origen_id === id || x.finca_destino_id === id))
    || M.datos.gastos.some((x) => !x.deleted_at && x.finca_id === id)
    || M.datos.registros.some((x) => !x.deleted_at && x.finca_id === id);

  const enUsoCat = (cod: string) =>
    M.datos.detalles.some((x) => !x.deleted_at && x.categoria === cod)
    || M.datos.animales.some((x) => !x.deleted_at && x.categoria === cod);

  $('#vista').innerHTML = `<button class="enlace" data-ir="mas">← Volver a Más</button>
  <div class="paso-cab"><div><p class="kicker">Configuración</p><h1>Fincas y categorías</h1></div><span class="pastilla">${fincas.length} finca${fincas.length === 1 ? '' : 's'}</span></div>
  ${finanzas() ? '' : '<div class="aviso">Solo el propietario y el administrador pueden modificar fincas o categorías.</div>'}
  <div class="seccion-cab"><h2>Fincas</h2><span class="sub">${fincas.length} activa${fincas.length === 1 ? '' : 's'}</span></div>
  ${fincas.map((f) => {
    const ch = disp.filter((a) => a.fincaId === f.id).length;
    const sc = Math.max(0, M.sinChapetaPorFinca.get(f.id) ?? 0);
    const lugar = [f.municipio, f.departamento].filter(Boolean).join(', ');
    if (E.fincaId === f.id && finanzas()) {
      return `<div class="card"><b>Editar finca</b>
        ${campo('efn', 'Nombre', String(f.nombre))}
        <div class="dos"><div>${campo('efm', 'Municipio (opcional)', String(f.municipio ?? ''))}</div><div>${campo('efd', 'Departamento (opcional)', String(f.departamento ?? ''))}</div></div>
        <div class="err" role="alert"></div>
        <div class="dos"><button class="sec" id="ef-can" style="margin-top:0">Cancelar</button><button class="pri" id="ef-ok" style="margin-top:0">Guardar</button></div></div>`;
    }
    return `<div class="card"><div class="fila" style="border:0;padding:0;margin:0;box-shadow:none">
      <span><b>${esc(f.nombre)}</b>${lugar ? ` <span class="sub">· ${esc(lugar)}</span>` : ''}<br><span class="sub">${ch} con chapeta · ${sc} sin chapeta</span></span></div>
      ${finanzas() ? `<div class="dos" style="margin-top:6px"><button class="sec" data-ef="${esc(f.id)}">Editar</button>${fincas.length > 1 && !enUsoFinca(f.id) ? `<button class="sec" data-af="${esc(f.id)}" style="color:var(--bad)">Anular</button>` : '<span></span>'}</div>` : ''}</div>`;
  }).join('')}
  ${finanzas() ? `<div class="card"><b>Nueva finca</b>
    ${campo('nfn', 'Nombre', '', 'placeholder="Ej. La Vega"')}
    <div class="dos"><div>${campo('nfm', 'Municipio (opcional)')}</div><div>${campo('nfd', 'Departamento (opcional)')}</div></div>
    <div class="err" role="alert"></div><button class="pri" id="nf-ok">Agregar finca</button></div>` : ''}

  <div class="seccion-cab"><h2>Categorías</h2><span class="sub">${cats.length} activa${cats.length === 1 ? '' : 's'}</span></div>
  ${cats.map((c) => {
    if (E.catId === c.id && finanzas()) {
      return `<div class="card"><b>Editar ${esc(c.codigo)}</b>
        ${campo('ecn', 'Nombre', String(c.nombre))}
        <div class="err" role="alert"></div>
        <div class="dos"><button class="sec" id="ec-can" style="margin-top:0">Cancelar</button><button class="pri" id="ec-ok" style="margin-top:0">Guardar</button></div></div>`;
    }
    return `<div class="card"><div class="fila" style="border:0;padding:0;margin:0;box-shadow:none">
      <span class="arete">${esc(c.codigo)}</span><span><b>${esc(c.nombre)}</b></span></div>
      ${finanzas() ? `<div class="dos" style="margin-top:6px"><button class="sec" data-ec="${esc(c.id)}">Editar</button>${cats.length > 1 && !enUsoCat(String(c.codigo)) ? `<button class="sec" data-ac="${esc(c.id)}" style="color:var(--bad)">Anular</button>` : '<span></span>'}</div>` : ''}</div>`;
  }).join('')}
  ${finanzas() ? `<div class="card"><b>Nueva categoría</b>
    <div class="dos"><div>${campo('ncc', 'Código (máx. 10)', '', 'maxlength="10" placeholder="Ej. MC"')}</div><div>${campo('ncn', 'Nombre', '', 'placeholder="Ej. Macho de ceba"')}</div></div>
    <div class="err" role="alert"></div><button class="pri" id="nc-ok">Agregar categoría</button></div>` : ''}`;

  document.querySelectorAll<HTMLElement>('[data-ef]').forEach((b) => (b.onclick = () => { E = { fincaId: b.dataset.ef! }; void config(); }));
  document.querySelectorAll<HTMLElement>('[data-ec]').forEach((b) => (b.onclick = () => { E = { catId: b.dataset.ec! }; void config(); }));
  const efCan = document.getElementById('ef-can'); if (efCan) efCan.onclick = () => { E = {}; void config(); };
  const ecCan = document.getElementById('ec-can'); if (ecCan) ecCan.onclick = () => { E = {}; void config(); };

  const efOk = document.getElementById('ef-ok');
  if (efOk) efOk.onclick = protegido(async () => {
    const nombre = $<HTMLInputElement>('#efn').value.trim(); exigir(nombre, 'Escriba el nombre de la finca');
    const mun = $<HTMLInputElement>('#efm').value.trim(), dep = $<HTMLInputElement>('#efd').value.trim();
    const seq = await registrar([{ tabla: 'fincas', fila: { id: E.fincaId!, organizacion_id: S.orgId, nombre, municipio: mun || null, departamento: dep || null } as Fila }]);
    E = {}; C.toast('Finca actualizada', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await config(); C.subir();
  });

  const nfOk = document.getElementById('nf-ok');
  if (nfOk) nfOk.onclick = protegido(async () => {
    const nombre = $<HTMLInputElement>('#nfn').value.trim(); exigir(nombre, 'Escriba el nombre de la finca');
    exigir(!fincas.some((f) => String(f.nombre).toLowerCase() === nombre.toLowerCase()), 'Ya existe una finca con ese nombre');
    const mun = $<HTMLInputElement>('#nfm').value.trim(), dep = $<HTMLInputElement>('#nfd').value.trim();
    const seq = await registrar([{ tabla: 'fincas', fila: { id: uuid(), organizacion_id: S.orgId, nombre, ...limpio({ municipio: mun, departamento: dep }), deleted_at: null } as Fila }]);
    C.toast(`Finca creada: ${nombre}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await config(); C.subir();
  });

  document.querySelectorAll<HTMLElement>('[data-af]').forEach((b) => (b.onclick = protegido(async () => {
    const id = b.dataset.af!; exigir(fincas.length > 1, 'Debe quedar al menos una finca'); exigir(!enUsoFinca(id), 'Esta finca tiene movimientos o animales');
    if (!confirm('¿Anular esta finca?')) return;
    const seq = await registrar([{ tabla: 'fincas', fila: { id, organizacion_id: S.orgId, deleted_at: new Date().toISOString() } as Fila }]);
    C.toast('Finca anulada', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await config(); C.subir();
  })));

  const ecOk = document.getElementById('ec-ok');
  if (ecOk) ecOk.onclick = protegido(async () => {
    const nombre = $<HTMLInputElement>('#ecn').value.trim(); exigir(nombre, 'Escriba el nombre de la categoría');
    const seq = await registrar([{ tabla: 'categorias', fila: { id: E.catId!, organizacion_id: S.orgId, nombre } as Fila }]);
    E = {}; C.toast('Categoría actualizada', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await config(); C.subir();
  });

  const ncOk = document.getElementById('nc-ok');
  if (ncOk) ncOk.onclick = protegido(async () => {
    const cod = $<HTMLInputElement>('#ncc').value.trim().toUpperCase(), nombre = $<HTMLInputElement>('#ncn').value.trim();
    exigir(cod && cod.length <= 10, 'Escriba un código corto (hasta 10 caracteres)'); exigir(nombre, 'Escriba el nombre de la categoría');
    const previa = M.datos.categorias.find((c) => String(c.codigo).toUpperCase() === cod);
    exigir(!previa || !!previa.deleted_at, `Ya existe la categoría ${cod}`);
    const seq = await registrar([{ tabla: 'categorias', fila: { id: previa ? previa.id : uuid(), organizacion_id: S.orgId, codigo: cod, nombre, deleted_at: null } as Fila }]);
    C.toast(`Categoría guardada: ${cod}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await config(); C.subir();
  });

  document.querySelectorAll<HTMLElement>('[data-ac]').forEach((b) => (b.onclick = protegido(async () => {
    const id = b.dataset.ac!, cat = cats.find((c) => c.id === id); if (!cat) return;
    exigir(cats.length > 1, 'Debe quedar al menos una categoría'); exigir(!enUsoCat(String(cat.codigo)), 'Esta categoría está en uso');
    if (!confirm(`¿Anular la categoría ${cat.codigo}?`)) return;
    const seq = await registrar([{ tabla: 'categorias', fila: { id, organizacion_id: S.orgId, deleted_at: new Date().toISOString() } as Fila }]);
    C.toast('Categoría anulada', async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await config(); C.subir();
  })));
}

export async function colores() {
  const M = C.M!, S = C.S!, cuenta = new Map<string, number>();
  for (const a of disponibles(M)) cuenta.set(a.color, (cuenta.get(a.color) ?? 0) + 1);
  const rap = coloresRapidos();
  const todos = [...new Set([...rap, ...coloresSugeridos(M), ...cuenta.keys()])].sort((a, b) => a.localeCompare(b, 'es'));
  const presentes = [...cuenta.keys()].sort((a, b) => a.localeCompare(b, 'es'));

  $('#vista').innerHTML = `<button class="enlace" data-ir="mas">← Volver a Más</button>
  <div class="paso-cab"><div><p class="kicker">Catálogo</p><h1>Colores</h1></div><span class="pastilla">${todos.length} colores</span></div><p class="sub">Marque los que quiere ver como botones rápidos. Los demás quedan en "Otros".</p>
  <div class="chips">${todos.map((c) => `<button type="button" data-qcol="${esc(c)}" class="${rap.includes(c) ? 'on' : ''}">${colorMuestra(c)} ${esc(c)} (${cuenta.get(c) ?? 0})</button>`).join('')}</div>
  ${escribe() && presentes.length ? `<div class="seccion-cab"><h2>Unificar o corregir</h2><span class="sub">${presentes.length} en uso</span></div>
  <div class="card"><label for="cde">Cambiar este color</label><select id="cde">${presentes.map((c) => `<option value="${esc(c)}">${esc(c)} (${cuenta.get(c)})</option>`).join('')}</select>
    ${campo('ca', 'Por este', '', 'list="ls-col" placeholder="Ej. Blanco"')}<datalist id="ls-col">${todos.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="err" role="alert"></div><button class="pri" id="cc-ok">Cambiar color</button></div>` : ''}`;

  document.querySelectorAll<HTMLElement>('[data-qcol]').forEach((b) => (b.onclick = async () => {
    const c = b.dataset.qcol!, cur = coloresRapidos();
    const nueva = cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c];
    setRapidos(nueva); await meta.set('rapidos', nueva);
    C.toast('Botones rápidos actualizados'); void colores();
  }));

  const ok = document.getElementById('cc-ok');
  if (ok) ok.onclick = protegido(async () => {
    const de = $<HTMLSelectElement>('#cde').value, a = $<HTMLInputElement>('#ca').value.trim();
    exigir(a && a !== de, 'Escriba el color nuevo');
    const afectados = M.datos.animales.filter((x) => !x.deleted_at && x.color === de);
    exigir(afectados.length, 'No hay animales con ese color');
    if (!confirm(`¿Cambiar "${de}" por "${a}" en ${afectados.length} animal(es)?`)) return;
    const seq = await registrar([
      ...afectados.map((x) => ({ tabla: 'animales' as const, fila: { id: x.id, organizacion_id: S.orgId, color: a } as Fila })),
      { tabla: 'auditoria_cambios' as const, fila: { id: uuid(), organizacion_id: S.orgId, fecha: new Date().toISOString().slice(0, 10), que: 'Colores', antes: de, despues: a, motivo: `Cambio de color en ${afectados.length} animal(es)`, deleted_at: null } as Fila },
    ]);
    C.toast(`${afectados.length} animales ahora son ${a}`, async () => { await deshacerOp(seq); await C.cargar(); await C.pintar(); });
    await C.cargar(); await colores(); C.subir();
  });
}

export async function usuarios(cambiarOrg: (orgId: string, orgNombre: string, rol: string) => Promise<void>) {
  const S = C.S!;
  let orgs: { organizacion_id: string; rol: string; organizaciones?: { nombre: string } }[] = [];
  let miembros: { user_id: string; email: string; rol: string; activo: boolean }[] = [];
  let errMsg = '';
  try {
    const r1 = await supabase.from('miembros').select('organizacion_id, rol, organizaciones(nombre)').eq('user_id', S.userId).eq('activo', true);
    if (r1.data) orgs = r1.data as any;
    if (finanzas()) {
      const r2 = await supabase.rpc('listar_miembros', { p_org: S.orgId });
      if (r2.error) errMsg = r2.error.message; else if (r2.data) miembros = r2.data as any;
    }
  } catch { errMsg = 'Sin señal: conéctese a internet para ver o editar usuarios y ganaderías.'; }

  $('#vista').innerHTML = `<button class="enlace" data-ir="mas">← Volver a Más</button>
  <div class="paso-cab"><div><p class="kicker">Administración</p><h1>Usuarios y ganaderías</h1></div><span class="pastilla">${esc(S.rol)}</span></div>
  <div class="card"><b>Ganadería actual</b><p class="sub">${esc(S.orgNombre)} · su rol es <b>${esc(S.rol)}</b></p></div>
  ${orgs.length > 1 ? `<div class="seccion-cab"><h2>Cambiar de ganadería</h2><span class="sub">${orgs.length} disponibles</span></div>${orgs.map((o) => `<button class="fila ${o.organizacion_id === S.orgId ? 'on' : ''}" data-sw="${esc(o.organizacion_id)}" data-swn="${esc(o.organizaciones?.nombre ?? '')}" data-swr="${esc(o.rol)}"><span><b>${esc(o.organizaciones?.nombre ?? o.organizacion_id)}</b><br><span class="sub">Rol: ${esc(o.rol)}</span></span><b class="n">${o.organizacion_id === S.orgId ? 'Actual' : 'Entrar'}</b></button>`).join('')}` : ''}
  <h2>Crear otra ganadería</h2>
  <div class="card"><p class="sub">Cada ganadería tiene sus propias fincas, animales y usuarios totalmente aislados.</p>
    ${campo('oname', 'Nombre de la ganadería', '', 'placeholder="Ej. Hacienda El Sol"')}
    ${campo('ofinca', 'Primera finca', '', 'placeholder="Ej. Potrero Grande"')}
    <div class="err" id="err-org" role="alert"></div><button class="pri" id="org-ok">Crear y entrar</button></div>
  ${finanzas() ? `<h2>Miembros de ${esc(S.orgNombre)}</h2>
    ${errMsg ? `<div class="aviso">${esc(errMsg)}</div>` : ''}
    ${miembros.map((m) => `<div class="card"><div class="fila" style="border:0;padding:0;margin:0;box-shadow:none">
      <span><b>${esc(m.email)}</b><br><span class="sub">${esc(m.rol)}${m.activo ? '' : ' · inactivo'}</span></span></div>
      ${S.rol === 'propietario' && m.user_id !== S.userId ? `<div class="dos" style="margin-top:6px">
        <select data-mrol="${esc(m.user_id)}">${['propietario', 'administrador', 'operario', 'consulta'].map((r) => `<option value="${r}" ${m.rol === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
        <button class="sec" data-mact="${esc(m.user_id)}" data-v="${m.activo ? '0' : '1'}" style="margin-top:0">${m.activo ? 'Desactivar' : 'Activar'}</button></div>` : ''}</div>`).join('')}
    ${S.rol === 'propietario' ? `<div class="card"><b>Agregar usuario</b><p class="sub">El usuario debe haberse registrado primero con su correo.</p>
      ${campo('uemail', 'Correo', '', 'type="email" placeholder="usuario@correo.com"')}
      <label for="urol">Rol</label><select id="urol"><option value="operario">Operario (pesar, chapetas, traslados, bajas, registros)</option><option value="administrador">Administrador (todo excepto usuarios)</option><option value="consulta">Consulta (solo ver)</option><option value="propietario">Propietario</option></select>
      <div class="err" id="err-usr" role="alert"></div><button class="pri" id="uadd">Agregar a esta ganadería</button></div>` : ''}` : ''}`;

  document.querySelectorAll<HTMLElement>('[data-sw]').forEach((b) => (b.onclick = () => {
    if (b.dataset.sw === S.orgId) return;
    void cambiarOrg(b.dataset.sw!, b.dataset.swn!, b.dataset.swr!);
  }));
  const orgOk = document.getElementById('org-ok');
  if (orgOk) orgOk.onclick = async () => {
    const err = $('#err-org'); err.textContent = '';
    try {
      const n = $<HTMLInputElement>('#oname').value.trim(), f = $<HTMLInputElement>('#ofinca').value.trim();
      exigir(n && f, 'Escriba el nombre de la ganadería y su primera finca');
      const { data, error } = await supabase.rpc('crear_organizacion', { p_nombre: n, p_finca: f });
      if (error || !data) throw new Error(error?.message ?? 'No se pudo crear la ganadería');
      await cambiarOrg(String(data), n, 'propietario');
    } catch (e) { err.textContent = (e as Error).message; }
  };
  document.querySelectorAll<HTMLSelectElement>('[data-mrol]').forEach((sel) => (sel.onchange = async () => {
    const { error } = await supabase.from('miembros').update({ rol: sel.value }).eq('organizacion_id', S.orgId).eq('user_id', sel.dataset.mrol!);
    if (error) C.toast('Error: ' + error.message); else { C.toast('Rol actualizado'); void usuarios(cambiarOrg); }
  }));
  document.querySelectorAll<HTMLElement>('[data-mact]').forEach((b) => (b.onclick = async () => {
    const { error } = await supabase.from('miembros').update({ activo: b.dataset.v === '1' }).eq('organizacion_id', S.orgId).eq('user_id', b.dataset.mact!);
    if (error) C.toast('Error: ' + error.message); else { C.toast('Estado actualizado'); void usuarios(cambiarOrg); }
  }));
  const uadd = document.getElementById('uadd');
  if (uadd) uadd.onclick = async () => {
    const err = $('#err-usr'); err.textContent = '';
    try {
      const email = $<HTMLInputElement>('#uemail').value.trim(), rol = $<HTMLSelectElement>('#urol').value;
      exigir(email, 'Escriba el correo del usuario');
      const { error } = await supabase.rpc('agregar_miembro', { p_org: S.orgId, p_email: email, p_rol: rol });
      if (error) throw new Error(error.message);
      C.toast(`Usuario agregado: ${email}`); void usuarios(cambiarOrg);
    } catch (e) { err.textContent = (e as Error).message; }
  };
}
