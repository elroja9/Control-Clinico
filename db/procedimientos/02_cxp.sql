-- Cuentas por pagar: pagos, anulaciones, notas de crédito del proveedor y clasificación de bienes de capital.
-- Mismas reglas y mensajes que tenía server.ts. Sin transacciones propias (las maneja Node).

DROP PROCEDURE IF EXISTS sp_cxp_registrar_pago
-- @@
CREATE PROCEDURE sp_cxp_registrar_pago(
  IN p_idCompania INT,
  IN p_idCuentaPagar INT,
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
  DECLARE v_fechaRegistro DATE;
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
  CALL sp_validar_fecha_movimiento(p_fecha, p_hoy, 'Fecha del pago', v_dia);

  SELECT id, estado, fechaRegistro, saldoPendiente
    INTO v_id, v_estado, v_fechaRegistro, v_saldo
    FROM cuentas_pagar
   WHERE id = p_idCuentaPagar AND idCompania = p_idCompania
   FOR UPDATE;
  IF v_id IS NULL THEN
    CALL sp_error('E404', 'Cuenta por pagar no encontrada.');
  END IF;
  IF v_estado <> 'PENDIENTE' THEN
    CALL sp_error('E400', CONCAT('Esta cuenta ya está ', IF(v_estado = 'PAGADA', 'pagada', 'anulada'), '.'));
  END IF;
  IF v_dia < v_fechaRegistro THEN
    CALL sp_error('E400', CONCAT('La fecha del pago no puede ser anterior a la fecha de la factura (', DATE_FORMAT(v_fechaRegistro, '%Y-%m-%d'), ').'));
  END IF;
  CALL sp_normalizar_monto_abono(p_monto, v_saldo, v_monto);

  SET v_nuevoSaldo = ROUND(v_saldo - v_monto, 5);
  SET v_nuevoEstado = IF(v_nuevoSaldo <= 0, 'PAGADA', 'PENDIENTE');
  UPDATE cuentas_pagar SET saldoPendiente = v_nuevoSaldo, estado = v_nuevoEstado WHERE id = p_idCuentaPagar;
  INSERT INTO cxp_pagos (idCompania, idCuentaPagar, fecha, monto, medioPago, referencia, registradoPor, creadoEn)
  VALUES (p_idCompania, p_idCuentaPagar, v_dia, v_monto, p_medioPago, p_referencia, p_usuario, fn_iso_ahora());
  SET v_idPago = LAST_INSERT_ID();

  SELECT p_idCuentaPagar AS id, v_nuevoSaldo AS saldoPendiente, v_nuevoEstado AS estado,
         v_idPago AS idPago, DATE_FORMAT(v_dia, '%Y-%m-%d') AS fecha, v_monto AS monto,
         p_medioPago AS medioPago, p_referencia AS referencia, p_usuario AS registradoPor;
END
-- @@
DROP PROCEDURE IF EXISTS sp_cxp_anular_pago
-- @@
CREATE PROCEDURE sp_cxp_anular_pago(
  IN p_idCompania INT,
  IN p_idCuentaPagar INT,
  IN p_idPago INT,
  IN p_motivo VARCHAR(255),
  IN p_usuario VARCHAR(100)
)
BEGIN
  DECLARE v_motivo VARCHAR(255);
  DECLARE v_id INT DEFAULT NULL;
  DECLARE v_estado VARCHAR(12);
  DECLARE v_saldo DECIMAL(18,5);
  DECLARE v_idPago INT DEFAULT NULL;
  DECLARE v_anulado TINYINT;
  DECLARE v_montoPago DECIMAL(18,5);
  DECLARE v_nuevoSaldo DECIMAL(18,5);
  DECLARE v_ahora VARCHAR(30);

  SET @usuario_app = p_usuario;
  SET v_motivo = TRIM(p_motivo);
  IF v_motivo IS NULL OR CHAR_LENGTH(v_motivo) < 5 THEN
    CALL sp_error('E400', 'Indique el motivo de la anulación (entre 5 y 255 caracteres).');
  END IF;

  SELECT id, estado, saldoPendiente
    INTO v_id, v_estado, v_saldo
    FROM cuentas_pagar
   WHERE id = p_idCuentaPagar AND idCompania = p_idCompania
   FOR UPDATE;
  IF v_id IS NULL THEN
    CALL sp_error('E404', 'Cuenta por pagar no encontrada.');
  END IF;
  IF v_estado = 'ANULADA' THEN
    CALL sp_error('E400', 'La cuenta está anulada: sus pagos ya quedaron anulados con ella.');
  END IF;

  SELECT id, anulado, monto
    INTO v_idPago, v_anulado, v_montoPago
    FROM cxp_pagos
   WHERE id = p_idPago AND idCuentaPagar = p_idCuentaPagar AND idCompania = p_idCompania
   FOR UPDATE;
  IF v_idPago IS NULL THEN
    CALL sp_error('E404', 'Pago no encontrado en esta cuenta.');
  END IF;
  IF v_anulado <> 0 THEN
    CALL sp_error('E400', 'Ese pago ya está anulado.');
  END IF;

  SET v_nuevoSaldo = ROUND(v_saldo + v_montoPago, 5);
  SET v_ahora = fn_iso_ahora();
  UPDATE cxp_pagos SET anulado = 1, anuladoEn = v_ahora, anuladoPor = p_usuario, motivoAnulacion = v_motivo WHERE id = p_idPago;
  UPDATE cuentas_pagar SET saldoPendiente = v_nuevoSaldo, estado = 'PENDIENTE' WHERE id = p_idCuentaPagar;

  -- 1) la cuenta resultante, 2) el abono ya anulado (fila completa de cxp_pagos).
  SELECT p_idCuentaPagar AS id, v_nuevoSaldo AS saldoPendiente, 'PENDIENTE' AS estado;
  SELECT * FROM cxp_pagos WHERE id = p_idPago;
END
-- @@
DROP PROCEDURE IF EXISTS sp_cxp_anular
-- @@
CREATE PROCEDURE sp_cxp_anular(
  IN p_idCompania INT,
  IN p_idCuentaPagar INT,
  IN p_motivo VARCHAR(255),
  IN p_confirmar_periodo TINYINT,
  IN p_usuario VARCHAR(100)
)
BEGIN
  DECLARE v_motivo VARCHAR(255);
  DECLARE v_motivoPagos VARCHAR(255);
  DECLARE v_id INT DEFAULT NULL;
  DECLARE v_estado VARCHAR(12);
  DECLARE v_fechaRegistro DATE;
  DECLARE v_numeroFactura VARCHAR(100);
  DECLARE v_idNota INT DEFAULT NULL;
  DECLARE v_tipoPeriodo VARCHAR(4);
  DECLARE v_periodo VARCHAR(7);
  DECLARE v_ahora VARCHAR(30);
  DECLARE v_referencia VARCHAR(255);
  DECLARE v_bandeja INT DEFAULT 0;
  -- línea de la compra y su servicio
  DECLARE v_fin TINYINT DEFAULT 0;
  DECLARE v_idServicio INT;
  DECLARE v_cantidad DECIMAL(18,5);
  DECLARE v_nombreLinea VARCHAR(150);
  DECLARE v_existe INT;
  DECLARE v_stock DECIMAL(18,5);
  DECLARE v_stockResultante DECIMAL(18,5);
  DECLARE cur_lineas CURSOR FOR
    SELECT idServicio, cantidad, nombre FROM cuentas_pagar_lineas WHERE idCuentaPagar = p_idCuentaPagar ORDER BY id ASC;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_fin = 1;

  SET @usuario_app = p_usuario;
  SET v_motivo = TRIM(p_motivo);
  IF v_motivo IS NULL OR CHAR_LENGTH(v_motivo) < 5 THEN
    CALL sp_error('E400', 'Indique el motivo de la anulación (entre 5 y 255 caracteres).');
  END IF;

  SELECT id, estado, fechaRegistro, numeroFacturaProveedor
    INTO v_id, v_estado, v_fechaRegistro, v_numeroFactura
    FROM cuentas_pagar
   WHERE id = p_idCuentaPagar AND idCompania = p_idCompania
   FOR UPDATE;
  IF v_id IS NULL THEN
    CALL sp_error('E404', 'Cuenta por pagar no encontrada.');
  END IF;
  IF v_estado = 'ANULADA' THEN
    CALL sp_error('E400', 'Esta cuenta ya está anulada.');
  END IF;

  -- Con notas de crédito del proveedor aplicadas no se anula (Node muestra el texto completo para la clave NC_APLICADAS).
  SELECT id INTO v_idNota FROM cxp_notas_credito WHERE idCuentaPagar = p_idCuentaPagar AND idCompania = p_idCompania LIMIT 1 FOR UPDATE;
  IF v_idNota IS NOT NULL THEN
    CALL sp_error('E400', 'NC_APLICADAS');
  END IF;

  CALL sp_periodo_exigir(p_idCompania, v_fechaRegistro, p_confirmar_periodo, v_tipoPeriodo, v_periodo);

  SET v_ahora = fn_iso_ahora();
  SET v_referencia = CONCAT('Anulación de compra #', p_idCuentaPagar, ' (factura ', COALESCE(NULLIF(v_numeroFactura, ''), 'sin número'), ')');

  -- Inventario: la compra de artículos sumó stock; anularla lo resta, y solo si todavía hay.
  -- (La lectura del servicio es un agregado: nunca dispara el NOT FOUND que corta el cursor.)
  SET v_fin = 0;
  OPEN cur_lineas;
  bucle: LOOP
    FETCH cur_lineas INTO v_idServicio, v_cantidad, v_nombreLinea;
    IF v_fin = 1 THEN
      LEAVE bucle;
    END IF;
    SELECT COUNT(*), COALESCE(MAX(stock), 0)
      INTO v_existe, v_stock
      FROM servicios
     WHERE id_servicio = v_idServicio AND idCompania = p_idCompania
     FOR UPDATE;
    IF v_existe = 0 OR v_stock < v_cantidad THEN
      CALL sp_error('E409', CONCAT('STOCK|', LEFT(v_nombreLinea, 60), '|', fn_fmt_monto(v_stock), '|', fn_fmt_monto(v_cantidad)));
    END IF;
    SET v_stockResultante = v_stock - v_cantidad;
    UPDATE servicios SET stock = v_stockResultante WHERE id_servicio = v_idServicio;
    INSERT INTO movimientos_inventario (idCompania, idServicio, tipo, cantidad, stockResultante, referencia, notas, creadoPor, creadoEn)
    VALUES (p_idCompania, v_idServicio, 'DEVOLUCION_COMPRA', -v_cantidad, v_stockResultante, v_referencia, v_motivo, p_usuario, v_ahora);
  END LOOP;
  CLOSE cur_lineas;

  SET v_motivoPagos = LEFT(CONCAT('Anulación de la cuenta: ', v_motivo), 255);
  UPDATE cxp_pagos
     SET anulado = 1, anuladoEn = v_ahora, anuladoPor = p_usuario, motivoAnulacion = v_motivoPagos
   WHERE idCuentaPagar = p_idCuentaPagar AND idCompania = p_idCompania AND anulado = 0;
  UPDATE cuentas_pagar
     SET estado = 'ANULADA', saldoPendiente = 0, anuladaEn = v_ahora, anuladaPor = p_usuario, motivoAnulacion = v_motivo
   WHERE id = p_idCuentaPagar;
  -- El comprobante del correo vuelve a la bandeja para poder importar el XML corregido.
  UPDATE facturas_proveedor_correo
     SET estado = 'PENDIENTE', idCuentaPagar = NULL, procesadoEn = NULL
   WHERE idCompania = p_idCompania AND idCuentaPagar = p_idCuentaPagar;
  SET v_bandeja = ROW_COUNT();

  SELECT (v_bandeja > 0) AS bandejaRestaurada, v_tipoPeriodo AS periodoCerradoTipo, v_periodo AS periodoCerradoPeriodo;
END
-- @@
DROP PROCEDURE IF EXISTS sp_cxp_aplicar_nota_credito
-- @@
CREATE PROCEDURE sp_cxp_aplicar_nota_credito(
  IN p_idCompania INT,
  IN p_idFacturaCorreo INT,
  IN p_identificacionProveedor VARCHAR(30),
  IN p_claveReferencia VARCHAR(50),
  IN p_consecutivoOriginal VARCHAR(100),
  IN p_claveNota VARCHAR(50),
  IN p_numeroComprobante VARCHAR(100),
  IN p_fecha VARCHAR(10),
  IN p_montoNota DECIMAL(18,5),
  IN p_ivaLineas DECIMAL(18,5),
  IN p_confirmar_periodo TINYINT,
  IN p_usuario VARCHAR(100)
)
BEGIN
  DECLARE v_fecha DATE DEFAULT NULL;
  DECLARE v_tipoPeriodo VARCHAR(4);
  DECLARE v_periodo VARCHAR(7);
  DECLARE v_idCorreo INT DEFAULT NULL;
  DECLARE v_estadoCorreo VARCHAR(12);
  DECLARE v_idProveedor INT DEFAULT NULL;
  DECLARE v_idLock INT DEFAULT NULL;
  DECLARE v_id INT DEFAULT NULL;
  DECLARE v_idProveedorCuenta INT;
  DECLARE v_estado VARCHAR(12);
  DECLARE v_saldo DECIMAL(18,5);
  DECLARE v_iva DECIMAL(18,5);
  DECLARE v_idDuplicada INT DEFAULT NULL;
  DECLARE v_ivaNota DECIMAL(18,5);
  DECLARE v_saldoPositivo DECIMAL(18,5);
  DECLARE v_aplicado DECIMAL(18,5);
  DECLARE v_saldoAFavor DECIMAL(18,5);
  DECLARE v_nuevoSaldo DECIMAL(18,5);
  DECLARE v_ahora VARCHAR(30);

  SET @usuario_app = p_usuario;
  IF p_claveNota IS NULL OR TRIM(p_claveNota) = '' THEN
    CALL sp_error('E400', 'La nota de crédito no trae una clave válida de 50 dígitos.');
  END IF;
  IF p_fecha IS NOT NULL AND p_fecha REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    SET v_fecha = fn_fecha_real(p_fecha);
  END IF;
  IF v_fecha IS NULL OR DATE_FORMAT(v_fecha, '%Y-%m-%d') <> p_fecha THEN
    CALL sp_error('E400', 'El XML trae una fecha de emisión inválida.');
  END IF;

  CALL sp_periodo_exigir(p_idCompania, v_fecha, p_confirmar_periodo, v_tipoPeriodo, v_periodo);

  -- Comprobante de la bandeja de correo: de esta empresa y todavía PENDIENTE.
  IF p_idFacturaCorreo IS NOT NULL THEN
    SELECT id, estado INTO v_idCorreo, v_estadoCorreo
      FROM facturas_proveedor_correo
     WHERE id = p_idFacturaCorreo AND idCompania = p_idCompania
     FOR UPDATE;
    IF v_idCorreo IS NULL THEN
      CALL sp_error('E404', 'El comprobante no existe en la bandeja.');
    END IF;
    IF v_estadoCorreo <> 'PENDIENTE' THEN
      CALL sp_error('E409', 'Ese comprobante ya había sido procesado.');
    END IF;
  END IF;

  -- Proveedor por identificación (solo dígitos). Node muestra el texto completo para SIN_PROVEEDOR.
  SELECT id INTO v_idProveedor
    FROM proveedores
   WHERE idCompania = p_idCompania
     AND REGEXP_REPLACE(identificacion, '[^0-9]', '') = (CONVERT(p_identificacionProveedor USING utf8mb4) COLLATE utf8mb4_general_ci)
   ORDER BY id ASC
   LIMIT 1;
  IF v_idProveedor IS NULL THEN
    CALL sp_error('E400', 'SIN_PROVEEDOR');
  END IF;
  SELECT id INTO v_idLock FROM proveedores WHERE id = v_idProveedor FOR UPDATE;

  -- La factura original: por su clave; si esa no está guardada (compra tecleada sin clave), por el
  -- consecutivo del mismo proveedor. Primero las no anuladas.
  SELECT id, idProveedor, estado, saldoPendiente, ivaAcreditable
    INTO v_id, v_idProveedorCuenta, v_estado, v_saldo, v_iva
    FROM cuentas_pagar
   WHERE idCompania = p_idCompania
     AND claveComprobante = (CONVERT(p_claveReferencia USING utf8mb4) COLLATE utf8mb4_general_ci)
   ORDER BY (estado = 'ANULADA') ASC, id DESC
   LIMIT 1
   FOR UPDATE;
  IF v_id IS NULL THEN
    SELECT id, idProveedor, estado, saldoPendiente, ivaAcreditable
      INTO v_id, v_idProveedorCuenta, v_estado, v_saldo, v_iva
      FROM cuentas_pagar
     WHERE idCompania = p_idCompania AND idProveedor = v_idProveedor
       AND numeroFacturaProveedor = (CONVERT(p_consecutivoOriginal USING utf8mb4) COLLATE utf8mb4_general_ci)
     ORDER BY (estado = 'ANULADA') ASC, id DESC
     LIMIT 1
     FOR UPDATE;
  END IF;
  IF v_id IS NULL THEN
    CALL sp_error('E404', 'SIN_FACTURA');
  END IF;
  IF v_idProveedorCuenta <> v_idProveedor THEN
    CALL sp_error('E400', 'La factura original pertenece a otro proveedor distinto del emisor de la nota de crédito.');
  END IF;
  IF v_estado = 'ANULADA' THEN
    CALL sp_error('E400', 'La factura original está anulada: no se puede aplicarle una nota de crédito.');
  END IF;
  SELECT id INTO v_idDuplicada
    FROM cxp_notas_credito
   WHERE idCompania = p_idCompania AND claveComprobante = (CONVERT(p_claveNota USING utf8mb4) COLLATE utf8mb4_general_ci)
   LIMIT 1
   FOR UPDATE;
  IF v_idDuplicada IS NOT NULL THEN
    CALL sp_error('E409', 'NOTA_DUPLICADA');
  END IF;

  -- Solo se resta IVA del crédito fiscal si la factura original lo había dado.
  SET v_ivaNota = IF(v_iva > 0, COALESCE(p_ivaLineas, 0), 0);
  SET v_saldoPositivo = GREATEST(0, v_saldo);
  SET v_aplicado = ROUND(LEAST(v_saldoPositivo, p_montoNota), 5);
  SET v_saldoAFavor = ROUND(p_montoNota - v_aplicado, 5);
  SET v_nuevoSaldo = ROUND(v_saldoPositivo - v_aplicado, 5);
  SET v_ahora = fn_iso_ahora();

  UPDATE cuentas_pagar SET saldoPendiente = v_nuevoSaldo, estado = IF(v_nuevoSaldo <= 0, 'PAGADA', 'PENDIENTE') WHERE id = v_id;
  INSERT INTO cxp_notas_credito (idCompania, idCuentaPagar, claveComprobante, numeroComprobante, fecha, montoTotal, ivaAcreditable, montoAplicado, saldoAFavor, creadaEn)
  VALUES (p_idCompania, v_id, p_claveNota, p_numeroComprobante, v_fecha, p_montoNota, v_ivaNota, v_aplicado, v_saldoAFavor, v_ahora);
  IF p_idFacturaCorreo IS NOT NULL THEN
    UPDATE facturas_proveedor_correo
       SET estado = 'IMPORTADA', idCuentaPagar = v_id, motivoDescarte = NULL, procesadoEn = v_ahora
     WHERE id = p_idFacturaCorreo AND idCompania = p_idCompania;
  END IF;

  SELECT v_id AS idCuentaPagar, v_idProveedor AS idProveedor, v_aplicado AS montoAplicado,
         v_saldoAFavor AS saldoAFavor, v_nuevoSaldo AS nuevoSaldo,
         v_tipoPeriodo AS periodoCerradoTipo, v_periodo AS periodoCerradoPeriodo;
END
-- @@
DROP PROCEDURE IF EXISTS sp_cxp_clasificar_bien
-- @@
CREATE PROCEDURE sp_cxp_clasificar_bien(
  IN p_idCompania INT,
  IN p_idCuentaPagar INT,
  IN p_esBienCapital TINYINT,
  IN p_idCategoriaActivo INT,
  IN p_fechaInicioUso VARCHAR(10),
  IN p_confirmar_periodo TINYINT,
  IN p_usuario VARCHAR(100)
)
BEGIN
  DECLARE v_id INT DEFAULT NULL;
  DECLARE v_estado VARCHAR(12);
  DECLARE v_fechaRegistro DATE;
  DECLARE v_esBienActual TINYINT;
  DECLARE v_inicioUsoActual DATE;
  DECLARE v_idCategoria INT DEFAULT NULL;
  DECLARE v_inicioNuevo DATE DEFAULT NULL;
  DECLARE v_texto VARCHAR(10);
  DECLARE v_desde DATE;
  DECLARE v_anioTexto VARCHAR(4);
  DECLARE v_periodoCerrado VARCHAR(4) DEFAULT NULL;

  SET @usuario_app = p_usuario;
  SELECT id, estado, fechaRegistro, esBienCapital, fechaInicioUso
    INTO v_id, v_estado, v_fechaRegistro, v_esBienActual, v_inicioUsoActual
    FROM cuentas_pagar
   WHERE id = p_idCuentaPagar AND idCompania = p_idCompania
   FOR UPDATE;
  IF v_id IS NULL THEN
    CALL sp_error('E404', 'Cuenta por pagar no encontrada.');
  END IF;
  IF v_estado = 'ANULADA' THEN
    CALL sp_error('E400', 'Una cuenta anulada no se puede clasificar.');
  END IF;

  IF p_esBienCapital IS NOT NULL AND p_esBienCapital <> 0 THEN
    -- Con la marca: la categoría debe existir y estar activa, y la fecha de inicio de uso (por omisión
    -- la de la factura) debe ser una fecha real.
    IF p_idCategoriaActivo IS NOT NULL THEN
      SELECT id INTO v_idCategoria FROM activos_categorias WHERE id = p_idCategoriaActivo AND activo = 1;
    END IF;
    IF v_idCategoria IS NULL THEN
      CALL sp_error('E400', 'Seleccione una categoría de activo válida y activa para el bien de capital.');
    END IF;
    SET v_texto = NULLIF(TRIM(p_fechaInicioUso), '');
    IF v_texto IS NULL THEN
      SET v_inicioNuevo = v_fechaRegistro;
    ELSEIF v_texto REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
      SET v_inicioNuevo = fn_fecha_real(v_texto);
    END IF;
    IF v_inicioNuevo IS NULL OR DATE_FORMAT(v_inicioNuevo, '%Y-%m-%d') <> COALESCE(v_texto, DATE_FORMAT(v_fechaRegistro, '%Y-%m-%d')) THEN
      CALL sp_error('E400', 'La fecha de inicio de uso debe tener el formato AAAA-MM-DD y ser una fecha real.');
    END IF;
  END IF;

  -- Primer año del D-101 que cambia: el de la compra o el de inicio de uso (antes o después de editar).
  SET v_desde = LEAST(
    v_fechaRegistro,
    COALESCE(v_inicioNuevo, v_fechaRegistro),
    IF(v_esBienActual <> 0, COALESCE(v_inicioUsoActual, v_fechaRegistro), v_fechaRegistro)
  );
  SET v_anioTexto = DATE_FORMAT(v_desde, '%Y');
  SELECT MIN(periodo) INTO v_periodoCerrado
    FROM cierres_fiscales
   WHERE idCompania = p_idCompania AND tipo = 'D101'
     AND periodo >= (CONVERT(v_anioTexto USING utf8mb4) COLLATE utf8mb4_general_ci);
  IF v_periodoCerrado IS NOT NULL AND (p_confirmar_periodo IS NULL OR p_confirmar_periodo = 0) THEN
    CALL sp_error('E409P', CONCAT('BIEN|', v_periodoCerrado));
  END IF;

  IF p_esBienCapital IS NOT NULL AND p_esBienCapital <> 0 THEN
    UPDATE cuentas_pagar SET esBienCapital = 1, idCategoriaActivo = v_idCategoria, fechaInicioUso = v_inicioNuevo
     WHERE id = p_idCuentaPagar AND idCompania = p_idCompania;
  ELSE
    UPDATE cuentas_pagar SET esBienCapital = 0, idCategoriaActivo = NULL, fechaInicioUso = NULL
     WHERE id = p_idCuentaPagar AND idCompania = p_idCompania;
  END IF;

  SELECT v_periodoCerrado AS periodoDepreciacionCerrado;
END
-- @@
