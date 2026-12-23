-- La tabla dte es también la cola de envío a Hacienda.
ALTER TABLE "dte" ADD COLUMN "proximo_intento_en" TIMESTAMPTZ(3),
ADD COLUMN "intentos" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "ultimo_error" VARCHAR(1000);

CREATE INDEX "dte_proximo_intento_en_idx" ON "dte"("proximo_intento_en");

-- Lo sellado sale de la cola.
ALTER TABLE "dte" ADD CONSTRAINT "dte_cola_check" CHECK (
  "intentos" >= 0 AND ("sello_recepcion" IS NULL OR "proximo_intento_en" IS NULL)
);
