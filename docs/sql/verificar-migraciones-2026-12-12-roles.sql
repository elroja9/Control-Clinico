-- Verificación (solo SELECT) de la migración 2026-12-12 roles-modulos. No modifica nada.
-- Cada fila dice qué objeto se esperaba y si existe: OK o FALTA. Si todo está bien, la última consulta
-- devuelve faltantes = 0.
--
--   mysql> source docs/sql/verificar-migraciones-2026-12-12-roles.sql

SET NAMES utf8mb4;

SELECT e.migracion, e.tipo, e.objeto, IF(e.existe, 'OK', 'FALTA') AS estado
FROM (
  SELECT '2026-12-12 roles-modulos' AS migracion, 'tabla' AS tipo, x.nombre AS objeto,
         EXISTS (SELECT 1 FROM information_schema.TABLES t
                  WHERE t.TABLE_SCHEMA = DATABASE() AND t.TABLE_NAME = x.nombre) AS existe
  FROM (SELECT 'roles_compania' AS nombre UNION ALL SELECT 'rol_modulos') x

  UNION ALL
  SELECT '2026-12-12 roles-modulos', 'columna', 'usuarios.idRol',
         EXISTS (SELECT 1 FROM information_schema.COLUMNS c
                  WHERE c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME = 'usuarios' AND c.COLUMN_NAME = 'idRol')

  UNION ALL
  SELECT '2026-12-12 roles-modulos', 'índice', CONCAT(i.tabla, '.', i.indice),
         EXISTS (SELECT 1 FROM information_schema.STATISTICS s
                  WHERE s.TABLE_SCHEMA = DATABASE() AND s.TABLE_NAME = i.tabla AND s.INDEX_NAME = i.indice)
  FROM (
              SELECT 'usuarios' AS tabla, 'idx_usuarios_idRol' AS indice
    UNION ALL SELECT 'roles_compania', 'uq_roles_compania_nombre'
  ) i

  UNION ALL
  SELECT '2026-12-12 roles-modulos', 'llave foránea', 'rol_modulos.fk_rol_modulos_rol',
         EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS k
                  WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME = 'rol_modulos'
                    AND k.CONSTRAINT_NAME = 'fk_rol_modulos_rol' AND k.CONSTRAINT_TYPE = 'FOREIGN KEY')
) e
ORDER BY e.tipo, e.objeto;

-- Resumen: debe dar faltantes = 0 (2 tablas + 1 columna + 2 índices + 1 llave foránea = 6 objetos).
SELECT
  (2 - (SELECT COUNT(*) FROM information_schema.TABLES x WHERE x.TABLE_SCHEMA = DATABASE()
          AND x.TABLE_NAME IN ('roles_compania', 'rol_modulos')))
  + (1 - (SELECT COUNT(*) FROM information_schema.COLUMNS c WHERE c.TABLE_SCHEMA = DATABASE()
          AND c.TABLE_NAME = 'usuarios' AND c.COLUMN_NAME = 'idRol'))
  -- DISTINCT: STATISTICS trae una fila por cada columna del índice.
  + (2 - (SELECT COUNT(DISTINCT s.TABLE_NAME, s.INDEX_NAME) FROM information_schema.STATISTICS s WHERE s.TABLE_SCHEMA = DATABASE() AND (
          (s.TABLE_NAME = 'usuarios' AND s.INDEX_NAME = 'idx_usuarios_idRol')
       OR (s.TABLE_NAME = 'roles_compania' AND s.INDEX_NAME = 'uq_roles_compania_nombre'))))
  + (1 - (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS k WHERE k.TABLE_SCHEMA = DATABASE()
          AND k.TABLE_NAME = 'rol_modulos' AND k.CONSTRAINT_NAME = 'fk_rol_modulos_rol' AND k.CONSTRAINT_TYPE = 'FOREIGN KEY'))
  AS faltantes;

-- Datos que conviene revisar a mano (solo después de aplicar la migración):
--   SELECT idCompania, nombre, rolBase, esSistema FROM roles_compania ORDER BY idCompania, nombre;
--   SELECT rolBase, COUNT(*) AS roles FROM roles_compania GROUP BY rolBase;
--   SELECT COUNT(*) AS usuarios_con_rol_propio FROM usuarios WHERE idRol IS NOT NULL;
