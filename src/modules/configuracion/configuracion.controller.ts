import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import {
  aConfiguracion,
  ConfiguracionRespuesta,
  EditarConfiguracionDto,
} from './configuracion.dto.js';

@ApiTags('configuracion')
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly prisma: PrismaService) {}

  /** Método de interés e IVA con los que se cotiza */
  @Get()
  @Permiso('planes.ver')
  async obtener(
    @UsuarioActual() { empresaId }: UsuarioSesion,
  ): Promise<ConfiguracionRespuesta> {
    return aConfiguracion(
      await this.prisma.configuracion.findUniqueOrThrow({
        where: { empresaId },
      }),
    );
  }

  /** Cambia lo que se cotice después, no los contratos firmados */
  @Patch()
  @Permiso('planes.editar')
  editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: EditarConfiguracionDto,
  ): Promise<ConfiguracionRespuesta> {
    const { empresaId } = usuario;
    return this.prisma.$transaction(async (tx) => {
      const antes = await tx.configuracion.findUniqueOrThrow({
        where: { empresaId },
      });
      const despues = await tx.configuracion.update({
        where: { empresaId },
        data: dto,
      });
      const respuesta = aConfiguracion(despues);
      await registrarAuditoria(tx, usuario, {
        accion: 'configuracion.editar',
        entidad: 'configuracion',
        entidadId: empresaId,
        detalle: {
          antes: { ...aConfiguracion(antes) },
          despues: { ...respuesta },
        },
      });
      return respuesta;
    });
  }
}
