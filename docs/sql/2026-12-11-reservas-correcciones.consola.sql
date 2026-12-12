-- 2026-12-11 (versión para la consola `mysql`): igual que 2026-12-11-reservas-correcciones.sql,
-- pero con DELIMITER para que el cliente de consola no corte el procedimiento en cada ';'.
-- Agrega a companias los parámetros de agenda y reserva en línea (reservaPasoMinutos,
-- reservaDuracionConsultorioMin, reservaDuracionDomicilioMin, reservaAnticipacionMinMinutos,
-- reservaDiasMaxAdelanto, maxTiempoTrasladoDefectoMin; sus DEFAULT son el comportamiento de siempre) y
-- siembra en parametros_sistema el límite por IP de la reserva pública y los valores por defecto de los
-- pacientes nuevos de la página pública.
-- APLICAR ANTES de desplegar el código. IDEMPOTENTE: se puede ejecutar varias veces.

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

CALL cc_agregar_columna('companias', 'reservaPasoMinutos', 'SMALLINT UNSIGNED NOT NULL DEFAULT 30');
CALL cc_agregar_columna('companias', 'reservaDuracionConsultorioMin', 'SMALLINT UNSIGNED NOT NULL DEFAULT 45');
CALL cc_agregar_columna('companias', 'reservaDuracionDomicilioMin', 'SMALLINT UNSIGNED NOT NULL DEFAULT 60');
CALL cc_agregar_columna('companias', 'reservaAnticipacionMinMinutos', 'INT UNSIGNED NOT NULL DEFAULT 0');
CALL cc_agregar_columna('companias', 'reservaDiasMaxAdelanto', 'SMALLINT UNSIGNED NOT NULL DEFAULT 90');
CALL cc_agregar_columna('companias', 'maxTiempoTrasladoDefectoMin', 'SMALLINT UNSIGNED NOT NULL DEFAULT 45');

DROP PROCEDURE IF EXISTS cc_agregar_columna;

-- Parámetros del sistema (no se pisan si ya existen)
INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('reserva_publica_citas_max', '10', 'Reserva en línea: máximo de solicitudes de cita (POST /api/public/citas) por IP dentro de la ventana'),
  ('reserva_publica_citas_ventana_seg', '900', 'Reserva en línea: ventana, en segundos, del límite de solicitudes de cita por IP'),
  ('reserva_publica_disponibilidad_max', '60', 'Reserva en línea: máximo de consultas de disponibilidad por IP dentro de la ventana'),
  ('reserva_publica_disponibilidad_ventana_seg', '60', 'Reserva en línea: ventana, en segundos, del límite de consultas de disponibilidad por IP'),
  ('reserva_publica_provincia_id_defecto', '1', 'Reserva en línea: id de provincia que se asigna a un paciente nuevo registrado desde la página pública'),
  ('reserva_publica_canton_id_defecto', '101', 'Reserva en línea: id de cantón que se asigna a un paciente nuevo registrado desde la página pública'),
  ('reserva_publica_distrito_id_defecto', '10101', 'Reserva en línea: id de distrito que se asigna a un paciente nuevo registrado desde la página pública'),
  ('reserva_publica_situacion_vivienda_defecto', 'SOLO', 'Reserva en línea: situación de vivienda que se asigna a un paciente nuevo registrado desde la página pública');

-- Verificación (solo SELECT): deben aparecer las seis columnas y los ocho parámetros.
SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias'
   AND COLUMN_NAME IN ('reservaPasoMinutos', 'reservaDuracionConsultorioMin', 'reservaDuracionDomicilioMin',
                       'reservaAnticipacionMinMinutos', 'reservaDiasMaxAdelanto', 'maxTiempoTrasladoDefectoMin')
 ORDER BY COLUMN_NAME;
SELECT clave, valor FROM parametros_sistema WHERE clave LIKE 'reserva\_publica\_%' ORDER BY clave;
