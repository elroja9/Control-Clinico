-- 2026-12-01: configuración de Hacienda.
--   * compania_hacienda_config.usuario_atv pasa de VARCHAR(50) a VARCHAR(100): los usuarios ATV de
--     producción miden 52+ caracteres y MySQL en modo no estricto los truncaba en silencio (401 invalid_grant).
--   * compania_hacienda_config.ambiente agrega 'PRUEBAS_LOCAL' (el código ya lo usa).
--
-- IDEMPOTENTE: MODIFY con la definición final se puede aplicar más de una vez sin perder datos
-- (ampliar el varchar y agregar un valor al final del enum conserva lo guardado).

ALTER TABLE `compania_hacienda_config` MODIFY COLUMN `usuario_atv` VARCHAR(100) DEFAULT NULL;
ALTER TABLE `compania_hacienda_config` MODIFY COLUMN `ambiente` ENUM('SANDBOX','PRODUCCION','PRUEBAS_LOCAL') NOT NULL DEFAULT 'SANDBOX';
