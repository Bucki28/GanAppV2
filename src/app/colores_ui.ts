// Pequeño recuadro con el color del animal para acompañar el texto en las listas.
import { esc } from './util.ts';

const COLORES: Record<string, string> = {
  blanco: '#f7f7f2', blanca: '#f7f7f2',
  negro: '#1b1b1b', negra: '#1b1b1b',
  rojo: '#b3261e', roja: '#b3261e', colorado: '#a8452a', colorada: '#a8452a',
  amarillo: '#e6c200', amarilla: '#e6c200', amarrillo: '#e6c200', amarrilla: '#e6c200',
  moro: '#4a3b2f', mora: '#4a3b2f',
  barcino: '#8a5a2b', barcina: '#8a5a2b',
  pardo: '#6b4f3a', parda: '#6b4f3a',
  cafe: '#6f4e37', 'café': '#6f4e37', canelo: '#b07a4a', canela: '#b07a4a',
  osco: '#6e6259', osca: '#6e6259', oscuro: '#5a514a', oscura: '#5a514a',
  gris: '#9aa0a0', bayo: '#d9c48a', baya: '#d9c48a',
  rosillo: '#b89a86', rosilla: '#b89a86',
  pinto: 'linear-gradient(135deg,#f7f7f2 0 38%,#3a2f27 38% 62%,#b3261e 62% 100%)',
  pinta: 'linear-gradient(135deg,#f7f7f2 0 38%,#3a2f27 38% 62%,#b3261e 62% 100%)',
  pintado: 'linear-gradient(135deg,#f7f7f2 0 38%,#3a2f27 38% 62%,#b3261e 62% 100%)',
  pintada: 'linear-gradient(135deg,#f7f7f2 0 38%,#3a2f27 38% 62%,#b3261e 62% 100%)',
  overo: 'linear-gradient(135deg,#f7f7f2 0 38%,#3a2f27 38% 62%,#b3261e 62% 100%)',
  overa: 'linear-gradient(135deg,#f7f7f2 0 38%,#3a2f27 38% 62%,#b3261e 62% 100%)',
  manchado: 'linear-gradient(135deg,#f7f7f2 0 38%,#3a2f27 38% 62%,#b3261e 62% 100%)',
  manchada: 'linear-gradient(135deg,#f7f7f2 0 38%,#3a2f27 38% 62%,#b3261e 62% 100%)',
};
const OTRO = 'repeating-linear-gradient(45deg,#c8cec6 0 4px,#eef1ea 4px 8px)';

/** Fondo CSS para un color; si no se reconoce devuelve un patrón neutro. */
export function fondoColor(color?: string): string {
  return COLORES[String(color ?? '').trim().toLowerCase()] ?? OTRO;
}

/** Imagen de fondo para la franja lateral; envuelve los colores sólidos en un degradado. */
export function imagenColor(color?: string): string {
  const fondo = fondoColor(color);
  return fondo.includes('gradient(') ? fondo : `linear-gradient(${fondo},${fondo})`;
}

/** HTML de un recuadro del color; si el nombre no se reconoce muestra un patrón neutro. */
export function colorMuestra(color?: string): string {
  const texto = String(color ?? '').trim();
  return `<span class="muestra-color" style="background:${fondoColor(texto)}" title="${esc(texto || 'Sin color')}" aria-hidden="true"></span>`;
}
