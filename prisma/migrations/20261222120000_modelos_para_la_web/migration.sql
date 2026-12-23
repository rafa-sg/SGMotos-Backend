-- AlterTable
ALTER TABLE "modelos" ADD COLUMN     "categoria" VARCHAR(50),
ADD COLUMN     "cc" INTEGER,
ADD COLUMN     "clave" VARCHAR(50),
ADD COLUMN     "fotos" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "precio_antes" DECIMAL(12,2),
ADD COLUMN     "precio_web" DECIMAL(12,2),
ADD COLUMN     "specs" JSONB,
ADD COLUMN     "visible_en_web" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE UNIQUE INDEX "modelos_empresa_id_clave_key" ON "modelos"("empresa_id", "clave");

ALTER TABLE "modelos" ADD CONSTRAINT "modelos_web_check" CHECK (
  ("clave" IS NULL OR "clave" ~ '^[a-z0-9][a-z0-9-]{0,49}$')
  AND ("cc" IS NULL OR "cc" BETWEEN 1 AND 3000)
  AND ("precio_web" IS NULL OR "precio_web" >= 0)
  AND ("precio_antes" IS NULL OR "precio_antes" >= 0)
  AND ("specs" IS NULL OR jsonb_typeof("specs") = 'object')
);
