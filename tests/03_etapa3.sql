\set ON_ERROR_STOP on
SET ROLE authenticated;
SET test.uid = '00000000-0000-0000-0000-00000000000a';

-- Nacimiento en valor $0 (con chapeta) + registro de parto
INSERT INTO ids SELECT k, gen_random_uuid() FROM unnest(ARRAY['nac_lote','nac_det','nac_an','nac_reg','baja_ch','baja_bl','cat_mc','gasto1']) k;
SELECT sincronizar(jsonb_build_array(
  jsonb_build_object('tabla','compras_lote','fila',jsonb_build_object('id',i('nac_lote'),'organizacion_id',i('org'),'finca_id',i('f1'),'nombre_lote','Nacimientos 2026','fecha_compra','2026-12-01','flete_total',0)),
  jsonb_build_object('tabla','compra_detalle_categoria','fila',jsonb_build_object('id',i('nac_det'),'organizacion_id',i('org'),'compra_lote_id',i('nac_lote'),'categoria','HL','cabezas_compradas',1,'kg_totales_compra',38,'precio_kg_compra',0,'flete_asignado',0,'precio_kg_finca',0,'valor_total_compra',0)),
  jsonb_build_object('tabla','animales','fila',jsonb_build_object('id',i('nac_an'),'organizacion_id',i('org'),'detalle_categoria_id',i('nac_det'),'finca_inicial_id',i('f1'),'numero','CRIA-1','color','Blanco','categoria','HL','peso_ingreso',38,'peso_estimado',false,'costo_ingreso',0)),
  jsonb_build_object('tabla','registros','fila',jsonb_build_object('id',i('nac_reg'),'organizacion_id',i('org'),'finca_id',i('f1'),'animal_id',i('nac_an'),'fecha','2026-12-01','tipo','Parto','descripcion','Cría HL 38 kg','cantidad',1))
));
SELECT igual((SELECT valor_saldo_disponible FROM v_saldo_categoria WHERE detalle_categoria_id=i('nac_det')), 0.00, 'nacimiento valor 0');

-- Bajas: por chapeta (sobre la cría, costo 0) y en bloque (1 cabeza sin chapeta de det en f1)
SELECT sincronizar(jsonb_build_array(
  jsonb_build_object('tabla','bajas','fila',jsonb_build_object('id',i('baja_ch'),'organizacion_id',i('org'),'detalle_categoria_id',i('nac_det'),'finca_id',i('f1'),'animal_id',i('nac_an'),'fecha','2026-12-02','motivo','Muerte','cantidad_cabezas',1,'costo_base_descontado',0)),
  jsonb_build_object('tabla','bajas','fila',jsonb_build_object('id',i('baja_bl'),'organizacion_id',i('org'),'detalle_categoria_id',i('det'),'finca_id',i('f1'),'fecha','2026-12-02','motivo','Extravio','cantidad_cabezas',1,'costo_base_descontado',2400000))
));
SELECT igual((SELECT estado FROM v_animales WHERE id=i('nac_an')), 'Muerto', 'baja chapeta estado Muerto');
SELECT debe_fallar($q$INSERT INTO bajas (organizacion_id,detalle_categoria_id,finca_id,animal_id,fecha,motivo,cantidad_cabezas,costo_base_descontado)
 VALUES (i('org'),i('nac_det'),i('f1'),i('nac_an'),'2026-12-03','Hurto',1,0)$q$, 'uq_baja_animal');

-- Anular baja devuelve el animal a Disponible
SELECT sincronizar(jsonb_build_array(
  jsonb_build_object('tabla','bajas','fila',jsonb_build_object('id',i('baja_ch'),'deleted_at',now()))
));
SELECT igual((SELECT estado FROM v_animales WHERE id=i('nac_an')), 'Disponible', 'anular baja restituye animal');

-- Categoría nueva, anulación y reactivación con el mismo código
SELECT sincronizar(jsonb_build_array(
  jsonb_build_object('tabla','categorias','fila',jsonb_build_object('id',i('cat_mc'),'organizacion_id',i('org'),'codigo','MC','nombre','Macho ceba'))
));
SELECT sincronizar(jsonb_build_array(
  jsonb_build_object('tabla','categorias','fila',jsonb_build_object('id',i('cat_mc'),'deleted_at',now()))
));
SELECT sincronizar(jsonb_build_array(
  jsonb_build_object('tabla','categorias','fila',jsonb_build_object('id',i('cat_mc'),'nombre','Macho de ceba','deleted_at',null))
));
SELECT igual((SELECT nombre FROM categorias WHERE id=i('cat_mc')), 'Macho de ceba', 'reactivación de categoría');

-- Operario puede registrar bajas, traslados, registros y nacimientos ($0), pero no gastos ni fincas
SET test.uid = '00000000-0000-0000-0000-00000000000c';
SELECT sincronizar(jsonb_build_array(
  jsonb_build_object('tabla','registros','fila',jsonb_build_object('id',gen_random_uuid(),'organizacion_id',i('org'),'finca_id',i('f1'),'fecha','2026-12-03','tipo','Leche','descripcion','Ordeño mañana','cantidad',45))
));
INSERT INTO ids SELECT k, gen_random_uuid() FROM unnest(ARRAY['op_nl','op_nd']) k;
SELECT sincronizar(jsonb_build_array(
  jsonb_build_object('tabla','compras_lote','fila',jsonb_build_object('id',i('op_nl'),'organizacion_id',i('org'),'finca_id',i('f1'),'nombre_lote','Nacimientos 2026','fecha_compra','2026-12-04','flete_total',0)),
  jsonb_build_object('tabla','compra_detalle_categoria','fila',jsonb_build_object('id',i('op_nd'),'organizacion_id',i('org'),'compra_lote_id',i('op_nl'),'categoria','ML','cabezas_compradas',1,'kg_totales_compra',0,'precio_kg_compra',0,'flete_asignado',0,'precio_kg_finca',0,'valor_total_compra',0))
));
SELECT debe_fallar($q$INSERT INTO gastos (organizacion_id,fecha,tipo,valor) VALUES (i('org'),'2026-12-03','Sal',50000)$q$, 'row-level security');
SELECT debe_fallar($q$INSERT INTO fincas (organizacion_id,nombre) VALUES (i('org'),'Finca Operario')$q$, 'row-level security');
