"""Etapa 2 de punta a punta: la app en un navegador real contra el ESQUEMA REAL en PostgreSQL (el servidor valida de verdad).
Uso: python3 tests/ui_etapa2.py [carpeta_capturas]"""
import sys, json, base64, threading, http.server, functools, os, re, pathlib, subprocess, tempfile, shutil, urllib.parse
from playwright.sync_api import sync_playwright, expect
ROOT = pathlib.Path(__file__).resolve().parent.parent; WEB = ROOT / 'web'
SHOTS = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/capturas2'); SHOTS.mkdir(parents=True, exist_ok=True)
SB = 'yxlittrstobhtaynfckf.supabase.co'; ORG = 'b5f88d8b-af63-5e01-8109-723bf35130a2'; UID = '00000000-0000-0000-0000-0000000000aa'
BIN = os.environ.get('PG_BIN', '/usr/lib/postgresql/16/bin')
def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).rstrip(b'=').decode()
JWT = f"{b64({'alg':'HS256','typ':'JWT'})}.{b64({'sub':UID,'role':'authenticated','exp':4102444800})}.f"
USER = {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'dueno@ejemplo.com', 'app_metadata': {}, 'user_metadata': {}, 'created_at': '2026-01-01T00:00:00Z'}

class PG:
    def __init__(s):
        s.d = tempfile.mkdtemp(); os.chmod(s.d, 0o755); os.mkdir(s.d + '/data'); s.root = os.getuid() == 0
        if s.root: shutil.chown(s.d, 'postgres'); shutil.chown(s.d + '/data', 'postgres')
        s.sh(f"{BIN}/initdb -D {s.d}/data -U postgres >/dev/null"); s.sh(f"{BIN}/pg_ctl -D {s.d}/data -o '-k {s.d} -p 5496 -c listen_addresses=' -l {s.d}/log -w start >/dev/null")
        for f in ['tests/00_stub_supabase.sql']: s.file(f)
        s.q("ALTER TABLE auth.users ADD COLUMN email text; INSERT INTO auth.users VALUES ('%s','CAMBIAR@CORREO.COM')" % UID)
        for f in ['sql/esquema_v2.sql', 'sql/v3_fotos.sql', 'carga/carga_inicial.sql']: s.file(f)
    def sh(s, c):
        subprocess.run(['su', 'postgres', '-s', '/bin/bash', '-c', c] if s.root else ['bash', '-c', c], check=True)
    def psql(s, *a, inp=None): return subprocess.run(['psql', '-h', s.d, '-p', '5496', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A', *a], input=inp, capture_output=True, text=True)
    def file(s, f):
        r = s.psql('-f', str(ROOT / f)); assert r.returncode == 0, r.stderr
    def q(s, sql):
        r = s.psql('-c', sql); assert r.returncode == 0, r.stderr; return r.stdout.strip()
    def tabla(s, t, despues=None):
        w = f"WHERE updated_at > '{despues}'::timestamptz" if despues else ''
        return json.loads(s.q(f"SELECT coalesce(json_agg(x ORDER BY updated_at, id),'[]') FROM (SELECT * FROM {t} {w}) x"))
    def rpc(s, cambios):   # como el usuario autenticado, en una sola transacción (las restricciones diferidas se verifican al confirmar)
        j = json.dumps(cambios).replace('$', '\\u0024')
        r = s.psql(inp=f"BEGIN; SET LOCAL ROLE authenticated; SET LOCAL test.uid = '{UID}'; SELECT sincronizar($jj${j}$jj$::jsonb); COMMIT;")
        return (None, r.stderr.strip()) if r.returncode else (True, None)
    def stop(s): s.sh(f"{BIN}/pg_ctl -D {s.d}/data -m fast stop >/dev/null"); shutil.rmtree(s.d, ignore_errors=True)

class Sim:
    def __init__(s, pg): s.pg = pg; s.offline = False; s.rpc_log = []; s.rechazos = []
    def handler(s, route):
        if s.offline: return route.abort('internetdisconnected')
        r = route.request; u = r.url; path = re.sub(r'^https://[^/]+', '', u).split('?')[0]; H = {'access-control-allow-origin': '*'}
        J = lambda b, st=200: route.fulfill(status=st, content_type='application/json', body=json.dumps(b), headers=H)
        if r.method == 'OPTIONS': return route.fulfill(status=204, headers={**H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
        if path.startswith('/auth/v1/token'): return J({'access_token': JWT, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER})
        if path.startswith('/auth/v1/user'): return J(USER)
        if path == '/rest/v1/miembros': return J([{'organizacion_id': ORG, 'rol': 'propietario', 'activo': True, 'organizaciones': {'nombre': 'Ganadería San Carlos'}}])
        if path == '/rest/v1/rpc/sincronizar':
            c = json.loads(r.post_data)['p_cambios']; ok, err = s.pg.rpc(c); s.rpc_log.append((c, err))
            if err: s.rechazos.append(err); return J({'code': 'P0001', 'message': err.replace('ERROR:  ', ''), 'details': None, 'hint': None}, 400)
            return route.fulfill(status=204, headers=H)
        if path.startswith('/rest/v1/'):
            t = path.split('/')[-1]; q = urllib.parse.parse_qs(urllib.parse.urlparse(u).query)
            if 'or' in q: return J([])
            g = q.get('updated_at', [''])[0]; return J(s.pg.tabla(t, g[3:] if g.startswith('gt.') else None))
        return route.fulfill(status=404, body='no simulado ' + path)

def servidor():
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=str(WEB))); threading.Thread(target=s.serve_forever, daemon=True).start(); return s

pg = PG()
try:
    srv = servidor(); URL = f'http://127.0.0.1:{srv.server_port}/'; sim = Sim(pg)
    with sync_playwright() as p:
        br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 390, 'height': 900}, device_scale_factor=2, service_workers='block', locale='es-CO')
        ctx.route(f'https://{SB}/**', sim.handler); pg_ = ctx.new_page(); errs = []
        pg_.on('pageerror', lambda e: errs.append(str(e))); pg_.on('dialog', lambda d: d.accept())
        pg_.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        page = pg_; page.goto(URL); page.fill('#em', 'dueno@ejemplo.com'); page.fill('#pw', 'x'); page.click('#login button[type=submit]'); expect(page.locator('.hero .num')).to_have_text('321', timeout=15000)
        def sync(): page.click('nav [data-ir=mas]'); page.click('[data-sync]'); page.wait_for_timeout(1500)
        def cabezas(): page.click('nav [data-ir=inicio]'); return int(page.locator('.hero .num').inner_text().replace('.', ''))
        # ---- 1) COMPRA parcial: 4 cabezas ML, 1000 kg a $9.000 + flete $400.000; 2 chapetas ----
        page.click('nav [data-ir=comprar]'); page.fill('#cn', 'Prueba Lucho'); page.fill('#cl', '400000'); page.click('[data-lc=ML]')
        page.fill('[data-li="0"] [data-lf=cab]', '4'); page.fill('[data-li="0"] [data-lf=kg]', '1000'); page.fill('[data-li="0"] [data-lf=precio]', '9000')
        expect(page.locator('#resumen')).to_contain_text('$9.400.000'); expect(page.locator('#resumen')).to_contain_text('$9.400'); page.screenshot(path=SHOTS / 'c1_compra.png')
        page.click('#sig'); page.fill('#xn', 'T-1'); page.fill('#xp', '250'); page.click('[data-xc=Blanco]'); page.click('#xa'); page.fill('#xn', 'T-2'); page.fill('#xp', '300'); page.click('#xa'); page.screenshot(path=SHOTS / 'c2_chapetas.png')
        page.click('#gc'); expect(page.locator('h1')).to_have_text('Prueba Lucho', timeout=10000); page.wait_for_timeout(1500)
        assert not sim.rechazos, sim.rechazos
        v = pg.q("SELECT valor_total_compra||'|'||flete_asignado||'|'||precio_kg_finca FROM compra_detalle_categoria d JOIN compras_lote c ON c.id=d.compra_lote_id WHERE c.nombre_lote='Prueba Lucho'"); assert v == '9400000.00|400000.00|9400.0000', v
        c = pg.q("SELECT string_agg(numero||':'||costo_ingreso, ',' ORDER BY numero) FROM animales WHERE numero IN ('T-1','T-2')"); assert c == 'T-1:2350000.00,T-2:2820000.00', c
        print('OK compra parcial aceptada por el servidor: valor 9.400.000, T-1 2.350.000, T-2 2.820.000'); page.screenshot(path=SHOTS / 'c3_lote.png')
        # ---- 2) agregar chapeta posterior sin peso de compra (promedio del bloque) ----
        page.fill('[data-ch] [data-n]', 'T-3'); page.fill('[data-ch] [data-ph]', '255'); page.click('[data-ga]'); page.wait_for_timeout(1500); assert not sim.rechazos, sim.rechazos
        r3 = pg.q("SELECT costo_ingreso||'|'||peso_ingreso||'|'||peso_estimado FROM animales WHERE numero='T-3'"); assert r3 == '2115000.00|250.00|true', r3   # (9.400.000-2.350.000-2.820.000)/2 ; peso prom. 1000/4
        assert pg.q("SELECT count(*) FROM pesajes_control WHERE peso_kg=255") == '1'; print('OK chapeta posterior: costo promedio del bloque 2.115.000, peso estimado y pesaje de hoy')
        # ---- 3) VENTA: 2 chapetas + 1 cabeza en bloque, a $10.000/kg ----
        page.click('nav [data-ir=vender]'); page.fill('#vd', 'Comprador Prueba'); page.fill('#vq', 'T-'); page.click('[data-add]:has-text("T-1")'); page.fill('#vq', 'T-3'); page.click('[data-add]:has-text("T-3")')
        page.click('[data-modo=bloque]'); page.click('[data-det]:has-text("Prueba Lucho")'); page.fill('#bn', '1'); page.fill('#bp', '240'); page.click('#badd')
        page.fill('[data-pc=ML]', '10000'); page.fill('[data-ip="0"]', '260'); page.fill('[data-ip="1"]', '255'); page.wait_for_timeout(300); page.screenshot(path=SHOTS / 'v1_venta.png')
        txt = page.locator('#resumen').inner_text(); print(re.sub(r'\s+', ' ', txt))
        page.click('#conf'); expect(page.locator('h1')).to_have_text('Comprador Prueba', timeout=10000); page.wait_for_timeout(1500); assert not sim.rechazos, sim.rechazos
        ui_util = page.locator('.card').first.inner_text(); page.screenshot(path=SHOTS / 'v2_detalle.png')
        s_ = pg.q("SELECT cabezas||'|'||kg||'|'||ingreso_bruto||'|'||costo_base||'|'||utilidad FROM v_resumen_venta WHERE nombre_venta='Comprador Prueba'")
        # chapetas: T-1 260kg, T-3 255kg ; bloque 240kg : ingreso = (260+255+240)*10000 = 7.550.000 ; costo = 2.350.000+2.115.000+bloque
        assert s_.startswith('3|755.00|7550000.00|'), s_
        costo_b = float(s_.split('|')[3]) - 2350000 - 2115000; assert abs(costo_b - 2115000) < 1, costo_b      # el bloque que queda es la cabeza sin chapeta: se lleva todo el valor restante
        print('OK venta aceptada por el servidor:', s_, '| la app muestra', re.sub(r'\s+', ' ', ui_util)[:120])
        assert '$7.550.000' in ui_util and f"${int(float(s_.split('|')[3]))//1:,}".replace(',', '.') in ui_util, ui_util
        # el servidor y la app coinciden en cabezas
        n1 = cabezas(); assert n1 == 321 + 4 - 3, n1; print('OK inventario tras la venta:', n1)
        # ---- 4) anular la venta devuelve todo ----
        page.click('nav [data-ir=mas]'); page.click('[data-ir=ventas]'); page.click('[data-vt]:has-text("Comprador Prueba")'); page.click('#anv'); page.wait_for_timeout(300); sync(); assert not sim.rechazos, sim.rechazos
        assert cabezas() == 325, 'la anulación no devolvió las cabezas'; assert pg.q("SELECT count(*) FROM v_resumen_venta WHERE nombre_venta='Comprador Prueba'") == '0'; print('OK anular venta: vuelven a 325 cabezas')
        # ---- 5) completar kg de un lote sin kg (Novilla) ----
        page.click('nav [data-ir=lotes]'); page.click('[data-ag="1"]'); page.click('[data-l]:has-text("Novillarenca")'); page.fill('[data-comp] [data-k]', '180'); page.click('[data-gc]'); page.wait_for_timeout(1500); assert not sim.rechazos, sim.rechazos
        assert pg.q("SELECT kg_totales_compra FROM compra_detalle_categoria d JOIN compras_lote c ON c.id=d.compra_lote_id WHERE c.nombre_lote LIKE 'Novillarenca%'") == '180.00'; print('OK completar kg del lote Novilla')
        # ---- 6) deshacer una compra antes de subirla (sin señal) ----
        page.click('nav [data-ir=comprar]'); page.fill('#cn', 'No va'); page.click('[data-lc=VC]'); page.fill('[data-li="0"] [data-lf=cab]', '1'); page.fill('[data-li="0"] [data-lf=kg]', '400'); page.fill('[data-li="0"] [data-lf=precio]', '7000')
        ctx.set_offline(True); sim.offline = True; page.click('#solo'); expect(page.locator('#toast')).to_contain_text('Compra guardada'); expect(page.locator('#barra')).to_contain_text('por subir'); page.click('#undo'); page.wait_for_timeout(500)
        ctx.set_offline(False); sim.offline = False; page.click('nav [data-ir=lotes]'); expect(page.locator('#vista')).not_to_contain_text('No va'); print('OK deshacer: la compra sin subir desaparece')
        assert not errs, errs; br.close()
    print('ETAPA 2: TODAS LAS PRUEBAS PASARON')
finally:
    pg.stop()
