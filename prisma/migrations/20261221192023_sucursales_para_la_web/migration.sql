-- AlterTable
ALTER TABLE "sucursales" ADD COLUMN     "foto_url" VARCHAR(300),
ADD COLUMN     "horario" VARCHAR(200),
ADD COLUMN     "mapa_url" VARCHAR(500),
ADD COLUMN     "visible_en_web" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "whatsapp" VARCHAR(20);
