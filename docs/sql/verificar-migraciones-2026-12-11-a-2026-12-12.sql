-- Verificación (solo SELECT) de las migraciones 2026-12-11 (reservas-correcciones, reservas-autogestion,
-- fidelidad) y 2026-12-12 (cxp-condicion-impuesto, reportes-iva). No modifica nada.
-- Cada fila dice qué objeto se esperaba y si existe: OK o FALTA. Si todo está bien, la última consulta
-- devuelve faltantes = 0.
--
--   mysql> source docs/sql/verificar-migraciones-2026-12-11-a-2026-12-12.sql

SET NAMES utf8mb4;

SELECT e.migracion, e.tipo, e.objeto, IF(e.existe, 'OK', 'FALTA') AS estado
FROM (
  SELECT m.migracion, 'columna' AS tipo, CONCAT(m.tabla, '.', m.columna) AS objeto,
         EXISTS (SELECT 1 FROM information_schema.COLUMNS c
                  WHERE c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME = m.tabla AND c.COLUMN_NAME = m.columna) AS existe
  FROM (
              SELECT '2026-12-11 reservas-correcciones' AS migracion, 'companias' AS tabla, 'reservaPasoMinutos' AS columna
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'companias', 'reservaDuracionConsultorioMin'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'companias', 'reservaDuracionDomicilioMin'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'companias', 'reservaAnticipacionMinMinutos'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'companias', 'reservaDiasMaxAdelanto'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'companias', 'maxTiempoTrasladoDefectoMin'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'citas', 'tokenGestionHash'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'citas', 'idCitaOrigen'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'citas', 'motivoCancelacion'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'citas', 'canceladaPor'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'citas', 'canceladaEn'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'citas', 'reprogramaciones'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'companias', 'reservaPermiteCancelarPaciente'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'companias', 'reservaPermiteReprogramarPaciente'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'companias', 'reservaCancelacionMinHoras'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'companias', 'reservaReprogramacionMinHoras'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'companias', 'reservaMaxReprogramaciones'
    UNION ALL SELECT '2026-12-11 fidelidad', 'companias', 'fidelidadActiva'
    UNION ALL SELECT '2026-12-11 fidelidad', 'companias', 'fidelidadTipoTarjeta'
    UNION ALL SELECT '2026-12-11 fidelidad', 'citas', 'idTarjetaFidelidadCanje'
    UNION ALL SELECT '2026-12-12 cxp-condicion-impuesto', 'cuentas_pagar', 'condicionImpuesto'
    UNION ALL SELECT '2026-12-12 reportes-iva', 'facturas_proveedor_correo', 'origen'
  ) m

  UNION ALL
  SELECT t.migracion, 'tabla', t.tabla,
         EXISTS (SELECT 1 FROM information_schema.TABLES x WHERE x.TABLE_SCHEMA = DATABASE() AND x.TABLE_NAME = t.tabla)
  FROM (
              SELECT '2026-12-11 reservas-autogestion' AS migracion, 'citas_historial' AS tabla
    UNION ALL SELECT '2026-12-11 fidelidad', 'fidelidad_programas'
    UNION ALL SELECT '2026-12-11 fidelidad', 'fidelidad_programa_servicios'
    UNION ALL SELECT '2026-12-11 fidelidad', 'fidelidad_tarjetas'
    UNION ALL SELECT '2026-12-11 fidelidad', 'fidelidad_movimientos'
  ) t

  UNION ALL
  SELECT i.migracion, 'índice', CONCAT(i.tabla, '.', i.indice),
         EXISTS (SELECT 1 FROM information_schema.STATISTICS s
                  WHERE s.TABLE_SCHEMA = DATABASE() AND s.TABLE_NAME = i.tabla AND s.INDEX_NAME = i.indice)
  FROM (
              SELECT '2026-12-11 reservas-autogestion' AS migracion, 'citas' AS tabla, 'uq_citas_tokenGestionHash' AS indice
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'citas', 'idx_citas_idCitaOrigen'
    UNION ALL SELECT '2026-12-12 reportes-iva', 'facturas_proveedor_correo', 'idx_factura_correo_fecha'
  ) i

  UNION ALL
  SELECT p.migracion, 'parámetro', p.clave,
         EXISTS (SELECT 1 FROM parametros_sistema ps WHERE ps.clave = p.clave)
  FROM (
              SELECT '2026-12-11 reservas-correcciones' AS migracion, 'reserva_publica_citas_max' AS clave
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'reserva_publica_citas_ventana_seg'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'reserva_publica_disponibilidad_max'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'reserva_publica_disponibilidad_ventana_seg'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'reserva_publica_provincia_id_defecto'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'reserva_publica_canton_id_defecto'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'reserva_publica_distrito_id_defecto'
    UNION ALL SELECT '2026-12-11 reservas-correcciones', 'reserva_publica_situacion_vivienda_defecto'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'reserva_publica_gestion_max'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'reserva_publica_gestion_ventana_seg'
    UNION ALL SELECT '2026-12-11 reservas-autogestion', 'url_publica_app'
    UNION ALL SELECT '2026-12-12 reportes-iva', 'reporte_iva_rango_max_dias'
  ) p
) e
ORDER BY e.migracion, e.tipo, e.objeto;

-- Resumen: debe dar faltantes = 0 (mismo conteo que arriba, en una sola cifra).
SELECT
  (22 - (SELECT COUNT(*) FROM information_schema.COLUMNS c WHERE c.TABLE_SCHEMA = DATABASE() AND (
          (c.TABLE_NAME = 'companias' AND c.COLUMN_NAME IN ('reservaPasoMinutos','reservaDuracionConsultorioMin','reservaDuracionDomicilioMin',
             'reservaAnticipacionMinMinutos','reservaDiasMaxAdelanto','maxTiempoTrasladoDefectoMin','reservaPermiteCancelarPaciente',
             'reservaPermiteReprogramarPaciente','reservaCancelacionMinHoras','reservaReprogramacionMinHoras','reservaMaxReprogramaciones',
             'fidelidadActiva','fidelidadTipoTarjeta'))
       OR (c.TABLE_NAME = 'citas' AND c.COLUMN_NAME IN ('tokenGestionHash','idCitaOrigen','motivoCancelacion','canceladaPor','canceladaEn',
             'reprogramaciones','idTarjetaFidelidadCanje'))
       OR (c.TABLE_NAME = 'cuentas_pagar' AND c.COLUMN_NAME = 'condicionImpuesto')
       OR (c.TABLE_NAME = 'facturas_proveedor_correo' AND c.COLUMN_NAME = 'origen'))))
  -- DISTINCT: STATISTICS trae una fila por cada columna del índice.
  + (3 - (SELECT COUNT(DISTINCT s.TABLE_NAME, s.INDEX_NAME) FROM information_schema.STATISTICS s WHERE s.TABLE_SCHEMA = DATABASE() AND (
          (s.TABLE_NAME = 'facturas_proveedor_correo' AND s.INDEX_NAME = 'idx_factura_correo_fecha')
       OR (s.TABLE_NAME = 'citas' AND s.INDEX_NAME IN ('uq_citas_tokenGestionHash','idx_citas_idCitaOrigen')))))
  + (5 - (SELECT COUNT(*) FROM information_schema.TABLES x WHERE x.TABLE_SCHEMA = DATABASE()
          AND x.TABLE_NAME IN ('citas_historial','fidelidad_programas','fidelidad_programa_servicios','fidelidad_tarjetas','fidelidad_movimientos')))
  + (12 - (SELECT COUNT(*) FROM parametros_sistema WHERE clave IN ('reserva_publica_citas_max','reserva_publica_citas_ventana_seg',
          'reserva_publica_disponibilidad_max','reserva_publica_disponibilidad_ventana_seg','reserva_publica_provincia_id_defecto',
          'reserva_publica_canton_id_defecto','reserva_publica_distrito_id_defecto','reserva_publica_situacion_vivienda_defecto',
          'reserva_publica_gestion_max','reserva_publica_gestion_ventana_seg','url_publica_app','reporte_iva_rango_max_dias')))
  AS faltantes;

-- Datos que conviene revisar a mano:
SELECT clave, valor FROM parametros_sistema WHERE clave = 'url_publica_app';   -- vacío = correos sin "Gestionar mi cita"
-- Solo después de aplicar 2026-12-12 (si la columna no existe, esta consulta da error):
--   SELECT condicionImpuesto, COUNT(*) AS cuentas FROM cuentas_pagar GROUP BY condicionImpuesto;   -- no debería quedar NULL
SELECT clave, valor FROM parametros_sistema WHERE clave = 'reporte_iva_rango_max_dias';   -- 366 salvo que se haya ajustado
SELECT version, instaladoEn FROM esquema_procedimientos;   -- tras npm run db:procedimientos: 2026.12.11-1
