-- 2026-12-02: servicios de precio variable (p. ej. "Servicios profesionales").
-- El monto sin IVA se digita al facturar (el sistema suma el IVA); el catálogo solo marca el servicio.
-- Aplicar una sola vez. Si da "Duplicate column name 'precioVariable'", ya estaba aplicada.
-- El valor por defecto (0) conserva el comportamiento actual de todos los servicios.

ALTER TABLE servicios
  ADD COLUMN precioVariable TINYINT(1) NOT NULL DEFAULT 0;
