-- 2026-12-07 (versión para la consola `mysql`): igual que 2026-12-07-especialidades.sql,
-- pero con DELIMITER para que el cliente de consola no corte el procedimiento en cada ';'.
-- Agrega las columnas de especialidad (perfiles_compania.especialidades, usuarios.especialidad,
-- servicios.especialidad, servicios_defecto_perfil.especialidad, citas.especialidad) y completa los datos
-- del perfil 'Ambas' solo donde estén en NULL.
-- IDEMPOTENTE: se puede ejecutar varias veces.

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

-- Verificación (solo SELECT): deben aparecer las cinco columnas.
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND ((TABLE_NAME = 'perfiles_compania' AND COLUMN_NAME = 'especialidades')
     OR (TABLE_NAME IN ('usuarios', 'servicios', 'servicios_defecto_perfil', 'citas') AND COLUMN_NAME = 'especialidad'))
 ORDER BY TABLE_NAME;
SELECT perfil, especialidades FROM perfiles_compania ORDER BY perfil;
