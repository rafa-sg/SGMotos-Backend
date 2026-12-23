-- JSON y no JSONB: conserva el orden de los datos técnicos, que la web muestra tal cual.
ALTER TABLE "modelos" DROP CONSTRAINT "modelos_web_check";
ALTER TABLE "modelos" ALTER COLUMN "specs" SET DATA TYPE JSON USING "specs"::text::json;
ALTER TABLE "modelos" ADD CONSTRAINT "modelos_web_check" CHECK (
  ("clave" IS NULL OR "clave" ~ '^[a-z0-9][a-z0-9-]{0,49}$')
  AND ("cc" IS NULL OR "cc" BETWEEN 1 AND 3000)
  AND ("precio_web" IS NULL OR "precio_web" >= 0)
  AND ("precio_antes" IS NULL OR "precio_antes" >= 0)
  AND ("specs" IS NULL OR json_typeof("specs") = 'object')
);
