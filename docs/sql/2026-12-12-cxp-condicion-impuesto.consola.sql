-- 2026-12-12 (versión para la consola `mysql`): igual que 2026-12-12-cxp-condicion-impuesto.sql,
-- pero con DELIMITER para que el cliente de consola no corte el procedimiento en cada ';'.
-- Agrega cuentas_pagar.condicionImpuesto VARCHAR(2) NULL (01 crédito de IVA, 02 parcial, 03 bien de capital,
-- 04 sin crédito fiscal) y clasifica las cuentas existentes: '03' si es bien de capital, '01' si tiene IVA
-- acreditable, si no '04' (solo donde condicionImpuesto IS NULL).
-- APLICAR ANTES de desplegar el código. IDEMPOTENTE: se puede ejecutar varias veces.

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

CALL cc_agregar_columna('cuentas_pagar', 'condicionImpuesto', 'VARCHAR(2) NULL');

DROP PROCEDURE IF EXISTS cc_agregar_columna;

-- Relleno de las existentes
UPDATE cuentas_pagar
   SET condicionImpuesto = CASE
         WHEN esBienCapital = 1 THEN '03'
         WHEN ivaAcreditable > 0 THEN '01'
         ELSE '04'
       END
 WHERE condicionImpuesto IS NULL;

-- Verificación (solo SELECT): la columna debe existir y no debe quedar ninguna cuenta sin clasificar.
SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas_pagar' AND COLUMN_NAME = 'condicionImpuesto';
SELECT condicionImpuesto, COUNT(*) AS cuentas FROM cuentas_pagar GROUP BY condicionImpuesto ORDER BY condicionImpuesto;
