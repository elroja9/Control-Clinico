-- 2026-12-12 (versión para la consola `mysql`): igual que 2026-12-12-roles-modulos.sql,
-- pero con DELIMITER para que el cliente de consola no corte los procedimientos en cada ';'.
-- Crea roles_compania y rol_modulos (roles por empresa con acceso por módulo), agrega usuarios.idRol INT NULL
-- (NULL = rol base tal cual) y el índice idx_usuarios_idRol. usuarios.rol sigue guardando el rol base.
-- APLICAR ANTES de desplegar el código. IDEMPOTENTE: se puede ejecutar varias veces.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS roles_compania (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  idCompania INT NOT NULL,
  nombre VARCHAR(60) NOT NULL,
  rolBase VARCHAR(50) NOT NULL,
  esSistema TINYINT(1) NOT NULL DEFAULT 0,
  creadoEn VARCHAR(50) NOT NULL,
  UNIQUE KEY uq_roles_compania_nombre (idCompania, nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS rol_modulos (
  idRol INT NOT NULL,
  modulo VARCHAR(40) NOT NULL,
  PRIMARY KEY (idRol, modulo),
  CONSTRAINT fk_rol_modulos_rol FOREIGN KEY (idRol) REFERENCES roles_compania (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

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

CALL cc_agregar_columna('usuarios', 'idRol', 'INT NULL');
CALL cc_agregar_indice('usuarios', 'idx_usuarios_idRol', 'INDEX `idx_usuarios_idRol` (`idRol`)');

DROP PROCEDURE IF EXISTS cc_agregar_columna;
DROP PROCEDURE IF EXISTS cc_agregar_indice;

-- Verificación (solo SELECT): las dos tablas, la columna y el índice deben existir.
SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('roles_compania', 'rol_modulos');
SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'idRol';
SELECT INDEX_NAME, NON_UNIQUE FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND INDEX_NAME = 'idx_usuarios_idRol';
