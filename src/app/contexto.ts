// Estado compartido entre main.ts y las pantallas de compra y venta.
import type { Modelo } from './modelo.ts';
export interface Sesion { email: string; orgId: string; orgNombre: string; rol: string; userId: string }
export const C: { S: Sesion | null; M: Modelo | null; ir: (p: string, e?: Record<string, unknown>) => void; pintar: () => Promise<void>;
  toast: (m: string, deshacer?: () => void | Promise<void>) => void; cargar: () => Promise<Modelo>; subir: () => void } =
  { S: null, M: null, ir: () => {}, pintar: async () => {}, toast: () => {}, cargar: async () => { throw new Error('sin iniciar'); }, subir: () => {} };
export const finanzas = () => ['propietario', 'administrador'].includes(C.S?.rol ?? '');
export const escribe = () => ['propietario', 'administrador', 'operario'].includes(C.S?.rol ?? '');
