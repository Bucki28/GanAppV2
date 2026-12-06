// Utilidades de presentación compartidas por todas las pantallas.
export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
export const esc = (t: unknown) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const nf = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
export const nf1 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
export const plata = (c: number) => (c < 0 ? '-$' : '$') + nf.format(Math.abs(c / 100));
export const kgs = (n: number) => nf1.format(n) + ' kg';
export const hoy = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
/** Acepta 402,5 y 1.200 (punto de miles). */
export const num = (v: string) => { v = String(v ?? '').trim(); if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v)) v = v.replace(/\./g, ''); v = v.replace(',', '.'); return v === '' ? NaN : Number(v); };
export const hace = (iso?: string) => { if (!iso) return 'nunca'; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
// dinero: solo pesos enteros, se muestra como $2.000.000 mientras se escribe
export const soloDigitos = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(0, 13);
export const formato = (v: unknown) => { const d = soloDigitos(v); return d ? '$' + nf.format(Number(d)) : ''; };
/** Pesos escritos -> centavos (NaN si está vacío). */
export const centavosDe = (v: unknown) => { const d = soloDigitos(v); return d ? Number(d) * 100 : NaN; };
export const aPesos = (centavos: number) => Math.round(centavos) / 100;
/** Da formato de dinero al campo mientras se escribe y deja el cursor donde estaba. */
export function dineroEnVivo(e: HTMLInputElement) {
  const antes = soloDigitos(e.value.slice(0, e.selectionStart ?? 0)).length; e.value = formato(e.value);
  let i = 0, n = 0; while (i < e.value.length && n < antes) { if (/\d/.test(e.value[i]!)) n++; i++; } e.setSelectionRange(i, i);
}
export const hacer = (f: () => void) => (e: Event) => { try { document.querySelectorAll('.err').forEach((m) => (m.textContent = '')); f(); } catch (er) { const m = $('.err'); if (m) { m.textContent = (er as Error).message; m.scrollIntoView({ block: 'center' }); } else alert((er as Error).message); } void e; };
export const exigir = (ok: unknown, m: string) => { if (!ok) throw new Error(m); };

/** Envuelve un manejador asíncrono mostrando cualquier error de validación en `.err`. */
export const protegido = (fn: () => void | Promise<void>) => async () => {
  try { document.querySelectorAll('.err').forEach((m) => (m.textContent = '')); await fn(); }
  catch (e) { const m = $('.err'); if (m) { m.textContent = (e as Error).message; m.scrollIntoView({ block: 'center' }); } else alert((e as Error).message); }
};
export const par = (t: string, v: string) => `<div class="par"><span>${t}</span><b>${v}</b></div>`;
export const dato = (t: string, v: string) => `<div class="card"><div class="sub">${t}</div><div class="big">${v}</div></div>`;
export const campo = (id: string, rot: string, v = '', extra = '') => `<label for="${id}">${rot}</label><input id="${id}" autocomplete="off" value="${esc(v)}" ${extra}>`;
export const plataCampo = (id: string, rot: string, v = '') => `<label for="${id}">${rot}</label><input id="${id}" data-money inputmode="numeric" autocomplete="off" placeholder="$0" value="${formato(v)}">`;
export const chips = (attr: string, lista: string[], sel: string, rot: (x: string) => string = (x) => x) =>
  `<div class="chips">${lista.map((c) => `<button type="button" ${attr}="${esc(c)}" class="${sel.toLowerCase() === c.toLowerCase() ? 'on' : ''}">${esc(rot(c))}</button>`).join('')}</div>`;
export const limpio = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null));
