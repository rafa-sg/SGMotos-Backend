-- Va sola: PostgreSQL no permite usar un valor nuevo en la misma transacción.

-- AlterEnum
ALTER TYPE "EstadoContrato" ADD VALUE 'MOTO_RECOGIDA';

-- AlterEnum
ALTER TYPE "EstadoMoto" ADD VALUE 'RECOGIDA';
