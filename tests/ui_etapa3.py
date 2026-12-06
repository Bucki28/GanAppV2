"""Etapa 3 de punta a punta: fincas, traslados, bajas, gastos y registros (incl. parto al inventario $0) contra PostgreSQL real.
Uso: python3 tests/ui_etapa3.py [carpeta_capturas]"""
import sys, json, base64, threading, http.server, functools, os, re, pathlib, subprocess, tempfile, shutil, urllib.parse
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parent.parent; WEB = ROOT / 'web'
SHOTS = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/capturas3'); SHOTS.mkdir(parents=True, exist_ok=True)
SB = 'yxlittrstobhtaynfckf.supabase.co'; ORG = 'b5f88d8b-af63-5e01-8109-723bf35130a2'; UID = '00000000-0000-0000-0000-0000000000aa'
BIN = os.environ.get('PG_BIN', '/usr/lib/postgresql/16/bin')
def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).rstrip(b'=').decode()
JWT = f"{b64({'alg':'HS256','typ':'JWT'})}.{b64({'sub':UID,'role':'authenticated','exp':4102444800})}.f"
USER = {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'dueno@ejemplo.com', 'app_metadata': {}, 'user_metadata': {}, 'created_at': '2026-01-01T00:00:00Z'}

class PG:
    def __init__(s):
        s.d = tempfile.mkdtemp(); os.chmod(s.d, 0o755); os.mkdir(s.d + '/data'); s.root = os.getuid() == 0
        if s.root: shutil.chown(s.d, 'postgres'); shutil.chown(s.d + '/data', 'postgres')
        s.sh(f"{BIN}/initdb -D {s.d}/data -U postgres >/dev/null"); s.sh(f"{BIN}/pg_ctl -D {s.d}/data -o '-k {s.d} -p 5497 -c listen_addresses=' -l {s.d}/log -w start >/dev/null")
        for f in ['tests/00_stub_supabase.sql']: s.file(f)
        s.q("ALTER TABLE auth.users ADD COLUMN email text; INSERT INTO auth.users VALUES ('%s','CAMBIAR@CORREO.COM')" % UID)
        for f in ['sql/esquema_v2.sql', 'sql/v3_fotos.sql', 'carga/carga_inicial.sql']: s.file(f)
    def sh(s, c): subprocess.run(['su', 'postgres', '-s', '/bin/bash', '-c', c] if s.root else ['bash', '-c', c], check=True)
    def psql(s, *a, inp=None): return subprocess.run(['psql', '-h', s.d, '-p', '5497', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A', *a], input=inp, capture_output=True, text=True)
    def file(s, f): r = s.psql('-f', str(ROOT / f)); assert r.returncode == 0, r.stderr
    def q(s, sql): r = s.psql('-c', sql); assert r.returncode == 0, r.stderr; return r.stdout.strip()
    def tabla(s, t, despues=None):
        w = f"WHERE updated_at > '{despues}'::timestamptz" if despues else ''
        return json.loads(s.q(f"SELECT coalesce(json_agg(x ORDER BY updated_at, id),'[]') FROM (SELECT * FROM {t} {w}) x"))
    def rpc(s, cambios):
        j = json.dumps(cambios).replace('$', '\\u0024')
        r = s.psql(inp=f"BEGIN; SET LOCAL ROLE authenticated; SET LOCAL test.uid = '{UID}'; SELECT sincronizar($jj${j}$jj$::jsonb); COMMIT;")
        return (None, r.stderr.strip()) if r.returncode else (True, None)
    def stop(s): s.sh(f"{BIN}/pg_ctl -D {s.d}/data -m fast stop >/dev/null"); shutil.rmtree(s.d, ignore_errors=True)

class Sim:
    def __init__(s, pg): s.pg = pg; s.offline = False; s.rechazos = []
    def handler(s, route):
        if s.offline: return route.abort('internetdisconnected')
        r = route.request; u = r.url; path = re.sub(r'^https://[^/]+', '', u).split('?')[0]; H = {'access-control-allow-origin': '*'}
        J = lambda b, st=200: route.fulfill(status=st, content_type='application/json', body=json.dumps(b), headers=H)
        if r.method == 'OPTIONS': return route.fulfill(status=204, headers={**H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
        if path.startswith('/auth/v1/token'): return J({'access_token': JWT, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER})
        if path.startswith('/auth/v1/user'): return J(USER)
        if path == '/rest/v1/miembros': return J([{'organizacion_id': ORG, 'rol': 'propietario', 'activo': True, 'organizaciones': {'nombre': 'Ganadería San Carlos'}}])
        if path == '/rest/v1/rpc/sincronizar':
            c = json.loads(r.post_data)['p_cambios']; _, err = s.pg.rpc(c)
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
        br = p.chromium.launch()
        ctx = br.new_context(viewport={'width': 390, 'height': 900}, device_scale_factor=2, service_workers='block', locale='es-CO')
        ctx.route(f'https://{SB}/**', sim.handler)
        page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('dialog', lambda d: d.accept())
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)

        page.goto(URL); page.fill('#em', 'dueno@ejemplo.com'); page.fill('#pw', 'x'); page.click('#login button[type=submit]')
        expect(page.locator('.hero .num')).to_have_text('321', timeout=15000)

        def cabezas():
            page.click('nav [data-ir=inicio]')
            return int(page.locator('.hero .num').inner_text().replace('.', ''))

        # 1) Crear segunda finca en Configuración
        page.click('nav [data-ir=mas]'); page.click('[data-ir=config]')
        page.fill('#nfn', 'La Vega'); page.click('#nf-ok'); page.wait_for_timeout(1200)
        assert not sim.rechazos, sim.rechazos
        assert pg.q("SELECT count(*) FROM fincas WHERE nombre='La Vega' AND deleted_at IS NULL") == '1'

        # 2) Traslado de chapeta 26-6 hacia La Vega
        page.click('nav [data-ir=mas]'); page.click('[data-ir=traslados]')
        page.fill('#tq', '26-6'); page.click('[data-ta]'); page.select_option('#tdest', label='La Vega')
        page.click('#tgc'); page.wait_for_timeout(1200)
        assert not sim.rechazos, sim.rechazos
        assert pg.q("SELECT f.nombre FROM v_animales a JOIN fincas f ON f.id=a.finca_actual_id WHERE a.numero='26-6'") == 'La Vega'
        page.screenshot(path=SHOTS / 'e3_traslado.png')

        # 3) Registro de Parto sumando cría al inventario con valor $0
        page.click('nav [data-ir=inicio]'); page.click('.tiles [data-reg=Parto]')
        page.fill('#rcn', 'CRIA-99'); page.fill('#rcp', '42'); page.click('[data-rcol=Blanco]')
        page.click('#rg'); page.wait_for_timeout(1500)
        assert not sim.rechazos, sim.rechazos
        assert pg.q("SELECT costo_ingreso FROM animales WHERE numero='CRIA-99'") == '0.00'
        assert cabezas() == 322

        # 4) Baja por chapeta (CRIA-99) y anulación
        page.click('nav [data-ir=mas]'); page.click('[data-ir=bajas]'); page.fill('#bq', 'CRIA-99'); page.click('[data-ba]')
        page.click('[data-bmot=Muerte]'); page.click('#bgc'); page.wait_for_timeout(1200)
        assert not sim.rechazos, sim.rechazos
        assert cabezas() == 321
        page.click('nav [data-ir=mas]'); page.click('[data-ir=bajas]'); page.click('[data-anb]'); page.wait_for_timeout(1200)
        assert not sim.rechazos, sim.rechazos
        assert cabezas() == 322

        # 5) Gasto con nota
        page.click('nav [data-ir=inicio]'); page.click('.tiles [data-ir=gastos]'); page.click('[data-gt=Sal]'); page.fill('#gv', '180000'); page.fill('#gn', '4 bultos')
        page.click('#gg'); page.wait_for_timeout(1200)
        assert not sim.rechazos, sim.rechazos
        assert pg.q("SELECT valor FROM gastos WHERE tipo='Sal'") == '180000.00'
        page.screenshot(path=SHOTS / 'e3_gastos.png')

        assert not errs, errs
        br.close()
    print('ETAPA 3: TODAS LAS PRUEBAS PASARON')
finally:
    pg.stop()
