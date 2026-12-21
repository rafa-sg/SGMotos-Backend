import type { UsuarioSesion } from '../../common/sesion.js';
import type { Prisma } from '../../generated/prisma/client.js';

/**
 * Id del modelo con esa marca y nombre, sin distinguir mayúsculas. Si no
 * existe, lo crea.
 */
export async function modeloDe(
  tx: Prisma.TransactionClient,
  { empresaId }: UsuarioSesion,
  marca: string,
  nombre: string,
): Promise<number> {
  // Si otra persona lo crea a la vez, espera y usa el suyo.
  await tx.$executeRaw`
    INSERT INTO modelos (empresa_id, marca, nombre)
    VALUES (${empresaId}, ${marca}, ${nombre})
    ON CONFLICT DO NOTHING`;
  const [modelo] = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM modelos
    WHERE empresa_id = ${empresaId}
      AND lower(marca) = lower(${marca})
      AND lower(nombre) = lower(${nombre})`;
  return modelo.id;
}
