-- ============================================================================
-- Migración v3 (se ejecuta DESPUÉS de esquema_v2.sql, una sola vez)
--   * Fotos: tabla `fotos` + bucket privado `fotos` en Storage.
--   * Todas las fotos se guardan (ya comprimidas por la app) y NO se borran:
--     no hay política de borrado ni de reemplazo; anular una foto solo marca
--     la fila (deleted_at), el archivo se conserva.
--   * Acceso por enlace temporal firmado: el bucket es privado.
--   * El socio de consulta ve fotos igual que ve inventario y cuentas.
--   * ping(): consulta mínima que usa el flujo semanal contra la pausa.
-- ============================================================================

-- ---------- Tabla de fotos ----------
CREATE TABLE fotos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    animal_id   UUID,
    compra_lote_id UUID,
    venta_id    UUID,
    tomada_en   TIMESTAMPTZ NOT NULL,        -- hora del dispositivo
    ruta        TEXT NOT NULL,               -- '<organizacion_id>/<id>.webp' (o .jpg)
    bytes       INTEGER NOT NULL CHECK (bytes > 0 AND bytes <= 1048576),
    ancho       INTEGER NOT NULL CHECK (ancho > 0),
    alto        INTEGER NOT NULL CHECK (alto > 0),
    nota        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    CHECK (animal_id IS NOT NULL OR compra_lote_id IS NOT NULL OR venta_id IS NOT NULL),
    -- la ruta debe estar dentro de la carpeta de su organización y llevar su propio id
    CHECK (ruta ~ ('^' || organizacion_id::text || '/' || id::text || '\.(webp|jpg)$')),
    FOREIGN KEY (organizacion_id, animal_id) REFERENCES animales (organizacion_id, id),
    FOREIGN KEY (organizacion_id, compra_lote_id) REFERENCES compras_lote (organizacion_id, id),
    FOREIGN KEY (organizacion_id, venta_id) REFERENCES ventas (organizacion_id, id)
);
CREATE INDEX idx_fotos_animal ON fotos (animal_id) WHERE animal_id IS NOT NULL;
CREATE INDEX idx_fotos_lote   ON fotos (compra_lote_id) WHERE compra_lote_id IS NOT NULL;
CREATE INDEX idx_fotos_venta  ON fotos (venta_id) WHERE venta_id IS NOT NULL;
CREATE INDEX idx_fotos_sync   ON fotos (organizacion_id, updated_at);

ALTER TABLE fotos ENABLE ROW LEVEL SECURITY;
CREATE POLICY ver ON fotos FOR SELECT TO authenticated
    USING (tiene_rol(organizacion_id, ARRAY['propietario','administrador','operario','consulta']));
CREATE POLICY crear ON fotos FOR INSERT TO authenticated
    WITH CHECK (tiene_rol(organizacion_id, ARRAY['propietario','administrador','operario']));
CREATE POLICY editar ON fotos FOR UPDATE TO authenticated
    USING (tiene_rol(organizacion_id, ARRAY['propietario','administrador','operario']))
    WITH CHECK (tiene_rol(organizacion_id, ARRAY['propietario','administrador','operario']));
GRANT SELECT, INSERT, UPDATE ON fotos TO authenticated;   -- sin DELETE: nada se borra
REVOKE ALL ON fotos FROM anon;
CREATE TRIGGER trg_fotos_mod BEFORE INSERT OR UPDATE ON fotos
    FOR EACH ROW EXECUTE FUNCTION marcar_actualizacion();

-- Una vez creada la fila, la ruta y la organización no se pueden cambiar
-- (evita apuntar una foto a un archivo de otra ganadería).
CREATE FUNCTION fotos_inmutables() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.ruta <> OLD.ruta OR NEW.organizacion_id <> OLD.organizacion_id THEN
        RAISE EXCEPTION 'FOTO_INMUTABLE: la ruta y la ganadería de una foto no cambian';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_fotos_inm BEFORE UPDATE ON fotos
    FOR EACH ROW EXECUTE FUNCTION fotos_inmutables();

-- ---------- Sincronización: ahora también acepta `fotos` ----------
CREATE OR REPLACE FUNCTION sincronizar(p_cambios JSONB) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE c JSONB; t TEXT; cols TEXT; sets TEXT; n BIGINT;
BEGIN
    FOR c IN SELECT value FROM jsonb_array_elements(p_cambios) WITH ORDINALITY ORDER BY ordinality LOOP
        t := c->>'tabla';
        IF t IS NULL OR t <> ALL (ARRAY['categorias','fincas','compras_lote','compra_detalle_categoria','animales',
                 'pesajes_control','ventas','venta_detalle','bajas','traslados','gastos','registros','fotos']) THEN
            RAISE EXCEPTION 'TABLA_NO_PERMITIDA: %', t;
        END IF;
        SELECT string_agg(quote_ident(column_name), ','),
               string_agg(format('%1$I = EXCLUDED.%1$I', column_name), ',')
                   FILTER (WHERE column_name NOT IN ('id','organizacion_id','created_at'))
          INTO cols, sets
          FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = t AND is_generated = 'NEVER'
           AND (c->'fila') ? column_name::text;
        EXECUTE format('UPDATE %1$I SET (%2$s) = (SELECT %2$s FROM jsonb_populate_record(%1$I.*, $1)) WHERE id = ($1->>''id'')::uuid',
                       t, cols) USING c->'fila';
        GET DIAGNOSTICS n = ROW_COUNT;
        IF n = 0 THEN
            EXECUTE format('INSERT INTO %1$I (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::%1$I, $1) ON CONFLICT (id) DO UPDATE SET %3$s',
                           t, cols, sets) USING c->'fila';
        END IF;
    END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION sincronizar(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sincronizar(JSONB) TO authenticated;

-- ---------- Storage: bucket privado, sin borrado ----------
-- Devuelve la organización de una ruta '<uuid>/<archivo>', o NULL si no tiene esa forma.
CREATE FUNCTION org_de_ruta(p_ruta TEXT) RETURNS UUID LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN p_ruta ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.(webp|jpg)$'
                THEN split_part(p_ruta, '/', 1)::uuid END;
$$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('fotos', 'fotos', false, 1048576, ARRAY['image/webp','image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 1048576,
                               allowed_mime_types = ARRAY['image/webp','image/jpeg'];

CREATE POLICY fotos_ver ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'fotos'
           AND tiene_rol(org_de_ruta(name), ARRAY['propietario','administrador','operario','consulta']));
CREATE POLICY fotos_subir ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'fotos'
           AND tiene_rol(org_de_ruta(name), ARRAY['propietario','administrador','operario']));
-- Sin políticas UPDATE ni DELETE sobre el bucket 'fotos': los archivos no se reemplazan ni se borran.

-- ---------- Consulta semanal contra la pausa ----------
-- Los proyectos gratuitos se pausan tras una semana sin actividad. Esta función no toca datos:
-- solo responde la hora del servidor, así que puede ser pública.
CREATE FUNCTION ping() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT now() $$;
GRANT EXECUTE ON FUNCTION ping() TO anon, authenticated;
