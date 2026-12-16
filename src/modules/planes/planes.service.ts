import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { UsuarioSesion } from '../../common/sesion.js';
import { Prisma, type Plan } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { aPlan, type CrearPlanDto, type EditarPlanDto } from './planes.dto.js';

@Injectable()
export class PlanesService {
  constructor(private readonly prisma: PrismaService) {}

  listar({ empresaId }: UsuarioSesion) {
    return this.prisma.plan.findMany({
      where: { empresaId },
      orderBy: [{ plazoMinimo: 'asc' }, { id: 'asc' }],
    });
  }

  crear(usuario: UsuarioSesion, dto: CrearPlanDto) {
    return this.enExclusiva(async (tx) => {
      const plan = await tx.plan.create({
        data: { ...this.validar(dto), empresaId: usuario.empresaId },
      });
      await this.revisarPlazos(tx, plan);
      await registrarAuditoria(tx, usuario, {
        accion: 'planes.crear',
        entidad: 'plan',
        entidadId: plan.id,
        detalle: { despues: { ...aPlan(plan) } },
      });
      return plan;
    });
  }

  /** Solo afecta a lo que se cotice después: los contratos tienen su copia. */
  editar(usuario: UsuarioSesion, id: number, dto: EditarPlanDto) {
    return this.enExclusiva(async (tx) => {
      const antes = await tx.plan.findFirst({
        where: { id, empresaId: usuario.empresaId },
      });
      if (!antes) throw new NotFoundException('Plan no encontrado');
      this.validar({
        plazoMinimo: dto.plazoMinimo ?? antes.plazoMinimo,
        plazoMaximo: dto.plazoMaximo ?? antes.plazoMaximo,
      });
      const plan = await tx.plan.update({ where: { id }, data: dto });
      await this.revisarPlazos(tx, plan);
      await registrarAuditoria(tx, usuario, {
        accion: 'planes.editar',
        entidad: 'plan',
        entidadId: id,
        detalle: { antes: { ...aPlan(antes) }, despues: { ...aPlan(plan) } },
      });
      return plan;
    });
  }

  /** Un cambio a la vez, para que la revisión de plazos sea confiable. */
  private async enExclusiva(
    guardar: (tx: Prisma.TransactionClient) => Promise<Plan>,
  ): Promise<Plan> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`LOCK TABLE planes IN SHARE ROW EXCLUSIVE MODE`;
        return guardar(tx);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ya existe un plan con ese nombre');
      }
      throw error;
    }
  }

  private validar<T extends { plazoMinimo: number; plazoMaximo: number }>(
    plan: T,
  ): T {
    if (plan.plazoMinimo > plan.plazoMaximo) {
      throw new UnprocessableEntityException(
        'plazoMinimo no puede ser mayor que plazoMaximo',
      );
    }
    return plan;
  }

  private async revisarPlazos(tx: Prisma.TransactionClient, plan: Plan) {
    if (!plan.activo) return;
    const choque = await tx.plan.findFirst({
      where: {
        id: { not: plan.id },
        empresaId: plan.empresaId,
        activo: true,
        plazoMinimo: { lte: plan.plazoMaximo },
        plazoMaximo: { gte: plan.plazoMinimo },
      },
    });
    if (choque) {
      throw new ConflictException(
        `El plan «${choque.nombre}» ya cubre parte de esos plazos`,
      );
    }
  }
}
