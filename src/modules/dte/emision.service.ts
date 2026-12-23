import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { aTexto, CERO, Decimal, redondear } from '../../common/dinero.js';
import {
  fechaATexto,
  fechaLocal,
  horaLocal,
  hoy,
  sumarMeses,
} from '../../common/fechas.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import {
  Prisma,
  type Cliente,
  type Dte,
  type DteEvento,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { leerAmbiente } from './ambiente.js';
import { exigirCodigo, valorCatalogo } from './catalogos/catalogos.js';
import { describirArticulo, describirMoto } from './describir.js';
import {
  calcularNeto,
  construirCreditoFiscal,
  construirNota,
  construirRemision,
  emisorDeNota,
  sinIva,
  type ReceptorConDocumento,
  type ReceptorConNit,
  type Relacionado,
} from './documentos.js';
import type { EmitirNotaDto, EmitirRemisionDto } from './dte.dto.js';
import { limiteInvalidacion } from './eventos.js';
import {
  construirFactura,
  identificacion,
  transmision,
  type Emisor,
  type Identidad,
  type LineaVenta,
  type MotivoContingencia,
} from './factura.js';
import { aJsonDte, leerJsonDte } from './json-dte.js';
import { siguienteNumeroControl } from './numero-control.js';
import { validarReglas } from './reglas-fiscales.js';
import { TIPOS_DTE, type TipoDte } from './tipos-dte.js';
import { validarSchema } from './validar-schema.js';

/** Un pago como se guarda en ventas.pagos. */
export interface PagoVenta {
  codigo: string | null;
  monto: string;
  referencia: string | null;
  plazo: string | null;
  periodo: number | null;
}

export const sinGuiones = (texto: string) => texto.replace(/[\s-]/g, '');

export const deEmisor = {
  empresa: { include: { configFiscal: true } },
  sucursal: true,
  puntoVenta: true,
} as const;
const deVenta = {
  ...deEmisor,
  cliente: true,
  lineas: { orderBy: { numero: 'asc' } },
} satisfies Prisma.VentaInclude;
type VentaCompleta = Prisma.VentaGetPayload<{ include: typeof deVenta }>;
export type Origen = Pick<VentaCompleta, 'empresa' | 'sucursal' | 'puntoVenta'>;

/** Lo que lleva Factura o crédito fiscal: una venta o el interés de una cuota. */
interface Facturable extends Origen {
  cliente: Cliente | null;
  condicion: number;
  total: Decimal;
  pagos: PagoVenta[];
  lineas: LineaVenta[];
  preciosIncluyenIva: boolean;
}

/** Lo que se lee de un documento ya guardado. */
interface DocumentoGuardado {
  identificacion: { fecEmi: string; horEmi: string };
  emisor: { nit: string; nombre: string };
  receptor:
    | (Partial<ReceptorConNit & ReceptorConDocumento> & { nombre: string })
    | null;
  cuerpoDocumento: {
    tipoItem: Decimal;
    descripcion: string;
    cantidad: Decimal;
    precioUni: Decimal;
    montoDescu: Decimal;
    ventaGravada: Decimal;
  }[];
  resumen: { totalGravada: Decimal; condicionOperacion: Decimal };
}
export const leer = (dte: Dte) =>
  leerJsonDte(dte.documento!) as unknown as DocumentoGuardado;

/** No cuentan: Hacienda no los recibió o ya no valen. */
const SIN_EFECTO = ['RECHAZADO', 'INVALIDADO', 'ERROR_VALIDACION'] as const;

/** Contingencia con sello, o que Hacienda dice que ya tiene. */
export const INFORMADA = {
  OR: [{ estado: 'SELLADO' }, { estado: 'INCIERTO', proximoIntentoEn: null }],
} satisfies Prisma.DteEventoWhereInput;

export const motivoDe = (e: DteEvento): MotivoContingencia => ({
  tipo: e.motivoCodigo!,
  motivo: e.motivo,
});

const emitidoEn = (dte: Dte) => {
  const { fecEmi, horEmi } = leer(dte).identificacion;
  return new Date(`${fecEmi}T${horEmi}-06:00`);
};

/**
 * Crea los documentos y los deja en la cola. Las ventas y los cobros solo le
 * piden «emitir este documento».
 */
@Injectable()
export class EmisionService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Factura o crédito fiscal de una venta, dentro de la transacción de la
   * venta: o se guardan los dos o ninguno.
   */
  async emitirVenta(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    ventaId: number,
    tipoDte: '01' | '03',
    claveIdempotencia: string,
  ): Promise<number> {
    const venta = await this.venta(tx, ventaId);
    return this.guardar(tx, usuario, venta, {
      tipoDte,
      claveIdempotencia,
      ventaId,
      clienteId: venta.cliente?.id ?? null,
      total: venta.total,
      construir: (identidad) => this.documentoDe(venta, tipoDte, identidad),
    });
  }

  /** Factura o crédito fiscal de un interés o una mora ya cobrados. */
  async emitirInteres(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    cuotaInteresId: number,
    puntoVentaId: number,
    tipoDte: '01' | '03',
  ): Promise<number> {
    const caja = await tx.puntoVenta.findUniqueOrThrow({
      where: { id: puntoVentaId },
      include: { empresa: deEmisor.empresa, sucursal: true },
    });
    const interes = await this.interes(tx, cuotaInteresId, {
      ...caja,
      puntoVenta: caja,
    });
    return this.guardar(tx, usuario, interes, {
      tipoDte,
      claveIdempotencia: randomUUID(),
      cuotaInteresId,
      clienteId: interes.cliente!.id,
      total: interes.total,
      construir: (identidad) => this.documentoDe(interes, tipoDte, identidad),
    });
  }

  /**
   * Antes de anular una venta o un pago: sus documentos se invalidan primero.
   * Si ya venció el plazo siguen vigentes, y se devuelven para dejar constancia.
   */
  async exigirInvalidados(
    tx: Prisma.TransactionClient,
    where: { ventaId: number } | { cuotaInteres: { pagoId: number } },
  ): Promise<number[]> {
    const ids = await tx.dte.findMany({
      where: { ...where, ambiente: leerAmbiente(process.env) },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const vigentes: number[] = [];
    for (const { id } of ids) {
      await tx.$queryRaw`SELECT id FROM dte WHERE id = ${id} FOR UPDATE`;
      const dte = await tx.dte.findUniqueOrThrow({ where: { id } });
      if ((SIN_EFECTO as readonly string[]).includes(dte.estado)) continue;
      if (dte.estado !== 'SELLADO') {
        throw new ConflictException(
          `El documento n.º ${id} todavía no tiene respuesta de Hacienda`,
        );
      }
      const limite = limiteInvalidacion(
        dte.tipoDte as TipoDte,
        dte.fechaEmision!,
        dte.selladoEn!,
      );
      if (hoy() <= limite) {
        throw new ConflictException(
          `Invalida primero el documento n.º ${id} (${dte.numeroControl})`,
        );
      }
      vigentes.push(id);
    }
    return vigentes;
  }

  /** Nota de crédito (05) o de débito (06) sobre un crédito fiscal sellado. */
  emitirNota(usuario: UsuarioSesion, ccfId: number, dto: EmitirNotaDto) {
    return this.unaVez(usuario, dto.tipo, dto.claveIdempotencia, async (tx) => {
      const ccf = await this.citable(tx, usuario, ccfId);
      if (ccf.tipoDte !== '03') {
        throw new UnprocessableEntityException(
          'Las notas solo ajustan créditos fiscales. Una Factura se invalida',
        );
      }
      const original = leer(ccf);
      const lineas = dto.lineas.map(({ item, monto, motivo }): LineaVenta => {
        const linea = original.cuerpoDocumento[item - 1];
        if (!linea) {
          throw new UnprocessableEntityException(
            `El crédito fiscal no tiene la línea ${item}`,
          );
        }
        const total = new Decimal(monto);
        if (total.lte(CERO)) {
          throw new UnprocessableEntityException('El monto debe ser mayor a 0');
        }
        return {
          descripcion: `${motivo}: ${linea.descripcion}`.slice(0, 1500),
          cantidad: 1,
          precioUnitario: sinIva(total),
          descuento: CERO,
          esServicio: linea.tipoItem.equals(2),
        };
      });
      const neto = calcularNeto(lineas);
      await this.exigirPlazoYSaldo(tx, ccf, dto.tipo, neto.suma);

      const { nit, ...receptor } = original.receptor as ReceptorConNit;
      const relacionado = citar(ccf);
      const id = await this.guardar(tx, usuario, ccf, {
        tipoDte: dto.tipo,
        claveIdempotencia: dto.claveIdempotencia,
        clienteId: ccf.clienteId,
        total: neto.total,
        relacionado: { ...relacionado, id: ccf.id },
        construir: (identidad, emisor) =>
          construirNota(dto.tipo, {
            ...identidad,
            emisor,
            receptor: { tipoDocumento: '36', numDocumento: nit, ...receptor },
            relacionado,
            lineas,
            condicion: original.resumen.condicionOperacion.toNumber(),
          }),
      });
      await registrarAuditoria(tx, usuario, {
        accion: dto.tipo === '05' ? 'dte.nota-credito' : 'dte.nota-debito',
        entidad: 'dte',
        entidadId: id,
        sucursalId: ccf.sucursalId,
        detalle: { ccfId, total: aTexto(neto.total) },
      });
      return id;
    });
  }

  /**
   * Nota de remisión (04) de una venta ya documentada, o de productos del
   * inventario. No mueve el inventario.
   */
  emitirRemision(usuario: UsuarioSesion, dto: EmitirRemisionDto) {
    exigirCodigo('025', dto.titulo);
    if ((dto.dteId === undefined) === (dto.lineas === undefined)) {
      throw new BadRequestException('Envía dteId o lineas, solo uno');
    }
    return this.unaVez(usuario, '04', dto.claveIdempotencia, async (tx) => {
      const caja = await tx.puntoVenta.findFirst({
        where: { id: dto.puntoVentaId, activo: true, ...alcance(usuario) },
        include: { empresa: deEmisor.empresa, sucursal: true },
      });
      if (!caja) throw new NotFoundException('Caja no encontrada');
      const origen: Origen = { ...caja, puntoVenta: caja };

      let lineas: LineaVenta[];
      let clienteId = dto.clienteId ?? null;
      let citado: Dte | null = null;
      if (dto.dteId !== undefined) {
        citado = await this.citable(tx, usuario, dto.dteId);
        if (citado.tipoDte !== '01' && citado.tipoDte !== '03') {
          throw new UnprocessableEntityException(
            'Solo se remite una Factura o un crédito fiscal',
          );
        }
        await this.exigirSinRemision(tx, citado.id);
        clienteId = citado.clienteId;
        // Los precios de la Factura llevan IVA; los de la remisión, no.
        const neto = citado.tipoDte === '01' ? sinIva : (m: Decimal) => m;
        // Los gastos y los intereses no se trasladan.
        lineas = leer(citado)
          .cuerpoDocumento.filter((l) => !l.tipoItem.equals(2))
          .map((l) => ({
            descripcion: l.descripcion,
            cantidad: l.cantidad.toNumber(),
            precioUnitario: neto(l.precioUni),
            descuento: neto(l.montoDescu),
          }));
        if (lineas.length === 0) {
          throw new UnprocessableEntityException(
            'El documento no tiene productos que remitir',
          );
        }
      } else {
        const incluyeIva = this.preciosIncluyenIva(origen);
        lineas = [];
        for (const linea of dto.lineas!) {
          const { precio, descripcion } = await this.enInventario(
            tx,
            caja.sucursalId,
            linea,
          );
          lineas.push({
            descripcion,
            cantidad: 1,
            precioUnitario: incluyeIva ? sinIva(precio) : precio,
            descuento: CERO,
          });
        }
      }

      const receptor = await this.receptorDeRemision(
        tx,
        usuario,
        origen,
        clienteId,
        citado ? undefined : dto.sucursalDestinoId,
        citado,
      );
      const { total } = calcularNeto(lineas);
      const relacionado = citado && citar(citado);
      const id = await this.guardar(tx, usuario, origen, {
        tipoDte: '04',
        claveIdempotencia: dto.claveIdempotencia,
        clienteId,
        total,
        relacionado: relacionado && { ...relacionado, id: citado!.id },
        construir: (identidad, emisor) =>
          construirRemision({
            ...identidad,
            emisor,
            receptor,
            bienTitulo: dto.titulo,
            relacionado,
            lineas,
            observaciones: dto.observaciones ?? null,
          }),
      });
      await registrarAuditoria(tx, usuario, {
        accion: 'dte.remision',
        entidad: 'dte',
        entidadId: id,
        sucursalId: caja.sucursalId,
        detalle: {
          titulo: dto.titulo,
          dteId: dto.dteId ?? null,
          sucursalDestinoId: dto.sucursalDestinoId ?? null,
        },
      });
      return id;
    });
  }

  /**
   * Emite de nuevo un documento con error, con los datos ya corregidos. El
   * original sigue vigente hasta que se invalide con este como reemplazo.
   */
  emitirReemplazo(usuario: UsuarioSesion, id: number, clave: string) {
    return this.unaVez(usuario, null, clave, async (tx) => {
      const original = await this.invalidable(tx, usuario, id);
      const tipoDte = original.tipoDte as TipoDte;
      if (tipoDte === '05') {
        throw new UnprocessableEntityException(
          'Una nota de crédito no lleva reemplazo: invalídala y emite otra',
        );
      }
      if (!original.esVigente) {
        throw new ConflictException(
          'Es el reemplazo de otro documento: invalida primero el original',
        );
      }
      const previo = await tx.dte.count({
        where: { reemplazaAId: id, estado: { not: 'INVALIDADO' } },
      });
      if (previo > 0) {
        throw new ConflictException('El documento ya tiene un reemplazo');
      }
      const facturable = await this.facturable(tx, original);
      const corregido = facturable ? null : await this.corregir(tx, original);
      const [citado] = original.relacionados;
      const nuevoId = await this.guardar(tx, usuario, original, {
        tipoDte,
        claveIdempotencia: clave,
        ventaId: original.ventaId,
        cuotaInteresId: original.cuotaInteresId,
        reemplazaAId: id,
        clienteId: original.clienteId,
        total: original.totalPagar!,
        relacionado: citado && {
          id: citado.relacionadoId!,
          tipoDocumento: citado.tipoDocumento,
          codigo: citado.numeroDocumento,
          fecha: fechaATexto(citado.fechaEmision),
        },
        construir: (identidad) =>
          facturable
            ? this.documentoDe(facturable, tipoDte as '01' | '03', identidad)
            : {
                ...corregido,
                identificacion: identificacion(tipoDte, identidad),
              },
      });
      await registrarAuditoria(tx, usuario, {
        accion: 'dte.reemplazo',
        entidad: 'dte',
        entidadId: nuevoId,
        sucursalId: original.sucursalId,
        detalle: { reemplazaAId: id },
      });
      return nuevoId;
    });
  }

  /** La contingencia abierta de una caja. Queda bloqueada para que no se cierre. */
  private async contingenciaAbierta(
    tx: Prisma.TransactionClient,
    puntoVentaId: number,
  ): Promise<DteEvento | null> {
    const [abierta] = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM dte_eventos
      WHERE punto_venta_id = ${puntoVentaId} AND tipo = 'CONTINGENCIA' AND fin IS NULL
        AND ambiente = ${leerAmbiente(process.env)}
      FOR UPDATE`;
    return abierta
      ? tx.dteEvento.findUniqueOrThrow({ where: { id: abierta.id } })
      : null;
  }

  /**
   * Pasa a contingencia un documento que Hacienda no recibió: mismo código,
   * número y fecha, con el modelo diferido.
   */
  async pasarAContingencia(
    tx: Prisma.TransactionClient,
    dte: Dte & Pick<Origen, 'empresa'>,
    evento: DteEvento,
  ) {
    const inicio = emitidoEn(dte);
    if (inicio < evento.inicio!) {
      await tx.dteEvento.update({ where: { id: evento.id }, data: { inicio } });
      evento.inicio = inicio;
    }
    const documento = leerJsonDte(dte.documento!);
    documento.identificacion = {
      ...(documento.identificacion as object),
      ...transmision(motivoDe(evento)),
    };
    await tx.dteEventoDocumento.create({
      data: { eventoId: evento.id, dteId: dte.id },
    });
    await tx.dte.update({
      where: { id: dte.id },
      data: {
        estado: 'GENERADO',
        tipoContingencia: evento.motivoCodigo,
        documento: this.validar(dte.tipoDte as TipoDte, documento, dte),
        documentoFirmado: null,
        proximoIntentoEn: new Date(),
        intentos: 0,
        ultimoError: null,
      },
    });
  }

  /**
   * Vuelve a poner en la cola un documento detenido. Uno rechazado se arma de
   * nuevo con los datos corregidos, pero conserva código, número y fecha
   * (Normativa, regla 10). Uno sin respuesta se consulta antes de reenviarlo.
   */
  async reintentar(usuario: UsuarioSesion, id: number) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM dte WHERE id = ${id} FOR UPDATE`;
      const dte = await tx.dte.findFirst({
        where: { id, ...alcance(usuario) },
        include: { ...deEmisor, cliente: true, relacionados: true },
      });
      if (!dte) throw new NotFoundException('Documento no encontrado');
      const ambiente = leerAmbiente(process.env);
      if (dte.ambiente !== ambiente) {
        throw new ConflictException('El documento es de otro ambiente');
      }
      let cambios: Prisma.DteUncheckedUpdateInput;
      const informe = await tx.dteEventoDocumento.findFirst({
        where: { dteId: id, evento: { tipo: 'CONTINGENCIA' } },
        include: { evento: true },
      });
      const informada =
        informe &&
        (await tx.dteEvento.count({
          where: { id: informe.eventoId, ...INFORMADA },
        }));
      if (informada === 0) {
        throw new ConflictException(
          'El documento espera el evento de contingencia: ciérrala primero',
        );
      }
      if (dte.estado === 'CONTINGENCIA') {
        cambios = { estado: 'INCIERTO' };
      } else if (dte.estado === 'RECHAZADO') {
        const { fecEmi, horEmi } = leer(dte).identificacion;
        const tipoDte = dte.tipoDte as TipoDte;
        let documento: object;
        const facturable = await this.facturable(tx, dte);
        if (facturable) {
          documento = this.documentoDe(facturable, tipoDte as '01' | '03', {
            ambiente,
            codigoGeneracion: dte.codigoGeneracion.toUpperCase(),
            numeroControl: dte.numeroControl!,
            fecha: fecEmi,
            hora: horEmi,
            contingencia: informe && motivoDe(informe.evento),
          });
        } else {
          documento = await this.corregir(tx, dte);
        }
        cambios = {
          estado: 'GENERADO',
          documentoFirmado: null,
          documento: this.validar(tipoDte, documento, dte),
        };
      } else {
        throw new ConflictException(
          dte.selloRecepcion
            ? 'El documento ya tiene sello'
            : 'El documento ya está en la cola',
        );
      }
      await tx.dte.update({
        where: { id },
        data: {
          ...cambios,
          intentos: 0,
          ultimoError: null,
          proximoIntentoEn: new Date(),
        },
      });
      // Rechazado es que Hacienda no lo tiene: puede pasar a contingencia.
      if (dte.estado === 'RECHAZADO' && !informe) {
        const abierta = await this.contingenciaAbierta(tx, dte.puntoVentaId);
        if (abierta) {
          const { documento } = await tx.dte.findUniqueOrThrow({
            where: { id },
          });
          await this.pasarAContingencia(tx, { ...dte, documento }, abierta);
        }
      }
      await registrarAuditoria(tx, usuario, {
        accion: 'dte.reintentar',
        entidad: 'dte',
        entidadId: id,
        sucursalId: dte.sucursalId,
        detalle: { desde: dte.estado, error: dte.ultimoError },
      });
    });
  }

  /** Una nota o remisión rechazada: cambian los datos de las partes, no los montos. */
  private async corregir(
    tx: Prisma.TransactionClient,
    dte: Dte &
      Origen & {
        cliente: Cliente | null;
        relacionados: { relacionadoId: number | null }[];
      },
  ): Promise<object> {
    const documento = leerJsonDte(dte.documento!);
    const emisor = this.emisor(dte);
    const citadoId = dte.relacionados[0]?.relacionadoId;
    if (dte.tipoDte === '04') {
      if (citadoId) await this.exigirSinRemision(tx, citadoId, dte.id);
      if (dte.cliente) {
        const { bienTitulo, tipoDocumento, numDocumento } =
          documento.receptor as ReceptorConDocumento & { bienTitulo: string };
        documento.receptor = {
          ...receptorConDocumento(dte.cliente),
          // Con un documento citado, la identificación es la de ese documento.
          ...(citadoId && { tipoDocumento, numDocumento }),
          bienTitulo,
        };
      }
      return { ...documento, emisor };
    }
    await tx.$queryRaw`SELECT id FROM dte WHERE id = ${citadoId} FOR UPDATE`;
    const ccf = await tx.dte.findUniqueOrThrow({ where: { id: citadoId! } });
    if (ccf.estado !== 'SELLADO') {
      throw new ConflictException('El crédito fiscal ya no está vigente');
    }
    await this.exigirPlazoYSaldo(
      tx,
      ccf,
      dte.tipoDte as '05' | '06',
      sumaGravada(leer(dte)),
    );
    return { ...documento, emisor: emisorDeNota(emisor) };
  }

  /** Repetir la petición devuelve el mismo documento. */
  private async unaVez(
    usuario: UsuarioSesion,
    /** Vacío en un reemplazo: es del tipo del original. */
    tipoDte: TipoDte | null,
    claveIdempotencia: string,
    emitir: (tx: Prisma.TransactionClient) => Promise<number>,
  ): Promise<number> {
    const existente = async () =>
      (
        await this.prisma.dte.findFirst({
          where: {
            claveIdempotencia,
            ...(tipoDte
              ? { tipoDte, reemplazaAId: null }
              : { reemplazaAId: { not: null } }),
            ...alcance(usuario),
          },
          select: { id: true },
        })
      )?.id;
    const previo = await existente();
    if (previo) return previo;
    try {
      return await this.prisma.$transaction(emitir);
    } catch (error) {
      const primero = await existente();
      if (primero) return primero;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Esa clave ya se usó en otro documento');
      }
      throw error;
    }
  }

  /** Numera, arma, valida y guarda. Si algo no cumple, no queda nada. */
  private async guardar(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    origen: Origen,
    d: {
      tipoDte: TipoDte;
      claveIdempotencia: string;
      ventaId?: number | null;
      cuotaInteresId?: number | null;
      reemplazaAId?: number;
      clienteId: number | null;
      total: Decimal;
      relacionado?: (Relacionado & { id: number }) | null;
      construir: (identidad: Identidad, emisor: Emisor) => object;
    },
  ): Promise<number> {
    const emisor = this.emisor(origen);
    const { sucursal, puntoVenta } = origen;
    // Antes de tomar la hora: no puede ser anterior al inicio.
    const abierta = await this.contingenciaAbierta(tx, puntoVenta!.id);
    const ahora = new Date();
    const fecha = fechaLocal(ahora);
    const anio = Number(fecha.slice(0, 4));
    const ambiente = leerAmbiente(process.env);
    const identidad: Identidad = {
      ambiente,
      codigoGeneracion: randomUUID().toUpperCase(),
      fecha,
      hora: horaLocal(ahora),
      contingencia: abierta && motivoDe(abierta),
      numeroControl: await siguienteNumeroControl(tx, {
        tipoDte: d.tipoDte,
        ambiente,
        anio,
        sucursalId: sucursal.id,
        codigoSucursal: sucursal.codigoMh!,
        codigoPuntoVenta: puntoVenta!.codigoMh,
      }),
    };
    const { id } = await tx.dte.create({
      data: {
        empresaId: sucursal.empresaId,
        sucursalId: sucursal.id,
        puntoVentaId: puntoVenta!.id,
        ambiente,
        tipoDte: d.tipoDte,
        version: TIPOS_DTE[d.tipoDte].version,
        codigoGeneracion: identidad.codigoGeneracion,
        numeroControl: identidad.numeroControl,
        anio,
        estado: 'GENERADO',
        claveIdempotencia: d.claveIdempotencia,
        ventaId: d.ventaId,
        cuotaInteresId: d.cuotaInteresId,
        reemplazaAId: d.reemplazaAId,
        esVigente: d.reemplazaAId === undefined,
        tipoContingencia: abierta?.motivoCodigo,
        ...(abierta && { eventos: { create: { eventoId: abierta.id } } }),
        clienteId: d.clienteId,
        fechaEmision: new Date(fecha),
        totalPagar: d.total,
        documento: this.validar(
          d.tipoDte,
          d.construir(identidad, emisor),
          origen,
        ),
        proximoIntentoEn: ahora,
        creadoPorId: usuario.id,
        ...(d.relacionado && {
          relacionados: {
            create: {
              relacionadoId: d.relacionado.id,
              tipoDocumento: d.relacionado.tipoDocumento,
              tipoGeneracion: 2,
              numeroDocumento: d.relacionado.codigo,
              fechaEmision: new Date(d.relacionado.fecha),
            },
          },
        }),
      },
    });
    return id;
  }

  /** Escribe el JSON y lo compara con el schema y las reglas de Hacienda. */
  private validar(
    tipoDte: TipoDte,
    documento: object,
    { empresa }: Pick<Origen, 'empresa'>,
  ): string {
    const texto = aJsonDte(documento);
    const datos: unknown = JSON.parse(texto);
    const deSchema = validarSchema(TIPOS_DTE[tipoDte].schema, datos);
    const problemas =
      deSchema.length > 0
        ? deSchema
        : validarReglas(datos, {
            montoIdentificacion: empresa.configFiscal!.montoIdentificacion,
          });
    if (problemas.length > 0) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        message: problemas.map((p) => `${p.campo}: ${p.mensaje}`),
        error: 'El documento no cumple las reglas de Hacienda',
      });
    }
    return texto;
  }

  /** Vacío en notas y remisiones, que se arman a partir de otro documento. */
  private async facturable(
    tx: Prisma.TransactionClient,
    dte: Dte & Origen,
  ): Promise<Facturable | null> {
    if (dte.ventaId) return this.venta(tx, dte.ventaId);
    if (dte.cuotaInteresId) return this.interes(tx, dte.cuotaInteresId, dte);
    return null;
  }

  private async venta(
    tx: Prisma.TransactionClient,
    id: number,
  ): Promise<Facturable> {
    const venta = await tx.venta.findUniqueOrThrow({
      where: { id },
      include: deVenta,
    });
    if (venta.estado === 'ANULADA') {
      throw new ConflictException('La venta está anulada');
    }
    return {
      ...venta,
      pagos: venta.pagos as unknown as PagoVenta[],
      preciosIncluyenIva: this.preciosIncluyenIva(venta),
    };
  }

  /** Lo cobrado ya incluye el IVA. */
  private async interes(
    tx: Prisma.TransactionClient,
    id: number,
    { empresa, sucursal, puntoVenta }: Origen,
  ): Promise<Facturable> {
    const { concepto, monto, fechaVencimiento, pago, cuota } =
      await tx.cuotaInteres.findUniqueOrThrow({
        where: { id },
        include: {
          pago: true,
          cuota: { include: { contrato: { include: { cliente: true } } } },
        },
      });
    if (!pago || pago.anuladoEn) {
      throw new ConflictException('El pago está anulado');
    }
    const { contrato } = cuota;
    const nombre = concepto === 'MORA' ? 'Interés por mora' : 'Interés';
    return {
      empresa,
      sucursal,
      puntoVenta,
      cliente: contrato.cliente,
      condicion: 1,
      total: monto,
      // Los cobros solo registran efectivo (P11).
      pagos: [
        {
          codigo: '01',
          monto: aTexto(monto),
          referencia: null,
          plazo: null,
          periodo: null,
        },
      ],
      lineas: [
        {
          descripcion: `${nombre} de la cuota ${cuota.numero} de ${contrato.plazoMeses}, contrato n.º ${contrato.numero}, con vencimiento el ${fechaATexto(fechaVencimiento)}`,
          cantidad: 1,
          precioUnitario: monto,
          descuento: CERO,
          esServicio: true,
        },
      ],
      preciosIncluyenIva: true,
    };
  }

  /** Un documento propio y sellado, bloqueado para que no se cite dos veces a la vez. */
  async citable(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    id: number,
  ) {
    await tx.$queryRaw`SELECT id FROM dte WHERE id = ${id} FOR UPDATE`;
    const dte = await tx.dte.findFirst({
      where: { id, ...alcance(usuario) },
      include: { ...deEmisor, cliente: true, relacionados: true },
    });
    if (!dte) throw new NotFoundException('Documento no encontrado');
    if (dte.estado !== 'SELLADO') {
      throw new ConflictException('El documento no tiene sello vigente');
    }
    if (dte.ambiente !== leerAmbiente(process.env)) {
      throw new ConflictException('El documento es de otro ambiente');
    }
    const enCurso = await tx.dteEvento.count({
      where: {
        tipo: 'INVALIDACION',
        estado: { not: 'RECHAZADO' },
        documentos: { some: { dteId: id } },
      },
    });
    if (enCurso > 0) {
      throw new ConflictException('El documento se está invalidando');
    }
    return dte;
  }

  /** Lo que se pide antes de invalidar o de emitir un reemplazo (Cuadro 6). */
  async invalidable(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    id: number,
  ) {
    const dte = await this.citable(tx, usuario, id);
    const limite = limiteInvalidacion(
      dte.tipoDte as TipoDte,
      dte.fechaEmision!,
      dte.selladoEn!,
    );
    if (hoy() > limite) {
      throw new UnprocessableEntityException(
        `El plazo para invalidar venció el ${fechaATexto(limite)}`,
      );
    }
    const notas = await tx.dte.count({
      where: {
        tipoDte: { in: ['05', '06'] },
        estado: { notIn: [...SIN_EFECTO] },
        relacionados: { some: { relacionadoId: id } },
      },
    });
    if (notas > 0) {
      throw new ConflictException(
        'El crédito fiscal tiene notas vigentes: invalídalas primero',
      );
    }
    return dte;
  }

  /** Campos 17 y 92: tres meses, y las notas de crédito no pasan del total. */
  private async exigirPlazoYSaldo(
    tx: Prisma.TransactionClient,
    ccf: Dte,
    tipo: '05' | '06',
    suma: Decimal,
  ) {
    if (hoy() > sumarMeses(ccf.fechaEmision!, 3)) {
      throw new UnprocessableEntityException(
        'Pasaron más de 3 meses desde el crédito fiscal',
      );
    }
    if (tipo === '06') return;
    const previas = await tx.dte.findMany({
      where: {
        tipoDte: '05',
        estado: { notIn: [...SIN_EFECTO] },
        relacionados: { some: { relacionadoId: ccf.id } },
      },
    });
    const usado = previas.reduce((s, n) => s.plus(sumaGravada(leer(n))), CERO);
    const disponible = sumaGravada(leer(ccf)).minus(usado);
    // En centavos: las líneas llevan 8 decimales y el total, 2.
    if (redondear(suma).gt(redondear(disponible))) {
      throw new UnprocessableEntityException(
        `Las notas de crédito pasarían del total. Quedan ${aTexto(disponible)} sin IVA`,
      );
    }
  }

  private async exigirSinRemision(
    tx: Prisma.TransactionClient,
    citadoId: number,
    /** La que se corrige no cuenta. */
    excepto?: number,
  ) {
    const previa = await tx.dte.count({
      where: {
        id: { not: excepto },
        tipoDte: '04',
        estado: { notIn: [...SIN_EFECTO] },
        relacionados: { some: { relacionadoId: citadoId } },
      },
    });
    if (previa > 0) {
      throw new ConflictException('Ese documento ya tiene nota de remisión');
    }
  }

  private async enInventario(
    tx: Prisma.TransactionClient,
    sucursalId: number,
    { motoId, articuloId, serie }: NonNullable<EmitirRemisionDto['lineas']>[0],
  ) {
    if ((motoId === undefined) === (articuloId === undefined)) {
      throw new BadRequestException(
        'Cada línea lleva motoId o articuloId, solo uno',
      );
    }
    if (motoId !== undefined) {
      const moto = await tx.moto.findFirst({
        where: { id: motoId, sucursalId, estado: 'DISPONIBLE' },
        include: { modelo: true },
      });
      return { descripcion: describirMoto(moto), precio: moto!.precio };
    }
    if (!serie) throw new BadRequestException('Falta la serie del artículo');
    const articulo = await tx.articulo.findFirst({
      where: { id: articuloId, sucursalId, activo: true, stock: { gt: 0 } },
    });
    return describirArticulo(articulo, serie.toUpperCase());
  }

  private async receptorDeRemision(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    origen: Origen,
    clienteId: number | null,
    sucursalDestinoId: number | undefined,
    citado: Dte | null,
  ): Promise<ReceptorConDocumento> {
    if (sucursalDestinoId !== undefined) {
      if (clienteId !== null) {
        throw new BadRequestException(
          'Envía clienteId o sucursalDestinoId, solo uno',
        );
      }
      if (sucursalDestinoId === origen.sucursal.id) {
        throw new BadRequestException('El destino es la misma sucursal');
      }
      const destino = await tx.sucursal.findFirst({
        where: { id: sucursalDestinoId, empresaId: usuario.empresaId },
      });
      if (!destino) throw new NotFoundException('Sucursal no encontrada');
      // Entre sucursales, quien recibe es la misma empresa.
      const {
        nit,
        codEstable: _,
        codPuntoVenta: __,
        ...empresa
      } = this.emisor({ ...origen, sucursal: destino });
      return { tipoDocumento: '36', numDocumento: nit, ...empresa };
    }
    if (clienteId === null) {
      throw new UnprocessableEntityException(
        'La remisión necesita un cliente o una sucursal de destino',
      );
    }
    const cliente = await tx.cliente.findFirst({
      where: { id: clienteId, ...alcance(usuario) },
    });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');
    const receptor = receptorConDocumento(cliente);
    // El receptor se identifica igual que en el documento citado (campo 39).
    const previo = citado && leer(citado).receptor;
    const numero = previo?.nit ?? previo?.numDocumento;
    return numero
      ? {
          ...receptor,
          tipoDocumento: previo?.nit ? '36' : previo!.tipoDocumento!,
          numDocumento: numero,
        }
      : receptor;
  }

  private preciosIncluyenIva({ empresa }: Pick<Origen, 'empresa'>): boolean {
    const incluyen = empresa.configFiscal?.preciosIncluyenIva ?? null;
    if (incluyen === null) {
      faltan('para facturar', ['si los precios incluyen IVA']);
    }
    return incluyen;
  }

  /** Datos de la empresa, o un error que dice todo lo que falta de una vez. */
  emisor({ empresa, sucursal, puntoVenta }: Origen): Emisor {
    const config = empresa.configFiscal;
    exigir('para facturar', {
      'razón social': config?.razonSocial,
      'NIT de la empresa': empresa.nit,
      'NRC de la empresa': empresa.nrc,
      'actividad económica': config?.codActividad,
      'teléfono fiscal': config?.telefono,
      'correo fiscal': config?.correo,
      'código de Hacienda de la sucursal': sucursal.codigoMh,
      'departamento de la sucursal': sucursal.codDepartamento,
      'municipio de la sucursal': sucursal.codMunicipio,
      'distrito de la sucursal': sucursal.codDistrito,
      'dirección de la sucursal': sucursal.direccion,
      'caja que emite': puntoVenta,
    });
    return {
      nit: sinGuiones(empresa.nit!),
      nrc: sinGuiones(empresa.nrc!),
      nombre: config!.razonSocial!,
      codActividad: config!.codActividad!,
      descActividad: valorCatalogo('019', config!.codActividad!) ?? '',
      nombreComercial: config!.nombreComercial,
      direccion: {
        departamento: sucursal.codDepartamento!,
        municipio: sucursal.codMunicipio!,
        distrito: sucursal.codDistrito!,
        complemento: sucursal.direccion!.slice(0, 200),
      },
      telefono: config!.telefono!,
      correo: config!.correo!,
      codEstable: sucursal.codigoMh!,
      codPuntoVenta: puntoVenta!.codigoMh,
    };
  }

  private documentoDe(
    venta: Facturable,
    tipoDte: '01' | '03',
    identidad: Identidad,
  ): object {
    const { cliente } = venta;
    const incluyeIva = venta.preciosIncluyenIva;
    const comun = {
      ...identidad,
      emisor: this.emisor(venta),
      condicion: venta.condicion,
      pagos: venta.pagos.map(({ monto, ...pago }) => ({
        codigo: pago.codigo,
        montoPago: new Decimal(monto),
        referencia: pago.referencia,
        plazo: pago.plazo,
        periodo: pago.periodo,
      })),
    };
    const dui = cliente?.dui && sinGuiones(cliente.dui);
    const nit = cliente?.nit && sinGuiones(cliente.nit);
    const documento =
      tipoDte === '01'
        ? construirFactura({
            ...comun,
            receptor: cliente && {
              tipoDocumento: dui ? '13' : nit ? '36' : null,
              numDocumento: dui || nit || null,
              nrc: null,
              nombre: cliente.nombre,
              codActividad: null,
              descActividad: null,
              direccion: direccionDe(cliente),
              telefono: telefonoDe(cliente),
              correo: cliente.correo,
            },
            lineas: venta.lineas,
            preciosIncluyenIva: incluyeIva,
          })
        : construirCreditoFiscal({
            ...comun,
            receptor: receptorConNit(cliente),
            lineas: venta.lineas.map((l) => ({
              descripcion: l.descripcion,
              cantidad: l.cantidad,
              precioUnitario: incluyeIva
                ? sinIva(l.precioUnitario)
                : l.precioUnitario,
              descuento: incluyeIva ? sinIva(l.descuento) : l.descuento,
              esServicio: l.esServicio,
            })),
          });
    if (!documento.resumen.totalPagar.equals(venta.total)) {
      throw new ConflictException(
        'El total del documento no coincide con el de la venta',
      );
    }
    return documento;
  }
}

function faltan(para: string, datos: string[]): never {
  throw new UnprocessableEntityException(
    `Falta configurar ${para}: ${datos.join(', ')}`,
  );
}

function exigir(para: string, datos: Record<string, unknown>) {
  const vacios = Object.entries(datos)
    .filter(
      ([, valor]) => valor === null || valor === undefined || valor === '',
    )
    .map(([nombre]) => nombre);
  if (vacios.length > 0) faltan(para, vacios);
}

const citar = (dte: Dte): Relacionado => ({
  tipoDocumento: dte.tipoDte,
  codigo: dte.codigoGeneracion.toUpperCase(),
  fecha: fechaATexto(dte.fechaEmision!),
});

const sumaGravada = ({ cuerpoDocumento }: DocumentoGuardado) =>
  cuerpoDocumento.reduce((s, i) => s.plus(i.ventaGravada), CERO);

/** Es opcional en la Factura; incompleta, Hacienda la rechaza. */
const direccionDe = (c: Cliente) =>
  c.codDepartamento && c.codMunicipio && c.codDistrito && c.direccionCasa
    ? {
        departamento: c.codDepartamento,
        municipio: c.codMunicipio,
        distrito: c.codDistrito,
        complemento: c.direccionCasa.slice(0, 200),
      }
    : null;

const telefonoDe = ({ celular }: Cliente) =>
  celular && celular.length >= 8 ? celular : null;

const receptorBase = (c: Cliente) => ({
  nrc: c.nrc && sinGuiones(c.nrc),
  nombre: c.nombre,
  codActividad: c.codActividad!,
  descActividad: valorCatalogo('019', c.codActividad!) ?? '',
  nombreComercial: c.nombreComercial,
  direccion: direccionDe(c),
  telefono: telefonoDe(c),
  correo: c.correo,
});

function receptorConNit(cliente: Cliente | null): ReceptorConNit {
  if (!cliente) {
    throw new UnprocessableEntityException(
      'El crédito fiscal necesita un cliente',
    );
  }
  // El NIT de una persona natural puede ser su DUI.
  const nit = cliente.nit ?? cliente.dui;
  exigir('el cliente para crédito fiscal', {
    NIT: nit,
    NRC: cliente.nrc,
    'actividad económica': cliente.codActividad,
    'dirección, departamento, municipio y distrito': direccionDe(cliente),
    correo: cliente.correo,
  });
  return { nit: sinGuiones(nit!), ...receptorBase(cliente) };
}

/** Con NRC se identifica con NIT; sin NRC, con DUI (campo 38). */
function receptorConDocumento(cliente: Cliente): ReceptorConDocumento {
  const { nrc, nit, dui } = cliente;
  const usaNit = Boolean(nrc) || !dui;
  const numero = usaNit ? (nit ?? dui) : dui;
  exigir('el cliente para la remisión', {
    'DUI o NIT': numero,
    'actividad económica': cliente.codActividad,
  });
  return {
    tipoDocumento: usaNit ? '36' : '13',
    numDocumento: sinGuiones(numero!),
    ...receptorBase(cliente),
  };
}
