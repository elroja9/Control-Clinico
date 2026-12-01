-- Unidades de medida de Hacienda en BD y verificación de CABYS contra el catálogo oficial.
-- Idempotente: solo INSERT IGNORE (sin procedimientos ni DELIMITER); se puede correr varias veces.
-- No agrega columnas: qué unidades son «de servicio» se lee de parametros_sistema
-- (hacienda_unidades_servicio); el resto de las unidades del catálogo son de mercancía/genéricas.

-- Nota 15 de ANEXOS Y ESTRUCTURAS_V4.4: unidades de servicio, más «Unid» (bienes y servicios).
INSERT IGNORE INTO hacienda_catalogos (tipo, codigo, descripcion, orden, activo) VALUES
  ('UNIDAD_MEDIDA', 'Sp', 'Servicios profesionales', 10, 1),
  ('UNIDAD_MEDIDA', 'Spe', 'Servicios personales', 20, 1),
  ('UNIDAD_MEDIDA', 'St', 'Servicios técnicos', 30, 1),
  ('UNIDAD_MEDIDA', 'Os', 'Otros servicios', 40, 1),
  ('UNIDAD_MEDIDA', 'h', 'Hora', 50, 1),
  ('UNIDAD_MEDIDA', 'Al', 'Alquiler de uso habitacional', 60, 1),
  ('UNIDAD_MEDIDA', 'Alc', 'Alquiler de uso comercial', 70, 1),
  ('UNIDAD_MEDIDA', 'Cm', 'Comisiones', 80, 1),
  ('UNIDAD_MEDIDA', 'I', 'Intereses', 90, 1),
  ('UNIDAD_MEDIDA', 'Unid', 'Unidad (bienes y servicios)', 100, 1);

INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('hacienda_unidades_servicio', 'Sp,Spe,St,Os,h,Al,Alc,Cm,I', 'Códigos (coma) del catálogo UNIDAD_MEDIDA que son de servicio; un CABYS de mercancía no las admite y uno de servicio solo admite estas o la unidad genérica'),
  ('hacienda_cabys_cache_horas', '24', 'Horas que se guarda en memoria el resultado de verificar un CABYS contra Hacienda');
