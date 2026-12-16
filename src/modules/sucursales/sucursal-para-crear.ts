import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import type { Prisma } from '../../generated/prisma/client.js';

/**
 * Sucursal de un registro nuevo: la propia del vendedor, o la que elija quien
 * ve todas.
 */
export async function sucursalParaCrear(
  tx: Prisma.TransactionClient,
  usuario: UsuarioSesion,
  pedida?: number,
): Promise<number> {
  const propia = alcance(usuario).sucursalId;
  if (propia !== undefined) {
    if (pedida !== undefined && pedida !== propia) {
      throw new ForbiddenException('Solo puedes registrar en tu sucursal');
    }
    return propia;
  }
  if (pedida === undefined) throw new BadRequestException('Falta sucursalId');
  const sucursal = await tx.sucursal.findFirst({
    where: { id: pedida, empresaId: usuario.empresaId, activa: true },
  });
  if (!sucursal) throw new NotFoundException('Sucursal no encontrada');
  return sucursal.id;
}
