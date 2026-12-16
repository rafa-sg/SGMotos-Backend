-- AlterTable
ALTER TABLE "contratos" ADD COLUMN     "anulado_en" TIMESTAMPTZ(3),
ADD COLUMN     "anulado_por_id" INTEGER,
ADD COLUMN     "motivo_anulacion" VARCHAR(500);

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_anulado_por_id_fkey" FOREIGN KEY ("anulado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Todo contrato anulado dice por qué, quién y cuándo. Los demás, nada de eso.
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_anulacion_check" CHECK (
  CASE WHEN "estado" = 'ANULADO'
    THEN "motivo_anulacion" IS NOT NULL AND "anulado_por_id" IS NOT NULL AND "anulado_en" IS NOT NULL
    ELSE "motivo_anulacion" IS NULL AND "anulado_por_id" IS NULL AND "anulado_en" IS NULL
  END
);
