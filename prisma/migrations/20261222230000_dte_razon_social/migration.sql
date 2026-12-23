-- Nombre legal que sale como emisor. "empresas"."nombre" es interno: el seed
-- busca la empresa por él. Vacío: falta, y no se puede emitir.
ALTER TABLE "config_fiscal" ADD COLUMN "razon_social" VARCHAR(250);
