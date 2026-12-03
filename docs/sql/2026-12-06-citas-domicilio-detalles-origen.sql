-- 2026-12-06: detalles de la ubicación en citas a domicilio y origen de la cita.
--   * citas.domicilioDetalles: señas adicionales de la visita a domicilio (color de la casa, portón, piso...).
--     La dirección de referencia (buscada con Google Places) sigue en direccionDomicilio.
--   * citas.origen: quién creó la cita. 'PERSONAL' (agenda interna) o 'EN_LINEA' (reserva pública);
--     la agenda usa este dato para distinguir las solicitudes en línea por confirmar. Las citas
--     existentes quedan como 'PERSONAL'.
--
-- IDEMPOTENTE: las columnas se agregan solo si no existen. Requiere la tabla citas.
-- Se aplica TAL CUAL por mysql2 con multipleStatements: true (sin DELIMITER).
-- En la consola `mysql` use en su lugar docs/sql/2026-12-06-citas-domicilio-detalles-origen.consola.sql
-- (misma migración con DELIMITER).

SET NAMES utf8mb4;

-- Ayudante (el de scripts anteriores se elimina al terminar, por eso se vuelve a definir)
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

CALL cc_agregar_columna('citas', 'domicilioDetalles', 'VARCHAR(500) NULL');
CALL cc_agregar_columna('citas', 'origen', 'VARCHAR(20) NOT NULL DEFAULT ''PERSONAL''');

DROP PROCEDURE IF EXISTS cc_agregar_columna;
