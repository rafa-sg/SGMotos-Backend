import type { UsuarioSesion } from '../../common/sesion.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Recibe la transacción para que el cambio y su registro se guarden juntos. */
export async function registrarAuditoria(
  tx: Prisma.TransactionClient,
  usuario: UsuarioSesion,
  datos: {
    accion: string;
    entidad: string;
    entidadId: number;
    sucursalId: number;
    detalle?: Prisma.InputJsonObject;
  },
) {
  await tx.auditoria.create({ data: { usuarioId: usuario.id, ...datos } });
}
