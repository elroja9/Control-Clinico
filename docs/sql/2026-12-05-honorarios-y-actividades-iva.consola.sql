-- 2026-12-05: honorarios por modalidad en los casos y IVA sugerido por actividad económica.
--   * modalidades_honorarios: catálogo de cómo se cobra un caso (monto pactado, por consultoría, ad honorem).
--     'calculo' indica cómo se calcula lo por facturar: MONTO (monto pactado), CONSULTA (cada consulta
--     completada) o SIN_COBRO.
--   * casos_legales: modalidadHonorarios (NULL = como hasta ahora, monto) y honorariosIncluyenIva.
--   * actividades_iva: porcentaje de IVA sugerido según el código de actividad; gana el prefijo más largo.
--
-- IDEMPOTENTE: tablas con IF NOT EXISTS, semillas con INSERT IGNORE (no pisan lo ya configurado) y
-- columnas solo si no existen. Requiere casos_legales y haberse aplicado 2026-12-04-legal-casos-primeros-pasos.sql.
-- VERSIÓN PARA LA CONSOLA `mysql` (con DELIMITER). Generada a partir de 2026-12-05-honorarios-y-actividades-iva.sql; mismo contenido.

SET NAMES utf8mb4;

-- Ayudante (el de 2026-12-04 se elimina al terminar, por eso se vuelve a definir)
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

-- ---------------------------------------------------------------------------------------------------
-- Modalidades de honorarios
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS modalidades_honorarios (
  codigo      VARCHAR(20)  NOT NULL,
  nombre      VARCHAR(60)  NOT NULL,
  descripcion VARCHAR(200) NOT NULL DEFAULT '',
  calculo     VARCHAR(12)  NOT NULL,
  orden       INT          NOT NULL DEFAULT 0,
  activo      TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (codigo),
  CONSTRAINT chk_modalidades_honorarios_calculo CHECK (calculo IN ('MONTO', 'CONSULTA', 'SIN_COBRO'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO modalidades_honorarios (codigo, nombre, descripcion, calculo, orden, activo) VALUES
  ('MONTO_FIJO',  'Monto pactado',   'Se pacta un monto total por el caso.',                            'MONTO',     1, 1),
  ('CONSULTORIA', 'Por consultoría', 'Se cobra cada consulta; el monto es la tarifa por consulta.',     'CONSULTA',  2, 1),
  ('AD_HONOREM',  'Ad honorem',      'Sin cobro de honorarios.',                                        'SIN_COBRO', 3, 1);

CALL cc_agregar_columna('casos_legales', 'modalidadHonorarios', 'VARCHAR(20) NULL');
CALL cc_agregar_columna('casos_legales', 'honorariosIncluyenIva', 'TINYINT(1) NOT NULL DEFAULT 1');

-- ---------------------------------------------------------------------------------------------------
-- IVA sugerido por actividad económica (prefijo del código de actividad)
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS actividades_iva (
  prefijo      VARCHAR(6)   NOT NULL,
  descripcion  VARCHAR(150) NOT NULL,
  porcentajeIva DECIMAL(5,2) NOT NULL,
  activo       TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (prefijo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO actividades_iva (prefijo, descripcion, porcentajeIva, activo) VALUES
  ('86',   'Salud humana',           4,  1),
  ('6910', 'Actividades jurídicas', 13, 1);

DROP PROCEDURE IF EXISTS cc_agregar_columna;
