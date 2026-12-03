-- 2026-12-02: opción por empresa para elegir qué reservas en línea acepta la página pública
-- (todas, solo consultorio, solo domicilio o ninguna). Es independiente de reservaAutoConsultorio/Domicilio.
-- APLICAR ANTES de desplegar el código. Idempotente: se puede aplicar más de una vez.
SET @cc_sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `companias` ADD COLUMN `reservasEnLinea` ENUM(''TODAS'',''SOLO_CONSULTORIO'',''SOLO_DOMICILIO'',''NINGUNA'') NOT NULL DEFAULT ''TODAS''', 'SELECT 1')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_NAME = 'reservasEnLinea');
PREPARE cc_st FROM @cc_sql; EXECUTE cc_st; DEALLOCATE PREPARE cc_st;
