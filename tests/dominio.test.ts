import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/dominio.ts';

const $ = (pesos: number) => pesos * 100;
const det = { cabezasCompradas: 3, kgCompra: 900, valorTotal: $(7_000_000) };

test('flete proporcional a kg y sin perder centavos', () => {
  const r = D.prorratearCompra([
    { categoria: 'ML', cabezas: 10, kg: 3000, precioKg: $(8000) },
    { categoria: 'HL', cabezas: 5, kg: 1000, precioKg: $(7000) }], $(400_000));
  assert.deepEqual(r.map((x) => x.fleteAsignado), [$(300_000), $(100_000)]);
  assert.equal(r[0]!.precioKgFinca, $(8100));
  const raro = D.prorratearCompra([1, 2, 3].map(() => ({ categoria: 'ML', cabezas: 1, kg: 333.33, precioKg: $(8000) })), $(100_000));
  assert.equal(raro.reduce((n, x) => n + x.fleteAsignado, 0), $(100_000));
});

test('bloque mezclado con chapetas nunca queda en negativo', () => {
  const d = { cabezasCompradas: 2, kgCompra: 500, valorTotal: $(3_000_000) };
  const a = { id: 'a', pesoIngreso: 333.33, costoIngreso: $(2_000_000) };
  const s = D.calcularSaldo(d, [a], []);
  // la fórmula v1 (saldo / cabezas) daría 1.500.000 y dejaría -500.000
  assert.equal(D.costoBloque(s, 1), $(1_000_000));
  const fin = D.calcularSaldo(d, [a], [{ cabezas: 1, costo: $(1_000_000) }, { animalId: 'a', cabezas: 1, costo: a.costoIngreso }]);
  assert.deepEqual(fin, { disponibles: 0, valor: 0, sinChapeta: 0, valorSinChapeta: 0 });
  assert.throws(() => D.costoBloque(s, 2), /Solo hay 1/);
});

test('ventas en bloque sucesivas cierran en cero', () => {
  const salidas: D.Salida[] = [];
  for (let i = 0; i < 3; i++) salidas.push({ cabezas: 1, costo: D.costoBloque(D.calcularSaldo(det, [], salidas), 1) });
  assert.equal(D.calcularSaldo(det, [], salidas).valor, 0);
});

test('asignar chapetas conserva el valor del lote', () => {
  const animales: D.Animal[] = [];
  for (const [i, peso] of [320, undefined, 290].entries()) {
    const x = D.asignarChapeta(det, D.calcularSaldo(det, animales, []), peso);
    assert.equal(x.pesoEstimado, peso === undefined);
    animales.push({ id: String(i), ...x });
  }
  assert.equal(animales.reduce((n, a) => n + a.costoIngreso, 0), det.valorTotal);
  assert.throws(() => D.asignarChapeta(det, D.calcularSaldo(det, animales, [])), /No quedan/);
  assert.throws(() => D.asignarChapeta(det, D.calcularSaldo(det, [], []), 950), /demasiado alto/);
});

test('carga completa cuadra exacto y valida kg', () => {
  assert.equal(D.costearTodos(det, [301, 299, 298]).reduce((a, b) => a + b), det.valorTotal);
  assert.throws(() => D.costearTodos(det, [200, 200, 200]), /no cuadra/);
});

test('resumen de venta', () => {
  const r = D.resumirVenta([{ cabezas: 1, pesoSalida: 420, precioKg: $(9000), costo: $(2_800_000) }]);
  assert.equal(r.utilidad, $(980_000));
});

test('GDP', () => {
  assert.equal(D.gdp(300, '2026-01-01', 345, '2026-03-02'), 0.75);
  assert.equal(D.gdp(300, '2026-01-01', 305, '2026-01-01'), null);
});

test('búsqueda en manga', () => {
  const base = { color: 'Moro', pesoIngreso: 340, fincaId: 'f1', estado: 'Disponible' };
  const l = ['104', '4', '1-4', '124', '-'].map((numero) => ({ ...base, numero }));
  assert.deepEqual(D.buscarAnimales(l, { numero: '4' }).map((a) => a.numero), ['4', '1-4', '104', '124']);
  assert.deepEqual(D.buscarAnimales(l, { numero: '1?4' }).map((a) => a.numero), ['1-4', '104', '124']);
  assert.equal(D.buscarAnimales(l, { color: 'moro', pesoMin: 320, pesoMax: 380 }).length, 5);
  assert.equal(D.buscarAnimales(l, { fincaId: 'f2' }).length, 0);
});

test('chapetas parciales cuestan peso x precio/kg y dejan el resto en el bloque', () => {
  const d = { cabezasCompradas: 4, kgCompra: 1000, valorTotal: $(8_000_000) };
  const r = D.costearCompra(d, [250, 300]);
  assert.deepEqual(r.costos, [$(2_000_000), $(2_400_000)]);
  assert.equal(r.diferenciaKg, 450);
  assert.throws(() => D.costearCompra(d, [600, 500]), /ya suman todos los kg/);
  assert.throws(() => D.costearCompra(d, [1, 2, 3, 4, 5]), /más animales/);
});

test('completa: suma exacta al centavo; en lotes sin valor (crías) la chapeta cuesta 0', () => {
  const d = { cabezasCompradas: 3, kgCompra: 600, valorTotal: $(1_000_001) };
  const r = D.costearCompra(d, [100, 200, 300]);
  assert.equal(r.costos.reduce((a, b) => a + b, 0), d.valorTotal);
  const cria = { cabezasCompradas: 3, kgCompra: 300, valorTotal: 0 };
  const s = D.calcularSaldo(cria, [], []);
  assert.equal(D.asignarChapeta(cria, s, 100).costoIngreso, 0);
  assert.equal(D.asignarChapeta(cria, s).costoIngreso, 0);
  assert.equal(D.costoBloque(s, 2), 0);
});

test('bajas en bloque y resumen de gastos', () => {
  const s0 = D.calcularSaldo(det, [], []);
  const b1 = D.costoBloque(s0, 1);
  const s1 = D.calcularSaldo(det, [], [{ cabezas: 1, costo: b1 }]);
  const b2 = D.costoBloque(s1, 2);
  assert.equal(b1 + b2, det.valorTotal);

  const rg = D.resumirGastos([{ tipo: 'Sal', valor: $(120_000) }, { tipo: 'Sanidad', valor: $(80_000) }, { tipo: 'Sal', valor: $(30_000) }]);
  assert.equal(rg.total, $(230_000));
  assert.equal(rg.porTipo.get('Sal'), $(150_000));
  assert.throws(() => D.resumirGastos([{ tipo: 'Sal', valor: -100 }]), /inválido/);
});
