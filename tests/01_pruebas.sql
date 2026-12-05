\set ON_ERROR_STOP on
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-00000000000c');
CREATE TABLE public.ids (k text PRIMARY KEY, v uuid); GRANT ALL ON public.ids TO authenticated;
CREATE FUNCTION public.i(text) RETURNS uuid LANGUAGE sql AS 'select v from public.ids where k=$1';
CREATE FUNCTION public.debe_fallar(sql text, patron text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE sql; SET CONSTRAINTS ALL IMMEDIATE;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM ~ patron THEN RETURN 'OK rechazado: '||patron; END IF;
    RAISE EXCEPTION 'error inesperado (%): %', patron, SQLERRM;
  END;
  RAISE EXCEPTION 'NO FALLÓ, esperaba %', patron;
END $$;
CREATE FUNCTION public.igual(a anyelement, b anyelement, m text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN IF a IS DISTINCT FROM b THEN RAISE EXCEPTION '%: % <> %', m, a, b; END IF; RETURN 'OK '||m; END $$;

SET ROLE authenticated;
SET test.uid = '00000000-0000-0000-0000-00000000000a';
INSERT INTO ids SELECT 'org', crear_organizacion('Ganadería A','Finca 1');
INSERT INTO ids SELECT 'f1', id FROM fincas;
INSERT INTO ids SELECT k, gen_random_uuid() FROM unnest(ARRAY['f2','lote','det','an','venta','l1','l2','tr']) k;

-- compra: 10 cabezas, 3000 kg, 24.000.000, en una sola operación
SELECT sincronizar(jsonb_build_array(
 jsonb_build_object('tabla','fincas','fila',jsonb_build_object('id',i('f2'),'organizacion_id',i('org'),'nombre','Finca 2')),
 jsonb_build_object('tabla','compras_lote','fila',jsonb_build_object('id',i('lote'),'organizacion_id',i('org'),'finca_id',i('f1'),'nombre_lote','L1','fecha_compra','2026-11-01')),
 jsonb_build_object('tabla','compra_detalle_categoria','fila',jsonb_build_object('id',i('det'),'organizacion_id',i('org'),'compra_lote_id',i('lote'),'categoria','ML','cabezas_compradas',10,'kg_totales_compra',3000,'precio_kg_compra',8000,'precio_kg_finca',8000,'valor_total_compra',24000000))));
SELECT sincronizar(jsonb_build_array(jsonb_build_object('tabla','animales','fila',jsonb_build_object('id',i('an'),'organizacion_id',i('org'),'detalle_categoria_id',i('det'),'finca_inicial_id',i('f1'),'numero','04','categoria','ML','peso_ingreso',350,'costo_ingreso',2800000))));
SELECT igual(cabezas_sin_chapeta::int, 9, 'sin chapeta') , igual(valor_sin_chapeta, 21200000.00, 'valor bloque') FROM v_saldo_categoria;

-- traslado de 4 cabezas en bloque
SELECT sincronizar(jsonb_build_array(jsonb_build_object('tabla','traslados','fila',jsonb_build_object('id',i('tr'),'organizacion_id',i('org'),'detalle_categoria_id',i('det'),'finca_origen_id',i('f1'),'finca_destino_id',i('f2'),'cantidad_cabezas',4,'fecha_hora',now()))));
SELECT igual((SELECT cabezas_sin_chapeta::int FROM v_bloque_finca WHERE finca_id=i('f2')), 4, 'bloque finca 2');

-- venta: chapeta + bloque; reintento idempotente
CREATE TEMP TABLE op AS SELECT jsonb_build_array(
 jsonb_build_object('tabla','ventas','fila',jsonb_build_object('id',i('venta'),'organizacion_id',i('org'),'nombre_venta','V1','fecha_venta','2026-11-20')),
 jsonb_build_object('tabla','venta_detalle','fila',jsonb_build_object('id',i('l1'),'organizacion_id',i('org'),'venta_id',i('venta'),'detalle_categoria_id',i('det'),'finca_id',i('f1'),'animal_id',i('an'),'cantidad_cabezas',1,'peso_salida_total',420,'precio_kg_venta',9000,'valor_venta',3780000,'costo_base_descontado',2800000)),
 jsonb_build_object('tabla','venta_detalle','fila',jsonb_build_object('id',i('l2'),'organizacion_id',i('org'),'venta_id',i('venta'),'detalle_categoria_id',i('det'),'finca_id',i('f2'),'cantidad_cabezas',3,'peso_salida_total',1100,'precio_kg_venta',9000,'valor_venta',9900000,'costo_base_descontado',7066666.67))) AS j;
SELECT sincronizar(j) FROM op;
SELECT sincronizar(j) FROM op;
SELECT igual(cabezas_disponibles::int, 6, 'disponibles tras reintento'), igual(valor_saldo_disponible, 14133333.33, 'saldo') FROM v_saldo_categoria;
SELECT sincronizar(jsonb_build_array(jsonb_build_object('tabla','gastos','fila',jsonb_build_object('id',gen_random_uuid(),'organizacion_id',i('org'),'venta_id',i('venta'),'fecha','2026-11-20','tipo','Flete','valor',500000))));
SELECT igual(utilidad, 3813333.33, 'utilidad sin restar gastos') FROM v_resumen_venta;
SELECT igual(estado, 'Vendido', 'estado derivado') FROM v_animales;

-- rechazos
SELECT debe_fallar($q$INSERT INTO venta_detalle (organizacion_id,venta_id,detalle_categoria_id,finca_id,animal_id,peso_salida_total,precio_kg_venta,valor_venta,costo_base_descontado)
 VALUES (i('org'),i('venta'),i('det'),i('f1'),i('an'),420,9000,1,2800000)$q$, 'uq_venta_animal');
SELECT debe_fallar($q$INSERT INTO venta_detalle (organizacion_id,venta_id,detalle_categoria_id,finca_id,cantidad_cabezas,peso_salida_total,precio_kg_venta,valor_venta,costo_base_descontado)
 VALUES (i('org'),i('venta'),i('det'),i('f2'),2,700,9000,1,100)$q$, 'SIN_EXISTENCIAS_EN_FINCA');
SELECT debe_fallar($q$INSERT INTO bajas (organizacion_id,detalle_categoria_id,finca_id,fecha,motivo,cantidad_cabezas,costo_base_descontado)
 VALUES (i('org'),i('det'),i('f1'),'2026-11-21','Muerte',7,100)$q$, 'SIN_EXISTENCIAS');
SELECT debe_fallar($q$UPDATE compra_detalle_categoria SET deleted_at=now()$q$, 'LOTE_CON_MOVIMIENTOS');
SELECT debe_fallar($q$UPDATE ventas SET deleted_at=now()$q$, 'VENTA_ANULADA');
SELECT debe_fallar($q$UPDATE animales SET costo_ingreso=1$q$, 'SALIDA_INCONSISTENTE');
SELECT debe_fallar($q$DELETE FROM ventas$q$, 'permission denied');
SELECT debe_fallar($q$SELECT sincronizar('[{"tabla":"miembros","fila":{}}]')$q$, 'TABLA_NO_PERMITIDA');

-- anular la venta completa (parches parciales) devuelve el inventario
SELECT sincronizar(jsonb_build_array(
 jsonb_build_object('tabla','ventas','fila',jsonb_build_object('id',i('venta'),'deleted_at',now())),
 jsonb_build_object('tabla','venta_detalle','fila',jsonb_build_object('id',i('l1'),'deleted_at',now())),
 jsonb_build_object('tabla','venta_detalle','fila',jsonb_build_object('id',i('l2'),'deleted_at',now()))));
SELECT igual(cabezas_disponibles::int, 10, 'anulación restituye') FROM v_saldo_categoria;

-- aislamiento entre ganaderías
SET test.uid = '00000000-0000-0000-0000-00000000000b';
SELECT crear_organizacion('Ganadería B','Otra') IS NOT NULL;
SELECT igual((SELECT count(*)::int FROM animales), 0, 'B no ve animales de A');
SELECT igual((SELECT count(*)::int FROM v_saldo_categoria), 0, 'B no ve saldos de A');
SELECT debe_fallar($q$INSERT INTO fincas (organizacion_id,nombre) VALUES (i('org'),'intrusa')$q$, 'row-level security');
SELECT debe_fallar($q$SELECT sincronizar(jsonb_build_array(jsonb_build_object('tabla','animales','fila',jsonb_build_object('id',i('an'),'numero','HACK'))))$q$, 'violates|row-level');

-- operario: registra pesajes, no ventas
SET test.uid = '00000000-0000-0000-0000-00000000000a';
INSERT INTO miembros VALUES (i('org'),'00000000-0000-0000-0000-00000000000c','operario',true);
SET test.uid = '00000000-0000-0000-0000-00000000000c';
SELECT sincronizar(jsonb_build_array(jsonb_build_object('tabla','pesajes_control','fila',jsonb_build_object('id',gen_random_uuid(),'organizacion_id',i('org'),'animal_id',i('an'),'fecha','2026-11-22','peso_kg',390))));
SELECT igual((SELECT count(*)::int FROM pesajes_control), 1, 'operario pesa');
SELECT sincronizar(jsonb_build_array(jsonb_build_object('tabla','registros','fila',jsonb_build_object('id',gen_random_uuid(),'organizacion_id',i('org'),'animal_id',i('an'),'fecha','2026-11-22','tipo','Sanidad','descripcion','Vacuna'))));
SELECT igual((SELECT count(*)::int FROM registros), 1, 'operario registra sanidad');
SELECT debe_fallar($q$INSERT INTO ventas (organizacion_id,nombre_venta,fecha_venta) VALUES (i('org'),'x','2026-11-22')$q$, 'row-level security');
SET ROLE anon;
SELECT public.debe_fallar($q$SELECT * FROM public.animales$q$, 'permission denied');
