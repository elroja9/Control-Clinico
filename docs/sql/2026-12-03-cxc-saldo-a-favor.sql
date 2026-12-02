-- 2026-12-03: Cuentas por cobrar — saldo a favor de los clientes.
--   * saldos_favor_clientes: crédito real del cliente. Nace al anular una factura cuya cuenta por
--     cobrar ya tenía abonos (origen 'ANULACION') o cuando una Nota de Crédito supera lo que el
--     cliente debía (origen 'NOTA_CREDITO'). Se puede aplicar a otra factura pendiente del mismo
--     cliente o devolver. estado: 'DISPONIBLE' | 'AGOTADO' | 'REVERTIDO' (la nota que lo originó
--     fue rechazada por Hacienda y nadie lo había usado).
--   * saldos_favor_movimientos: cada aplicación ('APLICACION', con su abono en cxc_pagos) o
--     devolución ('DEVOLUCION') que consume el saldo.
--   * parametros_sistema.cxc_medio_pago_saldo_favor: medio de pago (catálogo MEDIO_PAGO) con que se
--     registra en la cuenta por cobrar un abono hecho con saldo a favor.
-- Se aplica a mano, una sola vez, en la consola de MySQL (solo CREATE TABLE IF NOT EXISTS e INSERT
-- IGNORE: se puede volver a correr sin problema). Fechas como texto, igual que el resto de la BD:
-- 'YYYY-MM-DD' para días y ISO para instantes.
-- Las anulaciones hechas ANTES de esta migración no generaron saldo a favor: si alguna cuenta anulada
-- tiene abonos, regístrelo con su contador (SELECT * FROM cuentas_cobrar c WHERE estado = 'ANULADA'
-- AND EXISTS (SELECT 1 FROM cxc_pagos p WHERE p.idCuentaCobrar = c.id);).

CREATE TABLE IF NOT EXISTS saldos_favor_clientes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  idCompania INT NOT NULL,
  idPaciente INT NOT NULL,
  origen VARCHAR(20) NOT NULL,
  idFacturaOrigen INT NULL,
  idCuentaCobrarOrigen INT NULL,
  monto DECIMAL(18,5) NOT NULL,
  saldoDisponible DECIMAL(18,5) NOT NULL,
  estado VARCHAR(12) NOT NULL DEFAULT 'DISPONIBLE',
  creadoEn VARCHAR(40) NOT NULL,
  creadoPor VARCHAR(100) NULL,
  KEY idx_saldo_favor_cliente (idCompania, idPaciente),
  KEY idx_saldo_favor_origen (idFacturaOrigen)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS saldos_favor_movimientos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  idCompania INT NOT NULL,
  idSaldoFavor INT NOT NULL,
  tipo VARCHAR(12) NOT NULL,
  monto DECIMAL(18,5) NOT NULL,
  fecha VARCHAR(10) NOT NULL,
  idCuentaCobrar INT NULL,
  idPagoCxc INT NULL,
  medioPago VARCHAR(2) NULL,
  referencia VARCHAR(150) NULL,
  registradoPor VARCHAR(100) NULL,
  creadoEn VARCHAR(40) NOT NULL,
  KEY idx_saldo_favor_mov (idSaldoFavor)
) ENGINE=InnoDB;

INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('cxc_medio_pago_saldo_favor', '99', 'Medio de pago (catálogo MEDIO_PAGO) con que se registra en la cuenta por cobrar un abono hecho con saldo a favor del cliente');

-- Corrección de medios de pago históricos de los abonos (CxC y CxP).
-- Antes los abonos usaban una lista interna: '03' = Transferencia/SINPE y '04' = Cheque. En el
-- catálogo de Hacienda (MEDIO_PAGO) '03' es Cheque y '04' es Transferencia – depósito bancario, así
-- que los abonos viejos se mostrarían con el medio cambiado. Se intercambian SOLO los abonos viejos
-- (registradoPor IS NULL: el código anterior nunca guardaba quién lo registró; el nuevo siempre lo
-- guarda) y UNA sola vez: la marca en parametros_sistema impide que una segunda corrida los revierta.
UPDATE cxc_pagos p
  JOIN (SELECT 1 AS pendiente FROM DUAL
        WHERE NOT EXISTS (SELECT 1 FROM parametros_sistema WHERE clave = 'migracion_medios_pago_abonos_2026_12')) m
  SET p.medioPago = CASE p.medioPago WHEN '03' THEN '04' WHEN '04' THEN '03' END
  WHERE p.registradoPor IS NULL AND p.medioPago IN ('03', '04');

UPDATE cxp_pagos p
  JOIN (SELECT 1 AS pendiente FROM DUAL
        WHERE NOT EXISTS (SELECT 1 FROM parametros_sistema WHERE clave = 'migracion_medios_pago_abonos_2026_12')) m
  SET p.medioPago = CASE p.medioPago WHEN '03' THEN '04' WHEN '04' THEN '03' END
  WHERE p.registradoPor IS NULL AND p.medioPago IN ('03', '04');

INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('migracion_medios_pago_abonos_2026_12', 'aplicada', 'Marca: los medios de pago de abonos viejos ya se pasaron al catálogo de Hacienda (no borrar)');
