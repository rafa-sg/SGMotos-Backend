import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  alcance,
  SoloSesion,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SucursalRespuesta } from './sucursales.dto.js';

@ApiTags('sucursales')
@Controller('sucursales')
export class SucursalesController {
  constructor(private readonly prisma: PrismaService) {}

  /** Sucursales activas que puede ver el usuario */
  @Get()
  @SoloSesion()
  listar(
    @UsuarioActual() usuario: UsuarioSesion,
  ): Promise<SucursalRespuesta[]> {
    const { empresaId, sucursalId } = alcance(usuario);
    return this.prisma.sucursal.findMany({
      where: { activa: true, empresaId, id: sucursalId },
      select: { id: true, nombre: true, direccion: true, telefono: true },
      orderBy: { id: 'asc' },
    });
  }
}
