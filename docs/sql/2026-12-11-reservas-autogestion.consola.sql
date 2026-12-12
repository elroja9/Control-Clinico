-- 2026-12-11 (versión para la consola `mysql`): igual que 2026-12-11-reservas-autogestion.sql,
-- pero con DELIMITER para que el cliente de consola no corte los procedimientos en cada ';'.
-- Agrega a citas: tokenGestionHash (con índice único), idCitaOrigen (con índice), motivoCancelacion, canceladaPor,
-- canceladaEn y reprogramaciones; crea la tabla citas_historial; agrega a companias los parámetros de autogestión
-- (reservaPermiteCancelarPaciente, reservaPermiteReprogramarPaciente, reservaCancelacionMinHoras,
-- reservaReprogramacionMinHoras, reservaMaxReprogramaciones) y siembra en parametros_sistema el límite por IP de las
-- rutas públicas de gestión y la URL pública de la app (url_publica_app, vacía: los correos salen sin enlace hasta
-- que se configure).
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

CALL cc_agregar_columna('citas', 'tokenGestionHash', 'CHAR(64) NULL');
CALL cc_agregar_columna('citas', 'idCitaOrigen', 'INT NULL');
CALL cc_agregar_columna('citas', 'motivoCancelacion', 'VARCHAR(500) NULL');
CALL cc_agregar_columna('citas', 'canceladaPor', 'VARCHAR(20) NULL');
CALL cc_agregar_columna('citas', 'canceladaEn', 'DATETIME NULL');
CALL cc_agregar_columna('citas', 'reprogramaciones', 'INT NOT NULL DEFAULT 0');

CALL cc_agregar_indice('citas', 'uq_citas_tokenGestionHash', 'UNIQUE INDEX `uq_citas_tokenGestionHash` (`tokenGestionHash`)');
CALL cc_agregar_indice('citas', 'idx_citas_idCitaOrigen', 'INDEX `idx_citas_idCitaOrigen` (`idCitaOrigen`)');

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

CALL cc_agregar_columna('companias', 'reservaPermiteCancelarPaciente', 'TINYINT UNSIGNED NOT NULL DEFAULT 1');
CALL cc_agregar_columna('companias', 'reservaPermiteReprogramarPaciente', 'TINYINT UNSIGNED NOT NULL DEFAULT 1');
CALL cc_agregar_columna('companias', 'reservaCancelacionMinHoras', 'INT UNSIGNED NOT NULL DEFAULT 24');
CALL cc_agregar_columna('companias', 'reservaReprogramacionMinHoras', 'INT UNSIGNED NOT NULL DEFAULT 24');
CALL cc_agregar_columna('companias', 'reservaMaxReprogramaciones', 'INT UNSIGNED NOT NULL DEFAULT 2');

DROP PROCEDURE IF EXISTS cc_agregar_columna;
DROP PROCEDURE IF EXISTS cc_agregar_indice;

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
