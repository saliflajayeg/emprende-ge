-- ============================================================
--  Migración: FECHA DE PAGO de cada inquilino (módulo Alquileres)
--  Ejecuta este bloque una sola vez en el SQL Editor de Supabase,
--  ANTES de publicar la app. No modifica ni borra ningún dato.
-- ============================================================

-- Próxima fecha de pago. La app la repite sola según la frecuencia de la unidad.
alter table public.units add column if not exists due_date date;
