import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  diasEntre,
  fechaATexto,
  hoy,
  inicioDelDia,
  sumarDias,
} from '../../common/fechas.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { pendienteDe, totalDe } from '../pagos/aplicar-pago.js';
import { armarReporte } from './armar-reporte.js';
import type {
  FiltroReporteDto,
  FiltroVencidasDto,
  ReporteCobros,
  ReportePorVencer,
  ReporteVencidas,
  ReporteVentas,
} from './reportes.dto.js';

const DIAS_MAXIMOS = 366;

const sucursal = { select: { id: true, nombre: true } } as const;
const nombre = { select: { nombre: true } } as const;

@Injectable()
export class ReportesService {
  constructor(private readonly prisma: PrismaService) {}

  async ventas(
    usuario: UsuarioSesion,
    filtro: FiltroReporteDto,
  ): Promise<ReporteVentas> {
    const { desde, hasta } = this.rango(filtro);
    const contratos = await this.prisma.contrato.findMany({
      where: {
        ...this.sucursalDe(usuario, filtro.sucursalId),
        estado: { in: ['FIRMADO', 'FINALIZADO'] },
        fechaFirma: { gte: desde, lte: hasta },
      },
      include: {
        sucursal,
        usuario: nombre,
        cliente: nombre,
        moto: { select: { modelo: true } },
        cotizacion: { select: { totalIntereses: true } },
      },
      orderBy: [{ fechaFirma: 'asc' }, { id: 'asc' }],
    });
    return armarReporte(
      ['precio', 'prima', 'gastos', 'capital', 'interes'],
      contratos.map((c) => ({
        sucursal: c.sucursal,
        montos: {
          precio: c.precio,
          prima: c.prima,
          gastos: c.gastosAdministrativos,
          capital: c.montoFinanciado,
          interes: c.cotizacion.totalIntereses,
        },
        detalle: {
          contratoId: c.id,
          numeroContrato: c.numero,
          fechaFirma: fechaATexto(c.fechaFirma),
          vendedor: c.usuario.nombre,
          cliente: c.cliente.nombre,
          moto: `${c.moto.modelo.marca} ${c.moto.modelo.nombre}`,
          plazoMeses: c.plazoMeses,
        },
      })),
    );
  }

  /** Incluye los cobros de contratos anulados: ese dinero sí entró. */
  async cobros(
    usuario: UsuarioSesion,
    filtro: FiltroReporteDto,
  ): Promise<ReporteCobros> {
    const { desde, hasta } = this.rango(filtro);
    const pagos = await this.prisma.pago.findMany({
      where: {
        ...this.sucursalDe(usuario, filtro.sucursalId),
        anuladoEn: null,
        creadoEn: {
          gte: inicioDelDia(desde),
          lt: inicioDelDia(sumarDias(hasta, 1)),
        },
      },
      include: {
        sucursal,
        usuario: nombre,
        contrato: { select: { numero: true, cliente: nombre } },
      },
      orderBy: { id: 'asc' },
    });
    return armarReporte(
      ['capital', 'interes', 'mora', 'total'],
      pagos.map((p) => ({
        sucursal: p.sucursal,
        montos: {
          capital: p.capital,
          interes: p.interes,
          mora: p.mora,
          total: p.monto,
        },
        detalle: {
          pagoId: p.id,
          fecha: p.creadoEn,
          contratoId: p.contratoId,
          numeroContrato: p.contrato.numero,
          cajero: p.usuario.nombre,
          cliente: p.contrato.cliente.nombre,
        },
      })),
    );
  }

  async cuotasVencidas(
    usuario: UsuarioSesion,
    filtro: FiltroVencidasDto,
  ): Promise<ReporteVencidas> {
    const fecha = hoy();
    const { desde, hasta } = this.limites(filtro);
    const cuotas = await this.prisma.cuota.findMany({
      where: {
        contrato: {
          ...this.sucursalDe(usuario, filtro.sucursalId),
          estado: 'FIRMADO',
        },
        fechaVencimiento: { gte: desde, lte: hasta, lt: fecha },
        // El capital se cubre al final: si está pagado, no falta nada.
        capitalPagado: { lt: this.prisma.cuota.fields.capital },
      },
      include: {
        contrato: {
          select: {
            numero: true,
            moraPorcentaje: true,
            ivaPorcentaje: true,
            sucursal,
            cliente: { select: { nombre: true, celular: true } },
          },
        },
      },
      orderBy: [{ fechaVencimiento: 'asc' }, { id: 'asc' }],
    });
    return armarReporte(
      ['capital', 'interes', 'mora', 'total'],
      cuotas.map(({ contrato, ...cuota }) => {
        const pendiente = pendienteDe(cuota, contrato, fecha);
        return {
          sucursal: contrato.sucursal,
          montos: { ...pendiente, total: totalDe(pendiente) },
          detalle: {
            contratoId: cuota.contratoId,
            numeroContrato: contrato.numero,
            cliente: contrato.cliente.nombre,
            celular: contrato.cliente.celular,
            cuota: cuota.numero,
            fechaVencimiento: fechaATexto(cuota.fechaVencimiento),
            diasVencida: diasEntre(cuota.fechaVencimiento, fecha),
          },
        };
      }),
    );
  }

  /**
   * Cuotas impagas que vencen de hoy en adelante, para avisar al cliente. Sin
   * fechas, los próximos 30 días.
   */
  async cuotasPorVencer(
    usuario: UsuarioSesion,
    filtro: FiltroVencidasDto,
  ): Promise<ReportePorVencer> {
    const fecha = hoy();
    const limites = this.limites(filtro);
    const desde =
      limites.desde && limites.desde > fecha ? limites.desde : fecha;
    const hasta = limites.hasta ?? sumarDias(fecha, 30);
    if (diasEntre(desde, hasta) >= DIAS_MAXIMOS) {
      throw new BadRequestException('El reporte abarca como máximo un año');
    }
    const cuotas = await this.prisma.cuota.findMany({
      where: {
        contrato: {
          ...this.sucursalDe(usuario, filtro.sucursalId),
          estado: 'FIRMADO',
        },
        fechaVencimiento: { gte: desde, lte: hasta },
        capitalPagado: { lt: this.prisma.cuota.fields.capital },
      },
      include: {
        contrato: {
          select: {
            numero: true,
            moraPorcentaje: true,
            ivaPorcentaje: true,
            sucursal,
            cliente: { select: { nombre: true, celular: true } },
          },
        },
      },
      orderBy: [{ fechaVencimiento: 'asc' }, { id: 'asc' }],
    });
    return armarReporte(
      ['capital', 'interes', 'mora', 'total'],
      cuotas.map(({ contrato, ...cuota }) => {
        const pendiente = pendienteDe(cuota, contrato, fecha);
        return {
          sucursal: contrato.sucursal,
          montos: { ...pendiente, total: totalDe(pendiente) },
          detalle: {
            contratoId: cuota.contratoId,
            numeroContrato: contrato.numero,
            cliente: contrato.cliente.nombre,
            celular: contrato.cliente.celular,
            cuota: cuota.numero,
            fechaVencimiento: fechaATexto(cuota.fechaVencimiento),
            diasParaVencer: diasEntre(fecha, cuota.fechaVencimiento),
          },
        };
      }),
    );
  }

  private sucursalDe(usuario: UsuarioSesion, pedida?: number) {
    const { empresaId, sucursalId: propia } = alcance(usuario);
    if (propia !== undefined && pedida !== undefined && pedida !== propia) {
      throw new ForbiddenException('Solo puedes ver tu sucursal');
    }
    return { empresaId, sucursalId: propia ?? pedida };
  }

  private limites(filtro: FiltroVencidasDto) {
    const desde = filtro.desde ? new Date(filtro.desde) : undefined;
    const hasta = filtro.hasta ? new Date(filtro.hasta) : undefined;
    if (desde && hasta && desde > hasta) {
      throw new BadRequestException('desde no puede ser posterior a hasta');
    }
    return { desde, hasta };
  }

  private rango(filtro: FiltroReporteDto) {
    this.limites(filtro);
    const desde = new Date(filtro.desde);
    const hasta = new Date(filtro.hasta);
    if (diasEntre(desde, hasta) >= DIAS_MAXIMOS) {
      throw new BadRequestException('El reporte abarca como máximo un año');
    }
    return { desde, hasta };
  }
}
