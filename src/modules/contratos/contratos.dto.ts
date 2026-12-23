import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { aAnulacion, AnulacionRespuesta } from '../../common/anulacion.dto.js';
import { aTexto, sumar } from '../../common/dinero.js';
import { fechaATexto, fechaLocal, hoy } from '../../common/fechas.js';
import { PaginaDto } from '../../common/validacion.js';
import {
  EstadoContrato,
  MetodoInteres,
  type Prisma,
} from '../../generated/prisma/client.js';
import { aCliente, ClienteRespuesta } from '../clientes/clientes.dto.js';
import { aMoto, incluirEnMoto, MotoRespuesta } from '../motos/motos.dto.js';
import { estaEnMora } from '../pagos/aplicar-pago.js';
import { estadoDeCuenta } from './estado-de-cuenta.js';

export class BuscarContratosDto extends PaginaDto {
  @IsOptional()
  @IsEnum(EstadoContrato)
  estado?: EstadoContrato;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  clienteId?: number;
}

export class ProximaCuota {
  numero: number;
  fechaVencimiento: string;
  totalPendiente: string;
}

export class ContratoResumen {
  id: number;
  numero: number;
  fechaFirma: string;
  estado: EstadoContrato;
  sucursalId: number;
  cliente: ClienteRespuesta;
  /** Marca, modelo y año */
  moto: string;
  cuota: string;
  plazoMeses: number;
  capitalRestante: string;
  /** Cuotas que vencen hoy o antes, con su mora */
  exigibleHoy: string;
  /** Días desde la cuota impaga más antigua ya vencida; 0 si está al día */
  diasAtraso: number;
  /** La primera cuota impaga que vence hoy o después */
  proximaCuota: ProximaCuota | null;
}

export class ListaContratos {
  datos: ContratoResumen[];
  total: number;
}

export class CuotaRespuesta {
  id: number;
  numero: number;
  fechaVencimiento: string;
  monto: string;
  capital: string;
  interes: string;
  capitalPendiente: string;
  interesPendiente: string;
  moraPendiente: string;
  totalPendiente: string;
  pagada: boolean;
  enMora: boolean;
  /** Fecha del pago que la terminó de cubrir (columna «Fecha de cancelación») */
  fechaPago: string | null;
}

export class ContratoRespuesta {
  id: number;
  numero: number;
  sucursalId: number;
  fechaFirma: string;
  estado: EstadoContrato;
  vendedor: string;
  cliente: ClienteRespuesta;
  moto: MotoRespuesta;
  precio: string;
  prima: string;
  gastosAdministrativos: string;
  montoFinanciado: string;
  plazoMeses: number;
  /** Porcentaje mensual, sin IVA */
  tasa: string;
  /** Sin IVA */
  moraPorcentaje: string;
  metodoInteres: MetodoInteres;
  /** Ya está sumado en el interés y la mora */
  ivaPorcentaje: string;
  cuota: string;
  capitalRestante: string;
  /** Capital, interés y mora de las cuotas que ya vencieron */
  capitalVencido: string;
  interesVencido: string;
  moraPendiente: string;
  /** Lo necesario para quedar al día hoy: cuotas ya vencidas y su mora */
  exigibleHoy: string;
  /** Lo necesario para cancelar todas las cuotas hoy */
  totalPendiente: string;
  /** Su Factura o crédito fiscal vigente: consúltala en /dte/:id */
  dteId: number | null;
  /** Solo en contratos anulados */
  anulacion: AnulacionRespuesta | null;
  cuotas: CuotaRespuesta[];
}

export const incluirEnContrato = {
  cliente: true,
  moto: { include: incluirEnMoto },
  usuario: { select: { nombre: true } },
  anuladoPor: { select: { nombre: true } },
  venta: {
    select: { dtes: { where: { esVigente: true }, select: { id: true } } },
  },
  cuotas: {
    orderBy: { numero: 'asc' },
    include: {
      pagos: {
        where: { pago: { anuladoEn: null } },
        select: { pago: { select: { creadoEn: true } } },
      },
    },
  },
} satisfies Prisma.ContratoInclude;

export function aContrato(
  c: Prisma.ContratoGetPayload<{ include: typeof incluirEnContrato }>,
): ContratoRespuesta {
  const fecha = hoy();
  const cuenta = estadoDeCuenta(c, fecha);
  const vencidas = cuenta.exigibles;

  return {
    id: c.id,
    numero: c.numero,
    sucursalId: c.sucursalId,
    fechaFirma: fechaATexto(c.fechaFirma),
    estado: c.estado,
    vendedor: c.usuario.nombre,
    cliente: aCliente(c.cliente),
    moto: aMoto(c.moto),
    precio: aTexto(c.precio),
    prima: aTexto(c.prima),
    gastosAdministrativos: aTexto(c.gastosAdministrativos),
    montoFinanciado: aTexto(c.montoFinanciado),
    plazoMeses: c.plazoMeses,
    tasa: c.tasa.toString(),
    moraPorcentaje: c.moraPorcentaje.toString(),
    metodoInteres: c.metodoInteres,
    ivaPorcentaje: c.ivaPorcentaje.toString(),
    cuota: aTexto(c.cuota),
    capitalRestante: aTexto(cuenta.capitalRestante),
    moraPendiente: aTexto(cuenta.moraPendiente),
    capitalVencido: aTexto(sumar(vencidas.map((x) => x.pendiente.capital))),
    interesVencido: aTexto(sumar(vencidas.map((x) => x.pendiente.interes))),
    exigibleHoy: aTexto(cuenta.exigibleHoy),
    totalPendiente: aTexto(cuenta.totalPendiente),
    dteId: c.venta?.dtes[0]?.id ?? null,
    anulacion: aAnulacion(c),
    cuotas: cuenta.cuotas.map(({ cuota, pendiente, total, pagada }) => ({
      id: cuota.id,
      numero: cuota.numero,
      fechaVencimiento: fechaATexto(cuota.fechaVencimiento),
      monto: aTexto(cuota.monto),
      capital: aTexto(cuota.capital),
      interes: aTexto(cuota.interes),
      capitalPendiente: aTexto(pendiente.capital),
      interesPendiente: aTexto(pendiente.interes),
      moraPendiente: aTexto(pendiente.mora),
      totalPendiente: aTexto(total),
      pagada,
      enMora:
        cuenta.cobrable && !pagada && estaEnMora(cuota.fechaVencimiento, fecha),
      fechaPago: pagada ? ultimoPago(cuota.pagos) : null,
    })),
  };
}

/** El último pago vigente que tocó la cuota, en fecha de El Salvador. */
function ultimoPago(pagos: { pago: { creadoEn: Date } }[]): string | null {
  if (pagos.length === 0) return null;
  const ultimo = Math.max(...pagos.map((p) => p.pago.creadoEn.getTime()));
  return fechaLocal(new Date(ultimo));
}

export const aProximaCuota = (
  proxima: {
    cuota: { numero: number; fechaVencimiento: Date };
    total: { toFixed(d: number): string };
  } | null,
): ProximaCuota | null =>
  proxima && {
    numero: proxima.cuota.numero,
    fechaVencimiento: fechaATexto(proxima.cuota.fechaVencimiento),
    totalPendiente: proxima.total.toFixed(2),
  };
