\set ON_ERROR_STOP on
-- Pruebas de v3_fotos.sql. Continúan sobre los datos de 01_pruebas.sql (ganadería A con el animal 'an').
RESET ROLE;
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-00000000000d');
INSERT INTO ids SELECT k, gen_random_uuid() FROM unnest(ARRAY['f_dueno','f_oper','f_sin','f_grande','f_ajena','f_ruta']) k;
INSERT INTO miembros VALUES (i('org'),'00000000-0000-0000-0000-00000000000d','consulta',true);

CREATE FUNCTION public.foto(p_id text, p_org text DEFAULT 'org', p_ext text DEFAULT 'webp', p_bytes int DEFAULT 180000, p_animal boolean DEFAULT true) RETURNS jsonb
LANGUAGE sql AS $$
 SELECT jsonb_build_array(jsonb_build_object('tabla','fotos','fila', jsonb_strip_nulls(jsonb_build_object(
   'id', i(p_id), 'organizacion_id', i(p_org), 'animal_id', CASE WHEN p_animal THEN i('an') END,
   'tomada_en', now(), 'ruta', i(p_org)::text||'/'||i(p_id)::text||'.'||p_ext, 'bytes', p_bytes, 'ancho', 1280, 'alto', 960))))
$$;

-- propietario: sube el archivo y registra la foto
SET ROLE authenticated; SET test.uid = '00000000-0000-0000-0000-00000000000a';
INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos', i('org')::text||'/'||i('f_dueno')::text||'.webp');
SELECT sincronizar(foto('f_dueno'));
SELECT igual((SELECT count(*)::int FROM fotos), 1, 'propietario registra foto');

-- operario también
SET test.uid = '00000000-0000-0000-0000-00000000000c';
INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos', i('org')::text||'/'||i('f_oper')::text||'.webp');
SELECT sincronizar(foto('f_oper'));
SELECT igual((SELECT count(*)::int FROM fotos), 2, 'operario registra foto');

-- consulta: ve fotos y archivos, no escribe
SET test.uid = '00000000-0000-0000-0000-00000000000d';
SELECT igual((SELECT count(*)::int FROM fotos), 2, 'consulta ve las fotos');
SELECT igual((SELECT count(*)::int FROM storage.objects WHERE bucket_id='fotos'), 2, 'consulta ve los archivos');
SELECT igual((SELECT count(*)::int FROM v_saldo_categoria), 1, 'consulta ve inventario');
SELECT debe_fallar($q$INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos', i('org')::text||'/'||i('f_sin')::text||'.webp')$q$, 'row-level security');
SELECT debe_fallar($q$SELECT sincronizar(foto('f_sin'))$q$, 'row-level security');

-- otra ganadería: no ve ni sube a la carpeta ajena
SET test.uid = '00000000-0000-0000-0000-00000000000b';
SELECT igual((SELECT count(*)::int FROM fotos), 0, 'B no ve fotos de A');
SELECT igual((SELECT count(*)::int FROM storage.objects WHERE bucket_id='fotos'), 0, 'B no ve archivos de A');
SELECT debe_fallar($q$INSERT INTO storage.objects (bucket_id, name) VALUES ('fotos', i('org')::text||'/'||i('f_ajena')::text||'.webp')$q$, 'row-level security');
SELECT debe_fallar($q$SELECT sincronizar(foto('f_ajena'))$q$, 'violates|row-level');

-- validaciones de la fila (propietario)
SET test.uid = '00000000-0000-0000-0000-00000000000a';
SELECT debe_fallar($q$SELECT sincronizar(foto('f_grande', p_bytes => 2000000))$q$, 'violates check');
SELECT debe_fallar($q$SELECT sincronizar(foto('f_sin', p_animal => false))$q$, 'violates check');          -- sin animal, lote ni venta
SELECT debe_fallar($q$SELECT sincronizar(foto('f_ruta', p_ext => 'png'))$q$, 'violates check');             -- extensión no permitida
SELECT debe_fallar($q$SELECT sincronizar(jsonb_set(foto('f_ruta'), '{0,fila,ruta}', to_jsonb('otra/ruta.webp'::text)))$q$, 'violates check');
SELECT debe_fallar($q$SELECT sincronizar(jsonb_build_array(jsonb_build_object('tabla','fotos','fila',jsonb_build_object('id',i('f_dueno'),'ruta',i('org')::text||'/'||i('f_oper')::text||'.webp'))))$q$, 'FOTO_INMUTABLE|violates check');

-- sin retención: nada se borra ni se reemplaza
SELECT debe_fallar($q$DELETE FROM fotos$q$, 'permission denied');
DELETE FROM storage.objects WHERE bucket_id = 'fotos';
UPDATE storage.objects SET name = name || 'x' WHERE bucket_id = 'fotos';
RESET ROLE;
SELECT igual((SELECT count(*)::int FROM storage.objects WHERE bucket_id='fotos' AND name NOT LIKE '%x'), 2, 'los archivos siguen intactos');
SET ROLE authenticated; SET test.uid = '00000000-0000-0000-0000-00000000000a';

-- anular la fila conserva el archivo
SELECT sincronizar(jsonb_build_array(jsonb_build_object('tabla','fotos','fila',jsonb_build_object('id',i('f_oper'),'deleted_at',now()))));
RESET ROLE;
SELECT igual((SELECT count(*)::int FROM storage.objects WHERE bucket_id='fotos'), 2, 'anular no borra el archivo');
SELECT igual((SELECT public FROM storage.buckets WHERE id='fotos'), false, 'bucket privado');
SELECT igual((SELECT file_size_limit FROM storage.buckets WHERE id='fotos'), 1048576::bigint, 'límite 1 MB');

-- ping público, datos no
SET ROLE anon;
SELECT igual(ping() IS NOT NULL, true, 'ping responde a anon');
SELECT public.debe_fallar($q$SELECT * FROM public.fotos$q$, 'permission denied');
