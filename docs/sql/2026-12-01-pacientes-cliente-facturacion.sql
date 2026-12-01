-- 2026-12-01: clientes creados desde Facturación directa.
--   * pacientes.fechaNacimiento y pacientes.edad admiten NULL: el alta rápida de cliente solo pide
--     nombre, identificación y correo, así que no tiene fecha de nacimiento ni edad. Antes se rellenaban
--     con valores inventados (1995-01-01 / 30) que contaminaban los cálculos clínicos (TMB) y los reportes.
--     La ficha del paciente exige completarlos al editarlo.
--
-- IDEMPOTENTE: MODIFY con la definición final se puede aplicar más de una vez sin perder datos
-- (solo se relaja la restricción NOT NULL; los valores existentes se conservan).

ALTER TABLE `pacientes` MODIFY COLUMN `fechaNacimiento` DATE NULL DEFAULT NULL;
ALTER TABLE `pacientes` MODIFY COLUMN `edad` INT NULL DEFAULT NULL;
