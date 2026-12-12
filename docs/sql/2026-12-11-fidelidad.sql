-- 2026-12-11: programa de fidelidad tipo tarjeta de sellos (ej. 9 sesiones y la 10.ª gratis).
--   * fidelidad_programas: programas por clínica (sellos requeridos, servicio de premio, vigencia, colores de la tarjeta web).
--   * fidelidad_programa_servicios: servicios que suman sellos en cada programa.
--   * fidelidad_tarjetas: tarjeta de cada paciente (estado, sellos, token público por hash + cifrado).
--   * fidelidad_movimientos: libro de SOLO INSERCIÓN (sellos, reversos, canjes, ajustes, vencimientos).
--     UNIQUE (idFactura, idTarjeta, tipo) evita sumar o revertir dos veces la misma factura (los NULL no chocan).
--   * companias.fidelidadActiva / fidelidadTipoTarjeta ('WEB' o 'WEB_WALLET'; esta última solo la activa el
--     administrador de la plataforma, es un extra pagado).
--   * citas.idTarjetaFidelidadCanje: la cita fue una sesión gratis canjeada con una tarjeta (no se factura).
--
-- IDEMPOTENTE: se puede ejecutar varias veces (tablas con IF NOT EXISTS y columnas solo si faltan).
-- Sin llaves foráneas a propósito: el resto del esquema usa tipos mixtos y la integridad (empresa, paciente,
-- servicio) se valida en el servidor; las tablas de tarjetas y movimientos nunca se borran (ver trigger anti-DELETE
-- que instala npm run db:procedimientos).
-- Se aplica TAL CUAL por mysql2 con multipleStatements: true (sin DELIMITER).
-- En la consola `mysql` use en su lugar docs/sql/2026-12-11-fidelidad.consola.sql (misma migración con DELIMITER).
--
-- DESPUÉS de esta migración hay que correr `npm run db:procedimientos` (la versión de los procedimientos subió
-- porque fidelidad_tarjetas y fidelidad_movimientos ahora tienen auditoría y bloqueo de borrado).

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS fidelidad_programas (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  idCompania INT NOT NULL,
  nombre VARCHAR(100) NOT NULL,
  descripcion VARCHAR(255) NULL,
  sellosRequeridos INT NOT NULL,
  idServicioPremio INT NOT NULL,
  vigenciaMeses INT NULL COMMENT 'NULL = la tarjeta no vence',
  colorFondo VARCHAR(7) NULL,
  colorTexto VARCHAR(7) NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creadoEn DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizadoEn DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_fidprog_compania (idCompania, activo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS fidelidad_programa_servicios (
  idPrograma INT NOT NULL,
  idServicio INT NOT NULL,
  PRIMARY KEY (idPrograma, idServicio),
  KEY idx_fidprogserv_servicio (idServicio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS fidelidad_tarjetas (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  idCompania INT NOT NULL,
  idPrograma INT NOT NULL,
  idPaciente INT NOT NULL,
  sellos INT NOT NULL DEFAULT 0,
  estado ENUM('ACTIVA','COMPLETA','CANJEADA','VENCIDA','ANULADA') NOT NULL DEFAULT 'ACTIVA',
  tokenHash CHAR(64) NULL COMMENT 'sha256 del token público; NULL hasta que se genera el enlace',
  tokenEnc TEXT NULL COMMENT 'token cifrado (encryptSecret) para volver a mostrar el enlace',
  iniciadaEn DATETIME NOT NULL,
  completadaEn DATETIME NULL,
  canjeadaEn DATETIME NULL,
  venceEn DATETIME NULL,
  idCitaCanje INT NULL,
  UNIQUE KEY uq_fidtarj_token (tokenHash),
  KEY idx_fidtarj_paciente (idCompania, idPaciente, idPrograma, estado),
  KEY idx_fidtarj_programa (idPrograma)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS fidelidad_movimientos (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  idCompania INT NOT NULL,
  idTarjeta INT NOT NULL,
  tipo ENUM('SELLO','REVERSO','CANJE','AJUSTE','VENCIMIENTO') NOT NULL,
  cantidad INT NOT NULL COMMENT 'con signo: SELLO/AJUSTE positivo, REVERSO/VENCIMIENTO negativo',
  idFactura INT NULL,
  idCita INT NULL,
  idUsuario INT NULL,
  motivo VARCHAR(255) NULL,
  creadoEn DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fidmov_factura (idFactura, idTarjeta, tipo),
  KEY idx_fidmov_tarjeta (idTarjeta),
  KEY idx_fidmov_factura (idCompania, idFactura)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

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

CALL cc_agregar_columna('companias', 'fidelidadActiva', 'TINYINT(1) NOT NULL DEFAULT 0');
CALL cc_agregar_columna('companias', 'fidelidadTipoTarjeta', "ENUM('WEB','WEB_WALLET') NOT NULL DEFAULT 'WEB'");
CALL cc_agregar_columna('citas', 'idTarjetaFidelidadCanje', 'INT NULL');

DROP PROCEDURE IF EXISTS cc_agregar_columna;

-- Verificación (solo SELECT): deben aparecer las 4 tablas y las 3 columnas.
SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'fidelidad\_%' ORDER BY TABLE_NAME;
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND ((TABLE_NAME = 'companias' AND COLUMN_NAME IN ('fidelidadActiva', 'fidelidadTipoTarjeta'))
     OR (TABLE_NAME = 'citas' AND COLUMN_NAME = 'idTarjetaFidelidadCanje'))
 ORDER BY TABLE_NAME, COLUMN_NAME;
