-- 2026-12-11: autogestión de citas por el paciente (cancelar y reprogramar desde un enlace), reprogramación desde la
-- clínica e historial de cambios de cada cita.
--   * citas:
--       tokenGestionHash   SHA-256 (hex) del token del enlace /agendar/gestion/<token>; el token nunca se guarda
--       idCitaOrigen       cita cancelada / no asistida de la que nace esta cita al reprogramarla
--       motivoCancelacion, canceladaPor ('PACIENTE' | 'CLINICA'), canceladaEn   datos de toda cancelación
--       reprogramaciones   cuántas veces se movió esta cita (tope por clínica: reservaMaxReprogramaciones)
--   * citas_historial: bitácora de altas, reprogramaciones, cancelaciones y cambios de estado de cada cita.
--   * companias: lo que cada clínica permite al paciente. Los DEFAULT son el comportamiento inicial y se ajustan en
--     Configuración > Reservas en línea.
--       reservaPermiteCancelarPaciente      1 = el paciente puede cancelar (1)
--       reservaPermiteReprogramarPaciente   1 = el paciente puede reprogramar (1)
--       reservaCancelacionMinHoras          horas mínimas de anticipación para cancelar (24)
--       reservaReprogramacionMinHoras       horas mínimas de anticipación para reprogramar (24)
--       reservaMaxReprogramaciones          máximo de reprogramaciones de una misma cita (2)
--   * parametros_sistema: límite de solicitudes por IP de las rutas públicas de gestión y URL pública de la app
--     (url_publica_app: se usa para el enlace "Gestionar mi cita" de los correos; mientras esté vacío, los correos
--     salen sin ese enlace y el enlace se muestra solo en pantalla).
--
-- APLICAR ANTES de desplegar el código. IDEMPOTENTE: columnas e índices se agregan solo si no existen, la tabla con
-- CREATE TABLE IF NOT EXISTS y los parámetros con INSERT IGNORE (no pisan lo ya ajustado). SQL plano (sin DELIMITER):
-- se aplica TAL CUAL por mysql2 con multipleStatements: true. En la consola `mysql` use
-- docs/sql/2026-12-11-reservas-autogestion.consola.sql. Requiere las tablas citas, companias y parametros_sistema.

SET NAMES utf8mb4;

-- citas.tokenGestionHash
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `citas` ADD COLUMN `tokenGestionHash` CHAR(64) NULL', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'tokenGestionHash');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- citas.idCitaOrigen
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `citas` ADD COLUMN `idCitaOrigen` INT NULL', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'idCitaOrigen');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- citas.motivoCancelacion
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `citas` ADD COLUMN `motivoCancelacion` VARCHAR(500) NULL', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'motivoCancelacion');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- citas.canceladaPor
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `citas` ADD COLUMN `canceladaPor` VARCHAR(20) NULL', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'canceladaPor');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- citas.canceladaEn
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `citas` ADD COLUMN `canceladaEn` DATETIME NULL', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'canceladaEn');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- citas.reprogramaciones
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `citas` ADD COLUMN `reprogramaciones` INT NOT NULL DEFAULT 0', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND COLUMN_NAME = 'reprogramaciones');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- Índice único del hash del token (varias citas sin token = NULL no chocan entre sí)
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `citas` ADD UNIQUE INDEX `uq_citas_tokenGestionHash` (`tokenGestionHash`)', 'SELECT 1')
  FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND INDEX_NAME = 'uq_citas_tokenGestionHash');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- Índice de la cita de origen (para saber si una cita cancelada ya originó otra)
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `citas` ADD INDEX `idx_citas_idCitaOrigen` (`idCitaOrigen`)', 'SELECT 1')
  FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND INDEX_NAME = 'idx_citas_idCitaOrigen');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- Historial de cambios de las citas
CREATE TABLE IF NOT EXISTS `citas_historial` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `idCompania` INT NOT NULL,
  `idCita` INT NOT NULL,
  `accion` VARCHAR(40) NOT NULL COMMENT 'CREADA, REPROGRAMADA, CANCELADA, ESTADO, REPROGRAMADA_DESDE_CANCELADA',
  `estadoAnterior` VARCHAR(50) NULL,
  `estadoNuevo` VARCHAR(50) NULL,
  `fechaHoraAnterior` VARCHAR(50) NULL,
  `fechaHoraNueva` VARCHAR(50) NULL,
  `idProfesionalAnterior` INT NULL,
  `idProfesionalNuevo` INT NULL,
  `origen` VARCHAR(20) NOT NULL COMMENT 'CLINICA, PACIENTE o SISTEMA',
  `idUsuarioActor` INT NULL,
  `detalle` VARCHAR(500) NULL,
  `creadoEn` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_citas_historial_compania_cita` (`idCompania`, `idCita`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- companias.reservaPermiteCancelarPaciente
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaPermiteCancelarPaciente` TINYINT UNSIGNED NOT NULL DEFAULT 1', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaPermiteCancelarPaciente');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- companias.reservaPermiteReprogramarPaciente
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaPermiteReprogramarPaciente` TINYINT UNSIGNED NOT NULL DEFAULT 1', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaPermiteReprogramarPaciente');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- companias.reservaCancelacionMinHoras
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaCancelacionMinHoras` INT UNSIGNED NOT NULL DEFAULT 24', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaCancelacionMinHoras');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- companias.reservaReprogramacionMinHoras
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaReprogramacionMinHoras` INT UNSIGNED NOT NULL DEFAULT 24', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaReprogramacionMinHoras');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- companias.reservaMaxReprogramaciones
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservaMaxReprogramaciones` INT UNSIGNED NOT NULL DEFAULT 2', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservaMaxReprogramaciones');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- Parámetros del sistema (no se pisan si ya existen)
INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('reserva_publica_gestion_max', '120', 'Gestión de citas por el paciente: máximo de solicitudes (/api/public/citas/gestion/...) por IP dentro de la ventana'),
  ('reserva_publica_gestion_ventana_seg', '900', 'Gestión de citas por el paciente: ventana, en segundos, del límite de solicitudes por IP'),
  ('url_publica_app', '', 'URL pública de la aplicación (ej. https://su-dominio) para armar el enlace "Gestionar mi cita" de los correos; vacío = los correos salen sin ese enlace');

-- Verificación (solo SELECT): deben aparecer las seis columnas de citas, la tabla, las cinco de companias y los tres parámetros.
SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas'
   AND COLUMN_NAME IN ('tokenGestionHash', 'idCitaOrigen', 'motivoCancelacion', 'canceladaPor', 'canceladaEn', 'reprogramaciones')
 ORDER BY COLUMN_NAME;
SELECT INDEX_NAME, NON_UNIQUE FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas' AND INDEX_NAME IN ('uq_citas_tokenGestionHash', 'idx_citas_idCitaOrigen');
SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas_historial';
SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias'
   AND COLUMN_NAME IN ('reservaPermiteCancelarPaciente', 'reservaPermiteReprogramarPaciente', 'reservaCancelacionMinHoras',
                       'reservaReprogramacionMinHoras', 'reservaMaxReprogramaciones')
 ORDER BY COLUMN_NAME;
SELECT clave, valor FROM parametros_sistema WHERE clave IN ('reserva_publica_gestion_max', 'reserva_publica_gestion_ventana_seg', 'url_publica_app') ORDER BY clave;
