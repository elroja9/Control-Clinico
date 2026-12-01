-- 2026-12-01: actividad económica del cliente como receptor (rama feat/actividad-receptor).
--   * pacientes.codigoActividad: código de actividad económica (6 dígitos) del cliente. Hacienda exige
--     <CodigoActividadReceptor> cuando el receptor es cédula jurídica; antes el paciente no lo guardaba.
--   * parámetro hacienda_tipos_id_exigen_actividad_receptor: tipos de identificación (coma) que deben
--     llevar ese código al facturarles (nada quemado en código).
--
-- IDEMPOTENTE: se puede aplicar más de una vez (la columna se agrega solo si no existe, revisando
-- information_schema; el parámetro con INSERT IGNORE no pisa lo ya configurado).
-- Requiere parametros_sistema (2026-11-26-cambio-contrasena-parametros.sql).
--
-- Se aplica TAL CUAL por mysql2 con multipleStatements: true (sin DELIMITER), igual que
-- 2026-11-27-facturacion-robusta.sql.

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS cc_agregar_columna;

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
END;

CALL cc_agregar_columna('pacientes', 'codigoActividad', 'CHAR(6) NULL');

INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('hacienda_tipos_id_exigen_actividad_receptor', '02', 'Tipos de identificación del receptor (coma) que exigen el código de actividad económica (cédula jurídica = 02)');

DROP PROCEDURE IF EXISTS cc_agregar_columna;
