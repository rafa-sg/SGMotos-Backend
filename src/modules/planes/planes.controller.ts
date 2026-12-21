import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import {
  aPlan,
  CrearPlanDto,
  EditarPlanDto,
  PlanRespuesta,
} from './planes.dto.js';
import { PlanesService } from './planes.service.js';

@ApiTags('planes')
@Controller('planes')
export class PlanesController {
  constructor(private readonly planes: PlanesService) {}

  /** Todos los planes. Solo los activos se usan al cotizar */
  @Get()
  @Permiso('planes.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
  ): Promise<PlanRespuesta[]> {
    return (await this.planes.listar(usuario)).map(aPlan);
  }

  @Post()
  @Permiso('planes.editar')
  async crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearPlanDto,
  ): Promise<PlanRespuesta> {
    return aPlan(await this.planes.crear(usuario, dto));
  }

  /** Cambia las condiciones de lo que se cotice después, no de los contratos */
  @Patch(':id')
  @Permiso('planes.editar')
  async editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarPlanDto,
  ): Promise<PlanRespuesta> {
    return aPlan(await this.planes.editar(usuario, id, dto));
  }
}
