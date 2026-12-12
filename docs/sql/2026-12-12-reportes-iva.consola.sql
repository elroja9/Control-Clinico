-- 2026-12-12 (versión para la consola `mysql`): igual que 2026-12-12-reportes-iva.sql,
-- pero con DELIMITER para que el cliente de consola no corte los procedimientos en cada ';'.
-- Agrega facturas_proveedor_correo.origen VARCHAR(10) NOT NULL DEFAULT 'CORREO' (CORREO = bandeja, MANUAL = XML cargado
-- a mano), el índice idx_factura_correo_fecha (idCompania, fechaEmision) y siembra en parametros_sistema
-- reporte_iva_rango_max_dias (366).
-- APLICAR ANTES de desplegar el código. IDEMPOTENTE: se puede ejecutar varias veces.

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS cc_agregar_columna;
DROP PROCEDURE IF EXISTS cc_agregar_indice;

DELIMITER $$
CREATE PROCEDURE cc_agregar_columna(IN p_tabla VARCHAR(64), IN p_columna VARCHAR(64), IN p_definicion VARCHAR(500))
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_tabla AND COLUMN_NAME = p_columna
  ) THEN
    SET @cc_sql = CONCAT('ALTER TABLE `', p_tabla, '` ADD COLUMN `', p_columna, '` ', p_definicion);
    PREPARE cc_st FROM @cc_sql;
    EXECUTE cc_st;
    DEALLOCATE PREPARE cc_st;
  END IF;
END$$

CREATE PROCEDURE cc_agregar_indice(IN p_tabla VARCHAR(64), IN p_indice VARCHAR(64), IN p_definicion VARCHAR(500))
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_tabla AND INDEX_NAME = p_indice
  ) THEN
    SET @cc_sql = CONCAT('ALTER TABLE `', p_tabla, '` ADD ', p_definicion);
    PREPARE cc_st FROM @cc_sql;
    EXECUTE cc_st;
    DEALLOCATE PREPARE cc_st;
  END IF;
END$$
DELIMITER ;

CALL cc_agregar_columna('facturas_proveedor_correo', 'origen', 'VARCHAR(10) NOT NULL DEFAULT ''CORREO''');
CALL cc_agregar_indice('facturas_proveedor_correo', 'idx_factura_correo_fecha', 'INDEX `idx_factura_correo_fecha` (`idCompania`, `fechaEmision`)');

DROP PROCEDURE IF EXISTS cc_agregar_columna;
DROP PROCEDURE IF EXISTS cc_agregar_indice;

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
