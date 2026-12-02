-- Utilidades compartidas por los procedimientos financieros.
-- Convenciones (ver docs/procedimientos-almacenados.md):
--   * Ningún procedimiento abre ni cierra transacciones: la transacción la maneja Node.
--   * Los errores se señalan con SQLSTATE '45000' y MESSAGE_TEXT = '<CODIGO>|<mensaje>' donde CODIGO es
--     E400, E403, E404, E409, E409P (período fiscal cerrado: requiere confirmación) o E503.
--   * Al comparar una columna con una variable de texto se fuerza la collation de la variable
--     (CONVERT ... COLLATE) para evitar "Illegal mix of collations" entre tablas de collations distintas.
-- El separador entre sentencias es una línea que contiene solo "-- @@" (lo lee scripts/instalar-procedimientos.mjs).

DROP FUNCTION IF EXISTS fn_fmt_monto
-- @@
CREATE FUNCTION fn_fmt_monto(p_valor DECIMAL(20,5)) RETURNS VARCHAR(30)
  DETERMINISTIC NO SQL
BEGIN
  -- 100.50000 -> '100.5'; 100.00000 -> '100' (como lo mostraba el texto de los errores en Node).
  DECLARE v_texto VARCHAR(30);
  SET v_texto = COALESCE(CAST(p_valor AS CHAR), '0');
  IF LOCATE('.', v_texto) > 0 THEN
    SET v_texto = TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM v_texto));
  END IF;
  RETURN v_texto;
END
-- @@
DROP FUNCTION IF EXISTS fn_iso_ahora
-- @@
CREATE FUNCTION fn_iso_ahora() RETURNS VARCHAR(30)
  NOT DETERMINISTIC NO SQL
BEGIN
  -- Instante actual en UTC con el mismo formato que Date.toISOString() ('2026-12-03T15:04:05.123Z').
  DECLARE v_ahora DATETIME(3);
  SET v_ahora = UTC_TIMESTAMP(3);
  RETURN CONCAT(DATE_FORMAT(v_ahora, '%Y-%m-%dT%H:%i:%s'), '.', LPAD(MICROSECOND(v_ahora) DIV 1000, 3, '0'), 'Z');
END
-- @@
DROP FUNCTION IF EXISTS fn_periodo_fiscal_cerrado
-- @@
CREATE FUNCTION fn_periodo_fiscal_cerrado(p_idCompania INT, p_fecha DATE) RETURNS VARCHAR(4)
  NOT DETERMINISTIC READS SQL DATA
BEGIN
  -- 'D104' si el mes de la fecha ya tiene el D-104 cerrado, 'D101' si el año tiene el D-101 cerrado
  -- (el D-104 tiene prioridad); NULL si el período está abierto.
  DECLARE v_tipo VARCHAR(4) DEFAULT NULL;
  IF p_fecha IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT CASE WHEN SUM(tipo = 'D104') > 0 THEN 'D104' WHEN SUM(tipo = 'D101') > 0 THEN 'D101' ELSE NULL END
    INTO v_tipo
    FROM cierres_fiscales
   WHERE idCompania = p_idCompania
     AND ((tipo = 'D104' AND periodo = (CONVERT(DATE_FORMAT(p_fecha, '%Y-%m') USING utf8mb4) COLLATE utf8mb4_general_ci))
       OR (tipo = 'D101' AND periodo = (CONVERT(DATE_FORMAT(p_fecha, '%Y') USING utf8mb4) COLLATE utf8mb4_general_ci)));
  RETURN v_tipo;
END
-- @@
DROP PROCEDURE IF EXISTS sp_error
-- @@
CREATE PROCEDURE sp_error(IN p_codigo VARCHAR(8), IN p_mensaje VARCHAR(500))
BEGIN
  -- MESSAGE_TEXT admite máximo 128 caracteres y solo acepta variables o literales (no expresiones).
  DECLARE v_texto VARCHAR(255);
  SET v_texto = LEFT(CONCAT(p_codigo, '|', p_mensaje), 128);
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_texto;
END
-- @@
DROP PROCEDURE IF EXISTS sp_periodo_exigir
-- @@
CREATE PROCEDURE sp_periodo_exigir(
  IN p_idCompania INT,
  IN p_fecha DATE,
  IN p_confirmar TINYINT,
  OUT p_tipo VARCHAR(4),
  OUT p_periodo VARCHAR(7)
)
BEGIN
  -- Si la fecha cae en un período fiscal cerrado y no se confirmó, señala E409P|<tipo>|<período>.
  -- Con confirmación devuelve en p_tipo / p_periodo el período cerrado para que Node avise.
  SET p_tipo = fn_periodo_fiscal_cerrado(p_idCompania, p_fecha);
  SET p_periodo = NULL;
  IF p_tipo IS NOT NULL THEN
    SET p_periodo = IF(p_tipo = 'D104', DATE_FORMAT(p_fecha, '%Y-%m'), DATE_FORMAT(p_fecha, '%Y'));
    IF p_confirmar IS NULL OR p_confirmar = 0 THEN
      CALL sp_error('E409P', CONCAT(p_tipo, '|', p_periodo));
    END IF;
  END IF;
END
-- @@
DROP PROCEDURE IF EXISTS sp_validar_medio_pago
-- @@
CREATE PROCEDURE sp_validar_medio_pago(IN p_medio VARCHAR(20))
BEGIN
  -- El medio de pago debe existir y estar activo en el catálogo MEDIO_PAGO de Hacienda.
  DECLARE v_existe INT DEFAULT 0;
  IF p_medio IS NULL OR TRIM(p_medio) = '' THEN
    CALL sp_error('E400', 'Indique un medio de pago válido del catálogo de Hacienda.');
  END IF;
  SELECT COUNT(*) INTO v_existe
    FROM hacienda_catalogos
   WHERE tipo = 'MEDIO_PAGO' AND activo = 1
     AND codigo = (CONVERT(p_medio USING utf8mb4) COLLATE utf8mb4_general_ci);
  IF v_existe = 0 THEN
    CALL sp_error('E400', 'Indique un medio de pago válido del catálogo de Hacienda.');
  END IF;
END
-- @@
DROP FUNCTION IF EXISTS fn_fecha_real
-- @@
CREATE FUNCTION fn_fecha_real(p_texto VARCHAR(10)) RETURNS DATE
DETERMINISTIC NO SQL
BEGIN
  -- 'AAAA-MM-DD' → DATE, o NULL si no es una fecha real (2026-02-30, 2026-13-45...). No usa
  -- STR_TO_DATE: en modo estricto, dentro de un procedimiento, una fecha imposible lanza el error 1411
  -- de MySQL en vez de devolver NULL, y el usuario vería ese mensaje técnico en lugar del nuestro.
  DECLARE v_anio INT;
  DECLARE v_mes INT;
  DECLARE v_dia INT;
  DECLARE v_primero DATE;
  IF p_texto IS NULL OR p_texto NOT REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RETURN NULL;
  END IF;
  SET v_anio = CAST(SUBSTRING(p_texto, 1, 4) AS UNSIGNED);
  SET v_mes = CAST(SUBSTRING(p_texto, 6, 2) AS UNSIGNED);
  SET v_dia = CAST(SUBSTRING(p_texto, 9, 2) AS UNSIGNED);
  IF v_anio < 1000 OR v_mes < 1 OR v_mes > 12 OR v_dia < 1 THEN
    RETURN NULL;
  END IF;
  SET v_primero = MAKEDATE(v_anio, 1) + INTERVAL (v_mes - 1) MONTH;
  IF v_dia > DAY(LAST_DAY(v_primero)) THEN
    RETURN NULL;
  END IF;
  RETURN v_primero + INTERVAL (v_dia - 1) DAY;
END
-- @@
DROP PROCEDURE IF EXISTS sp_validar_fecha_movimiento
-- @@
CREATE PROCEDURE sp_validar_fecha_movimiento(
  IN p_fecha VARCHAR(10),
  IN p_hoy VARCHAR(10),
  IN p_etiqueta VARCHAR(40),
  OUT p_dia DATE
)
BEGIN
  -- Fecha 'AAAA-MM-DD' real y no futura. p_hoy es la fecha de Costa Rica que envía Node (no se usa la
  -- zona horaria del servidor de MySQL). p_etiqueta encabeza el mensaje ("Fecha del pago").
  DECLARE v_dia DATE DEFAULT NULL;
  IF p_fecha IS NULL OR p_fecha NOT REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    CALL sp_error('E400', CONCAT(p_etiqueta, ': La fecha debe tener el formato AAAA-MM-DD y ser una fecha real.'));
  END IF;
  SET v_dia = fn_fecha_real(p_fecha);
  IF v_dia IS NULL OR DATE_FORMAT(v_dia, '%Y-%m-%d') <> p_fecha THEN
    CALL sp_error('E400', CONCAT(p_etiqueta, ': La fecha debe tener el formato AAAA-MM-DD y ser una fecha real.'));
  END IF;
  IF p_fecha > p_hoy THEN
    CALL sp_error('E400', CONCAT(p_etiqueta, ': La fecha no puede ser futura.'));
  END IF;
  SET p_dia = v_dia;
END
-- @@
DROP PROCEDURE IF EXISTS sp_normalizar_monto_abono
-- @@
CREATE PROCEDURE sp_normalizar_monto_abono(
  IN p_monto DECIMAL(18,5),
  IN p_saldo DECIMAL(18,5),
  OUT p_resultado DECIMAL(18,5)
)
BEGIN
  -- Un monto igual al saldo (por menos de medio céntimo) es el pago total y usa el saldo exacto (puede
  -- traer 5 decimales). Cualquier otro abono: positivo, sin superar el saldo y con máximo 2 decimales.
  IF p_monto IS NULL OR p_monto <= 0 THEN
    CALL sp_error('E400', 'El monto del abono debe ser mayor a cero.');
  ELSEIF ABS(p_monto - p_saldo) < 0.005 THEN
    SET p_resultado = p_saldo;
  ELSEIF p_monto > p_saldo THEN
    CALL sp_error('E400', CONCAT('El abono (₡', fn_fmt_monto(p_monto), ') no puede superar el saldo pendiente (₡', fn_fmt_monto(p_saldo), ').'));
  ELSEIF ABS(p_monto * 100 - ROUND(p_monto * 100)) > 0.000001 THEN
    CALL sp_error('E400', 'El abono admite como máximo 2 decimales.');
  ELSE
    SET p_resultado = p_monto;
  END IF;
END
-- @@
