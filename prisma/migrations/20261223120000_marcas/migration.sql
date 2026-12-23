-- CreateTable
CREATE TABLE "marcas" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "logo_url" VARCHAR(300),

    CONSTRAINT "marcas_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "marcas" ADD CONSTRAINT "marcas_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "marcas_empresa_nombre_key"
  ON "marcas" ("empresa_id", lower("nombre"));

-- Las marcas que ya usan los modelos. Si una está escrita de varias formas,
-- queda la más usada. Estos nueve logos los sirve el frontend.
INSERT INTO "marcas" ("empresa_id", "nombre", "logo_url")
SELECT "empresa_id",
       mode() WITHIN GROUP (ORDER BY "marca"),
       CASE WHEN lower("marca") IN ('freedom', 'tvs', 'honda', 'katana', 'dayun', 'um', 'zontes', 'haojue', 'genesis')
         THEN '/img/marcas/' || lower("marca") || '.webp' END
FROM "modelos"
GROUP BY "empresa_id", lower("marca")
ORDER BY "empresa_id", lower("marca");
