-- 2026-12-07: especialidades para clínicas con varias especialidades (perfil 'Ambas' = Nutrición + Fisioterapia).
--   * perfiles_compania.especialidades: lista separada por coma de los valores de consultas.tipo que ofrece
--     el perfil (ej. 'Nutrición,Fisioterapia'). NULL = el perfil no distingue especialidades.
--   * usuarios.especialidad: especialidad que atiende el profesional. NULL = atiende todas.
--   * servicios.especialidad: especialidad a la que pertenece el servicio. NULL = aplica a todas.
--   * servicios_defecto_perfil.especialidad: igual, para el catálogo sugerido que se copia al dar de alta una empresa.
--   * citas.especialidad: especialidad de la cita (solo se guarda cuando la clínica tiene varias).
-- Datos: se asignan solo donde la columna está en NULL (no pisa ajustes hechos a mano).
--
-- IDEMPOTENTE: las columnas se agregan solo si no existen y los datos solo se completan donde falten.
-- Requiere las tablas perfiles_compania, usuarios, servicios, servicios_defecto_perfil, citas y companias.
-- Se aplica TAL CUAL por mysql2 con multipleStatements: true (sin DELIMITER).
-- En la consola `mysql` use en su lugar docs/sql/2026-12-07-especialidades.consola.sql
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

CALL cc_agregar_columna('perfiles_compania', 'especialidades', 'VARCHAR(200) NULL');
CALL cc_agregar_columna('usuarios', 'especialidad', 'VARCHAR(30) NULL');
CALL cc_agregar_columna('servicios', 'especialidad', 'VARCHAR(30) NULL');
CALL cc_agregar_columna('servicios_defecto_perfil', 'especialidad', 'VARCHAR(30) NULL');
CALL cc_agregar_columna('citas', 'especialidad', 'VARCHAR(30) NULL');

DROP PROCEDURE IF EXISTS cc_agregar_columna;

-- Datos: especialidades por perfil
UPDATE perfiles_compania SET especialidades = 'Nutrición,Fisioterapia' WHERE perfil = 'Ambas' AND especialidades IS NULL;
UPDATE perfiles_compania SET especialidades = 'Nutrición' WHERE perfil = 'Nutrición' AND especialidades IS NULL;
UPDATE perfiles_compania SET especialidades = 'Fisioterapia' WHERE perfil = 'Fisioterapia' AND especialidades IS NULL;

-- Datos: servicios sugeridos del perfil 'Ambas'
UPDATE servicios_defecto_perfil SET especialidad = 'Fisioterapia'
 WHERE perfil = 'Ambas' AND especialidad IS NULL AND nombre LIKE '%Fisioterapia%';
UPDATE servicios_defecto_perfil SET especialidad = 'Nutrición'
 WHERE perfil = 'Ambas' AND especialidad IS NULL AND nombre LIKE '%Nutri%';

-- Datos: servicios de las empresas con perfil 'Ambas'
UPDATE servicios s
  JOIN companias c ON c.id_compania = s.idCompania
   SET s.especialidad = 'Fisioterapia'
 WHERE c.perfilCompania = 'Ambas' AND s.especialidad IS NULL AND s.nombre LIKE '%Fisioterapia%';
UPDATE servicios s
  JOIN companias c ON c.id_compania = s.idCompania
   SET s.especialidad = 'Nutrición'
 WHERE c.perfilCompania = 'Ambas' AND s.especialidad IS NULL AND s.nombre LIKE '%Nutri%';
