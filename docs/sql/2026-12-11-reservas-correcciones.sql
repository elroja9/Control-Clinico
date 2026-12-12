-- 2026-12-11: correcciones de la reserva en línea y valores de negocio que estaban fijos en el código.
--   * companias: parámetros de agenda y reserva en línea por clínica. Los DEFAULT son el comportamiento de siempre,
--     así que aplicar esta migración no cambia nada hasta que la clínica los ajuste (Configuración > Reservas en línea).
--       reservaPasoMinutos            cada cuántos minutos se ofrece un horario de inicio (30)
--       reservaDuracionConsultorioMin duración de una cita en consultorio sin servicio elegido (45)
--       reservaDuracionDomicilioMin   duración de una cita a domicilio sin servicio elegido (60)
--       reservaAnticipacionMinMinutos anticipación mínima para reservar en línea, en minutos (0 = sin mínimo)
--       reservaDiasMaxAdelanto        máximo de días hacia adelante para reservar en línea (90)
--       maxTiempoTrasladoDefectoMin   traslado máximo que se asigna a un profesional nuevo (45)
--   * parametros_sistema: límite de solicitudes por IP de los endpoints públicos de reserva y valores por defecto
--     (ubicación y vivienda) de los pacientes nuevos que se registran desde la página pública.
--
-- APLICAR ANTES de desplegar el código. IDEMPOTENTE: las columnas se agregan solo si no existen y los parámetros
-- con INSERT IGNORE (no pisan lo que ya se haya ajustado). SQL plano (sin DELIMITER): se aplica TAL CUAL por mysql2
-- con multipleStatements: true. En la consola `mysql` use docs/sql/2026-12-11-reservas-correcciones.consola.sql.
-- Requiere las tablas companias y parametros_sistema.

SET NAMES utf8mb4;

-- companias.reservaPasoMinutos
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaPasoMinutos` SMALLINT UNSIGNED NOT NULL DEFAULT 30', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaPasoMinutos');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- companias.reservaDuracionConsultorioMin
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaDuracionConsultorioMin` SMALLINT UNSIGNED NOT NULL DEFAULT 45', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaDuracionConsultorioMin');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- companias.reservaDuracionDomicilioMin
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaDuracionDomicilioMin` SMALLINT UNSIGNED NOT NULL DEFAULT 60', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaDuracionDomicilioMin');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- companias.reservaAnticipacionMinMinutos
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaAnticipacionMinMinutos` INT UNSIGNED NOT NULL DEFAULT 0', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaAnticipacionMinMinutos');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- companias.reservaDiasMaxAdelanto
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaDiasMaxAdelanto` SMALLINT UNSIGNED NOT NULL DEFAULT 90', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaDiasMaxAdelanto');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- companias.maxTiempoTrasladoDefectoMin
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `maxTiempoTrasladoDefectoMin` SMALLINT UNSIGNED NOT NULL DEFAULT 45', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'maxTiempoTrasladoDefectoMin');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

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
