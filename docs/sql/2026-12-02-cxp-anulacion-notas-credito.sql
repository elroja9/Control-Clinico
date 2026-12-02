-- 2026-12-02: Cuentas por pagar — clave del comprobante, anulación de cuentas y abonos, y notas de
-- crédito del proveedor.
--   * cuentas_pagar.claveComprobante: clave de 50 dígitos de la factura electrónica del proveedor
--     (evita duplicados y respalda el crédito fiscal). NULL = compra sin comprobante electrónico.
--   * cuentas_pagar.anuladaEn / anuladaPor / motivoAnulacion: rastro de la anulación de la cuenta.
--   * cxp_pagos.anulado / anuladoEn / anuladoPor / motivoAnulacion: un abono revertido deja de contar.
--   * cxp_notas_credito: notas de crédito electrónicas del proveedor aplicadas a una cuenta; su IVA
--     se resta del crédito fiscal del D-104 (en el mes de la nota) y su base del D-101.
-- Se aplica a mano, una sola vez, en la consola de MySQL. Si algún ALTER da "Duplicate column name"
-- o "Duplicate key name", esa parte ya estaba aplicada: siga con la siguiente sentencia.
-- facturas_proveedor_correo.tipoDocumento (VARCHAR(2)) ya admite '03' (nota de crédito): no cambia.

ALTER TABLE cuentas_pagar
  ADD COLUMN claveComprobante CHAR(50) NULL,
  ADD COLUMN anuladaEn VARCHAR(40) NULL,
  ADD COLUMN anuladaPor VARCHAR(100) NULL,
  ADD COLUMN motivoAnulacion VARCHAR(255) NULL,
  ADD INDEX idx_cxp_clave (idCompania, claveComprobante);

ALTER TABLE cxp_pagos
  ADD COLUMN anulado TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN anuladoEn VARCHAR(40) NULL,
  ADD COLUMN anuladoPor VARCHAR(100) NULL,
  ADD COLUMN motivoAnulacion VARCHAR(255) NULL;

-- `fecha` es DATE: la API la devuelve como 'YYYY-MM-DD' con DATE_FORMAT, sin depender de cómo el
-- driver convierta las fechas.
CREATE TABLE IF NOT EXISTS cxp_notas_credito (
  id INT AUTO_INCREMENT PRIMARY KEY,
  idCompania INT NOT NULL,
  idCuentaPagar INT NOT NULL,
  claveComprobante CHAR(50) NOT NULL,
  numeroComprobante VARCHAR(100) NULL,
  fecha DATE NOT NULL,
  montoTotal DECIMAL(18,5) NOT NULL,
  ivaAcreditable DECIMAL(18,5) NOT NULL DEFAULT 0,
  montoAplicado DECIMAL(18,5) NOT NULL,
  saldoAFavor DECIMAL(18,5) NOT NULL DEFAULT 0,
  creadaEn VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_nc_prov_clave (idCompania, claveComprobante),
  KEY idx_nc_cuenta (idCuentaPagar)
) ENGINE=InnoDB;

-- Días hacia atrás que se leen del buzón de facturas de proveedor (parámetro obligatorio, entero >= 1).
INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('cxp_correo_dias_hacia_atras', '45', 'Días hacia atrás que se leen del buzón de facturas de proveedor (mínimo recomendado 45)');

-- Verificación (opcional): anular una compra de artículos registra un movimiento 'DEVOLUCION_COMPRA'.
-- Si la columna tipo es ENUM, debe incluir ese valor:
-- SHOW COLUMNS FROM movimientos_inventario LIKE 'tipo';
