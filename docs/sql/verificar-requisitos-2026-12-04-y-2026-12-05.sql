-- Verificación SOLO LECTURA (únicamente SELECT) de lo que necesitan 2026-12-04-legal-casos-primeros-pasos.sql
-- y 2026-12-05-honorarios-y-actividades-iva.sql antes de aplicarlas. Solo lee information_schema y
-- parametros_sistema: no falla aunque falte una tabla.
-- Si todo sale OK, se pueden aplicar en la consola `mysql`, en este orden:
--   1) docs/sql/2026-12-04-legal-casos-primeros-pasos.consola.sql
--   2) docs/sql/2026-12-05-honorarios-y-actividades-iva.consola.sql

SELECT requisito, viene_de, IF(ok, 'OK', 'FALTA') AS estado FROM (
  SELECT 1 AS n, 'tabla casos_legales' AS requisito, '2026-10-19-perfil-legal.sql' AS viene_de,
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'casos_legales') AS ok
  UNION ALL SELECT 2, 'casos_legales.id INT (para la llave foránea de actuaciones_caso)', '2026-10-19-perfil-legal.sql',
         EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'casos_legales'
                   AND COLUMN_NAME = 'id' AND DATA_TYPE = 'int')
  UNION ALL SELECT 3, 'tabla cabys_sugeridos (perfil, codigo, descripcion, impuesto, orden)', '2026-11-26-hacienda-cabys-parametros.sql',
         (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cabys_sugeridos'
            AND COLUMN_NAME IN ('perfil', 'codigo', 'descripcion', 'impuesto', 'orden')) = 5
  UNION ALL SELECT 4, 'tabla facturas', 'base',
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'facturas')
  UNION ALL SELECT 5, 'tabla citas', 'base',
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citas')
  UNION ALL SELECT 6, 'tabla servicios', 'base',
         EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'servicios')
  UNION ALL SELECT 7, 'parametros_sistema.password_temporal_longitud (2026-12-02)', '2026-12-02-saas-restablecer-contrasena.sql',
         EXISTS (SELECT 1 FROM parametros_sistema WHERE clave = 'password_temporal_longitud')
  UNION ALL SELECT 8, 'parametros_sistema.desbloqueo_solicitud_espera_min (2026-12-02)', '2026-12-02-solicitud-desbloqueo.sql',
         EXISTS (SELECT 1 FROM parametros_sistema WHERE clave = 'desbloqueo_solicitud_espera_min')
) AS r ORDER BY n;
