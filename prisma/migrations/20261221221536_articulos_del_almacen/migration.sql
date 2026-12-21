-- CreateTable
CREATE TABLE "articulos" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "categoria" VARCHAR(50) NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "marca" VARCHAR(50),
    "precio" DECIMAL(12,2),
    "stock" INTEGER NOT NULL DEFAULT 0,
    "foto_url" VARCHAR(300),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "articulos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "articulos_empresa_id_categoria_idx" ON "articulos"("empresa_id", "categoria");

-- AddForeignKey
ALTER TABLE "articulos" ADD CONSTRAINT "articulos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articulos" ADD CONSTRAINT "articulos_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Uno por sucursal, nombre y marca, sin distinguir mayúsculas.
CREATE UNIQUE INDEX "articulos_sucursal_nombre_marca_key" ON "articulos"("sucursal_id", LOWER("nombre"), LOWER(COALESCE("marca", '')));

ALTER TABLE "articulos" ADD CONSTRAINT "articulos_valores_check" CHECK (
  "stock" >= 0 AND ("precio" IS NULL OR "precio" >= 0)
);
