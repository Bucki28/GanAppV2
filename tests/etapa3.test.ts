import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/dominio.ts';
import { armar, fincasActivas, catsActivas, type Datos } from '../src/app/modelo.ts';

const base = (): Datos => ({
  fincas: [
    { id: 'f1', organizacion_id: 'o1', nombre: 'San Carlos', deleted_at: null },
    { id: 'f2', organizacion_id: 'o1', nombre: 'La Vega', deleted_at: null },
    { id: 'f3', organizacion_id: 'o1', nombre: 'Vieja', deleted_at: '2026-01-01T00:00:00Z' },
  ],
  categorias: [
    { id: 'c1', organizacion_id: 'o1', codigo: 'ML', nombre: 'Macho levante', deleted_at: null },
    { id: 'c2', organizacion_id: 'o1', codigo: 'HL', nombre: 'Hembra levante', deleted_at: null },
    { id: 'c3', organizacion_id: 'o1', codigo: 'OLD', nombre: 'Obsoleta', deleted_at: '2026-01-01T00:00:00Z' },
  ],
  compras: [
    { id: 'l1', organizacion_id: 'o1', finca_id: 'f1', nombre_lote: 'Lote A', fecha_compra: '2026-10-01', deleted_at: null },
    { id: 'l2', organizacion_id: 'o1', finca_id: 'f1', nombre_lote: 'Nacimientos 2026', fecha_compra: '2026-12-01', deleted_at: null },
  ],
  detalles: [
    { id: 'd1', organizacion_id: 'o1', compra_lote_id: 'l1', categoria: 'ML', cabezas_compradas: 5, kg_totales_compra: 1250, valor_total_compra: 10000000, deleted_at: null },
    { id: 'd2', organizacion_id: 'o1', compra_lote_id: 'l2', categoria: 'HL', cabezas_compradas: 1, kg_totales_compra: 38, valor_total_compra: 0, deleted_at: null },
  ],
  animales: [
    { id: 'a1', organizacion_id: 'o1', detalle_categoria_id: 'd1', finca_inicial_id: 'f1', numero: '101', color: 'Blanco', categoria: 'ML', peso_ingreso: 250, costo_ingreso: 2000000, deleted_at: null },
    { id: 'a2', organizacion_id: 'o1', detalle_categoria_id: 'd1', finca_inicial_id: 'f1', numero: '102', color: 'Rojo', categoria: 'ML', peso_ingreso: 250, costo_ingreso: 2000000, deleted_at: null },
    { id: 'a3', organizacion_id: 'o1', detalle_categoria_id: 'd2', finca_inicial_id: 'f1', numero: 'C-1', color: 'Blanco', categoria: 'HL', peso_ingreso: 38, costo_ingreso: 0, deleted_at: null },
  ],
  ventas: [], ventaDet: [], bajas: [], traslados: [], pesajes: [], gastos: [], registros: [],
  lotesManejo: [], loteManejoItems: [], abonos: [], auditoria: [], fotos: [],
});

test('traslados actualizan finca de chapeta y bloque por finca', () => {
  const d = base();
  d.traslados.push(
    { id: 't1', organizacion_id: 'o1', detalle_categoria_id: 'd1', animal_id: 'a1', finca_origen_id: 'f1', finca_destino_id: 'f2', cantidad_cabezas: 1, fecha_hora: '2026-11-01T10:00:00Z', deleted_at: null },
    { id: 't2', organizacion_id: 'o1', detalle_categoria_id: 'd1', animal_id: null, finca_origen_id: 'f1', finca_destino_id: 'f2', cantidad_cabezas: 2, fecha_hora: '2026-11-02T10:00:00Z', deleted_at: null },
    { id: 't3', organizacion_id: 'o1', detalle_categoria_id: 'd1', animal_id: 'a2', finca_origen_id: 'f1', finca_destino_id: 'f2', cantidad_cabezas: 1, fecha_hora: '2026-11-03T10:00:00Z', deleted_at: '2026-11-04T00:00:00Z' },
  );
  const m = armar(d);
  assert.equal(m.porId.get('a1')!.fincaId, 'f2');
  assert.equal(m.porId.get('a2')!.fincaId, 'f1'); // traslado anulado no aplica
  assert.equal(m.bloque.get('d1')!.get('f1'), 1); // 5 compradas - 2 chapetas - 2 trasladadas
  assert.equal(m.bloque.get('d1')!.get('f2'), 2);
});

test('bajas por chapeta y en bloque descuentan inventario y soportan anulación', () => {
  const d = base();
  const det1 = { cabezasCompradas: 5, kgCompra: 1250, valorTotal: 1000000000 };
  const s0 = D.calcularSaldo(det1, [
    { id: 'a1', pesoIngreso: 250, costoIngreso: 200000000 },
    { id: 'a2', pesoIngreso: 250, costoIngreso: 200000000 },
  ], []);
  const costo1 = D.costoBloque(s0, 1); // 2.000.000
  assert.equal(costo1, 200000000);

  d.bajas.push(
    { id: 'b1', organizacion_id: 'o1', detalle_categoria_id: 'd1', finca_id: 'f1', animal_id: 'a1', fecha: '2026-11-05', motivo: 'Muerte', cantidad_cabezas: 1, costo_base_descontado: 2000000, deleted_at: null },
    { id: 'b2', organizacion_id: 'o1', detalle_categoria_id: 'd1', finca_id: 'f1', animal_id: null, fecha: '2026-11-06', motivo: 'Extravio', cantidad_cabezas: 1, costo_base_descontado: 2000000, deleted_at: null },
  );
  const m = armar(d);
  assert.equal(m.porId.get('a1')!.estado, 'Muerto');
  const s = m.detalles.find((x) => x.id === 'd1')!.saldo;
  assert.equal(s.disponibles, 3);
  assert.equal(s.sinChapeta, 2);
  assert.equal(s.valor, 600000000);

  // Al anular la baja b1 vuelve disponible
  d.bajas[0]!.deleted_at = '2026-11-07T00:00:00Z';
  const m2 = armar(d);
  assert.equal(m2.porId.get('a1')!.estado, 'Disponible');
  assert.equal(m2.detalles.find((x) => x.id === 'd1')!.saldo.disponibles, 4);
});

test('catálogos activos y crías con costo $0', () => {
  const m = armar(base());
  assert.deepEqual(fincasActivas(m).map((f) => f.nombre), ['La Vega', 'San Carlos']);
  assert.deepEqual(catsActivas(m).map((c) => c.codigo), ['ML', 'HL']);
  const cria = m.detalles.find((x) => x.id === 'd2')!;
  assert.equal(cria.saldo.disponibles, 1);
  assert.equal(cria.saldo.valor, 0);
  assert.equal(m.porId.get('a3')!.costo, 0);
});
