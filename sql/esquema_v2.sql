-- ============================================================================
-- Gestión Ganadera multi-finca, offline-first. Esquema v2 (Supabase / PostgreSQL 15+)
-- Principios:
--   * Cada fila pertenece a una organización (ganadería); RLS aísla los datos.
--   * Los saldos NO se guardan: se calculan desde los movimientos.
--   * No hay borrado físico: se anula con deleted_at (así se sincroniza).
--   * Los UUID los genera el dispositivo; el default es solo respaldo.
-- Es para una base NUEVA (no migra datos de la v1).
-- ============================================================================

-- ---------- Organización, usuarios, catálogos ----------
CREATE TABLE organizaciones (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre      TEXT NOT NULL,
    moneda      CHAR(3) NOT NULL DEFAULT 'COP',
    zona_horaria TEXT NOT NULL DEFAULT 'America/Bogota',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE miembros (
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    user_id     UUID NOT NULL REFERENCES auth.users(id),
    rol         TEXT NOT NULL CHECK (rol IN ('propietario','administrador','operario','consulta')),
    activo      BOOLEAN NOT NULL DEFAULT true,
    PRIMARY KEY (organizacion_id, user_id)
);

CREATE TABLE categorias (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    codigo      VARCHAR(10) NOT NULL,
    nombre      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    UNIQUE (organizacion_id, codigo)
);

CREATE TABLE fincas (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    nombre      TEXT NOT NULL,
    municipio   TEXT,
    departamento TEXT,
    pais        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    UNIQUE (organizacion_id, id)
);

-- ---------- Compras ----------
CREATE TABLE compras_lote (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    finca_id    UUID NOT NULL,              -- finca que recibe
    nombre_lote TEXT NOT NULL,
    procedencia TEXT,
    fecha_compra DATE NOT NULL,
    flete_total NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (flete_total >= 0),
    documento_transporte TEXT,              -- guía de movilización u otro soporte
    observaciones TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    UNIQUE (organizacion_id, id),
    FOREIGN KEY (organizacion_id, finca_id) REFERENCES fincas (organizacion_id, id)
);

CREATE TABLE compra_detalle_categoria (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    compra_lote_id UUID NOT NULL,
    categoria   VARCHAR(10) NOT NULL,
    cabezas_compradas INTEGER NOT NULL CHECK (cabezas_compradas > 0),
    kg_totales_compra NUMERIC(12,2) NOT NULL CHECK (kg_totales_compra >= 0),  -- 0 = no se conoce
    precio_kg_compra  NUMERIC(14,4) NOT NULL CHECK (precio_kg_compra >= 0),  -- sin flete
    flete_asignado    NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (flete_asignado >= 0),
    precio_kg_finca   NUMERIC(14,4) NOT NULL CHECK (precio_kg_finca >= 0),
    valor_total_compra NUMERIC(16,2) NOT NULL CHECK (valor_total_compra >= 0),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    UNIQUE (organizacion_id, id),
    FOREIGN KEY (organizacion_id, compra_lote_id) REFERENCES compras_lote (organizacion_id, id),
    FOREIGN KEY (organizacion_id, categoria) REFERENCES categorias (organizacion_id, codigo)
);

-- El estado (Disponible / Vendido / Muerto...) se deriva: ver v_animales.
CREATE TABLE animales (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    detalle_categoria_id UUID NOT NULL,
    finca_inicial_id UUID NOT NULL,         -- finca donde se le asignó la chapeta
    numero      TEXT NOT NULL,              -- NO es único
    color       TEXT NOT NULL DEFAULT 'Sin especificar',
    categoria   VARCHAR(10) NOT NULL,       -- categoría actual (puede cambiar, p. ej. HL -> VC)
    peso_ingreso NUMERIC(10,2) NOT NULL CHECK (peso_ingreso > 0),
    peso_estimado BOOLEAN NOT NULL DEFAULT false, -- true = promedio del lote, no pesado al entrar
    costo_ingreso NUMERIC(16,2) NOT NULL CHECK (costo_ingreso >= 0),
    senas       TEXT,                       -- marcas, hierro, señas particulares
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    UNIQUE (organizacion_id, id),
    FOREIGN KEY (organizacion_id, detalle_categoria_id) REFERENCES compra_detalle_categoria (organizacion_id, id),
    FOREIGN KEY (organizacion_id, finca_inicial_id) REFERENCES fincas (organizacion_id, id),
    FOREIGN KEY (organizacion_id, categoria) REFERENCES categorias (organizacion_id, codigo)
);

CREATE TABLE pesajes_control (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    animal_id   UUID NOT NULL,
    fecha       DATE NOT NULL,
    peso_kg     NUMERIC(10,2) NOT NULL CHECK (peso_kg > 0),
    nota        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    FOREIGN KEY (organizacion_id, animal_id) REFERENCES animales (organizacion_id, id)
);

-- ---------- Ventas, bajas, traslados, gastos ----------
CREATE TABLE ventas (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    nombre_venta TEXT NOT NULL,
    comprador_destino TEXT,
    fecha_venta DATE NOT NULL,
    documento_transporte TEXT,
    observaciones TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    UNIQUE (organizacion_id, id)
);

CREATE TABLE venta_detalle (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    venta_id    UUID NOT NULL,
    detalle_categoria_id UUID NOT NULL,
    finca_id    UUID NOT NULL,              -- de dónde sale
    animal_id   UUID,                       -- NULL = venta en bloque
    cantidad_cabezas INTEGER NOT NULL DEFAULT 1 CHECK (cantidad_cabezas > 0),
    peso_salida_total NUMERIC(12,2) NOT NULL CHECK (peso_salida_total > 0),
    precio_kg_venta NUMERIC(14,4) NOT NULL CHECK (precio_kg_venta >= 0),
    valor_venta NUMERIC(16,2) NOT NULL CHECK (valor_venta >= 0),
    costo_base_descontado NUMERIC(16,2) NOT NULL CHECK (costo_base_descontado >= 0),
    ganancia    NUMERIC(16,2) GENERATED ALWAYS AS (valor_venta - costo_base_descontado) STORED,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    CHECK (animal_id IS NULL OR cantidad_cabezas = 1),
    FOREIGN KEY (organizacion_id, venta_id) REFERENCES ventas (organizacion_id, id),
    FOREIGN KEY (organizacion_id, detalle_categoria_id) REFERENCES compra_detalle_categoria (organizacion_id, id),
    FOREIGN KEY (organizacion_id, finca_id) REFERENCES fincas (organizacion_id, id),
    FOREIGN KEY (organizacion_id, animal_id) REFERENCES animales (organizacion_id, id)
);

-- Muertes, hurtos, extravíos: descuentan cabezas y costo (pérdida).
CREATE TABLE bajas (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    detalle_categoria_id UUID NOT NULL,
    finca_id    UUID NOT NULL,
    animal_id   UUID,
    fecha       DATE NOT NULL,
    motivo      TEXT NOT NULL CHECK (motivo IN ('Muerte','Hurto','Extravio','Consumo','Otro')),
    cantidad_cabezas INTEGER NOT NULL DEFAULT 1 CHECK (cantidad_cabezas > 0),
    costo_base_descontado NUMERIC(16,2) NOT NULL CHECK (costo_base_descontado >= 0),
    nota        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    CHECK (animal_id IS NULL OR cantidad_cabezas = 1),
    FOREIGN KEY (organizacion_id, detalle_categoria_id) REFERENCES compra_detalle_categoria (organizacion_id, id),
    FOREIGN KEY (organizacion_id, finca_id) REFERENCES fincas (organizacion_id, id),
    FOREIGN KEY (organizacion_id, animal_id) REFERENCES animales (organizacion_id, id)
);

CREATE TABLE traslados (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    detalle_categoria_id UUID NOT NULL,
    animal_id   UUID,
    finca_origen_id  UUID NOT NULL,
    finca_destino_id UUID NOT NULL,
    cantidad_cabezas INTEGER NOT NULL DEFAULT 1 CHECK (cantidad_cabezas > 0),
    fecha_hora  TIMESTAMPTZ NOT NULL,       -- hora del dispositivo
    documento_transporte TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    CHECK (finca_origen_id <> finca_destino_id),
    CHECK (animal_id IS NULL OR cantidad_cabezas = 1),
    FOREIGN KEY (organizacion_id, detalle_categoria_id) REFERENCES compra_detalle_categoria (organizacion_id, id),
    FOREIGN KEY (organizacion_id, animal_id) REFERENCES animales (organizacion_id, id),
    FOREIGN KEY (organizacion_id, finca_origen_id) REFERENCES fincas (organizacion_id, id),
    FOREIGN KEY (organizacion_id, finca_destino_id) REFERENCES fincas (organizacion_id, id)
);

-- Sanidad, sal, pasto, jornales, fletes de venta, comisiones...
CREATE TABLE gastos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    finca_id    UUID,
    compra_lote_id UUID,
    venta_id    UUID,
    fecha       DATE NOT NULL,
    tipo        TEXT NOT NULL,
    valor       NUMERIC(16,2) NOT NULL CHECK (valor >= 0),
    nota        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    FOREIGN KEY (organizacion_id, finca_id) REFERENCES fincas (organizacion_id, id),
    FOREIGN KEY (organizacion_id, compra_lote_id) REFERENCES compras_lote (organizacion_id, id),
    FOREIGN KEY (organizacion_id, venta_id) REFERENCES ventas (organizacion_id, id)
);

-- Apartado de registros simples: sanidad, partos, leche, potreros, notas...
CREATE TABLE registros (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id),
    finca_id    UUID,
    animal_id   UUID,
    fecha       DATE NOT NULL,
    tipo        TEXT NOT NULL CHECK (tipo IN ('Sanidad','Parto','Leche','Potrero','Nota')),
    descripcion TEXT NOT NULL DEFAULT '',
    cantidad    NUMERIC(14,2),              -- opcional: litros, dosis, crías...
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    FOREIGN KEY (organizacion_id, finca_id) REFERENCES fincas (organizacion_id, id),
    FOREIGN KEY (organizacion_id, animal_id) REFERENCES animales (organizacion_id, id)
);

-- Un animal solo puede salir una vez, aunque dos celulares sin señal lo registren.
CREATE UNIQUE INDEX uq_venta_animal ON venta_detalle (animal_id) WHERE animal_id IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX uq_baja_animal  ON bajas (animal_id)         WHERE animal_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX idx_animales_busqueda ON animales (organizacion_id, color, peso_ingreso) WHERE deleted_at IS NULL;
CREATE INDEX idx_animales_numero   ON animales (organizacion_id, numero);
CREATE INDEX idx_animales_detalle  ON animales (detalle_categoria_id);
CREATE INDEX idx_vd_detalle        ON venta_detalle (detalle_categoria_id);
CREATE INDEX idx_vd_venta          ON venta_detalle (venta_id);
CREATE INDEX idx_bajas_detalle     ON bajas (detalle_categoria_id);
CREATE INDEX idx_traslados_detalle ON traslados (detalle_categoria_id);
CREATE INDEX idx_pesajes_animal    ON pesajes_control (animal_id);

-- ---------- Vistas (respetan RLS) ----------
CREATE VIEW v_animales WITH (security_invoker = true) AS
SELECT a.*,
       CASE WHEN v.animal_id IS NOT NULL THEN 'Vendido'
            WHEN b.motivo = 'Muerte' THEN 'Muerto'
            WHEN b.animal_id IS NOT NULL THEN 'Baja'
            ELSE 'Disponible' END AS estado,
       COALESCE(t.finca_destino_id, a.finca_inicial_id) AS finca_actual_id
FROM animales a
LEFT JOIN venta_detalle v ON v.animal_id = a.id AND v.deleted_at IS NULL
LEFT JOIN bajas b ON b.animal_id = a.id AND b.deleted_at IS NULL
LEFT JOIN LATERAL (
    SELECT finca_destino_id FROM traslados t
    WHERE t.animal_id = a.id AND t.deleted_at IS NULL
    ORDER BY fecha_hora DESC, id DESC LIMIT 1) t ON true
WHERE a.deleted_at IS NULL;

CREATE VIEW v_saldo_categoria WITH (security_invoker = true) AS
WITH salidas AS (
    SELECT detalle_categoria_id, cantidad_cabezas, costo_base_descontado FROM venta_detalle WHERE deleted_at IS NULL
    UNION ALL
    SELECT detalle_categoria_id, cantidad_cabezas, costo_base_descontado FROM bajas WHERE deleted_at IS NULL
), s AS (
    SELECT detalle_categoria_id, SUM(cantidad_cabezas) AS cabezas, SUM(costo_base_descontado) AS costo
    FROM salidas GROUP BY 1
), i AS (
    SELECT detalle_categoria_id, COUNT(*) AS cabezas, SUM(costo_ingreso) AS costo
    FROM v_animales WHERE estado = 'Disponible' GROUP BY 1
)
SELECT d.id AS detalle_categoria_id, d.organizacion_id, d.compra_lote_id, d.categoria,
       d.cabezas_compradas - COALESCE(s.cabezas,0)                          AS cabezas_disponibles,
       d.valor_total_compra - COALESCE(s.costo,0)                           AS valor_saldo_disponible,
       d.cabezas_compradas - COALESCE(s.cabezas,0) - COALESCE(i.cabezas,0)  AS cabezas_sin_chapeta,
       d.valor_total_compra - COALESCE(s.costo,0) - COALESCE(i.costo,0)     AS valor_sin_chapeta
FROM compra_detalle_categoria d
LEFT JOIN s ON s.detalle_categoria_id = d.id
LEFT JOIN i ON i.detalle_categoria_id = d.id
WHERE d.deleted_at IS NULL;

-- Cabezas SIN chapeta por finca
CREATE VIEW v_bloque_finca WITH (security_invoker = true) AS
WITH mov AS (
    SELECT d.organizacion_id, d.id AS detalle_categoria_id, c.finca_id, d.cabezas_compradas AS n
      FROM compra_detalle_categoria d JOIN compras_lote c ON c.id = d.compra_lote_id WHERE d.deleted_at IS NULL
    UNION ALL SELECT organizacion_id, detalle_categoria_id, finca_inicial_id, -1 FROM animales WHERE deleted_at IS NULL
    UNION ALL SELECT organizacion_id, detalle_categoria_id, finca_id, -cantidad_cabezas FROM venta_detalle WHERE deleted_at IS NULL AND animal_id IS NULL
    UNION ALL SELECT organizacion_id, detalle_categoria_id, finca_id, -cantidad_cabezas FROM bajas WHERE deleted_at IS NULL AND animal_id IS NULL
    UNION ALL SELECT organizacion_id, detalle_categoria_id, finca_origen_id, -cantidad_cabezas FROM traslados WHERE deleted_at IS NULL AND animal_id IS NULL
    UNION ALL SELECT organizacion_id, detalle_categoria_id, finca_destino_id, cantidad_cabezas FROM traslados WHERE deleted_at IS NULL AND animal_id IS NULL
)
SELECT organizacion_id, detalle_categoria_id, finca_id, SUM(n) AS cabezas_sin_chapeta
FROM mov GROUP BY 1,2,3;

-- Utilidad por venta. Los gastos van en su propio apartado y NO se restan aquí.
CREATE VIEW v_resumen_venta WITH (security_invoker = true) AS
SELECT v.id AS venta_id, v.organizacion_id, v.nombre_venta, v.fecha_venta,
       COALESCE(l.cabezas,0) AS cabezas, COALESCE(l.kg,0) AS kg,
       COALESCE(l.ingreso,0) AS ingreso_bruto, COALESCE(l.costo,0) AS costo_base,
       COALESCE(l.ingreso,0) - COALESCE(l.costo,0) AS utilidad
FROM ventas v
LEFT JOIN (SELECT venta_id, SUM(cantidad_cabezas) cabezas, SUM(peso_salida_total) kg,
                  SUM(valor_venta) ingreso, SUM(costo_base_descontado) costo
           FROM venta_detalle WHERE deleted_at IS NULL GROUP BY 1) l ON l.venta_id = v.id
WHERE v.deleted_at IS NULL;

-- ---------- Integridad (se verifica al confirmar la transacción) ----------
CREATE FUNCTION validar_detalle(p_id UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d compra_detalle_categoria; s RECORD;
BEGIN
    -- el bloqueo serializa dos sincronizaciones sobre el mismo lote
    SELECT * INTO d FROM compra_detalle_categoria WHERE id = p_id FOR UPDATE;

    IF d.deleted_at IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM animales      WHERE detalle_categoria_id = p_id AND deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM venta_detalle WHERE detalle_categoria_id = p_id AND deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM bajas         WHERE detalle_categoria_id = p_id AND deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM traslados     WHERE detalle_categoria_id = p_id AND deleted_at IS NULL) THEN
            RAISE EXCEPTION 'LOTE_CON_MOVIMIENTOS: no se puede anular el detalle %', p_id;
        END IF;
        RETURN;
    END IF;

    IF EXISTS (SELECT 1 FROM compras_lote WHERE id = d.compra_lote_id AND deleted_at IS NOT NULL) THEN
        RAISE EXCEPTION 'COMPRA_ANULADA: el detalle % sigue activo', p_id;
    END IF;

    IF EXISTS (
        SELECT 1 FROM (
            SELECT animal_id, detalle_categoria_id, costo_base_descontado FROM venta_detalle WHERE deleted_at IS NULL
            UNION ALL
            SELECT animal_id, detalle_categoria_id, costo_base_descontado FROM bajas WHERE deleted_at IS NULL
        ) x JOIN animales a ON a.id = x.animal_id
        WHERE (a.detalle_categoria_id = p_id OR x.detalle_categoria_id = p_id)
          AND (a.deleted_at IS NOT NULL
               OR a.detalle_categoria_id <> x.detalle_categoria_id
               OR a.costo_ingreso <> x.costo_base_descontado)
    ) THEN
        RAISE EXCEPTION 'SALIDA_INCONSISTENTE: la salida no coincide con el animal (lote %)', p_id;
    END IF;

    IF EXISTS (SELECT 1 FROM venta_detalle v JOIN bajas b ON b.animal_id = v.animal_id
               WHERE v.detalle_categoria_id = p_id AND v.deleted_at IS NULL AND b.deleted_at IS NULL) THEN
        RAISE EXCEPTION 'ANIMAL_DUPLICADO: vendido y dado de baja a la vez';
    END IF;

    IF EXISTS (SELECT 1 FROM venta_detalle l JOIN ventas v ON v.id = l.venta_id
               WHERE l.detalle_categoria_id = p_id AND l.deleted_at IS NULL AND v.deleted_at IS NOT NULL) THEN
        RAISE EXCEPTION 'VENTA_ANULADA: quedan líneas activas';
    END IF;

    SELECT * INTO s FROM v_saldo_categoria WHERE detalle_categoria_id = p_id;
    IF s.cabezas_disponibles < 0 OR s.cabezas_sin_chapeta < 0 THEN
        RAISE EXCEPTION 'SIN_EXISTENCIAS: el lote % quedaría en negativo', p_id;
    END IF;
    -- tolerancia de 1 unidad monetaria por redondeos entre dispositivos
    IF s.valor_saldo_disponible < -1 OR s.valor_sin_chapeta < -1 THEN
        RAISE EXCEPTION 'SALDO_NEGATIVO: el costo asignado supera el valor del lote %', p_id;
    END IF;
    IF EXISTS (SELECT 1 FROM v_bloque_finca WHERE detalle_categoria_id = p_id AND cabezas_sin_chapeta < 0) THEN
        RAISE EXCEPTION 'SIN_EXISTENCIAS_EN_FINCA: lote %', p_id;
    END IF;
END $$;

CREATE FUNCTION trg_validar() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r RECORD;
BEGIN
    IF TG_TABLE_NAME = 'compra_detalle_categoria' THEN
        PERFORM validar_detalle(NEW.id);
    ELSIF TG_TABLE_NAME = 'compras_lote' THEN
        FOR r IN SELECT id FROM compra_detalle_categoria WHERE compra_lote_id = NEW.id ORDER BY id LOOP
            PERFORM validar_detalle(r.id); END LOOP;
    ELSIF TG_TABLE_NAME = 'ventas' THEN
        FOR r IN SELECT DISTINCT detalle_categoria_id AS id FROM venta_detalle WHERE venta_id = NEW.id ORDER BY 1 LOOP
            PERFORM validar_detalle(r.id); END LOOP;
    ELSE
        PERFORM validar_detalle(NEW.detalle_categoria_id);
        IF TG_OP = 'UPDATE' AND OLD.detalle_categoria_id <> NEW.detalle_categoria_id THEN
            PERFORM validar_detalle(OLD.detalle_categoria_id);
        END IF;
    END IF;
    RETURN NULL;
END $$;

DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['compras_lote','compra_detalle_categoria','animales','ventas','venta_detalle','bajas','traslados'] LOOP
        EXECUTE format('CREATE CONSTRAINT TRIGGER trg_%s_val AFTER INSERT OR UPDATE ON %I
                        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_validar()', t, t);
    END LOOP;
END $$;

-- updated_at lo pone SIEMPRE el servidor (cursor de descarga)
CREATE FUNCTION marcar_actualizacion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

-- ---------- Seguridad (RLS) ----------
CREATE FUNCTION tiene_rol(p_org UUID, p_roles TEXT[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM miembros WHERE organizacion_id = p_org
                   AND user_id = auth.uid() AND activo AND rol = ANY(p_roles));
$$;

ALTER TABLE organizaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE miembros ENABLE ROW LEVEL SECURITY;
CREATE POLICY ver_org ON organizaciones FOR SELECT TO authenticated
    USING (tiene_rol(id, ARRAY['propietario','administrador','operario','consulta']));
CREATE POLICY editar_org ON organizaciones FOR UPDATE TO authenticated
    USING (tiene_rol(id, ARRAY['propietario'])) WITH CHECK (tiene_rol(id, ARRAY['propietario']));
CREATE POLICY ver_miembros ON miembros FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR tiene_rol(organizacion_id, ARRAY['propietario','administrador']));
CREATE POLICY crear_miembros ON miembros FOR INSERT TO authenticated
    WITH CHECK (tiene_rol(organizacion_id, ARRAY['propietario']));
CREATE POLICY editar_miembros ON miembros FOR UPDATE TO authenticated
    USING (tiene_rol(organizacion_id, ARRAY['propietario']))
    WITH CHECK (tiene_rol(organizacion_id, ARRAY['propietario']));
GRANT SELECT, UPDATE ON organizaciones TO authenticated;
GRANT SELECT, INSERT, UPDATE ON miembros TO authenticated;

DO $$
DECLARE t TEXT; escritores TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['categorias','fincas','compras_lote','compra_detalle_categoria','animales',
                             'pesajes_control','ventas','venta_detalle','bajas','traslados','gastos','registros'] LOOP
        escritores := CASE WHEN t IN ('animales','pesajes_control','bajas','traslados','registros')
                           THEN '''propietario'',''administrador'',''operario'''
                           ELSE '''propietario'',''administrador''' END;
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
REVOKE ALL ON organizaciones, miembros FROM anon;
REVOKE ALL ON v_animales, v_saldo_categoria, v_bloque_finca, v_resumen_venta FROM anon;
GRANT SELECT ON v_animales, v_saldo_categoria, v_bloque_finca, v_resumen_venta TO authenticated;
REVOKE EXECUTE ON FUNCTION validar_detalle(UUID) FROM PUBLIC, anon, authenticated;

-- ---------- Alta de una ganadería ----------
CREATE FUNCTION crear_organizacion(p_nombre TEXT, p_finca TEXT) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o UUID;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Se requiere iniciar sesión'; END IF;
    INSERT INTO organizaciones (nombre) VALUES (p_nombre) RETURNING id INTO o;
    INSERT INTO miembros VALUES (o, auth.uid(), 'propietario', true);
    INSERT INTO fincas (organizacion_id, nombre) VALUES (o, p_finca);
    INSERT INTO categorias (organizacion_id, codigo, nombre) VALUES
        (o,'ML','Macho de levante / ceba'), (o,'HL','Hembra de levante'), (o,'VC','Vaca'), (o,'TO','Toro');
    RETURN o;
END $$;
REVOKE EXECUTE ON FUNCTION crear_organizacion(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION crear_organizacion(TEXT, TEXT) TO authenticated;

-- ---------- Sincronización: una operación completa = una transacción ----------
-- p_cambios: [{"tabla":"ventas","fila":{...}}, {"tabla":"venta_detalle","fila":{...}}]
-- Reintentar es seguro (upsert por id). Corre con los permisos del usuario (RLS).
CREATE FUNCTION sincronizar(p_cambios JSONB) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE c JSONB; t TEXT; cols TEXT; sets TEXT; n BIGINT;
BEGIN
    FOR c IN SELECT value FROM jsonb_array_elements(p_cambios) WITH ORDINALITY ORDER BY ordinality LOOP
        t := c->>'tabla';
        IF t IS NULL OR t <> ALL (ARRAY['categorias','fincas','compras_lote','compra_detalle_categoria','animales',
                 'pesajes_control','ventas','venta_detalle','bajas','traslados','gastos','registros']) THEN
            RAISE EXCEPTION 'TABLA_NO_PERMITIDA: %', t;
        END IF;
        SELECT string_agg(quote_ident(column_name), ','),
               string_agg(format('%1$I = EXCLUDED.%1$I', column_name), ',')
                   FILTER (WHERE column_name NOT IN ('id','organizacion_id','created_at'))
          INTO cols, sets
          FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = t AND is_generated = 'NEVER'
           AND (c->'fila') ? column_name::text;
        -- UPDATE primero: así una anulación parcial {id, deleted_at} también funciona
        EXECUTE format('UPDATE %1$I SET (%2$s) = (SELECT %2$s FROM jsonb_populate_record(%1$I.*, $1)) WHERE id = ($1->>''id'')::uuid',
                       t, cols) USING c->'fila';
        GET DIAGNOSTICS n = ROW_COUNT;      -- EXECUTE no actualiza FOUND
        IF n = 0 THEN
            EXECUTE format('INSERT INTO %1$I (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::%1$I, $1) ON CONFLICT (id) DO UPDATE SET %3$s',
                           t, cols, sets) USING c->'fila';
        END IF;
    END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION sincronizar(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sincronizar(JSONB) TO authenticated;
