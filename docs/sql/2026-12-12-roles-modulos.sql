-- 2026-12-12: roles por empresa con acceso por módulo.
--   * roles_compania: roles de cada empresa. rolBase ('Profesional' o 'Contador') fija lo máximo que el rol puede hacer;
--     el rol propio solo RESTRINGE a qué módulos entra. esSistema = 1 es un rol base (Profesional/Contador) cuyos módulos
--     ajustó la empresa: se crea la primera vez que se edita, así que las empresas nuevas no necesitan datos iniciales
--     (sin fila rigen los módulos por omisión que define el código). UNIQUE (idCompania, nombre).
--   * rol_modulos: módulos permitidos a cada rol (PK idRol + modulo; se borran en cascada con el rol).
--   * usuarios.idRol INT NULL: rol propio asignado. NULL = el usuario tiene su rol base (usuarios.rol) tal cual.
--     usuarios.rol sigue guardando SIEMPRE el rol base (Administrador/Profesional/Contador): todas las reglas
--     existentes del código siguen mandando DENTRO de cada módulo.
--   * Índice idx_usuarios_idRol (idRol): contar y buscar usuarios de un rol.
--
-- APLICAR ANTES de desplegar el código. IDEMPOTENTE: tablas con IF NOT EXISTS y columna/índice solo si faltan.
-- Sin llave foránea desde usuarios.idRol ni hacia companias a propósito (el resto del esquema usa tipos mixtos):
-- la empresa del rol y que no se borre un rol con usuarios se validan en el servidor, dentro de transacción.
-- SQL plano (sin DELIMITER): se aplica TAL CUAL por mysql2 con multipleStatements: true.
-- En la consola `mysql` use docs/sql/2026-12-12-roles-modulos.consola.sql.
-- Requiere la tabla usuarios.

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

-- usuarios.idRol
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `usuarios` ADD COLUMN `idRol` INT NULL', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'idRol');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- Índice por rol
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `usuarios` ADD INDEX `idx_usuarios_idRol` (`idRol`)', 'SELECT 1')
  FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND INDEX_NAME = 'idx_usuarios_idRol');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

-- Verificación (solo SELECT): las dos tablas, la columna y el índice deben existir.
SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('roles_compania', 'rol_modulos');
SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'idRol';
SELECT INDEX_NAME, NON_UNIQUE FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND INDEX_NAME = 'idx_usuarios_idRol';
