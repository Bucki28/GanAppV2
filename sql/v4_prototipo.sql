-- ============================================================================
-- Extensión v4: lotes de manejo, abonos a gastos, bitácora de cambios,
-- nacimientos ($0) para operario y gestión de miembros por correo.
-- Ejecutar en SQL Editor después de sql/esquema_v2.sql y sql/v3_fotos.sql.
-- ============================================================================

-- ---------- Lotes de manejo (Cabeza / Medio / Cola) ----------
CREATE TABLE lotes_manejo (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    nombre          TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ,
    UNIQUE (organizacion_id, id)
);

CREATE TABLE lote_manejo_items (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id      UUID NOT NULL REFERENCES organizaciones(id),
    lote_manejo_id       UUID NOT NULL,
    animal_id            UUID,
    detalle_categoria_id UUID,
    cantidad_cabezas     INTEGER NOT NULL DEFAULT 1 CHECK (cantidad_cabezas > 0),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at           TIMESTAMPTZ,
    CHECK ((animal_id IS NOT NULL AND detalle_categoria_id IS NULL AND cantidad_cabezas = 1)
        OR (animal_id IS NULL AND detalle_categoria_id IS NOT NULL)),
    FOREIGN KEY (organizacion_id, lote_manejo_id) REFERENCES lotes_manejo (organizacion_id, id),
    FOREIGN KEY (organizacion_id, animal_id) REFERENCES animales (organizacion_id, id),
    FOREIGN KEY (organizacion_id, detalle_categoria_id) REFERENCES compra_detalle_categoria (organizacion_id, id)
);

CREATE UNIQUE INDEX uq_lote_manejo_animal
    ON lote_manejo_items (animal_id)
    WHERE animal_id IS NOT NULL AND deleted_at IS NULL;

-- ---------- Abonos a gastos ----------
CREATE TABLE abonos_gasto (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    fecha           DATE NOT NULL,
    valor           NUMERIC(16,2) NOT NULL CHECK (valor > 0),
    nota            TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ
);

-- ---------- Bitácora auditable de cambios ----------
CREATE TABLE auditoria_cambios (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    fecha           DATE NOT NULL,
    que             TEXT NOT NULL,
    antes           TEXT NOT NULL,
    despues         TEXT NOT NULL,
    motivo          TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ
);

-- ---------- RLS y triggers para las nuevas tablas ----------
DO $$
DECLARE t TEXT; escritores TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['lotes_manejo','lote_manejo_items','abonos_gasto','auditoria_cambios'] LOOP
        escritores := CASE WHEN t = 'abonos_gasto'
                           THEN '''propietario'',''administrador'''
                           ELSE '''propietario'',''administrador'',''operario''' END;
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('CREATE POLICY ver ON %I FOR SELECT TO authenticated
            USING (tiene_rol(organizacion_id, ARRAY[''propietario'',''administrador'',''operario'',''consulta'']))', t);
        EXECUTE format('CREATE POLICY crear ON %I FOR INSERT TO authenticated
            WITH CHECK (tiene_rol(organizacion_id, ARRAY[%s]))', t, escritores);
        EXECUTE format('CREATE POLICY editar ON %I FOR UPDATE TO authenticated
            USING (tiene_rol(organizacion_id, ARRAY[%s])) WITH CHECK (tiene_rol(organizacion_id, ARRAY[%s]))', t, escritores, escritores);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO authenticated', t);
        EXECUTE format('REVOKE ALL ON %I FROM anon', t);
        EXECUTE format('CREATE TRIGGER trg_%s_mod BEFORE INSERT OR UPDATE ON %I
                        FOR EACH ROW EXECUTE FUNCTION marcar_actualizacion()', t, t);
        EXECUTE format('CREATE INDEX idx_%s_sync ON %I (organizacion_id, updated_at)', t, t);
    END LOOP;
END $$;

-- ---------- Operario puede registrar nacimientos con valor $0 ----------
CREATE POLICY crear_nac_lote ON compras_lote FOR INSERT TO authenticated
    WITH CHECK (tiene_rol(organizacion_id, ARRAY['operario']) AND flete_total = 0 AND nombre_lote LIKE 'Nacimientos %');

CREATE POLICY crear_nac_det ON compra_detalle_categoria FOR INSERT TO authenticated
    WITH CHECK (tiene_rol(organizacion_id, ARRAY['operario'])
        AND valor_total_compra = 0 AND precio_kg_compra = 0 AND flete_asignado = 0 AND precio_kg_finca = 0);

-- ---------- Gestión de miembros por correo ----------
CREATE FUNCTION listar_miembros(p_org UUID)
RETURNS TABLE (user_id UUID, email TEXT, rol TEXT, activo BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
BEGIN
    IF NOT tiene_rol(p_org, ARRAY['propietario','administrador']) THEN
        RAISE EXCEPTION 'Sin permiso para ver miembros';
    END IF;
    RETURN QUERY
    SELECT m.user_id, u.email::text, m.rol, m.activo
    FROM miembros m
    JOIN auth.users u ON u.id = m.user_id
    WHERE m.organizacion_id = p_org
    ORDER BY (m.rol = 'propietario') DESC, u.email;
END $$;
REVOKE EXECUTE ON FUNCTION listar_miembros(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION listar_miembros(UUID) TO authenticated;

CREATE FUNCTION agregar_miembro(p_org UUID, p_email TEXT, p_rol TEXT) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE uid UUID;
BEGIN
    IF NOT tiene_rol(p_org, ARRAY['propietario']) THEN
        RAISE EXCEPTION 'Solo el propietario puede agregar usuarios';
    END IF;
    IF p_rol NOT IN ('propietario','administrador','operario','consulta') THEN
        RAISE EXCEPTION 'Rol inválido: %', p_rol;
    END IF;
    SELECT id INTO uid FROM auth.users WHERE lower(email) = lower(trim(p_email)) LIMIT 1;
    IF uid IS NULL THEN
        RAISE EXCEPTION 'No existe un usuario registrado con el correo %', trim(p_email);
    END IF;
    INSERT INTO miembros (organizacion_id, user_id, rol, activo)
    VALUES (p_org, uid, p_rol, true)
    ON CONFLICT (organizacion_id, user_id) DO UPDATE SET rol = EXCLUDED.rol, activo = true;
    RETURN uid;
END $$;
REVOKE EXECUTE ON FUNCTION agregar_miembro(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION agregar_miembro(UUID, TEXT, TEXT) TO authenticated;

-- ---------- Actualizar sincronizar() con las tablas nuevas ----------
CREATE OR REPLACE FUNCTION sincronizar(p_cambios JSONB) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE c JSONB; t TEXT; cols TEXT; sets TEXT; n BIGINT;
BEGIN
    FOR c IN SELECT value FROM jsonb_array_elements(p_cambios) WITH ORDINALITY ORDER BY ordinality LOOP
        t := c->>'tabla';
        IF t IS NULL OR t <> ALL (ARRAY['categorias','fincas','compras_lote','compra_detalle_categoria','animales',
                 'pesajes_control','ventas','venta_detalle','bajas','traslados','gastos','registros',
                 'lotes_manejo','lote_manejo_items','abonos_gasto','auditoria_cambios']) THEN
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
