-- 2026-12-12: reportes de IVA por período (compras y ventas, con Excel).
--   * facturas_proveedor_correo.origen VARCHAR(10) NOT NULL DEFAULT 'CORREO': de dónde llegó el XML.
--       CORREO = bandeja de correo (lo de siempre)   MANUAL = archivo cargado a mano en «Cargar XML» (ahora también se guarda)
--     La bandeja solo muestra los de origen CORREO; el reporte de IVA de compras lee los dos.
--   * Índice idx_factura_correo_fecha (idCompania, fechaEmision): el reporte filtra por rango de fecha de emisión.
--   * parametros_sistema.reporte_iva_rango_max_dias (366): máximo de días que abarca un reporte de IVA.
--
-- APLICAR ANTES de desplegar el código. IDEMPOTENTE: la columna y el índice se agregan solo si no existen
-- y el parámetro con INSERT IGNORE (no pisa lo ya ajustado). SQL plano (sin DELIMITER): se aplica TAL CUAL por
-- mysql2 con multipleStatements: true. En la consola `mysql` use docs/sql/2026-12-12-reportes-iva.consola.sql.
-- Requiere las tablas facturas_proveedor_correo y parametros_sistema.

SET NAMES utf8mb4;

-- facturas_proveedor_correo.origen
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `facturas_proveedor_correo` ADD COLUMN `origen` VARCHAR(10) NOT NULL DEFAULT ''CORREO''', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'facturas_proveedor_correo' AND COLUMN_NAME = 'origen');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- Índice por fecha de emisión
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `facturas_proveedor_correo` ADD INDEX `idx_factura_correo_fecha` (`idCompania`, `fechaEmision`)', 'SELECT 1')
  FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'facturas_proveedor_correo' AND INDEX_NAME = 'idx_factura_correo_fecha');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- Parámetro del sistema (no se pisa si ya existe)
INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('reporte_iva_rango_max_dias', '366', 'Reportes de IVA por período: máximo de días que puede abarcar una consulta (fecha desde a fecha hasta, ambas inclusive)');

-- Verificación (solo SELECT): la columna, el índice y el parámetro deben existir.
SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'facturas_proveedor_correo' AND COLUMN_NAME = 'origen';
SELECT INDEX_NAME, NON_UNIQUE FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'facturas_proveedor_correo' AND INDEX_NAME = 'idx_factura_correo_fecha';
SELECT clave, valor FROM parametros_sistema WHERE clave = 'reporte_iva_rango_max_dias';
