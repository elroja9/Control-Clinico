-- Cuentas por cobrar y saldo a favor de los clientes: abonos, anulación de la cuenta de una factura,
-- efecto de las Notas de Crédito/Débito, aplicación y devolución del saldo a favor.
-- Mismas reglas y mensajes que tenía server.ts. Sin transacciones propias (las maneja Node).

DROP PROCEDURE IF EXISTS sp_saldo_favor_crear
-- @@
CREATE PROCEDURE sp_saldo_favor_crear(
  IN p_idCompania INT,
  IN p_idPaciente INT,
  IN p_origen VARCHAR(20),
  IN p_idFacturaOrigen INT,
  IN p_idCuentaCobrarOrigen INT,
  IN p_monto DECIMAL(18,5),
  IN p_usuario VARCHAR(100),
  OUT p_id INT
)
BEGIN
  -- Registra un saldo a favor DISPONIBLE (dentro de la transacción de quien lo origina).
  DECLARE v_monto DECIMAL(18,5);
  SET v_monto = ROUND(p_monto, 5);
  INSERT INTO saldos_favor_clientes (idCompania, idPaciente, origen, idFacturaOrigen, idCuentaCobrarOrigen, monto, saldoDisponible, estado, creadoEn, creadoPor)
  VALUES (p_idCompania, p_idPaciente, p_origen, p_idFacturaOrigen, p_idCuentaCobrarOrigen, v_monto, v_monto, 'DISPONIBLE', fn_iso_ahora(), p_usuario);
  SET p_id = LAST_INSERT_ID();
END
-- @@
DROP PROCEDURE IF EXISTS sp_cxc_registrar_pago
-- @@
CREATE PROCEDURE sp_cxc_registrar_pago(
  IN p_idCompania INT,
  IN p_idCuentaCobrar INT,
  IN p_monto DECIMAL(18,5),
  IN p_medioPago VARCHAR(4),
  IN p_referencia VARCHAR(150),
  IN p_fecha VARCHAR(10),
  IN p_hoy VARCHAR(10),
  IN p_usuario VARCHAR(100)
)
BEGIN
  DECLARE v_dia DATE;
  DECLARE v_id INT DEFAULT NULL;
  DECLARE v_estado VARCHAR(12);
  DECLARE v_fechaEmision DATE;
  DECLARE v_saldo DECIMAL(18,5);
  DECLARE v_monto DECIMAL(18,5);
  DECLARE v_nuevoSaldo DECIMAL(18,5);
  DECLARE v_nuevoEstado VARCHAR(12);
  DECLARE v_idPago INT;

  SET @usuario_app = p_usuario;
  IF p_monto IS NULL OR p_monto <= 0 THEN
    CALL sp_error('E400', 'El monto del abono debe ser mayor a cero.');
  END IF;
  CALL sp_validar_medio_pago(p_medioPago);
  CALL sp_validar_fecha_movimiento(p_fecha, p_hoy, 'Fecha del abono', v_dia);

  SELECT id, estado, fechaEmision, saldoPendiente
    INTO v_id, v_estado, v_fechaEmision, v_saldo
    FROM cuentas_cobrar
   WHERE id = p_idCuentaCobrar AND idCompania = p_idCompania
   FOR UPDATE;
  IF v_id IS NULL THEN
    CALL sp_error('E404', 'Cuenta por cobrar no encontrada.');
  END IF;
  IF v_estado <> 'PENDIENTE' THEN
    CALL sp_error('E400', CONCAT('Esta cuenta ya está ', IF(v_estado = 'PAGADA', 'pagada', 'anulada'), '.'));
  END IF;
  IF v_dia < v_fechaEmision THEN
    CALL sp_error('E400', CONCAT('Fecha del abono: La fecha no puede ser anterior a la fecha de la factura (', DATE_FORMAT(v_fechaEmision, '%Y-%m-%d'), ').'));
  END IF;
  CALL sp_normalizar_monto_abono(p_monto, v_saldo, v_monto);

  SET v_nuevoSaldo = ROUND(v_saldo - v_monto, 5);
  SET v_nuevoEstado = IF(v_nuevoSaldo <= 0, 'PAGADA', 'PENDIENTE');
  UPDATE cuentas_cobrar SET saldoPendiente = v_nuevoSaldo, estado = v_nuevoEstado WHERE id = p_idCuentaCobrar;
  INSERT INTO cxc_pagos (idCompania, idCuentaCobrar, fecha, monto, medioPago, referencia, registradoPor, creadoEn)
  VALUES (p_idCompania, p_idCuentaCobrar, v_dia, v_monto, p_medioPago, p_referencia, p_usuario, fn_iso_ahora());
  SET v_idPago = LAST_INSERT_ID();

  SELECT p_idCuentaCobrar AS id, v_nuevoSaldo AS saldoPendiente, v_nuevoEstado AS estado,
         v_idPago AS idPago, DATE_FORMAT(v_dia, '%Y-%m-%d') AS fecha, v_monto AS monto,
         p_medioPago AS medioPago, p_referencia AS referencia, p_usuario AS registradoPor;
END
-- @@
DROP PROCEDURE IF EXISTS sp_cxc_anular_por_factura
-- @@
CREATE PROCEDURE sp_cxc_anular_por_factura(
  IN p_idCompania INT,
  IN p_idFactura INT,
  IN p_usuario VARCHAR(100)
)
BEGIN
  -- Parte de CxC de anular una factura: la cuenta (pendiente o ya pagada) pasa a ANULADA con saldo 0. Los
  -- abonos siguen registrados (el dinero sí entró) pero ya no tienen factura que cubrir: su suma queda
  -- como saldo a favor del cliente. Si la cuenta no existe o ya estaba anulada no hace nada.
  DECLARE v_idCuenta INT DEFAULT NULL;
  DECLARE v_estado VARCHAR(12);
  DECLARE v_idPaciente INT;
  DECLARE v_cobrado DECIMAL(18,5) DEFAULT 0;
  DECLARE v_idSaldo INT DEFAULT NULL;

  SET @usuario_app = p_usuario;
  SELECT id, estado, idPaciente
    INTO v_idCuenta, v_estado, v_idPaciente
    FROM cuentas_cobrar
   WHERE idFactura = p_idFactura AND idCompania = p_idCompania
   LIMIT 1
   FOR UPDATE;
  IF v_idCuenta IS NOT NULL AND v_estado <> 'ANULADA' THEN
    UPDATE cuentas_cobrar SET estado = 'ANULADA', saldoPendiente = 0 WHERE id = v_idCuenta;
    SELECT GREATEST(0, ROUND(COALESCE(SUM(monto), 0), 5)) INTO v_cobrado FROM cxc_pagos WHERE idCuentaCobrar = v_idCuenta;
    IF v_cobrado > 0 THEN
      CALL sp_saldo_favor_crear(p_idCompania, v_idPaciente, 'ANULACION', p_idFactura, v_idCuenta, v_cobrado, p_usuario, v_idSaldo);
    END IF;
  ELSE
    SET v_cobrado = 0;
  END IF;

  SELECT v_idCuenta AS idCuenta, v_cobrado AS saldoFavor, v_idSaldo AS idSaldoFavor;
END
-- @@
DROP PROCEDURE IF EXISTS sp_cxc_aplicar_credito_nota
-- @@
CREATE PROCEDURE sp_cxc_aplicar_credito_nota(
  IN p_idCompania INT,
  IN p_idFactura INT,
  IN p_idPaciente INT,
  IN p_idNota INT,
  IN p_monto DECIMAL(18,5),
  IN p_usuario VARCHAR(100)
)
BEGIN
  -- Efecto de una Nota de Crédito sobre la cuenta por cobrar de la factura: solo una cuenta PENDIENTE se
  -- rebaja, y solo hasta su saldo (el total baja lo mismo, así nunca queda por debajo de lo ya cobrado). Lo
  -- acreditado de más (o todo si la cuenta ya estaba PAGADA) es dinero del cliente: se registra como saldo
  -- a favor (origen NOTA_CREDITO). Una cuenta ANULADA o inexistente no cambia.
  DECLARE v_idCuenta INT DEFAULT NULL;
  DECLARE v_total DECIMAL(18,5);
  DECLARE v_saldo DECIMAL(18,5);
  DECLARE v_estado VARCHAR(12);
  DECLARE v_monto DECIMAL(18,5);
  DECLARE v_saldoPositivo DECIMAL(18,5);
  DECLARE v_aplicado DECIMAL(18,5);
  DECLARE v_nuevoSaldo DECIMAL(18,5);
  DECLARE v_saldoAFavor DECIMAL(18,5) DEFAULT 0;
  DECLARE v_idSaldo INT DEFAULT NULL;

  SET @usuario_app = p_usuario;
  SELECT id, montoTotal, saldoPendiente, estado
    INTO v_idCuenta, v_total, v_saldo, v_estado
    FROM cuentas_cobrar
   WHERE idFactura = p_idFactura AND idCompania = p_idCompania
   LIMIT 1
   FOR UPDATE;

  IF v_idCuenta IS NOT NULL AND v_estado <> 'ANULADA' THEN
    SET v_monto = GREATEST(0, ROUND(p_monto, 5));
    IF v_estado = 'PAGADA' THEN
      SET v_saldoAFavor = v_monto;
    ELSE
      SET v_saldoPositivo = GREATEST(0, v_saldo);
      SET v_aplicado = ROUND(LEAST(v_saldoPositivo, v_monto), 5);
      SET v_nuevoSaldo = ROUND(v_saldoPositivo - v_aplicado, 5);
      SET v_saldoAFavor = ROUND(v_monto - v_aplicado, 5);
      UPDATE cuentas_cobrar
         SET montoTotal = GREATEST(0, ROUND(v_total - v_aplicado, 5)),
             saldoPendiente = v_nuevoSaldo,
             estado = IF(v_nuevoSaldo <= 0, 'PAGADA', 'PENDIENTE')
       WHERE id = v_idCuenta;
    END IF;
    IF v_saldoAFavor > 0 THEN
      CALL sp_saldo_favor_crear(p_idCompania, p_idPaciente, 'NOTA_CREDITO', p_idNota, v_idCuenta, v_saldoAFavor, p_usuario, v_idSaldo);
    END IF;
  END IF;

  SELECT v_saldoAFavor AS saldoAFavor, v_idCuenta AS idCuenta, v_idSaldo AS idSaldoFavor;
END
-- @@
DROP PROCEDURE IF EXISTS sp_cxc_aplicar_debito_nota
-- @@
CREATE PROCEDURE sp_cxc_aplicar_debito_nota(
  IN p_idCompania INT,
  IN p_idFactura INT,
  IN p_idPaciente INT,
  IN p_consecutivo VARCHAR(40),
  IN p_plazoCredito INT,
  IN p_hoy VARCHAR(10),
  IN p_monto DECIMAL(18,5),
  IN p_usuario VARCHAR(100)
)
BEGIN
  -- Efecto de una Nota de Débito sobre la cuenta por cobrar de la factura a crédito: suma al total y al
  -- saldo (una cuenta ya PAGADA vuelve a PENDIENTE: el paciente vuelve a deber) y, si la factura nunca
  -- tuvo cuenta, se le crea una. Una cuenta ANULADA no cambia.
  DECLARE v_idCuenta INT DEFAULT NULL;
  DECLARE v_total DECIMAL(18,5);
  DECLARE v_saldo DECIMAL(18,5);
  DECLARE v_estado VARCHAR(12);
  DECLARE v_emision DATE;

  SET @usuario_app = p_usuario;
  SELECT id, montoTotal, saldoPendiente, estado
    INTO v_idCuenta, v_total, v_saldo, v_estado
    FROM cuentas_cobrar
   WHERE idFactura = p_idFactura AND idCompania = p_idCompania
   LIMIT 1
   FOR UPDATE;

  IF p_monto IS NOT NULL AND p_monto > 0 THEN
    IF v_idCuenta IS NULL THEN
      SET v_emision = fn_fecha_real(p_hoy);
      INSERT INTO cuentas_cobrar (idCompania, idFactura, facturaConsecutivo, idPaciente, fechaEmision, fechaVencimiento, plazoDias, montoTotal, saldoPendiente, estado, creadaEn)
      VALUES (p_idCompania, p_idFactura, p_consecutivo, p_idPaciente, v_emision,
              DATE_ADD(v_emision, INTERVAL COALESCE(p_plazoCredito, 0) DAY), p_plazoCredito,
              ROUND(p_monto, 5), ROUND(p_monto, 5), 'PENDIENTE', fn_iso_ahora());
      SET v_idCuenta = LAST_INSERT_ID();
    ELSEIF v_estado <> 'ANULADA' THEN
      UPDATE cuentas_cobrar
         SET montoTotal = ROUND(v_total + p_monto, 5), saldoPendiente = ROUND(v_saldo + p_monto, 5), estado = 'PENDIENTE'
       WHERE id = v_idCuenta;
    END IF;
  END IF;

  SELECT v_idCuenta AS idCuenta;
END
-- @@
DROP PROCEDURE IF EXISTS sp_saldo_favor_aplicar
-- @@
CREATE PROCEDURE sp_saldo_favor_aplicar(
  IN p_idCompania INT,
  IN p_idSaldo INT,
  IN p_idCuentaCobrar INT,
  IN p_monto DECIMAL(18,5),
  IN p_hoy VARCHAR(10),
  IN p_usuario VARCHAR(100)
)
BEGIN
  -- Aplica (parte de) un saldo a favor como abono de una cuenta por cobrar PENDIENTE del mismo cliente.
  -- El medio de pago del abono sale del parámetro cxc_medio_pago_saldo_favor (validado contra el catálogo).
  DECLARE v_medio VARCHAR(500) DEFAULT NULL;
  DECLARE v_existe INT DEFAULT 0;
  DECLARE v_dia DATE;
  DECLARE v_referencia VARCHAR(150);
  DECLARE v_idSaldo INT DEFAULT NULL;
  DECLARE v_estadoSaldo VARCHAR(12);
  DECLARE v_idPacienteSaldo INT;
  DECLARE v_disponible DECIMAL(18,5);
  DECLARE v_idCuenta INT DEFAULT NULL;
  DECLARE v_estadoCuenta VARCHAR(12);
  DECLARE v_idPacienteCuenta INT;
  DECLARE v_saldoCuenta DECIMAL(18,5);
  DECLARE v_usaTodo TINYINT;
  DECLARE v_aplicado DECIMAL(18,5);
  DECLARE v_nuevoSaldoCuenta DECIMAL(18,5);
  DECLARE v_nuevoEstadoCuenta VARCHAR(12);
  DECLARE v_nuevoDisponible DECIMAL(18,5);
  DECLARE v_nuevoEstadoSaldo VARCHAR(12);
  DECLARE v_idPago INT;
  DECLARE v_idMov INT;
  DECLARE v_ahora VARCHAR(30);

  SET @usuario_app = p_usuario;
  IF p_monto IS NULL OR p_monto <= 0 THEN
    CALL sp_error('E400', 'El monto a aplicar debe ser mayor a cero.');
  END IF;

  SELECT valor INTO v_medio FROM parametros_sistema WHERE clave = 'cxc_medio_pago_saldo_favor';
  SET v_medio = TRIM(v_medio);
  IF v_medio IS NULL OR v_medio = '' THEN
    CALL sp_error('E503', 'Falta configurar el parámetro del sistema «cxc_medio_pago_saldo_favor».');
  END IF;
  SELECT COUNT(*) INTO v_existe
    FROM hacienda_catalogos
   WHERE tipo = 'MEDIO_PAGO' AND activo = 1
     AND codigo = (CONVERT(v_medio USING utf8mb4) COLLATE utf8mb4_general_ci);
  IF v_existe = 0 THEN
    CALL sp_error('E503', CONCAT('El parámetro «cxc_medio_pago_saldo_favor» (', LEFT(v_medio, 20), ') no es un medio de pago del catálogo de Hacienda.'));
  END IF;
  SET v_referencia = CONCAT('Saldo a favor #', p_idSaldo);
  SET v_dia = fn_fecha_real(p_hoy);

  SELECT id, estado, idPaciente, saldoDisponible
    INTO v_idSaldo, v_estadoSaldo, v_idPacienteSaldo, v_disponible
    FROM saldos_favor_clientes
   WHERE id = p_idSaldo AND idCompania = p_idCompania
   FOR UPDATE;
  IF v_idSaldo IS NULL THEN
    CALL sp_error('E404', 'Saldo a favor no encontrado.');
  END IF;
  IF v_estadoSaldo <> 'DISPONIBLE' THEN
    CALL sp_error('E400', CONCAT('Este saldo a favor ya está ', IF(v_estadoSaldo = 'AGOTADO', 'agotado', 'revertido'), '.'));
  END IF;

  SELECT id, estado, idPaciente, saldoPendiente
    INTO v_idCuenta, v_estadoCuenta, v_idPacienteCuenta, v_saldoCuenta
    FROM cuentas_cobrar
   WHERE id = p_idCuentaCobrar AND idCompania = p_idCompania
   FOR UPDATE;
  IF v_idCuenta IS NULL THEN
    CALL sp_error('E404', 'Cuenta por cobrar no encontrada.');
  END IF;
  IF v_estadoCuenta <> 'PENDIENTE' THEN
    CALL sp_error('E400', CONCAT('Esta cuenta ya está ', IF(v_estadoCuenta = 'PAGADA', 'pagada', 'anulada'), '.'));
  END IF;
  IF v_idPacienteCuenta <> v_idPacienteSaldo THEN
    CALL sp_error('E400', 'El saldo a favor solo se puede aplicar a facturas del mismo cliente.');
  END IF;

  -- Monto a aplicar: sin superar el saldo a favor ni el saldo de la cuenta; máximo 2 decimales salvo que
  -- cubra exactamente uno de los dos saldos (que pueden traer 5 decimales).
  SET v_usaTodo = (ABS(p_monto - v_disponible) < 0.005);
  IF v_usaTodo = 0 AND p_monto > v_disponible THEN
    CALL sp_error('E400', CONCAT('El monto (₡', fn_fmt_monto(p_monto), ') supera el saldo a favor disponible (₡', fn_fmt_monto(v_disponible), ').'));
  END IF;
  IF v_usaTodo = 1 OR ABS(p_monto - v_saldoCuenta) < 0.005 THEN
    SET v_aplicado = LEAST(v_disponible, v_saldoCuenta);
  ELSE
    CALL sp_normalizar_monto_abono(p_monto, v_saldoCuenta, v_aplicado);
  END IF;

  SET v_nuevoSaldoCuenta = ROUND(v_saldoCuenta - v_aplicado, 5);
  SET v_nuevoEstadoCuenta = IF(v_nuevoSaldoCuenta <= 0, 'PAGADA', 'PENDIENTE');
  SET v_nuevoDisponible = ROUND(v_disponible - v_aplicado, 5);
  SET v_nuevoEstadoSaldo = IF(v_nuevoDisponible <= 0, 'AGOTADO', 'DISPONIBLE');
  SET v_ahora = fn_iso_ahora();

  UPDATE cuentas_cobrar SET saldoPendiente = v_nuevoSaldoCuenta, estado = v_nuevoEstadoCuenta WHERE id = p_idCuentaCobrar;
  INSERT INTO cxc_pagos (idCompania, idCuentaCobrar, fecha, monto, medioPago, referencia, registradoPor, creadoEn)
  VALUES (p_idCompania, p_idCuentaCobrar, v_dia, v_aplicado, v_medio, v_referencia, p_usuario, v_ahora);
  SET v_idPago = LAST_INSERT_ID();
  UPDATE saldos_favor_clientes SET saldoDisponible = v_nuevoDisponible, estado = v_nuevoEstadoSaldo WHERE id = p_idSaldo;
  INSERT INTO saldos_favor_movimientos (idCompania, idSaldoFavor, tipo, monto, fecha, idCuentaCobrar, idPagoCxc, medioPago, referencia, registradoPor, creadoEn)
  VALUES (p_idCompania, p_idSaldo, 'APLICACION', v_aplicado, v_dia, p_idCuentaCobrar, v_idPago, v_medio, v_referencia, p_usuario, v_ahora);
  SET v_idMov = LAST_INSERT_ID();

  SELECT p_idSaldo AS idSaldo, v_nuevoDisponible AS saldoDisponible, v_nuevoEstadoSaldo AS estadoSaldo,
         p_idCuentaCobrar AS idCuenta, v_nuevoSaldoCuenta AS saldoPendiente, v_nuevoEstadoCuenta AS estadoCuenta,
         v_idPago AS idPago, DATE_FORMAT(v_dia, '%Y-%m-%d') AS fecha, v_aplicado AS monto,
         v_medio AS medioPago, v_referencia AS referencia, p_usuario AS registradoPor, v_idMov AS idMovimiento;
END
-- @@
DROP PROCEDURE IF EXISTS sp_saldo_favor_devolver
-- @@
CREATE PROCEDURE sp_saldo_favor_devolver(
  IN p_idCompania INT,
  IN p_idSaldo INT,
  IN p_monto DECIMAL(18,5),
  IN p_medioPago VARCHAR(4),
  IN p_referencia VARCHAR(150),
  IN p_fecha VARCHAR(10),
  IN p_hoy VARCHAR(10),
  IN p_usuario VARCHAR(100)
)
BEGIN
  -- Devuelve (parte de) un saldo a favor al cliente fuera del sistema: solo deja registrado cuánto, cómo y cuándo.
  DECLARE v_dia DATE;
  DECLARE v_idSaldo INT DEFAULT NULL;
  DECLARE v_estado VARCHAR(12);
  DECLARE v_disponible DECIMAL(18,5);
  DECLARE v_devuelto DECIMAL(18,5);
  DECLARE v_nuevoDisponible DECIMAL(18,5);
  DECLARE v_nuevoEstado VARCHAR(12);
  DECLARE v_idMov INT;

  SET @usuario_app = p_usuario;
  IF p_monto IS NULL OR p_monto <= 0 THEN
    CALL sp_error('E400', 'El monto a devolver debe ser mayor a cero.');
  END IF;
  CALL sp_validar_medio_pago(p_medioPago);
  CALL sp_validar_fecha_movimiento(p_fecha, p_hoy, 'Fecha de la devolución', v_dia);

  SELECT id, estado, saldoDisponible
    INTO v_idSaldo, v_estado, v_disponible
    FROM saldos_favor_clientes
   WHERE id = p_idSaldo AND idCompania = p_idCompania
   FOR UPDATE;
  IF v_idSaldo IS NULL THEN
    CALL sp_error('E404', 'Saldo a favor no encontrado.');
  END IF;
  IF v_estado <> 'DISPONIBLE' THEN
    CALL sp_error('E400', CONCAT('Este saldo a favor ya está ', IF(v_estado = 'AGOTADO', 'agotado', 'revertido'), '.'));
  END IF;

  IF ABS(p_monto - v_disponible) < 0.005 THEN
    SET v_devuelto = v_disponible;
  ELSEIF p_monto > v_disponible THEN
    CALL sp_error('E400', CONCAT('La devolución (₡', fn_fmt_monto(p_monto), ') no puede superar el saldo a favor disponible (₡', fn_fmt_monto(v_disponible), ').'));
  ELSEIF ABS(p_monto * 100 - ROUND(p_monto * 100)) > 0.000001 THEN
    CALL sp_error('E400', 'La devolución admite como máximo 2 decimales.');
  ELSE
    SET v_devuelto = p_monto;
  END IF;

  SET v_nuevoDisponible = ROUND(v_disponible - v_devuelto, 5);
  SET v_nuevoEstado = IF(v_nuevoDisponible <= 0, 'AGOTADO', 'DISPONIBLE');
  UPDATE saldos_favor_clientes SET saldoDisponible = v_nuevoDisponible, estado = v_nuevoEstado WHERE id = p_idSaldo;
  INSERT INTO saldos_favor_movimientos (idCompania, idSaldoFavor, tipo, monto, fecha, medioPago, referencia, registradoPor, creadoEn)
  VALUES (p_idCompania, p_idSaldo, 'DEVOLUCION', v_devuelto, v_dia, p_medioPago, p_referencia, p_usuario, fn_iso_ahora());
  SET v_idMov = LAST_INSERT_ID();

  SELECT p_idSaldo AS idSaldo, v_nuevoDisponible AS saldoDisponible, v_nuevoEstado AS estadoSaldo,
         v_idMov AS idMovimiento, DATE_FORMAT(v_dia, '%Y-%m-%d') AS fecha, v_devuelto AS monto,
         p_medioPago AS medioPago, p_referencia AS referencia, p_usuario AS registradoPor;
END
-- @@
DROP PROCEDURE IF EXISTS sp_saldo_favor_revertir_nota
-- @@
CREATE PROCEDURE sp_saldo_favor_revertir_nota(
  IN p_idCompania INT,
  IN p_idNota INT,
  IN p_usuario VARCHAR(100)
)
BEGIN
  -- Una Nota de Crédito ya aplicada que Hacienda termina rechazando: el saldo a favor que generó queda sin
  -- respaldo. Si nadie lo ha usado se revierte; si ya se aplicó o se devolvió en parte, se deja (EN_USO).
  DECLARE v_cantidad INT DEFAULT 0;
  DECLARE v_monto DECIMAL(18,5) DEFAULT 0;
  DECLARE v_enUso INT DEFAULT 0;
  DECLARE v_resultado VARCHAR(12);

  SET @usuario_app = p_usuario;
  SELECT COUNT(*),
         COALESCE(SUM(monto), 0),
         COALESCE(SUM(NOT (estado = 'DISPONIBLE' AND ABS(saldoDisponible - monto) < 0.000005)), 0)
    INTO v_cantidad, v_monto, v_enUso
    FROM saldos_favor_clientes
   WHERE origen = 'NOTA_CREDITO' AND idFacturaOrigen = p_idNota AND idCompania = p_idCompania AND estado <> 'REVERTIDO'
   FOR UPDATE;

  IF v_cantidad = 0 THEN
    SET v_resultado = 'SIN_SALDO';
  ELSE
    UPDATE saldos_favor_clientes
       SET estado = 'REVERTIDO', saldoDisponible = 0
     WHERE origen = 'NOTA_CREDITO' AND idFacturaOrigen = p_idNota AND idCompania = p_idCompania
       AND estado = 'DISPONIBLE' AND ABS(saldoDisponible - monto) < 0.000005;
    SET v_resultado = IF(v_enUso > 0, 'EN_USO', 'REVERTIDO');
  END IF;

  SELECT v_resultado AS resultado, v_monto AS monto;
END
-- @@
