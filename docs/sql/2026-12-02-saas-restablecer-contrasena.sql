-- 2026-12-02: restablecer la contraseña de un usuario de una empresa cliente desde el panel SaaS.
-- Idempotente: se puede aplicar más de una vez.

-- 1) Parámetro del sistema (regla del proyecto: nada de valores de negocio quemados en código).
INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('password_temporal_longitud', '10', 'Longitud de la contraseña temporal generada desde el panel SaaS');

-- 2) Bitácora de acciones del administrador SaaS. Sin claves foráneas a propósito: el registro
--    debe sobrevivir aunque el usuario o la empresa se eliminen. Nunca guarda contraseñas.
CREATE TABLE IF NOT EXISTS bitacora_saas (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  accion VARCHAR(64) NOT NULL,
  idUsuarioAdmin INT NOT NULL,
  idUsuarioAfectado INT NULL,
  idCompaniaAfectada INT NULL,
  ip VARCHAR(64) NULL,
  creadoEn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_bitacora_saas_compania (idCompaniaAfectada, creadoEn)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 3) Cambio obligatorio de la contraseña temporal: 1 = el usuario debe crear una contraseña propia
--    antes de usar el sistema. APLICAR ANTES de desplegar el código (idempotente).
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `usuarios` ADD COLUMN `debeCambiarContrasena` TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'debeCambiarContrasena');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;
