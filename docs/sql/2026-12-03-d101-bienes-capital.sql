-- D-101: bienes de capital (activos depreciables). Se ejecuta a mano en la consola de MySQL.
-- El CREATE TABLE y los INSERT IGNORE son idempotentes; el ALTER TABLE falla si se corre dos veces
-- porque las columnas ya existen (en ese caso ya está aplicado).

-- Categorías de activos con su tasa de depreciación anual de línea recta (porcentaje por año).
-- IMPORTANTE: las tasas sembradas son una referencia basada en el Anexo 2 del Reglamento a la Ley
-- del Impuesto sobre la Renta; DEBEN SER VERIFICADAS POR EL CONTADOR de la empresa (según su
-- actividad y el tipo de bien) y se pueden editar directamente en esta tabla.
CREATE TABLE IF NOT EXISTS activos_categorias (
  id INT NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(120) NOT NULL,
  tasaDepreciacionAnual DECIMAL(6,3) NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  orden INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT IGNORE INTO activos_categorias (id, nombre, tasaDepreciacionAnual, activo, orden) VALUES
  (1, 'Equipo médico y de laboratorio', 10.000, 1, 10),
  (2, 'Mobiliario y equipo de oficina', 10.000, 1, 20),
  (3, 'Equipo de cómputo', 10.000, 1, 30),
  (4, 'Vehículos', 10.000, 1, 40),
  (5, 'Edificios y mejoras', 2.000, 1, 50);

-- Clasificación de una cuenta por pagar como bien de capital: deja de deducirse completa en el año
-- de la compra y se deprecia desde fechaInicioUso (NULL = la fecha de la factura).
ALTER TABLE cuentas_pagar
  ADD COLUMN esBienCapital TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN idCategoriaActivo INT NULL,
  ADD COLUMN fechaInicioUso VARCHAR(10) NULL;
