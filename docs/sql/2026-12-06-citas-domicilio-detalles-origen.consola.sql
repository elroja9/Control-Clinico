-- 2026-12-06 (versión para la consola `mysql`): igual que 2026-12-06-citas-domicilio-detalles-origen.sql,
-- pero con DELIMITER para que el cliente de consola no corte el procedimiento en cada ';'.
-- IDEMPOTENTE: se puede ejecutar varias veces.

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS cc_agregar_columna;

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
DELIMITER ;

CALL cc_agregar_columna('citas', 'domicilioDetalles', 'VARCHAR(500) NULL');
CALL cc_agregar_columna('citas', 'origen', 'VARCHAR(20) NOT NULL DEFAULT ''PERSONAL''');

DROP PROCEDURE IF EXISTS cc_agregar_columna;

-- Verificación: deben aparecer las dos columnas.
SHOW COLUMNS FROM citas WHERE Field IN ('domicilioDetalles', 'origen');
