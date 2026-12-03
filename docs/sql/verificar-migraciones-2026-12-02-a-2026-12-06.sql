-- Verificación (SOLO LECTURA) de los cambios de BD de los últimos commits a main:
--   69b1e7f  2026-12-02-saas-restablecer-contrasena.sql
--   d5334f3  2026-12-02-solicitud-desbloqueo.sql
--   c17f12d  2026-12-02-reservas-en-linea.sql
--   78372d7  2026-12-04-legal-casos-primeros-pasos.sql y 2026-12-05-honorarios-y-actividades-iva.sql
--   (nuevo)  2026-12-06-citas-domicilio-detalles-origen.sql
-- No modifica nada. Se puede pegar en la consola `mysql` (no usa DELIMITER) conectado a la BD de la aplicación.
-- Resultado: una fila por comprobación con estado OK o FALTA; al final, un resumen.

SET NAMES utf8mb4;

DROP TEMPORARY TABLE IF EXISTS cc_verificacion;
CREATE TEMPORARY TABLE cc_verificacion (
  n INT AUTO_INCREMENT PRIMARY KEY,
  migracion VARCHAR(60) NOT NULL,
  comprobacion VARCHAR(160) NOT NULL,
  ok TINYINT(1) NOT NULL
);

-- ---------------------------------------------------------------------------------------------------
-- 2026-12-02-saas-restablecer-contrasena
-- ---------------------------------------------------------------------------------------------------
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-02 restablecer contraseña', 'parametros_sistema.password_temporal_longitud',
       EXISTS (SELECT 1 FROM parametros_sistema WHERE clave = 'password_temporal_longitud');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-02 restablecer contraseña', 'tabla bitacora_saas',
       EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bitacora_saas');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-02 restablecer contraseña', 'índice bitacora_saas.idx_bitacora_saas_compania',
       EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bitacora_saas' AND INDEX_NAME = 'idx_bitacora_saas_compania');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-02 restablecer contraseña', 'columna usuarios.debeCambiarContrasena',
       EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'debeCambiarContrasena');

-- ---------------------------------------------------------------------------------------------------
-- 2026-12-02-solicitud-desbloqueo
-- ---------------------------------------------------------------------------------------------------
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-02 solicitud desbloqueo', 'parametros_sistema.desbloqueo_solicitud_espera_min',
       EXISTS (SELECT 1 FROM parametros_sistema WHERE clave = 'desbloqueo_solicitud_espera_min');

-- ---------------------------------------------------------------------------------------------------
-- 2026-12-02-reservas-en-linea
-- ---------------------------------------------------------------------------------------------------
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-02 reservas en línea', 'columna companias.reservasEnLinea (ENUM TODAS/SOLO_CONSULTORIO/SOLO_DOMICILIO/NINGUNA)',
       EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservasEnLinea'
                 AND COLUMN_TYPE = 'enum(''TODAS'',''SOLO_CONSULTORIO'',''SOLO_DOMICILIO'',''NINGUNA'')');

-- ---------------------------------------------------------------------------------------------------
-- 2026-12-04-legal-casos-primeros-pasos
-- ---------------------------------------------------------------------------------------------------
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'tabla perfiles_compania',
       EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_compania');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'perfiles_compania: Fisioterapia, Nutrición, Ambas, Spa, Legal',
       (SELECT COUNT(*) FROM perfiles_compania WHERE perfil IN ('Fisioterapia', 'Nutrición', 'Ambas', 'Spa', 'Legal')) = 5;
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'columnas perfiles_compania.terminoEmpresa / terminoPersona / terminoPersonas',
       (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_compania'
          AND COLUMN_NAME IN ('terminoEmpresa', 'terminoPersona', 'terminoPersonas')) = 3;
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'perfiles_compania Legal usa términos despacho/cliente/clientes',
       EXISTS (SELECT 1 FROM perfiles_compania WHERE perfil = 'Legal' AND terminoEmpresa = 'despacho' AND terminoPersona = 'cliente' AND terminoPersonas = 'clientes');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'tabla servicios_defecto_perfil',
       EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'servicios_defecto_perfil');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'servicios_defecto_perfil: Fisioterapia>=4, Nutrición>=3, Ambas>=7, Legal>=7',
       (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Fisioterapia') >= 4
   AND (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Nutrición') >= 3
   AND (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Ambas') >= 7
   AND (SELECT COUNT(*) FROM servicios_defecto_perfil WHERE perfil = 'Legal') >= 7;
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'cabys_sugeridos: 7 códigos del perfil Legal',
       (SELECT COUNT(*) FROM cabys_sugeridos WHERE perfil = 'Legal' AND codigo IN
          ('8219900000000', '8212000009900', '8212000000200', '8212000000400', '8211000000000', '8212000000100', '8213000000000')) = 7;
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'columnas casos_legales.juzgado / contraparte / honorariosPactados',
       (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'casos_legales'
          AND COLUMN_NAME IN ('juzgado', 'contraparte', 'honorariosPactados')) = 3;
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'tabla actuaciones_caso',
       EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'actuaciones_caso');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'llave foránea fk_actuaciones_caso_caso',
       EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'actuaciones_caso'
                 AND CONSTRAINT_NAME = 'fk_actuaciones_caso_caso' AND CONSTRAINT_TYPE = 'FOREIGN KEY');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'columna facturas.idCaso',
       EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'facturas' AND COLUMN_NAME = 'idCaso');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'índice facturas.idx_facturas_caso',
       EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'facturas' AND INDEX_NAME = 'idx_facturas_caso');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-04 legal / primeros pasos', 'columna citas.idCaso',
       EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'idCaso');

-- ---------------------------------------------------------------------------------------------------
-- 2026-12-05-honorarios-y-actividades-iva
-- ---------------------------------------------------------------------------------------------------
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-05 honorarios / IVA', 'tabla modalidades_honorarios',
       EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'modalidades_honorarios');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-05 honorarios / IVA', 'modalidades_honorarios: MONTO_FIJO, CONSULTORIA, AD_HONOREM',
       (SELECT COUNT(*) FROM modalidades_honorarios WHERE codigo IN ('MONTO_FIJO', 'CONSULTORIA', 'AD_HONOREM')) = 3;
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-05 honorarios / IVA', 'columnas casos_legales.modalidadHonorarios / honorariosIncluyenIva',
       (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'casos_legales'
          AND COLUMN_NAME IN ('modalidadHonorarios', 'honorariosIncluyenIva')) = 2;
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-05 honorarios / IVA', 'tabla actividades_iva',
       EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'actividades_iva');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-05 honorarios / IVA', 'actividades_iva: prefijos 86 y 6910',
       (SELECT COUNT(*) FROM actividades_iva WHERE prefijo IN ('86', '6910')) = 2;

-- ---------------------------------------------------------------------------------------------------
-- 2026-12-06-citas-domicilio-detalles-origen (este commit)
-- ---------------------------------------------------------------------------------------------------
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-06 citas domicilio / origen', 'columna citas.domicilioDetalles VARCHAR(500) NULL',
       EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'domicilioDetalles'
                 AND COLUMN_TYPE = 'varchar(500)' AND IS_NULLABLE = 'YES');
INSERT INTO cc_verificacion (migracion, comprobacion, ok)
SELECT '2026-12-06 citas domicilio / origen', 'columna citas.origen VARCHAR(20) NOT NULL DEFAULT PERSONAL',
       EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'origen'
                 AND COLUMN_TYPE = 'varchar(20)' AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT = 'PERSONAL');

-- ---------------------------------------------------------------------------------------------------
-- Resultado
-- ---------------------------------------------------------------------------------------------------
SELECT n, migracion, comprobacion, IF(ok, 'OK', 'FALTA') AS estado FROM cc_verificacion ORDER BY n;

SELECT COUNT(*) AS comprobaciones, SUM(ok) AS correctas, COUNT(*) - SUM(ok) AS faltantes,
       IF(SUM(ok) = COUNT(*), 'TODO APLICADO', 'HAY MIGRACIONES PENDIENTES: revise las filas FALTA') AS resultado
  FROM cc_verificacion;

DROP TEMPORARY TABLE IF EXISTS cc_verificacion;
