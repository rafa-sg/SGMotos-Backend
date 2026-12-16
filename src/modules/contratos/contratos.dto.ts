import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { aTexto, CERO, sumar } from '../../common/dinero.js';
import { fechaATexto, hoy } from '../../common/fechas.js';
import { PaginaDto, Recortar } from '../../common/validacion.js';
import { EstadoContrato, type Prisma } from '../../generated/prisma/client.js';
import { aCliente, ClienteRespuesta } from '../clientes/clientes.dto.js';
import { aMoto, MotoRespuesta } from '../motos/motos.dto.js';
import { estaEnMora, pendienteDe, totalDe } from '../pagos/aplicar-pago.js';

export class BuscarContratosDto extends PaginaDto {
  @IsOptional()
  @IsEnum(EstadoContrato)
  estado?: EstadoContrato;
}

export class AnularContratoDto {
  @Recortar()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  motivo: string;
}

export class AnulacionRespuesta {
  motivo: string;
  usuario: string;
  fecha: Date;
}

export class ContratoResumen {
  id: number;
  numero: number;
  fechaFirma: string;
  estado: EstadoContrato;
  cliente: ClienteRespuesta;
  capitalRestante: string;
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
  tasa: string;
  moraPorcentaje: string;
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
  /** Solo en contratos anulados */
  anulacion: AnulacionRespuesta | null;
  cuotas: CuotaRespuesta[];
}

export const incluirEnContrato = {
  cliente: true,
  moto: true,
  usuario: { select: { nombre: true } },
  anuladoPor: { select: { nombre: true } },
  cuotas: { orderBy: { numero: 'asc' } },
} satisfies Prisma.ContratoInclude;

export function aContrato(
  c: Prisma.ContratoGetPayload<{ include: typeof incluirEnContrato }>,
): ContratoRespuesta {
  const fecha = hoy();
  const cobrable = c.estado === 'FIRMADO';
  const cuotas = c.cuotas.map((cuota) => {
    const pendiente = pendienteDe(
      cuota,
      cobrable ? c.moraPorcentaje : CERO,
      fecha,
    );
    const total = totalDe(pendiente);
    return { cuota, pendiente, total, pagada: total.isZero() };
  });

  // Un contrato anulado conserva sus cuotas, pero ya no se cobra nada.
  const porCobrar = cobrable ? cuotas : [];
  const vencidas = porCobrar.filter((x) => x.cuota.fechaVencimiento <= fecha);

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
    cuota: aTexto(c.cuota),
    capitalRestante: aTexto(sumar(cuotas.map((x) => x.pendiente.capital))),
    moraPendiente: aTexto(sumar(cuotas.map((x) => x.pendiente.mora))),
    capitalVencido: aTexto(sumar(vencidas.map((x) => x.pendiente.capital))),
    interesVencido: aTexto(sumar(vencidas.map((x) => x.pendiente.interes))),
    exigibleHoy: aTexto(sumar(vencidas.map((x) => x.total))),
    totalPendiente: aTexto(sumar(porCobrar.map((x) => x.total))),
    anulacion:
      c.anuladoEn && c.anuladoPor && c.motivoAnulacion
        ? {
            motivo: c.motivoAnulacion,
            usuario: c.anuladoPor.nombre,
            fecha: c.anuladoEn,
          }
        : null,
    cuotas: cuotas.map(({ cuota, pendiente, total, pagada }) => ({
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
      enMora: cobrable && !pagada && estaEnMora(cuota.fechaVencimiento, fecha),
    })),
  };
}
