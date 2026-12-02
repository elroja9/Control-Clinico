-- D-104 por código de tarifa de Hacienda. Se ejecuta a mano en la consola de MySQL.
-- Agrega la tarifa (porcentaje) a hacienda_catalogos y siembra el catálogo CODIGO_TARIFA_IVA
-- (Nota 8.1 de ANEXOS Y ESTRUCTURAS v4.4). El orden es el de las filas del reporte.
-- El ALTER TABLE falla si se corre dos veces (la columna ya existe); los INSERT IGNORE son idempotentes.
ALTER TABLE hacienda_catalogos ADD COLUMN tarifa DECIMAL(6,3) NULL;

INSERT IGNORE INTO hacienda_catalogos (tipo, codigo, descripcion, orden, activo, tarifa) VALUES
  ('CODIGO_TARIFA_IVA', '08', 'Tarifa general 13%', 10, 1, 13.000),
  ('CODIGO_TARIFA_IVA', '04', 'Tarifa reducida 4%', 20, 1, 4.000),
  ('CODIGO_TARIFA_IVA', '03', 'Tarifa reducida 2%', 30, 1, 2.000),
  ('CODIGO_TARIFA_IVA', '02', 'Tarifa reducida 1%', 40, 1, 1.000),
  ('CODIGO_TARIFA_IVA', '09', 'Tarifa reducida 0.5%', 50, 1, 0.500),
  ('CODIGO_TARIFA_IVA', '01', 'Tarifa 0% (Art. 32, num. 1, RLIVA)', 60, 1, 0.000),
  ('CODIGO_TARIFA_IVA', '10', 'Tarifa exenta', 70, 1, 0.000),
  ('CODIGO_TARIFA_IVA', '11', 'Tarifa 0% sin derecho a crédito', 80, 1, 0.000),
  ('CODIGO_TARIFA_IVA', '05', 'Transitorio 0%', 90, 1, 0.000),
  ('CODIGO_TARIFA_IVA', '06', 'Transitorio 4%', 100, 1, 4.000),
  ('CODIGO_TARIFA_IVA', '07', 'Transitorio 8%', 110, 1, 8.000);
