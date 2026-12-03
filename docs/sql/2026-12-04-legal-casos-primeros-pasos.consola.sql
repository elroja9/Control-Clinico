-- 2026-12-04: perfil Legal (control del caso hasta facturar) y "Primeros pasos" por perfil.
--   * perfiles_compania: valores iniciales de cada perfil al dar de alta una empresa (IVA, actividad
--     económica, logo, confirmación de citas). Antes estaban quemados en LoginView.tsx.
--   * servicios_defecto_perfil: servicios que se crean con la empresa según su perfil (antes en
--     server/serviciosDefecto.ts). Incluye los de Legal, con CABYS verificados contra la API de Hacienda.
--   * casos_legales: juzgado, contraparte y honorarios pactados.
--   * actuaciones_caso: actuaciones, audiencias y plazos del expediente.
--   * facturas.idCaso y citas.idCaso: ligan comprobantes y citas a un caso.
--
-- IDEMPOTENTE: se puede aplicar más de una vez (tablas con IF NOT EXISTS, semillas con INSERT IGNORE que
-- no pisan lo ya configurado, columnas e índices solo si no existen, revisando information_schema).
-- Requiere casos_legales (2026-10-19-perfil-legal.sql), facturas, citas, servicios y cabys_sugeridos
-- (2026-11-26-hacienda-cabys-parametros.sql).
--
-- VERSIÓN PARA LA CONSOLA `mysql` (con DELIMITER). Generada a partir de 2026-12-04-legal-casos-primeros-pasos.sql; mismo contenido.
-- 2026-12-01-pacientes-actividad-receptor.sql.

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------------------------------------
-- Ayudantes: agregar columna / índice solo si no existen (se eliminan al terminar)
-- ---------------------------------------------------------------------------------------------------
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
DELIMITER ;

DELIMITER $$
CREATE PROCEDURE cc_agregar_indice(IN p_tabla VARCHAR(64), IN p_indice VARCHAR(64), IN p_columnas VARCHAR(200))
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_tabla AND INDEX_NAME = p_indice
  ) THEN
    SET @cc_sql = CONCAT('ALTER TABLE `', p_tabla, '` ADD INDEX `', p_indice, '` (', p_columnas, ')');
    PREPARE cc_st FROM @cc_sql;
    EXECUTE cc_st;
    DEALLOCATE PREPARE cc_st;
  END IF;
END$$
DELIMITER ;

-- ---------------------------------------------------------------------------------------------------
-- 1. Valores iniciales por perfil de empresa
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS perfiles_compania (
  perfil VARCHAR(30) NOT NULL PRIMARY KEY,
  ivaPorDefecto DECIMAL(5,2) NOT NULL,
  actividadEconomica VARCHAR(150) NULL,
  logoUrl VARCHAR(500) NULL,
  requiereConfirmacionCitas TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- IVA: salud y spa 4 % (los valores de siempre del registro); servicios jurídicos 13 %. Legal sin actividad:
-- cada despacho configura la suya (no se inventa un código).
INSERT IGNORE INTO perfiles_compania (perfil, ivaPorDefecto, actividadEconomica, logoUrl, requiereConfirmacionCitas) VALUES
  ('Fisioterapia', 4.00, '869001 (Fisioterapia)', 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?w=120', 0),
  ('Nutrición',    4.00, '851201 (Nutrición)',    'https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=120', 0),
  ('Ambas',        4.00, '869001 (Fisioterapia y Nutrición)', 'https://images.unsplash.com/photo-1505751172876-fa1923c5c528?w=120', 0),
  ('Spa',          4.00, 'Por definir (Spa/Bienestar)', 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?w=120', 1),
  ('Legal',       13.00, NULL, 'https://images.unsplash.com/photo-1505751172876-fa1923c5c528?w=120', 0);

-- ---------------------------------------------------------------------------------------------------
-- 2. Servicios por defecto por perfil
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS servicios_defecto_perfil (
  id INT AUTO_INCREMENT PRIMARY KEY,
  perfil VARCHAR(30) NOT NULL,
  orden INT NOT NULL DEFAULT 0,
  nombre VARCHAR(150) NOT NULL,
  precio DECIMAL(18,5) NOT NULL DEFAULT 0,
  porcentajeIva DECIMAL(5,2) NULL,
  duracionMinutos INT NOT NULL DEFAULT 0,
  codigoCabys VARCHAR(13) NULL,
  unidadMedida VARCHAR(20) NOT NULL DEFAULT 'Sp',
  precioVariable TINYINT(1) NOT NULL DEFAULT 0,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_servicios_defecto_perfil (perfil, nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Fisioterapia: Decreto Ejecutivo N°41691-S (arancel de honorarios mínimos). Nutrición: precio 0 porque el
-- arancel vigente no se pudo verificar; la empresa fija su tarifa. Legal: precio 0 / variable por la misma
-- razón (el despacho fija su tarifa); CABYS todos al 13 % (IVA del perfil).
INSERT IGNORE INTO servicios_defecto_perfil (perfil, orden, nombre, precio, porcentajeIva, duracionMinutos, codigoCabys, unidadMedida, precioVariable, activo) VALUES
  ('Fisioterapia', 1, 'Sesión de Fisioterapia Individual', 15400, NULL, 45, NULL, 'Sp', 0, 1),
  ('Fisioterapia', 2, 'Sesión de Fisioterapia Individual (plan 3+ veces/semana)', 12320, NULL, 45, NULL, 'Sp', 0, 1),
  ('Fisioterapia', 3, 'Sesión de Fisioterapia a Domicilio', 18500, NULL, 60, NULL, 'Sp', 0, 1),
  ('Fisioterapia', 4, 'Sesión de Fisioterapia Grupal (2-5 personas)', 10300, NULL, 45, NULL, 'Sp', 0, 1),
  ('Nutrición', 1, 'Consulta Nutricional de Primera Vez', 0, NULL, 45, NULL, 'Sp', 0, 1),
  ('Nutrición', 2, 'Consulta Nutricional de Seguimiento', 0, NULL, 30, NULL, 'Sp', 0, 1),
  ('Nutrición', 3, 'Asesoría Nutricional', 0, NULL, 30, NULL, 'Spe', 0, 1),
  -- "Ambas" = los de Fisioterapia seguidos de los de Nutrición.
  ('Ambas', 1, 'Sesión de Fisioterapia Individual', 15400, NULL, 45, NULL, 'Sp', 0, 1),
  ('Ambas', 2, 'Sesión de Fisioterapia Individual (plan 3+ veces/semana)', 12320, NULL, 45, NULL, 'Sp', 0, 1),
  ('Ambas', 3, 'Sesión de Fisioterapia a Domicilio', 18500, NULL, 60, NULL, 'Sp', 0, 1),
  ('Ambas', 4, 'Sesión de Fisioterapia Grupal (2-5 personas)', 10300, NULL, 45, NULL, 'Sp', 0, 1),
  ('Ambas', 5, 'Consulta Nutricional de Primera Vez', 0, NULL, 45, NULL, 'Sp', 0, 1),
  ('Ambas', 6, 'Consulta Nutricional de Seguimiento', 0, NULL, 30, NULL, 'Sp', 0, 1),
  ('Ambas', 7, 'Asesoría Nutricional', 0, NULL, 30, NULL, 'Spe', 0, 1),
  ('Legal', 1, 'Consulta legal', 0, NULL, 60, '8219900000000', 'Sp', 1, 1),
  ('Legal', 2, 'Honorarios profesionales', 0, NULL, 60, '8212000009900', 'Sp', 1, 1),
  ('Legal', 3, 'Representación en derecho civil / familia', 0, NULL, 60, '8212000000200', 'Sp', 1, 1),
  ('Legal', 4, 'Representación en derecho laboral', 0, NULL, 60, '8212000000400', 'Sp', 1, 1),
  ('Legal', 5, 'Representación en derecho penal', 0, NULL, 60, '8211000000000', 'Sp', 1, 1),
  ('Legal', 6, 'Representación en derecho comercial', 0, NULL, 60, '8212000000100', 'Sp', 1, 1),
  ('Legal', 7, 'Servicios notariales (escrituras, autenticaciones, certificaciones)', 0, NULL, 30, '8213000000000', 'Sp', 1, 1);

-- Si la migración ya se aplicó antes con 'Consulta legal' a precio fijo 0, pasa a precio variable.
UPDATE servicios_defecto_perfil SET precioVariable = 1 WHERE perfil = 'Legal' AND nombre = 'Consulta legal' AND precioVariable = 0 AND precio = 0;

-- Términos con que la interfaz nombra a la empresa y a sus clientes según el perfil.
CALL cc_agregar_columna('perfiles_compania', 'terminoEmpresa', 'VARCHAR(30) NULL');
CALL cc_agregar_columna('perfiles_compania', 'terminoPersona', 'VARCHAR(30) NULL');
CALL cc_agregar_columna('perfiles_compania', 'terminoPersonas', 'VARCHAR(30) NULL');

-- Solo Legal tiene términos propios; los demás perfiles conservan la interfaz de siempre (términos NULL).
-- Legal: solo se llenan los vacíos, lo que alguien ya ajustó en la BD no se pisa al re-aplicar.
UPDATE perfiles_compania SET terminoEmpresa = 'despacho', terminoPersona = 'cliente', terminoPersonas = 'clientes'
 WHERE perfil = 'Legal' AND terminoEmpresa IS NULL AND terminoPersona IS NULL AND terminoPersonas IS NULL;
-- Los demás perfiles quedan sin términos (limpia lo que una versión anterior de esta migración haya llenado).
UPDATE perfiles_compania SET terminoEmpresa = NULL, terminoPersona = NULL, terminoPersonas = NULL
 WHERE perfil <> 'Legal';

-- Spa con los valores que tenía el registro (LoginView) antes de existir esta tabla; corrige una versión
-- anterior de esta migración que los sembró distintos.
UPDATE perfiles_compania
   SET ivaPorDefecto = 4.00, actividadEconomica = 'Por definir (Spa/Bienestar)',
       logoUrl = 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?w=120', requiereConfirmacionCitas = 1
 WHERE perfil = 'Spa';

-- CABYS sugeridos del perfil Legal (los mismos de los servicios por defecto; IVA 13 %).
INSERT IGNORE INTO cabys_sugeridos (perfil, codigo, descripcion, impuesto, orden) VALUES
  ('Legal', '8219900000000', 'Consulta legal', 13, 10),
  ('Legal', '8212000009900', 'Honorarios profesionales', 13, 20),
  ('Legal', '8212000000200', 'Representación en derecho civil / familia', 13, 30),
  ('Legal', '8212000000400', 'Representación en derecho laboral', 13, 40),
  ('Legal', '8211000000000', 'Representación en derecho penal', 13, 50),
  ('Legal', '8212000000100', 'Representación en derecho comercial', 13, 60),
  ('Legal', '8213000000000', 'Servicios notariales (escrituras, autenticaciones, certificaciones)', 13, 70);

-- ---------------------------------------------------------------------------------------------------
-- 3. Casos legales: juzgado, contraparte y honorarios pactados
-- ---------------------------------------------------------------------------------------------------
CALL cc_agregar_columna('casos_legales', 'juzgado', "VARCHAR(150) NOT NULL DEFAULT ''");
CALL cc_agregar_columna('casos_legales', 'contraparte', "VARCHAR(150) NOT NULL DEFAULT ''");
CALL cc_agregar_columna('casos_legales', 'honorariosPactados', 'DECIMAL(18,5) NULL');

-- ---------------------------------------------------------------------------------------------------
-- 4. Actuaciones, audiencias y plazos del caso
-- ---------------------------------------------------------------------------------------------------
-- tipo: ACTUACION | AUDIENCIA | PLAZO. fecha es el día de la actuación o el vencimiento del plazo/audiencia.
CREATE TABLE IF NOT EXISTS actuaciones_caso (
  id INT AUTO_INCREMENT PRIMARY KEY,
  idCaso INT NOT NULL,
  tipo VARCHAR(12) NOT NULL DEFAULT 'ACTUACION',
  fecha VARCHAR(10) NOT NULL,
  hora VARCHAR(5) NULL,
  descripcion TEXT NOT NULL,
  cumplida TINYINT(1) NOT NULL DEFAULT 0,
  creadoPor INT NULL,
  creadoEn VARCHAR(50) NOT NULL,
  INDEX idx_actuaciones_caso (idCaso),
  INDEX idx_actuaciones_fecha (fecha),
  CONSTRAINT fk_actuaciones_caso_caso FOREIGN KEY (idCaso) REFERENCES casos_legales(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------------------------------
-- 5. Comprobantes y citas ligados a un caso
-- ---------------------------------------------------------------------------------------------------
CALL cc_agregar_columna('facturas', 'idCaso', 'INT NULL');
CALL cc_agregar_indice('facturas', 'idx_facturas_caso', '`idCaso`');
CALL cc_agregar_columna('citas', 'idCaso', 'INT NULL');

DROP PROCEDURE IF EXISTS cc_agregar_columna;
DROP PROCEDURE IF EXISTS cc_agregar_indice;
