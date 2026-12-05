import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../src/fotos.ts';

const blob = (bytes: number, type = 'image/webp') => new Blob([new Uint8Array(bytes)], { type });

test('tamaño: reduce al lado máximo y no agranda', () => {
  assert.deepEqual(F.calcularTamano(4000, 3000), { ancho: 1600, alto: 1200 });
  assert.deepEqual(F.calcularTamano(800, 600), { ancho: 800, alto: 600 });
  assert.throws(() => F.calcularTamano(0, 10));
});

test('comprime bajando calidad y luego tamaño hasta el objetivo', async () => {
  const intentos: [number, number][] = [];
  const f = await F.comprimir({ ancho: 4000, alto: 3000 }, async (w, _h, q) => {
    intentos.push([w, q]);
    return blob(w === 1600 ? 900_000 : w === 1280 ? 500_000 : 300_000);
  });
  assert.equal(f.ancho, 1024); assert.equal(f.bytes, 300_000); assert.equal(f.ext, 'webp');
  assert.equal(intentos.length, 9);
});

test('JPEG de respaldo y rechazo si no cabe en 1 MB', async () => {
  const f = await F.comprimir({ ancho: 1000, alto: 1000 }, async () => blob(100_000, 'image/jpeg'));
  assert.equal(f.ext, 'jpg');
  await assert.rejects(F.comprimir({ ancho: 1000, alto: 1000 }, async () => blob(2_000_000)), /1 MB/);
});

test('la ruta cumple la restricción de la base: <org>/<id>.<ext>', () => {
  const org = '11111111-1111-1111-1111-111111111111', id = '22222222-2222-2222-2222-222222222222';
  const fila = F.filaFoto({ id, organizacionId: org, animalId: 'a1' }, { blob: blob(10), ancho: 10, alto: 10, ext: 'jpg', bytes: 10 });
  assert.equal(fila.ruta, `${org}/${id}.jpg`);
  assert.match(fila.ruta, new RegExp(`^${org}/${id}\\.(webp|jpg)$`));
  assert.throws(() => F.filaFoto({ id, organizacionId: org }, { blob: blob(1), ancho: 1, alto: 1, ext: 'webp', bytes: 1 }), /ligada/);
});

function nube(opts: { subida?: (n: number) => { message: string; statusCode?: string } | null; rpc?: (n: number) => { message: string } | null } = {}) {
  const log = { subidas: 0, rpcs: 0, firmas: [] as string[][] };
  const c = {
    storage: { from: () => ({
      upload: async () => ({ error: opts.subida?.(++log.subidas) ?? null }),
      createSignedUrls: async (rutas: string[]) => { log.firmas.push(rutas);
        return { data: rutas.map((r) => ({ path: r, signedUrl: `https://x/${r}?t=${log.firmas.length}`, error: null })), error: null }; } }) },
    rpc: async () => ({ error: opts.rpc?.(++log.rpcs) ?? null }),
  };
  return { c, log };
}
function cola(n: number) {
  const items: F.PendienteFoto[] = Array.from({ length: n }, (_, i) => ({ id: `f${i}`, estado: 'pendiente',
    foto: { blob: blob(5), ancho: 1, alto: 1, ext: 'webp', bytes: 5 },
    fila: { id: `f${i}`, organizacion_id: 'o', animal_id: 'a', tomada_en: 'x', ruta: `o/f${i}.webp`, bytes: 5, ancho: 1, alto: 1 } }));
  return { items, q: {
    pendientes: async () => items.filter((p) => p.estado === 'pendiente'),
    quitar: async (id: string) => { items.splice(items.findIndex((p) => p.id === id), 1); },
    marcarConflicto: async (id: string, error: string) => { const p = items.find((x) => x.id === id)!; p.estado = 'conflicto'; p.error = error; } } };
}

test('cola: archivo ya subido (409) no es error; el rechazo del servidor queda como conflicto y sigue', async () => {
  const { c } = nube({ subida: (n) => (n === 1 ? { message: 'The resource already exists', statusCode: '409' } : null),
    rpc: (n) => (n === 2 ? { message: 'row-level security' } : null) });
  const { items, q } = cola(3);
  const r = await F.procesarCola(q, c, () => false);
  assert.deepEqual(r, { subidas: 2, conflictos: 1, detenida: false });
  assert.deepEqual(items.map((p) => [p.id, p.estado]), [['f1', 'conflicto']]);
});

test('cola: error de red detiene y conserva todo para reintentar', async () => {
  const { c } = nube({ subida: (n) => (n === 2 ? { message: 'Failed to fetch' } : null) });
  const { items, q } = cola(3);
  const r = await F.procesarCola(q, c, (e) => /fetch/.test(String(e)));
  assert.deepEqual(r, { subidas: 1, conflictos: 0, detenida: true });
  assert.equal(items.length, 2); assert.ok(items.every((p) => p.estado === 'pendiente'));
});

test('enlaces temporales: se reutilizan y se renuevan al vencer', async () => {
  const { c, log } = nube(); let t = 0;
  const enlaces = F.crearEnlaces(c, 300, { ahora: () => t });
  await enlaces(['o/a.webp', 'o/b.webp', 'o/a.webp']);
  assert.deepEqual(log.firmas, [['o/a.webp', 'o/b.webp']]);
  t = 200_000; await enlaces(['o/a.webp']); assert.equal(log.firmas.length, 1);   // vigente
  t = 280_000; const m = await enlaces(['o/a.webp']);                              // a <30 s de vencer
  assert.equal(log.firmas.length, 2); assert.match(m.get('o/a.webp')!, /t=2/);
});
