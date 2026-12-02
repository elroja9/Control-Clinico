-- 2026-12-03: Auditoría financiera y control de versión de los procedimientos almacenados.
--   * auditoria_financiera: bitácora que llenan los triggers trg_aud_* (INSERT / UPDATE / DELETE de
--     mantenimiento) de las tablas financieras. Los triggers y los procedimientos los instala
--     `npm run db:procedimientos` (ver docs/procedimientos-almacenados.md).
--   * esquema_procedimientos: versión de los procedimientos instalada; el servidor la compara con
--     db/procedimientos/version.json al arrancar.
-- Se aplica a mano, una sola vez, en la consola de MySQL (solo CREATE TABLE IF NOT EXISTS: se puede
-- volver a correr sin problema). Debe ir ANTES de `npm run db:procedimientos`.

CREATE TABLE IF NOT EXISTS auditoria_financiera (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  tabla VARCHAR(64) NOT NULL,
  idRegistro VARCHAR(64) NULL,
  accion VARCHAR(10) NOT NULL,
  datosAntes JSON NULL,
  datosDespues JSON NULL,
  usuario VARCHAR(100) NULL,
  motivo VARCHAR(255) NULL,
  creadoEn DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_aud_tabla_registro (tabla, idRegistro),
  KEY idx_aud_creado (creadoEn)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS esquema_procedimientos (
  id INT NOT NULL PRIMARY KEY,
  version VARCHAR(40) NOT NULL,
  instaladoEn DATETIME NOT NULL
) ENGINE=InnoDB;
