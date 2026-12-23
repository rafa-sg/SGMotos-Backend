import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { aTexto } from '../../common/dinero.js';
import { fechaATexto, hoy, sumarMeses } from '../../common/fechas.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina } from '../../common/validacion.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { aCliente } from '../clientes/clientes.dto.js';
import { buscarCliente } from '../clientes/clientes.service.js';
import {
  calcularCredito,
  calcularPrimaMinima,
} from '../planes/calculo-credito.js';
import { EmisionService } from '../dte/emision.service.js';
import type { EmitirDto } from '../dte/emitir.dto.js';
import { CreditoService } from '../ventas/credito.service.js';
import { estadoDeCuenta } from './estado-de-cuenta.js';
import {
  aProximaCuota,
  incluirEnContrato,
  type BuscarContratosDto,
  type ListaContratos,
} from './contratos.dto.js';

@Injectable()
export class ContratosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credito: CreditoService,
    private readonly emision: EmisionService,
  ) {}

  async listar(
    usuario: UsuarioSesion,
    filtros: BuscarContratosDto,
  ): Promise<ListaContratos> {
    const where: Prisma.ContratoWhereInput = {
      ...alcance(usuario),
      estado: filtros.estado,
      clienteId: filtros.clienteId,
      ...(filtros.buscar && { cliente: buscarCliente(filtros.buscar) }),
    };
    const [contratos, total] = await Promise.all([
      this.prisma.contrato.findMany({
        where,
        include: {
          cliente: true,
          moto: { include: { modelo: true } },
          cuotas: { orderBy: { numero: 'asc' } },
        },
        orderBy: { id: 'asc' },
        ...aPagina(filtros),
      }),
      this.prisma.contrato.count({ where }),
    ]);
    const fecha = hoy();
    return {
      datos: contratos.map((c) => {
        const cuenta = estadoDeCuenta(c, fecha);
        const { moto } = c;
        return {
          id: c.id,
          numero: c.numero,
          fechaFirma: fechaATexto(c.fechaFirma),
          estado: c.estado,
          sucursalId: c.sucursalId,
          cliente: aCliente(c.cliente),
          moto: `${moto.modelo.marca} ${moto.modelo.nombre} ${moto.anio}`,
          cuota: aTexto(c.cuota),
          plazoMeses: c.plazoMeses,
          capitalRestante: aTexto(cuenta.capitalRestante),
          exigibleHoy: aTexto(cuenta.exigibleHoy),
          diasAtraso: cuenta.diasAtraso,
          proximaCuota: aProximaCuota(cuenta.proxima),
        };
      }),
      total,
    };
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const contrato = await this.prisma.contrato.findFirst({
      where: { id, ...alcance(usuario) },
      include: incluirEnContrato,
    });
    if (!contrato) throw new NotFoundException('Contrato no encontrado');
    return contrato;
  }

  firmar(
    usuario: UsuarioSesion,
    cotizacionId: number,
    {
      fechaPrimeraCuota,
      puntoVentaId,
      tipoDocumento,
      color,
    }: Partial<EmitirDto> & {
      fechaPrimeraCuota?: string;
      color?: string;
    } = {},
  ): Promise<number> {
    const firma = hoy();
    const primera = fechaPrimeraCuota
      ? this.validarFecha(fechaPrimeraCuota, firma)
      : null;

    return this.prisma.$transaction(async (tx) => {
      // Bloquea la moto: dos personas no pueden firmarla a la vez.
      await tx.$queryRaw`
        SELECT m.id FROM motos m
        JOIN cotizaciones c ON c.moto_id = m.id
        WHERE c.id = ${cotizacionId}
        FOR UPDATE OF m`;
      const c = await tx.cotizacion.findFirst({
        where: { id: cotizacionId, ...alcance(usuario) },
        include: { contrato: true, moto: true, plan: true, cliente: true },
      });
      if (!c) throw new NotFoundException('Cotización no encontrada');
      if (c.contrato) {
        throw new ConflictException('La cotización ya tiene contrato');
      }
      if (c.moto.estado !== 'DISPONIBLE') {
        throw new ConflictException('La moto ya no está disponible');
      }
      if (!c.cliente.dui) {
        throw new UnprocessableEntityException(
          'El cliente necesita DUI para firmar',
        );
      }

      // El contrato debe llevar las condiciones del día de la firma. Si ya no
      // son las cotizadas, no se cambia la cuota sin que el cliente lo sepa.
      const { plan, moto } = c;
      const configuracion = await tx.configuracion.findUniqueOrThrow({
        where: { empresaId: c.empresaId },
      });
      // Lo que se negoció al cotizar no se compara con el plan (C17).
      const creada = await tx.auditoria.findFirst({
        where: {
          empresaId: c.empresaId,
          accion: 'cotizaciones.crear',
          entidad: 'cotizacion',
          entidadId: c.id,
        },
      });
      const negociado = (creada?.detalle ?? {}) as {
        tasaNegociada?: string;
        gastosNegociados?: string;
      };
      const sinCambios =
        plan.activo &&
        plan.plazoMinimo <= c.plazoMeses &&
        c.plazoMeses <= plan.plazoMaximo &&
        (negociado.tasaNegociada !== undefined || plan.tasa.equals(c.tasa)) &&
        calcularPrimaMinima(moto.precio, plan.primaMinimaPorcentaje).equals(
          c.primaMinima,
        ) &&
        plan.moraPorcentaje.equals(c.moraPorcentaje) &&
        (negociado.gastosNegociados !== undefined ||
          c.gastosAdministrativos.isZero() ||
          plan.gastosAdministrativos.equals(c.gastosAdministrativos)) &&
        configuracion.metodoInteres === c.metodoInteres &&
        configuracion.ivaPorcentaje.equals(c.ivaPorcentaje) &&
        moto.precio.equals(c.precio);
      if (!sinCambios) {
        throw new ConflictException(
          'El precio o las condiciones cambiaron. Crea una nueva cotización',
        );
      }

      const { filas } = calcularCredito(c);
      const contrato = await tx.contrato.create({
        data: {
          empresaId: c.empresaId,
          sucursalId: c.sucursalId,
          usuarioId: usuario.id,
          clienteId: c.clienteId,
          motoId: c.motoId,
          cotizacionId: c.id,
          estado: 'FIRMADO',
          precio: c.precio,
          prima: c.prima,
          montoFinanciado: c.montoFinanciado,
          plazoMeses: c.plazoMeses,
          tasa: c.tasa,
          metodoInteres: c.metodoInteres,
          ivaPorcentaje: c.ivaPorcentaje,
          primaMinima: c.primaMinima,
          moraPorcentaje: c.moraPorcentaje,
          gastosAdministrativos: c.gastosAdministrativos,
          cuota: c.cuota,
          fechaFirma: firma,
          cuotas: {
            create: filas.map((fila) => ({
              ...fila,
              // Siempre desde la misma base, para no perder el día 29, 30 o 31.
              fechaVencimiento: primera
                ? sumarMeses(primera, fila.numero - 1)
                : sumarMeses(firma, fila.numero),
            })),
          },
        },
      });
      // El vendedor no edita motos, pero completa el color que falta (M5).
      const colorNuevo = c.moto.color === null ? color : undefined;
      await tx.moto.update({
        where: { id: c.motoId },
        data: { estado: 'VENDIDA', color: colorNuevo },
      });
      await registrarAuditoria(tx, usuario, {
        accion: 'contratos.firmar',
        entidad: 'contrato',
        entidadId: contrato.id,
        sucursalId: contrato.sucursalId,
        detalle: { cotizacionId: c.id, ...(colorNuevo && { colorNuevo }) },
      });
      if (puntoVentaId) {
        await this.credito.facturarContrato(tx, usuario, contrato.id, {
          puntoVentaId,
          tipoDocumento,
        });
      }
      return contrato.id;
    });
  }

  /** Para un contrato que se firmó sin documento, o cuyo documento se invalidó. */
  facturar(usuario: UsuarioSesion, id: number, dto: EmitirDto): Promise<void> {
    return this.prisma.$transaction((tx) =>
      this.credito.facturarContrato(tx, usuario, id, dto),
    );
  }

  anular(usuario: UsuarioSesion, id: number, motivo: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      // El mismo bloqueo que usa el cobro: no se cobra y anula a la vez.
      await tx.$queryRaw`SELECT id FROM contratos WHERE id = ${id} FOR UPDATE`;
      const contrato = await tx.contrato.findFirst({
        where: { id, ...alcance(usuario) },
        include: { venta: true },
      });
      if (!contrato) throw new NotFoundException('Contrato no encontrado');
      if (contrato.estado !== 'FIRMADO') {
        throw new ConflictException('Solo se anulan contratos firmados');
      }
      let dteVigentes: number[] = [];
      if (contrato.venta) {
        const ventaId = contrato.venta.id;
        dteVigentes = await this.emision.exigirInvalidados(tx, { ventaId });
        await tx.venta.update({
          where: { id: ventaId },
          data: { estado: 'ANULADA' },
        });
      }
      await tx.contrato.update({
        where: { id },
        data: {
          estado: 'ANULADO',
          motivoAnulacion: motivo,
          anuladoPorId: usuario.id,
          anuladoEn: new Date(),
        },
      });
      await tx.moto.update({
        where: { id: contrato.motoId },
        data: { estado: 'DISPONIBLE' },
      });
      await registrarAuditoria(tx, usuario, {
        accion: 'contratos.anular',
        entidad: 'contrato',
        entidadId: id,
        sucursalId: contrato.sucursalId,
        detalle: { motivo, ...(dteVigentes.length > 0 && { dteVigentes }) },
      });
    });
  }

  private validarFecha(texto: string, minima: Date): Date {
    const fecha = new Date(texto);
    if (Number.isNaN(fecha.getTime()) || fechaATexto(fecha) !== texto) {
      throw new BadRequestException('fechaPrimeraCuota no es una fecha válida');
    }
    if (fecha < minima) {
      throw new BadRequestException('fechaPrimeraCuota no puede ser pasada');
    }
    return fecha;
  }
}
