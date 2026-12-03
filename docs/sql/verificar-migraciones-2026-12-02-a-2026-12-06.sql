-- Verificación SOLO LECTURA (únicamente SELECT: no crea, no modifica ni borra nada) de los cambios de BD
-- de los últimos commits a main:
--   69b1e7f  2026-12-02-saas-restablecer-contrasena.sql
--   d5334f3  2026-12-02-solicitud-desbloqueo.sql
--   c17f12d  2026-12-02-reservas-en-linea.sql
--   78372d7  2026-12-04-legal-casos-primeros-pasos.sql y 2026-12-05-honorarios-y-actividades-iva.sql
--   6bea698  2026-12-06-citas-domicilio-detalles-origen.sql
-- Ejecutar conectado a la BD de la aplicación (USE <bd>). Son dos consultas:
--   1) ESTRUCTURA: solo lee information_schema; nunca falla aunque falte una tabla.
--   2) DATOS INICIALES: cuenta filas de catálogos. Si una tabla no existe, esta consulta da error
--      "Table doesn't exist"; en ese caso basta con la consulta 1, que ya la marca como FALTA.

-- ---------------------------------------------------------------------------------------------------
-- 1) ESTRUCTURA (tablas, columnas, índices, llave foránea)
-- ---------------------------------------------------------------------------------------------------
SELECT migracion, comprobacion, IF(ok, 'OK', 'FALTA') AS estado FROM (
  SELECT 1 AS n, '2026-12-02 restablecer contraseña' AS migracion, 'tabla bitacora_saas' AS comprobacion,
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bitacora_saas') AS ok
  UNION ALL SELECT 2, '2026-12-02 restablecer contraseña', 'índice bitacora_saas.idx_bitacora_saas_compania',
         EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bitacora_saas' AND INDEX_NAME = 'idx_bitacora_saas_compania')
  UNION ALL SELECT 3, '2026-12-02 restablecer contraseña', 'columna usuarios.debeCambiarContrasena',
         EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'debeCambiarContrasena')
  UNION ALL SELECT 4, '2026-12-02 reservas en línea', 'columna companias.reservasEnLinea (ENUM TODAS/SOLO_CONSULTORIO/SOLO_DOMICILIO/NINGUNA)',
         EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservasEnLinea'
                   AND COLUMN_TYPE = 'enum(''TODAS'',''SOLO_CONSULTORIO'',''SOLO_DOMICILIO'',''NINGUNA'')')
  UNION ALL SELECT 5, '2026-12-04 legal / primeros pasos', 'tabla perfiles_compania',
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_compania')
  UNION ALL SELECT 6, '2026-12-04 legal / primeros pasos', 'columnas perfiles_compania.terminoEmpresa / terminoPersona / terminoPersonas',
         (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_compania'
            AND COLUMN_NAME IN ('terminoEmpresa', 'terminoPersona', 'terminoPersonas')) = 3
  UNION ALL SELECT 7, '2026-12-04 legal / primeros pasos', 'tabla servicios_defecto_perfil',
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'servicios_defecto_perfil')
  UNION ALL SELECT 8, '2026-12-04 legal / primeros pasos', 'columnas casos_legales.juzgado / contraparte / honorariosPactados',
         (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'casos_legales'
            AND COLUMN_NAME IN ('juzgado', 'contraparte', 'honorariosPactados')) = 3
  UNION ALL SELECT 9, '2026-12-04 legal / primeros pasos', 'tabla actuaciones_caso',
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'actuaciones_caso')
  UNION ALL SELECT 10, '2026-12-04 legal / primeros pasos', 'llave foránea fk_actuaciones_caso_caso',
         EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'actuaciones_caso'
                   AND CONSTRAINT_NAME = 'fk_actuaciones_caso_caso' AND CONSTRAINT_TYPE = 'FOREIGN KEY')
  UNION ALL SELECT 11, '2026-12-04 legal / primeros pasos', 'columna facturas.idCaso',
         EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'facturas' AND COLUMN_NAME = 'idCaso')
  UNION ALL SELECT 12, '2026-12-04 legal / primeros pasos', 'índice facturas.idx_facturas_caso',
         EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'facturas' AND INDEX_NAME = 'idx_facturas_caso')
  UNION ALL SELECT 13, '2026-12-04 legal / primeros pasos', 'columna citas.idCaso',
         EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'idCaso')
  UNION ALL SELECT 14, '2026-12-05 honorarios / IVA', 'tabla modalidades_honorarios',
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'modalidades_honorarios')
  UNION ALL SELECT 15, '2026-12-05 honorarios / IVA', 'columnas casos_legales.modalidadHonorarios / honorariosIncluyenIva',
         (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'casos_legales'
            AND COLUMN_NAME IN ('modalidadHonorarios', 'honorariosIncluyenIva')) = 2
  UNION ALL SELECT 16, '2026-12-05 honorarios / IVA', 'tabla actividades_iva',
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'actividades_iva')
  UNION ALL SELECT 17, '2026-12-06 citas domicilio / origen', 'columna citas.domicilioDetalles VARCHAR(500) NULL',
         EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'domicilioDetalles'
                   AND COLUMN_TYPE = 'varchar(500)' AND IS_NULLABLE = 'YES')
  UNION ALL SELECT 18, '2026-12-06 citas domicilio / origen', 'columna citas.origen VARCHAR(20) NOT NULL DEFAULT PERSONAL',
         EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'origen'
                   AND COLUMN_TYPE = 'varchar(20)' AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT = 'PERSONAL')
) AS v ORDER BY n;

-- ---------------------------------------------------------------------------------------------------
-- 2) DATOS INICIALES (catálogos). Las cantidades son mínimas: si ya había más filas propias, sigue siendo OK.
-- ---------------------------------------------------------------------------------------------------
SELECT migracion, comprobacion, encontrado, IF(ok, 'OK', 'FALTA') AS estado FROM (
  SELECT 1 AS n, '2026-12-02 restablecer contraseña' AS migracion, 'parametros_sistema.password_temporal_longitud' AS comprobacion,
         (SELECT COUNT(*) FROM parametros_sistema WHERE clave = 'password_temporal_longitud') AS encontrado,
         EXISTS (SELECT 1 FROM parametros_sistema WHERE clave = 'password_temporal_longitud') AS ok
  UNION ALL SELECT 2, '2026-12-02 solicitud desbloqueo', 'parametros_sistema.desbloqueo_solicitud_espera_min',
         (SELECT COUNT(*) FROM parametros_sistema WHERE clave = 'desbloqueo_solicitud_espera_min'),
         EXISTS (SELECT 1 FROM parametros_sistema WHERE clave = 'desbloqueo_solicitud_espera_min')
  UNION ALL SELECT 3, '2026-12-04 legal / primeros pasos', 'perfiles_compania: Fisioterapia, Nutrición, Ambas, Spa, Legal (5)',
         (SELECT COUNT(*) FROM perfiles_compania WHERE perfil IN ('Fisioterapia', 'Nutrición', 'Ambas', 'Spa', 'Legal')),
         (SELECT COUNT(*) FROM perfiles_compania WHERE perfil IN ('Fisioterapia', 'Nutrición', 'Ambas', 'Spa', 'Legal')) = 5
  UNION ALL SELECT 4, '2026-12-04 legal / primeros pasos', 'perfiles_compania Legal: términos despacho/cliente/clientes',
         (SELECT COUNT(*) FROM perfiles_compania WHERE perfil = 'Legal' AND terminoEmpresa = 'despacho' AND terminoPersona = 'cliente' AND terminoPersonas = 'clientes'),
         EXISTS (SELECT 1 FROM perfiles_compania WHERE perfil = 'Legal' AND terminoEmpresa = 'despacho' AND terminoPersona = 'cliente' AND terminoPersonas = 'clientes')
  UNION ALL SELECT 5, '2026-12-04 legal / primeros pasos', 'servicios_defecto_perfil Fisioterapia (mín. 4)',
         (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Fisioterapia'),
         (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Fisioterapia') >= 4
  UNION ALL SELECT 6, '2026-12-04 legal / primeros pasos', 'servicios_defecto_perfil Nutrición (mín. 3)',
         (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Nutrición'),
         (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Nutrición') >= 3
  UNION ALL SELECT 7, '2026-12-04 legal / primeros pasos', 'servicios_defecto_perfil Ambas (mín. 7)',
         (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Ambas'),
         (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Ambas') >= 7
  UNION ALL SELECT 8, '2026-12-04 legal / primeros pasos', 'servicios_defecto_perfil Legal (mín. 7)',
         (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Legal'),
         (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Legal') >= 7
  UNION ALL SELECT 9, '2026-12-04 legal / primeros pasos', 'cabys_sugeridos Legal: 7 códigos',
         (SELECT COUNT(*) FROM cabys_sugeridos WHERE perfil = 'Legal' AND codigo IN
            ('8219900000000', '8212000009900', '8212000000200', '8212000000400', '8211000000000', '8212000000100', '8213000000000')),
         (SELECT COUNT(*) FROM cabys_sugeridos WHERE perfil = 'Legal' AND codigo IN
            ('8219900000000', '8212000009900', '8212000000200', '8212000000400', '8211000000000', '8212000000100', '8213000000000')) = 7
  UNION ALL SELECT 10, '2026-12-05 honorarios / IVA', 'modalidades_honorarios: MONTO_FIJO, CONSULTORIA, AD_HONOREM (3)',
         (SELECT COUNT(*) FROM modalidades_honorarios WHERE codigo IN ('MONTO_FIJO', 'CONSULTORIA', 'AD_HONOREM')),
         (SELECT COUNT(*) FROM modalidades_honorarios WHERE codigo IN ('MONTO_FIJO', 'CONSULTORIA', 'AD_HONOREM')) = 3
  UNION ALL SELECT 11, '2026-12-05 honorarios / IVA', 'actividades_iva: prefijos 86 y 6910 (2)',
         (SELECT COUNT(*) FROM actividades_iva WHERE prefijo IN ('86', '6910')),
         (SELECT COUNT(*) FROM actividades_iva WHERE prefijo IN ('86', '6910')) = 2
) AS d ORDER BY n;
