import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { aTexto } from '../../common/dinero.js';
import { fechaATexto } from '../../common/fechas.js';
import { EsDinero, PaginaDto, Recortar } from '../../common/validacion.js';
import {
  EstadoDte,
  MedioEntrega,
  TipoEvento,
  type DteEvento,
  type DteTransmision,
  type Prisma,
} from '../../generated/prisma/client.js';
import { TIPOS_DTE } from './tipos-dte.js';

export class BuscarDteDto extends PaginaDto {
  @IsOptional()
  @IsEnum(EstadoDte)
  estado?: EstadoDte;

  @IsOptional()
  @IsIn(Object.keys(TIPOS_DTE))
  tipoDte?: string;
}

export class LineaNotaDto {
  /** Número de línea del crédito fiscal que se ajusta */
  @IsInt()
  @Min(1)
  item: number;

  /** Cuánto se resta o se suma, con IVA */
  @EsDinero()
  monto: string;

  /** Como "Devolución" o "Descuento posterior" */
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  motivo: string;
}

export class EmitirNotaDto {
  /** Repetirla devuelve la misma nota */
  @IsUUID()
  claveIdempotencia: string;

  /** 05 nota de crédito, 06 nota de débito */
  @IsIn(['05', '06'])
  tipo: '05' | '06';

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LineaNotaDto)
  lineas: LineaNotaDto[];
}

export class LineaRemisionDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  motoId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  articuloId?: number;

  /** Obligatorio con articuloId */
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  serie?: string;
}

export class EmitirRemisionDto {
  /** Repetirla devuelve la misma remisión */
  @IsUUID()
  claveIdempotencia: string;

  /** Caja que emite */
  @IsInt()
  @Min(1)
  puntoVentaId: number;

  /** CAT-025: 01 depósito, 02 propiedad, 03 consignación, 04 traslado, 05 otros */
  @IsString()
  titulo: string;

  /** Factura o crédito fiscal que se entrega. Si no, usa lineas */
  @IsOptional()
  @IsInt()
  @Min(1)
  dteId?: number;

  /** Productos disponibles en la sucursal de la caja */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LineaRemisionDto)
  lineas?: LineaRemisionDto[];

  /** Quién recibe, con lineas: un cliente o una sucursal */
  @IsOptional()
  @IsInt()
  @Min(1)
  clienteId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  sucursalDestinoId?: number;

  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(3000)
  observaciones?: string;
}

export class EmitirReemplazoDto {
  /** Repetirla devuelve el mismo reemplazo */
  @IsUUID()
  claveIdempotencia: string;
}

export class PersonaEventoDto {
  @Recortar()
  @IsString()
  @MinLength(5)
  @MaxLength(100)
  nombre: string;

  /** CAT-022: 13 DUI, 36 NIT, 03 pasaporte, 02 carné de residente, 37 otro */
  @IsString()
  tipoDocumento: string;

  @Recortar()
  @IsString()
  @MinLength(5)
  @MaxLength(20)
  documento: string;
}

export class InvalidarDto {
  /** Repetirla devuelve el mismo evento */
  @IsUUID()
  claveIdempotencia: string;

  /** CAT-024: 1 error en el documento, 2 se rescinde la operación, 3 otro */
  @IsIn([1, 2, 3])
  tipo: 1 | 2 | 3;

  @Recortar()
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  motivo: string;

  /** Quién realiza la invalidación */
  @ValidateNested()
  @Type(() => PersonaEventoDto)
  @IsDefined()
  responsable: PersonaEventoDto;

  /** Quién la pide */
  @ValidateNested()
  @Type(() => PersonaEventoDto)
  @IsDefined()
  solicita: PersonaEventoDto;
}

export class AbrirContingenciaDto {
  /** Repetirla devuelve la misma contingencia */
  @IsUUID()
  claveIdempotencia: string;

  @IsInt()
  @Min(1)
  puntoVentaId: number;

  /** CAT-005: 1 Hacienda, 2 sistema propio, 3 internet, 4 energía, 5 otro */
  @IsIn([1, 2, 3, 4, 5])
  tipo: number;

  /** Obligatorio con el tipo 5; los demás no lo llevan */
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  motivo?: string;
}

export class CerrarContingenciaDto {
  /** Responsable del establecimiento */
  @ValidateNested()
  @Type(() => PersonaEventoDto)
  @IsDefined()
  responsable: PersonaEventoDto;
}

export class RetornoDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LineaNotaDto)
  lineas: LineaNotaDto[];
}

export class BuscarEventosDto extends PaginaDto {
  @IsOptional()
  @IsEnum(TipoEvento)
  tipo?: TipoEvento;

  @IsOptional()
  @IsEnum(EstadoDte)
  estado?: EstadoDte;
}

export class RegistrarEntregaDto {
  @IsIn(Object.values(MedioEntrega))
  medio: MedioEntrega;

  /** Correo o teléfono al que se envió */
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  destino?: string;
}

export class DteResumen {
  id: number;
  sucursalId: number;
  ventaId: number | null;
  tipoDte: string;
  /** "00" pruebas, "01" producción */
  ambiente: string;
  estado: EstadoDte;
  /** Sellado con observaciones de Hacienda; es válido */
  observado: boolean;
  codigoGeneracion: string;
  numeroControl: string | null;
  fechaEmision: string | null;
  cliente: string | null;
  totalPagar: string | null;
  selloRecepcion: string | null;
  /** Por qué no avanza */
  ultimoError: string | null;
}

export class ListaDte {
  datos: DteResumen[];
  total: number;
}

export class TransmisionRespuesta {
  accion: string;
  iniciadaEn: Date;
  terminadaEn: Date | null;
  estadoHttp: number | null;
  error: string | null;
}

export class EntregaRespuesta {
  medio: MedioEntrega;
  destino: string | null;
  creadoEn: Date;
}

export class RelacionadoRespuesta {
  dteId: number | null;
  tipoDocumento: string;
  numeroDocumento: string;
}

export class EventoResumen {
  id: number;
  tipo: TipoEvento;
  estado: EstadoDte;
  sucursalId: number;
  puntoVentaId: number;
  codigoGeneracion: string;
  /** CAT-024 en la invalidación, CAT-005 en la contingencia */
  motivoCodigo: number | null;
  motivo: string | null;
  inicio: Date | null;
  fin: Date | null;
  selloRecepcion: string | null;
  ultimoError: string | null;
  creadoEn: Date;
}

export class ListaEventos {
  datos: EventoResumen[];
  total: number;
}

export class DocumentoDeEvento {
  dteId: number;
  tipoDte: string;
  numeroControl: string | null;
  estado: EstadoDte;
  reemplazoId: number | null;
}

export class EventoDetalle extends EventoResumen {
  /** Usuario del sistema que lo hizo */
  usuario: string;
  responsable: string | null;
  solicita: string | null;
  documentos: DocumentoDeEvento[];
  transmisiones: TransmisionRespuesta[];
}

export class BorradorRetorno {
  /** Siempre false: los manuales no dicen a dónde se envía */
  enviado: boolean;
  aviso: string;
  @ApiProperty({ type: Object })
  documento: Record<string, unknown>;
}

export class DteDetalle extends DteResumen {
  /** En contingencia, el código de CAT-005 */
  tipoContingencia: number | null;
  /** El documento que este sustituye */
  reemplazaAId: number | null;
  /** Los que sustituyen a este */
  reemplazoIds: number[];
  eventos: EventoResumen[];
  /** Documentos que cita, como el crédito fiscal de una nota */
  relacionados: RelacionadoRespuesta[];
  transmisiones: TransmisionRespuesta[];
  entregas: EntregaRespuesta[];
}

const aTransmision = (t: DteTransmision): TransmisionRespuesta => ({
  accion: t.accion,
  iniciadaEn: t.iniciadaEn,
  terminadaEn: t.terminadaEn,
  estadoHttp: t.estadoHttp,
  error: t.error,
});

export const aEventoResumen = (e: DteEvento): EventoResumen => ({
  id: e.id,
  tipo: e.tipo,
  estado: e.estado,
  sucursalId: e.sucursalId,
  puntoVentaId: e.puntoVentaId,
  codigoGeneracion: e.codigoGeneracion.toUpperCase(),
  motivoCodigo: e.motivoCodigo,
  motivo: e.motivo,
  inicio: e.inicio,
  fin: e.fin,
  selloRecepcion: e.selloRecepcion,
  ultimoError: e.ultimoError,
  creadoEn: e.creadoEn,
});

export const aEventoDetalle = (
  e: Prisma.DteEventoGetPayload<{
    include: {
      usuario: true;
      documentos: { include: { dte: true } };
      transmisiones: true;
    };
  }>,
): EventoDetalle => ({
  ...aEventoResumen(e),
  usuario: e.usuario.nombre,
  responsable: e.responsableNombre,
  solicita: e.solicitaNombre,
  documentos: e.documentos.map(({ dte, reemplazoId }) => ({
    dteId: dte.id,
    tipoDte: dte.tipoDte,
    numeroControl: dte.numeroControl,
    estado: dte.estado,
    reemplazoId,
  })),
  transmisiones: e.transmisiones.map(aTransmision),
});

type Fila = Prisma.DteGetPayload<{ include: { cliente: true } }>;

export const aDteResumen = (d: Fila): DteResumen => ({
  id: d.id,
  sucursalId: d.sucursalId,
  ventaId: d.ventaId,
  tipoDte: d.tipoDte,
  ambiente: d.ambiente,
  estado: d.estado,
  observado: d.observado,
  codigoGeneracion: d.codigoGeneracion.toUpperCase(),
  numeroControl: d.numeroControl,
  fechaEmision: d.fechaEmision && fechaATexto(d.fechaEmision),
  cliente: d.cliente?.nombre ?? null,
  totalPagar: d.totalPagar && aTexto(d.totalPagar),
  selloRecepcion: d.selloRecepcion,
  ultimoError: d.ultimoError,
});

export const aDteDetalle = (
  d: Fila &
    Prisma.DteGetPayload<{
      include: {
        transmisiones: true;
        entregas: true;
        relacionados: true;
        eventos: { include: { evento: true } };
        reemplazos: { select: { id: true } };
      };
    }>,
): DteDetalle => ({
  ...aDteResumen(d),
  tipoContingencia: d.tipoContingencia,
  reemplazaAId: d.reemplazaAId,
  reemplazoIds: d.reemplazos.map((r) => r.id),
  eventos: d.eventos.map((e) => aEventoResumen(e.evento)),
  relacionados: d.relacionados.map((r) => ({
    dteId: r.relacionadoId,
    tipoDocumento: r.tipoDocumento,
    numeroDocumento: r.numeroDocumento,
  })),
  transmisiones: d.transmisiones.map(aTransmision),
  entregas: d.entregas.map((e) => ({
    medio: e.medio,
    destino: e.destino,
    creadoEn: e.creadoEn,
  })),
});
