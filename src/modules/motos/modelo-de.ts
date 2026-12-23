import type { UsuarioSesion } from '../../common/sesion.js';
import type { Prisma } from '../../generated/prisma/client.js';

/**
 * Id del modelo con esa marca y nombre, sin distinguir mayúsculas. Si no
 * existe, lo crea, y también la marca, sin logo.
 */
export async function modeloDe(
  tx: Prisma.TransactionClient,
  { empresaId }: UsuarioSesion,
  marcaPedida: string,
  nombre: string,
): Promise<number> {
  const marca = await marcaRegistrada(tx, empresaId, marcaPedida);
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

/** El nombre con que está registrada la marca. La bloquea contra cambios. */
async function marcaRegistrada(
  tx: Prisma.TransactionClient,
  empresaId: number,
  nombre: string,
): Promise<string> {
  // Se repite solo si alguien la renombra o borra entre las dos consultas.
  for (;;) {
    await tx.$executeRaw`
      INSERT INTO marcas (empresa_id, nombre) VALUES (${empresaId}, ${nombre})
      ON CONFLICT DO NOTHING`;
    const [marca] = await tx.$queryRaw<{ nombre: string }[]>`
      SELECT nombre FROM marcas
      WHERE empresa_id = ${empresaId} AND lower(nombre) = lower(${nombre})
      FOR SHARE`;
    if (marca) return marca.nombre;
  }
}
