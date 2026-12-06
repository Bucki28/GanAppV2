/**
 * Reglas de negocio puras (sin React ni Dexie), para usar offline.
 * TODO el dinero va en CENTAVOS enteros; los kg admiten 2 decimales.
 * Al guardar/sincronizar: centavos / 100.
 */
export type Centavos = number;

export class ErrorNegocio extends Error {}
const exigir = (ok: boolean, msg: string): void => { if (!ok) throw new ErrorNegocio(msg); };
const positivo = (n: number) => Number.isFinite(n) && n > 0;
const entero = (n: number) => Number.isInteger(n) && n > 0;

/** Reparte `total` según `pesos` sin perder ni un centavo (mayor residuo). */
export function repartir(total: Centavos, pesos: number[]): Centavos[] {
  const suma = pesos.reduce((a, b) => a + b, 0);
  exigir(Number.isSafeInteger(total) && total >= 0, 'Total inválido');
  exigir(suma > 0 && pesos.every((p) => p >= 0), 'Pesos de reparto inválidos');
  const exactos = pesos.map((p) => (total * p) / suma);
  const partes = exactos.map(Math.floor);
  let falta = total - partes.reduce((a, b) => a + b, 0);
  const orden = exactos.map((e, i) => [e - partes[i]!, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of orden) { if (falta <= 0) break; partes[i]! += 1; falta--; }
  return partes;
}

// ---------- Compra ----------
export interface LineaCompra { categoria: string; cabezas: number; kg: number; precioKg: Centavos }
export interface DetalleCompra extends LineaCompra {
  fleteAsignado: Centavos; valorTotal: Centavos; precioKgFinca: Centavos; // precioKgFinca puede tener decimales
}

export function prorratearCompra(lineas: LineaCompra[], fleteTotal: Centavos): DetalleCompra[] {
  exigir(lineas.length > 0, 'La compra no tiene líneas');
  for (const l of lineas) {
    exigir(entero(l.cabezas), 'Las cabezas deben ser un entero positivo');
    exigir(positivo(l.kg), 'Los kg deben ser positivos');
    exigir(l.precioKg >= 0, 'El precio no puede ser negativo');
  }
  const fletes = repartir(fleteTotal, lineas.map((l) => l.kg));
  return lineas.map((l, i) => {
    const valorTotal = Math.round(l.kg * l.precioKg) + fletes[i]!;
    return { ...l, fleteAsignado: fletes[i]!, valorTotal, precioKgFinca: valorTotal / l.kg };
  });
}

// ---------- Saldo vivo ----------
export interface Detalle { cabezasCompradas: number; kgCompra: number; valorTotal: Centavos }
export interface Animal { id: string; pesoIngreso: number; costoIngreso: Centavos }
export interface Salida { animalId?: string; cabezas: number; costo: Centavos } // venta o baja, no anulada
export interface Saldo { disponibles: number; valor: Centavos; sinChapeta: number; valorSinChapeta: Centavos }

/** `animales` = todos los no anulados del detalle (incluidos vendidos y muertos). */
export function calcularSaldo(d: Detalle, animales: Animal[], salidas: Salida[]): Saldo {
  const fuera = new Set(salidas.flatMap((s) => (s.animalId ? [s.animalId] : [])));
  const vivos = animales.filter((a) => !fuera.has(a.id));
  const disponibles = d.cabezasCompradas - salidas.reduce((n, s) => n + s.cabezas, 0);
  const valor = d.valorTotal - salidas.reduce((n, s) => n + s.costo, 0);
  return {
    disponibles, valor,
    sinChapeta: disponibles - vivos.length,
    valorSinChapeta: valor - vivos.reduce((n, a) => n + a.costoIngreso, 0),
  };
}

/**
 * Costo a descontar por cabezas SIN chapeta (venta en bloque o baja).
 * El promedio usa solo el bloque: los animales con chapeta conservan su costo.
 */
export function costoBloque(s: Saldo, cabezas: number): Centavos {
  exigir(entero(cabezas), 'Las cabezas deben ser un entero positivo');
  exigir(cabezas <= s.sinChapeta, `Solo hay ${s.sinChapeta} cabezas sin chapeta`);
  if (s.valorSinChapeta === 0) return 0;
  if (cabezas === s.sinChapeta) return s.valorSinChapeta; // la última se lleva el residuo
  return Math.round((s.valorSinChapeta * cabezas) / s.sinChapeta);
}

/**
 * Asigna chapeta a una cabeza del bloque.
 * - con `pesoCompra`: se conoce lo que pesó al comprarlo => peso x precio en finca.
 * - sin él: costo promedio del bloque y peso promedio de compra (marcado estimado).
 *   El peso medido hoy se guarda aparte como pesaje de control.
 */
export function asignarChapeta(d: Detalle, s: Saldo, pesoCompra?: number):
    { pesoIngreso: number; pesoEstimado: boolean; costoIngreso: Centavos } {
  exigir(s.sinChapeta > 0, 'No quedan cabezas sin chapeta en este lote');
  const estimado = pesoCompra === undefined;
  exigir(d.kgCompra > 0, 'Este lote no tiene kg de compra; complételos antes de asignar chapetas');
  const peso = estimado ? Math.round((d.kgCompra / d.cabezasCompradas) * 100) / 100 : pesoCompra;
  exigir(positivo(peso), 'El peso debe ser positivo');
  if (s.sinChapeta === 1) return { pesoIngreso: peso, pesoEstimado: estimado, costoIngreso: s.valorSinChapeta };
  const costo = estimado ? costoBloque(s, 1) : Math.round((peso * d.valorTotal) / d.kgCompra);
  if (s.valorSinChapeta <= 0) return { pesoIngreso: peso, pesoEstimado: estimado, costoIngreso: 0 }; // cría o lote sin valor
  exigir(costo < s.valorSinChapeta, 'El peso es demasiado alto para lo que queda del lote; revíselo');
  return { pesoIngreso: peso, pesoEstimado: estimado, costoIngreso: costo };
}

/**
 * Carga completa en la compra (una chapeta por cada cabeza): los costos suman
 * exactamente el valor del detalle. Tolera `tolerancia` de diferencia en kg.
 */
export function costearTodos(d: Detalle, pesos: number[], tolerancia = 0.02): Centavos[] {
  exigir(pesos.length === d.cabezasCompradas, 'Faltan o sobran animales');
  exigir(pesos.every(positivo), 'Todos los pesos deben ser positivos');
  const suma = pesos.reduce((a, b) => a + b, 0);
  exigir(Math.abs(suma - d.kgCompra) <= d.kgCompra * tolerancia,
    `La suma de pesos (${suma} kg) no cuadra con los kg comprados (${d.kgCompra} kg)`);
  return repartir(d.valorTotal, pesos);
}

/**
 * Carga de chapetas en la compra, completa o parcial.
 * - Completa (una por cabeza): los costos suman exactamente el valor del detalle.
 * - Parcial: cada chapeta cuesta peso x precio por kg de la compra; el resto queda en el bloque.
 * `diferenciaKg` = kg comprados menos la suma de pesos digitados (para avisar si no cuadra).
 */
export function costearCompra(d: Detalle, pesos: number[]): { costos: Centavos[]; diferenciaKg: number } {
  exigir(pesos.every(positivo), 'Todos los pesos deben ser positivos');
  exigir(pesos.length <= d.cabezasCompradas, 'Hay más animales que cabezas');
  const suma = Math.round(pesos.reduce((a, b) => a + b, 0) * 100) / 100;
  const diferenciaKg = Math.round((d.kgCompra - suma) * 100) / 100;
  if (pesos.length === d.cabezasCompradas) return { costos: repartir(d.valorTotal, pesos), diferenciaKg };
  exigir(suma < d.kgCompra, 'Los animales digitados ya suman todos los kg y aún faltan cabezas');
  return { costos: pesos.map((p) => Math.round((p * d.valorTotal) / d.kgCompra)), diferenciaKg };
}

// ---------- Venta ----------
export interface LineaVenta { cabezas: number; pesoSalida: number; precioKg: Centavos; costo: Centavos }

export function liquidarLinea(l: LineaVenta) {
  exigir(entero(l.cabezas) && positivo(l.pesoSalida) && l.precioKg >= 0, 'Línea de venta inválida');
  const valorVenta = Math.round(l.pesoSalida * l.precioKg);
  return { valorVenta, ganancia: valorVenta - l.costo };
}

/** Los gastos se muestran en su propio apartado: no se restan de la utilidad. */
export function resumirVenta(lineas: LineaVenta[]) {
  const r = { cabezas: 0, kg: 0, ingresoBruto: 0, costoBase: 0 };
  for (const l of lineas) {
    r.cabezas += l.cabezas; r.kg += l.pesoSalida;
    r.ingresoBruto += liquidarLinea(l).valorVenta; r.costoBase += l.costo;
  }
  return { ...r, utilidad: r.ingresoBruto - r.costoBase };
}

// ---------- Gastos ----------
/** Resume gastos por total y por tipo; valida valores no negativos. */
export function resumirGastos(lista: { tipo: string; valor: Centavos }[]): { total: Centavos; porTipo: Map<string, Centavos> } {
  let total = 0; const porTipo = new Map<string, Centavos>();
  for (const g of lista) {
    exigir(Number.isSafeInteger(g.valor) && g.valor >= 0, 'Valor de gasto inválido');
    total += g.valor;
    const t = g.tipo.trim() || 'Otro';
    porTipo.set(t, (porTipo.get(t) ?? 0) + g.valor);
  }
  return { total, porTipo };
}

// ---------- Ganancia diaria de peso ----------
/** Fechas 'AAAA-MM-DD'. Devuelve null si no ha pasado al menos un día. */
export function diasEntre(desde: string, hasta: string): number {
  const ms = Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`);
  exigir(Number.isFinite(ms), 'Fecha inválida');
  return Math.round(ms / 86_400_000);
}
export function gdp(pesoInicial: number, desde: string, pesoActual: number, hasta: string): number | null {
  const dias = diasEntre(desde, hasta);
  return dias > 0 ? (pesoActual - pesoInicial) / dias : null;
}

// ---------- Búsqueda en manga ----------
export interface AnimalBuscable { numero: string; color: string; pesoIngreso: number; fincaId: string; estado: string }
export interface Filtro { numero?: string; color?: string; pesoMin?: number; pesoMax?: number; fincaId?: string }

const normal = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** `?` en el número = un carácter ilegible (ej. "1?4"). Primero las coincidencias exactas. */
export function buscarAnimales<T extends AnimalBuscable>(lista: T[], f: Filtro): T[] {
  const q = normal(f.numero ?? '');
  const patron = new RegExp(q.replace(/[.*+^${}()|[\]\\-]/g, '\\$&').replace(/\?/g, '.'));
  const exacto = (a: T) => (normal(a.numero) === q ? 0 : 1);
  return lista
    .filter((a) => a.estado === 'Disponible'
      && (!f.fincaId || a.fincaId === f.fincaId)
      && (!q || patron.test(normal(a.numero)))
      && (!f.color || normal(a.color) === normal(f.color))
      && (f.pesoMin === undefined || a.pesoIngreso >= f.pesoMin)
      && (f.pesoMax === undefined || a.pesoIngreso <= f.pesoMax))
    .sort((a, b) => exacto(a) - exacto(b) || a.numero.localeCompare(b.numero, 'es', { numeric: true }));
}
