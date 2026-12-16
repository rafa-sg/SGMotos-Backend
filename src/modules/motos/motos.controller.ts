import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  alcance,
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import { aPagina } from '../../common/validacion.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { aMoto, BuscarMotosDto, ListaMotos } from './motos.dto.js';

@ApiTags('motos')
@Controller('motos')
export class MotosController {
  constructor(private readonly prisma: PrismaService) {}

  /** Busca por marca, modelo, chasis o motor */
  @Get()
  @Permiso('motos.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: BuscarMotosDto,
  ): Promise<ListaMotos> {
    const contiene = { contains: filtros.buscar, mode: 'insensitive' } as const;
    const where: Prisma.MotoWhereInput = {
      ...alcance(usuario),
      estado: filtros.estado,
      ...(filtros.buscar && {
        OR: [
          { marca: contiene },
          { modelo: contiene },
          { chasis: contiene },
          { motor: contiene },
        ],
      }),
    };
    const [motos, total] = await Promise.all([
      this.prisma.moto.findMany({
        where,
        orderBy: [{ marca: 'asc' }, { modelo: 'asc' }, { id: 'asc' }],
        ...aPagina(filtros),
      }),
      this.prisma.moto.count({ where }),
    ]);
    return { datos: motos.map(aMoto), total };
  }
}
