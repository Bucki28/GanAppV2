// Cliente de Supabase. La llave "publishable" es pública por diseño: la seguridad real está en RLS
// (ver sql/esquema_v2.sql y sql/v3_fotos.sql). NUNCA ponga aquí la llave secreta (service_role / sb_secret_...).
import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://yxlittrstobhtaynfckf.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_4zA8ke9C5DLmwAobZ-ZoUw_6Bvsono4';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  // La sesión se guarda en el celular; la app abre con ella aunque no haya señal (spec §5.8).
  auth: { persistSession: true, autoRefreshToken: true },
});
