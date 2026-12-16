import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { aTexto } from '../../common/dinero.js';
import { Permiso } from '../../common/sesion.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PlanRespuesta } from './planes.dto.js';

@ApiTags('planes')
@Controller('planes')
export class PlanesController {
  constructor(private readonly prisma: PrismaService) {}

  /** Planes activos */
  @Get()
  @Permiso('planes.ver')
  async listar(): Promise<PlanRespuesta[]> {
    const planes = await this.prisma.plan.findMany({
      where: { activo: true },
      orderBy: { plazoMinimo: 'asc' },
    });
    return planes.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      plazoMinimo: p.plazoMinimo,
      plazoMaximo: p.plazoMaximo,
      tasa: p.tasa.toString(),
      primaMinimaPorcentaje: p.primaMinimaPorcentaje.toString(),
      moraPorcentaje: p.moraPorcentaje.toString(),
      gastosAdministrativos: aTexto(p.gastosAdministrativos),
    }));
  }
}
