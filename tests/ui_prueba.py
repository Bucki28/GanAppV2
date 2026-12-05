"""Prueba de la app en un navegador real contra un Supabase SIMULADO (con los datos de la carga inicial).
Uso: python3 tests/ui_prueba.py <carpeta_fixture> [carpeta_capturas]"""
import sys, json, base64, threading, http.server, functools, os, re, pathlib
from playwright.sync_api import sync_playwright, expect
FIX = pathlib.Path(sys.argv[1]); SHOTS = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else '/tmp/capturas'); SHOTS.mkdir(parents=True, exist_ok=True)
WEB = pathlib.Path(__file__).resolve().parent.parent / 'web'
SB = 'yxlittrstobhtaynfckf.supabase.co'; ORG = 'b5f88d8b-af63-5e01-8109-723bf35130a2'; UID = '00000000-0000-0000-0000-0000000000aa'
def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).rstrip(b'=').decode()
JWT = f"{b64({'alg':'HS256','typ':'JWT'})}.{b64({'sub':UID,'role':'authenticated','exp':4102444800,'aud':'authenticated'})}.firma"
USER = {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'dueno@ejemplo.com', 'app_metadata': {}, 'user_metadata': {}, 'created_at': '2026-01-01T00:00:00Z'}
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')

class Sim:
    def __init__(self, rol='propietario'): self.rol = rol; self.rpc = []; self.subidas = []; self.token_ok = True; self.rest_gets = []; self.offline = False
    def handler(self, route):
        if self.offline: return route.abort('internetdisconnected')
        r = route.request; u = r.url; path = re.sub(r'^https://[^/]+', '', u).split('?')[0]
        J = lambda body, status=200: route.fulfill(status=status, content_type='application/json', body=json.dumps(body), headers={'access-control-allow-origin': '*'})
        if r.method == 'OPTIONS': return route.fulfill(status=204, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
        if path.startswith('/auth/v1/token'):
            if not self.token_ok: return J({'error': 'invalid_grant', 'error_description': 'Invalid login credentials'}, 400)
            return J({'access_token': JWT, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER})
        if path.startswith('/auth/v1/user'): return J(USER)
        if path.startswith('/auth/v1/logout'): return route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        if path == '/rest/v1/miembros': return J([{'organizacion_id': ORG, 'rol': self.rol, 'activo': True, 'organizaciones': {'nombre': 'Ganadería San Carlos'}}])
        if path == '/rest/v1/rpc/sincronizar': self.rpc.append(json.loads(r.post_data)['p_cambios']); return route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        if path.startswith('/rest/v1/'):
            t = path.split('/')[-1]; self.rest_gets.append(u)
            if 'or=' in u or 'updated_at=gt' in u: return J([])
            f = FIX / f'{t}.json'; return J(json.loads(f.read_text()) if f.exists() else [])
        if path.startswith('/storage/v1/object/sign/fotos') and r.method == 'POST':
            body = json.loads(r.post_data); return J([{'path': p, 'signedURL': f'/object/sign/fotos/{p}?token=t', 'error': None} for p in body['paths']])
        if path.startswith('/storage/v1/object/fotos/'): self.subidas.append(path); return J({'Key': path})
        if path.startswith('/storage/v1/object/sign/'): return route.fulfill(status=200, content_type='image/png', body=PNG, headers={'access-control-allow-origin': '*'})
        return route.fulfill(status=404, body='no simulado: ' + path)

def servidor():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(WEB))
    class Q(h.func):
        def log_message(self, *a): pass
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=str(WEB))); threading.Thread(target=s.serve_forever, daemon=True).start(); return s

def nuevo(p, sim, sw='block'):
    ctx = p.chromium.launch().new_context(viewport={'width': 390, 'height': 800}, device_scale_factor=2, service_workers=sw, locale='es-CO', permissions=[])
    ctx.route(f'https://{SB}/**', sim.handler); pg = ctx.new_page(); errores = []
    pg.on('pageerror', lambda e: errores.append(str(e))); pg.on('console', lambda m: errores.append(m.text) if m.type == 'error' and 'favicon' not in m.text and 'Failed to load resource' not in m.text else None)
    return ctx, pg, errores

def ingresar(pg, url):
    pg.goto(url); pg.fill('#em', 'dueno@ejemplo.com'); pg.fill('#pw', 'x'); pg.click('#login button[type=submit]')
    expect(pg.locator('.hero .num')).to_be_visible(timeout=15000)

srv = servidor(); URL = f'http://127.0.0.1:{srv.server_port}/'
with sync_playwright() as p:
    # ---- A. ingreso, inicio, búsqueda, ficha, peso y foto ----
    sim = Sim(); ctx, pg, err = nuevo(p, sim); ingresar(pg, URL)
    expect(pg.locator('.hero .num')).to_have_text('321'); expect(pg.locator('.hero')).to_contain_text('$677.807.662')
    print('OK inicio: 321 cabezas y $677.807.662'); pg.screenshot(path=SHOTS / '1_inicio.png')
    pg.click('nav [data-ir=buscar]'); pg.fill('#bn', '26-6'); expect(pg.locator('#res .fila')).to_have_count(1); pg.screenshot(path=SHOTS / '2_buscar.png')
    pg.fill('#bn', '1?-9'); n = pg.locator('#res .fila').count(); assert n >= 3, n; print(f'OK búsqueda con ? ({n} coincidencias)')
    pg.fill('#bn', '26-6'); pg.click('#res .fila'); expect(pg.locator('.arete').first).to_have_text('26-6'); expect(pg.locator('.card').first).to_contain_text('$3.763.600'); pg.screenshot(path=SHOTS / '3_ficha.png')
    # sin señal: el peso queda pendiente
    ctx.set_offline(True); sim.offline = True; pg.fill('#pk', '402,5'); pg.click('[data-guardar-peso]'); expect(pg.locator('#toast')).to_contain_text('Peso guardado'); expect(pg.locator('#barra')).to_contain_text('1 por subir')
    assert sim.rpc == [], 'no debía subir sin señal'; print('OK peso guardado sin señal, queda pendiente'); pg.screenshot(path=SHOTS / '4_pendiente.png')
    ctx.set_offline(False); sim.offline = False; pg.reload(); pg.wait_for_selector('.hero'); pg.click('nav [data-ir=mas]'); pg.click('[data-sync]'); pg.wait_for_timeout(1500)   # al reabrir con señal la app ya sube sola
    fila = sim.rpc[0][0]['fila']; assert sim.rpc[0][0]['tabla'] == 'pesajes_control' and fila['peso_kg'] == 402.5 and fila['organizacion_id'] == ORG and 'updated_at' not in fila, fila; print('OK peso subido:', fila['peso_kg'], 'kg')
    # foto
    pg.click('nav [data-ir=buscar]'); pg.fill('#bn', '26-6'); pg.click('#res .fila')
    img = SHOTS / 'foto_prueba.jpg'; os.system(f'python3 -c "from PIL import Image,ImageDraw;import random;i=Image.effect_noise((3000,2000),80).convert(\'RGB\');i.save(\'{img}\',quality=95)" 2>/dev/null')
    if not img.exists(): from PIL import Image; Image.new('RGB', (3000, 2000), (90, 140, 70)).save(img, quality=95)
    pg.set_input_files('[data-foto]', str(img)); expect(pg.locator('#toast')).to_contain_text('Foto guardada', timeout=20000)
    expect.poll(lambda: len(sim.subidas)).to_be_greater_than(0) if hasattr(expect, 'poll') else pg.wait_for_timeout(2500)
    pg.wait_for_timeout(1500); assert len(sim.subidas) == 1, sim.subidas; assert re.search(rf'/fotos/{ORG}/[0-9a-f-]{{36}}\.(webp|jpg)$', sim.subidas[0]), sim.subidas
    ft = [c for ops in sim.rpc for c in ops if c['tabla'] == 'fotos']; assert len(ft) == 1 and ft[0]['fila']['bytes'] <= 1048576 and ft[0]['fila']['ruta'].startswith(ORG + '/'), ft
    print(f"OK foto: {ft[0]['fila']['bytes']//1024} KB, {ft[0]['fila']['ancho']}x{ft[0]['fila']['alto']}, subida y registrada"); pg.screenshot(path=SHOTS / '5_foto.png')
    pg.click('nav [data-ir=lotes]'); expect(pg.locator('.fila').first).to_be_visible(); pg.screenshot(path=SHOTS / '6_lotes.png')
    pg.click('.fila[data-l]'); expect(pg.locator('h1')).to_be_visible(); pg.screenshot(path=SHOTS / '7_lote.png')
    assert not err, err; ctx.browser.close()

    # ---- B. el socio de consulta no ve acciones de escritura ----
    sim = Sim('consulta'); ctx, pg, err = nuevo(p, sim); ingresar(pg, URL)
    assert pg.locator('[data-pesar]').count() == 0; pg.click('nav [data-ir=buscar]'); pg.fill('#bn', '26-6'); pg.click('#res .fila')
    assert pg.locator('[data-guardar-peso]').count() == 0 and pg.locator('[data-foto]').count() == 0; expect(pg.locator('.card').first).to_contain_text('$3.763.600'); print('OK consulta: ve costos, sin botones de pesar ni foto')
    assert not err, err; ctx.browser.close()

    # ---- C. contraseña mala y apertura sin señal con la app instalada ----
    sim = Sim(); sim.token_ok = False; ctx, pg, err = nuevo(p, sim); pg.goto(URL); pg.fill('#em', 'a@b.co'); pg.fill('#pw', 'mala'); pg.click('#login button[type=submit]')
    expect(pg.locator('#login .err')).to_contain_text('incorrectos'); print('OK contraseña incorrecta'); ctx.browser.close()
    sim = Sim(); ctx, pg, err = nuevo(p, sim, sw='allow'); ingresar(pg, URL); pg.wait_for_timeout(1500); pg.reload(); pg.wait_for_selector('.hero'); pg.wait_for_timeout(500)
    ctx.set_offline(True); sim.offline = True; pg.reload(); expect(pg.locator('.hero .num')).to_have_text('321', timeout=15000); expect(pg.locator('#barra')).to_contain_text('Sin señal'); print('OK abre sin señal desde el celular (app y datos locales)'); pg.screenshot(path=SHOTS / '8_sin_senal.png')
    ctx.browser.close()
print('UI: TODAS LAS PRUEBAS PASARON')
