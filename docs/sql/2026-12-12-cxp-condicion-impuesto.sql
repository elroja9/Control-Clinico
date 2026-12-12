-- 2026-12-12: condición de impuesto de las cuentas por pagar.
--   * cuentas_pagar.condicionImpuesto VARCHAR(2) NULL: cómo se trató el IVA de la compra al registrarla.
--       01 genera crédito de IVA (todo acreditable)   02 crédito parcial   03 bien de capital   04 gasto sin crédito fiscal
--     NULL = cuenta anterior a esta migración (el relleno de abajo la clasifica).
--   * Relleno de las cuentas existentes (solo donde condicionImpuesto IS NULL): '03' si es bien de capital,
--     '01' si tiene IVA acreditable, si no '04'.
--
-- APLICAR ANTES de desplegar el código (el servidor también funciona sin la columna: simplemente no la guarda).
-- IDEMPOTENTE: la columna se agrega solo si no existe y el relleno solo toca filas sin clasificar.
-- SQL plano (sin DELIMITER): se aplica TAL CUAL por mysql2 con multipleStatements: true. En la consola
-- `mysql` use docs/sql/2026-12-12-cxp-condicion-impuesto.consola.sql.
-- Requiere la tabla cuentas_pagar con esBienCapital (docs/sql de bienes de capital).

SET NAMES utf8mb4;

-- cuentas_pagar.condicionImpuesto
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `cuentas_pagar` ADD COLUMN `condicionImpuesto` VARCHAR(2) NULL', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas_pagar' AND COLUMN_NAME = 'condicionImpuesto');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;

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
