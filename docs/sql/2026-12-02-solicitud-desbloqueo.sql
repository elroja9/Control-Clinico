-- 2026-12-02: solicitud de desbloqueo de un usuario bloqueado (aviso a los administradores).
-- Idempotente: se puede aplicar más de una vez.

-- Parámetro del sistema (regla del proyecto: nada de valores de negocio quemados en código).
INSERT IGNORE INTO parametros_sistema (clave, valor, descripcion) VALUES
  ('desbloqueo_solicitud_espera_min', '15', 'Minutos entre solicitudes de desbloqueo de un mismo usuario');
