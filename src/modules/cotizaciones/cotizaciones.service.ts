import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { aTexto, CERO, Decimal } from '../../common/dinero.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina, type PaginaDto } from '../../common/validacion.js';
import type { Moto, Plan, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import {
  buscarCliente,
  ClientesService,
} from '../clientes/clientes.service.js';
import {
  calcularCredito,
  calcularFinanciado,
  calcularPrimaMinima,
} from '../planes/calculo-credito.js';
import {
  incluirEnCotizacion,
  type CalculoRespuesta,
  type CalcularDto,
  type CrearCotizacionDto,
  type OpcionCuota,
} from './cotizaciones.dto.js';

/** Límite técnico: las columnas de dinero guardan 10 dígitos enteros. */
const MONTO_MAXIMO = new Decimal('10000000000');

@Injectable()
export class CotizacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clientes: ClientesService,
  ) {}

  async calcular(
    usuario: UsuarioSesion,
    dto: CalcularDto,
  ): Promise<CalculoRespuesta> {
    const moto = await this.motoDisponible(this.prisma, usuario, dto.motoId);
    const prima = new Decimal(dto.prima);
    this.validarPrima(moto, prima);
    const planes = await this.planesActivos(this.prisma, usuario);
    const { metodoInteres, ivaPorcentaje } = await this.configuracion(
      this.prisma,
      usuario,
    );

    const opciones = new Map<number, OpcionCuota>();
    for (const plan of planes) {
      const tasa = this.tasaDe(plan, dto);
      const gastos = this.gastosDe(plan, dto);
      const montoFinanciado = calcularFinanciado(moto.precio, prima, gastos);
      const primaMinima = calcularPrimaMinima(
        moto.precio,
        plan.primaMinimaPorcentaje,
      );
      for (let plazo = plan.plazoMinimo; plazo <= plan.plazoMaximo; plazo++) {
        if (opciones.has(plazo)) continue;
        const credito = calcularCredito({
          montoFinanciado,
          tasa,
          plazoMeses: plazo,
          metodoInteres,
          ivaPorcentaje,
        });
        opciones.set(plazo, {
          plazoMeses: plazo,
          planId: plan.id,
          plan: plan.nombre,
          tasa: tasa.toString(),
          gastosAdministrativos: aTexto(gastos),
          primaNeta: aTexto(prima.minus(gastos)),
          montoFinanciado: aTexto(montoFinanciado),
          cuota: aTexto(credito.cuota),
          totalIntereses: aTexto(credito.totalIntereses),
          totalCuotas: aTexto(montoFinanciado.plus(credito.totalIntereses)),
          primaMinima: aTexto(primaMinima),
          cumplePrimaMinima: prima.greaterThanOrEqualTo(primaMinima),
        });
      }
    }

    return {
      precio: aTexto(moto.precio),
      prima: aTexto(prima),
      metodoInteres,
      ivaPorcentaje: ivaPorcentaje.toString(),
      opciones: [...opciones.values()].sort(
        (a, b) => a.plazoMeses - b.plazoMeses,
      ),
    };
  }

  crear(usuario: UsuarioSesion, dto: CrearCotizacionDto) {
    if ((dto.clienteId === undefined) === (dto.cliente === undefined)) {
      throw new BadRequestException('Envía clienteId o cliente, solo uno');
    }
    return this.prisma.$transaction(async (tx) => {
      const moto = await this.motoDisponible(tx, usuario, dto.motoId);
      const plan = (await this.planesActivos(tx, usuario)).find(
        (p) =>
          p.plazoMinimo <= dto.plazoMeses && dto.plazoMeses <= p.plazoMaximo,
      );
      if (!plan) {
        throw new UnprocessableEntityException(
          `No hay un plan para ${dto.plazoMeses} meses`,
        );
      }

      const prima = new Decimal(dto.prima);
      this.validarPrima(moto, prima);
      const tasa = this.tasaDe(plan, dto);
      const gastos = this.gastosDe(plan, dto);
      const montoFinanciado = calcularFinanciado(moto.precio, prima, gastos);
      const primaMinima = calcularPrimaMinima(
        moto.precio,
        plan.primaMinimaPorcentaje,
      );
      if (prima.lessThan(primaMinima)) {
        throw new UnprocessableEntityException(
          `La prima mínima es $${aTexto(primaMinima)}`,
        );
      }

      const cliente = dto.cliente
        ? await this.clientes.crear(tx, usuario, moto.sucursalId, dto.cliente)
        : await tx.cliente.findFirst({
            where: { id: dto.clienteId, ...alcance(usuario) },
          });
      if (!cliente) throw new NotFoundException('Cliente no encontrado');

      const { metodoInteres, ivaPorcentaje } = await this.configuracion(
        tx,
        usuario,
      );
      const condiciones = {
        montoFinanciado,
        tasa,
        plazoMeses: dto.plazoMeses,
        metodoInteres,
        ivaPorcentaje,
      };
      const credito = calcularCredito(condiciones);
      if (montoFinanciado.plus(credito.totalIntereses).gte(MONTO_MAXIMO)) {
        throw new UnprocessableEntityException(
          'El monto del crédito es demasiado grande',
        );
      }
      const cotizacion = await tx.cotizacion.create({
        data: {
          empresaId: moto.empresaId,
          sucursalId: moto.sucursalId,
          usuarioId: usuario.id,
          clienteId: cliente.id,
          motoId: moto.id,
          planId: plan.id,
          precio: moto.precio,
          prima,
          ...condiciones,
          primaMinima,
          moraPorcentaje: plan.moraPorcentaje,
          gastosAdministrativos: gastos,
          cuota: credito.cuota,
          totalIntereses: credito.totalIntereses,
        },
        include: incluirEnCotizacion,
      });
      await registrarAuditoria(tx, usuario, {
        accion: 'cotizaciones.crear',
        entidad: 'cotizacion',
        entidadId: cotizacion.id,
        sucursalId: cotizacion.sucursalId,
        // La firma lo lee para no comparar con el plan lo negociado (C17).
        detalle: {
          ...(!tasa.equals(plan.tasa) && {
            tasaNegociada: tasa.toString(),
            tasaPlan: plan.tasa.toString(),
          }),
          ...(!gastos.isZero() &&
            !gastos.equals(plan.gastosAdministrativos) && {
              gastosNegociados: aTexto(gastos),
              gastosPlan: aTexto(plan.gastosAdministrativos),
            }),
        },
      });
      return cotizacion;
    });
  }

  async listar(usuario: UsuarioSesion, filtros: PaginaDto) {
    const where: Prisma.CotizacionWhereInput = {
      ...alcance(usuario),
      ...(filtros.buscar && { cliente: buscarCliente(filtros.buscar) }),
    };
    const [datos, total] = await Promise.all([
      this.prisma.cotizacion.findMany({
        where,
        include: incluirEnCotizacion,
        orderBy: { id: 'desc' },
        ...aPagina(filtros),
      }),
      this.prisma.cotizacion.count({ where }),
    ]);
    return { datos, total };
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const cotizacion = await this.prisma.cotizacion.findFirst({
      where: { id, ...alcance(usuario) },
      include: incluirEnCotizacion,
    });
    if (!cotizacion) throw new NotFoundException('Cotización no encontrada');
    return cotizacion;
  }

  async eliminar(usuario: UsuarioSesion, id: number) {
    const { sucursalId } = await this.obtener(usuario, id);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.cotizacion.deleteMany({
        where: { id, contrato: null },
      });
      if (count === 0) {
        throw new ConflictException('La cotización ya tiene contrato');
      }
      await registrarAuditoria(tx, usuario, {
        accion: 'cotizaciones.eliminar',
        entidad: 'cotizacion',
        entidadId: id,
        sucursalId,
      });
    });
  }

  private async motoDisponible(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    id: number,
  ): Promise<Moto> {
    const moto = await tx.moto.findFirst({
      where: { id, ...alcance(usuario) },
    });
    if (!moto) throw new NotFoundException('Moto no encontrada');
    if (moto.estado !== 'DISPONIBLE') {
      throw new ConflictException('La moto ya no está disponible');
    }
    return moto;
  }

  private configuracion(
    tx: Prisma.TransactionClient,
    { empresaId }: UsuarioSesion,
  ) {
    return tx.configuracion.findUniqueOrThrow({ where: { empresaId } });
  }

  /** Si dos planes cubren el mismo plazo, gana el más antiguo. */
  private planesActivos(
    tx: Prisma.TransactionClient,
    { empresaId }: UsuarioSesion,
  ): Promise<Plan[]> {
    return tx.plan.findMany({
      where: { empresaId, activo: true },
      orderBy: { id: 'asc' },
    });
  }

  private tasaDe(plan: Plan, dto: CalcularDto): Decimal {
    return dto.tasa && !plan.tasa.isZero() ? new Decimal(dto.tasa) : plan.tasa;
  }

  private gastosDe(plan: Plan, dto: CalcularDto): Decimal {
    if (dto.sinGastos) return CERO;
    return dto.gastosAdministrativos
      ? new Decimal(dto.gastosAdministrativos)
      : plan.gastosAdministrativos;
  }

  private validarPrima(moto: Moto, prima: Decimal) {
    if (prima.greaterThanOrEqualTo(moto.precio)) {
      throw new UnprocessableEntityException(
        'La prima debe ser menor que el precio',
      );
    }
  }
}
