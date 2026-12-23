import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Decimal } from '../../common/dinero.js';
import {
  fechaATexto,
  fechaLocal,
  horaLocal,
  hoy,
  sumarMeses,
} from '../../common/fechas.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina } from '../../common/validacion.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { leerAmbiente } from './ambiente.js';
import { exigirCodigo } from './catalogos/catalogos.js';
import type {
  AbrirContingenciaDto,
  BuscarEventosDto,
  InvalidarDto,
  PersonaEventoDto,
  RetornoDto,
} from './dte.dto.js';
import {
  deEmisor,
  EmisionService,
  leer,
  motivoDe,
  sinGuiones,
  type Origen,
} from './emision.service.js';
import {
  construirContingencia,
  construirInvalidacion,
  construirRetorno,
} from './eventos.js';
import { HaciendaCliente, NoEnviado } from './hacienda.js';
import { aJsonDte, archivoFirmado } from './json-dte.js';
import { pdfInvalidacion } from './pdf.js';
import { EVENTOS } from './tipos-dte.js';
import { validarSchema } from './validar-schema.js';

type Tx = Prisma.TransactionClient;

/** Invalidación, contingencia y retorno. ColaDteService los firma y envía. */
@Injectable()
export class EventosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emision: EmisionService,
    private readonly hacienda: HaciendaCliente,
  ) {}

  async listar(usuario: UsuarioSesion, filtros: BuscarEventosDto) {
    const where: Prisma.DteEventoWhereInput = {
      ...alcance(usuario),
      tipo: filtros.tipo,
      estado: filtros.estado,
    };
    const [datos, total] = await Promise.all([
      this.prisma.dteEvento.findMany({
        where,
        orderBy: { id: 'desc' },
        ...aPagina(filtros),
      }),
      this.prisma.dteEvento.count({ where }),
    ]);
    return { datos, total };
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const evento = await this.prisma.dteEvento.findFirst({
      where: { id, ...alcance(usuario) },
      include: {
        usuario: true,
        documentos: { include: { dte: true }, orderBy: { dteId: 'asc' } },
        transmisiones: { orderBy: { id: 'asc' } },
      },
    });
    if (!evento) throw new NotFoundException('Evento no encontrado');
    return evento;
  }

  private async sellado(usuario: UsuarioSesion, id: number) {
    const evento = await this.obtener(usuario, id);
    if (!evento.selloRecepcion) {
      throw new ConflictException('El evento todavía no tiene sello');
    }
    return { evento, nombre: evento.codigoGeneracion.toUpperCase() };
  }

  async archivoJson(usuario: UsuarioSesion, id: number) {
    const { evento, nombre } = await this.sellado(usuario, id);
    return { nombre: `${nombre}.json`, contenido: archivoFirmado(evento) };
  }

  async archivoPdf(usuario: UsuarioSesion, id: number) {
    const { evento, nombre } = await this.sellado(usuario, id);
    if (evento.tipo !== 'INVALIDACION') {
      throw new ConflictException('Solo la invalidación se entrega en PDF');
    }
    return {
      nombre: `${nombre}.pdf`,
      contenido: await pdfInvalidacion(
        evento.documento!,
        evento.selloRecepcion!,
      ),
    };
  }

  /**
   * Pide invalidar un documento sellado. El documento sigue vigente hasta que
   * Hacienda selle el evento.
   */
  invalidar(usuario: UsuarioSesion, dteId: number, dto: InvalidarDto) {
    const responsable = persona(dto.responsable);
    const solicita = persona(dto.solicita);
    return this.unaVez(
      usuario,
      'INVALIDACION',
      dto.claveIdempotencia,
      async (tx) => {
        const dte = await this.emision.invalidable(tx, usuario, dteId);
        const reemplazo = await tx.dte.findFirst({
          where: { reemplazaAId: dteId, estado: { not: 'INVALIDADO' } },
        });
        if (dto.tipo === 2 || dte.tipoDte === '05') {
          if (reemplazo) {
            throw new ConflictException(
              'El documento ya tiene un reemplazo: usa el tipo 1 o 3',
            );
          }
        } else if (reemplazo?.estado !== 'SELLADO') {
          throw new ConflictException(
            reemplazo
              ? 'El reemplazo todavía no tiene sello'
              : 'Primero emite el documento que lo reemplaza',
          );
        }

        const ahora = new Date();
        const { emisor, receptor } = leer(dte);
        const fechaDte = fechaATexto(dte.fechaEmision!);
        const codigoGeneracion = randomUUID().toUpperCase();
        const documento = construirInvalidacion({
          ambiente: leerAmbiente(process.env),
          codigoGeneracion,
          // Solo la Factura lleva la fecha del día (Anexo V, campo 9).
          fecha: dte.tipoDte === '01' ? fechaLocal(ahora) : fechaDte,
          hora: horaLocal(ahora),
          emisor: {
            ...this.emision.emisor(dte),
            nit: emisor.nit,
            nombre: emisor.nombre,
          },
          documento: {
            tipoDte: dte.tipoDte,
            codigoGeneracion: dte.codigoGeneracion.toUpperCase(),
            selloRecibido: dte.selloRecepcion!,
            numeroControl: dte.numeroControl!,
            fecha: fechaDte,
            receptor: receptor && {
              ...receptor,
              telefono: receptor.telefono ?? null,
              correo: receptor.correo ?? null,
            },
          },
          reemplazo: reemplazo?.codigoGeneracion.toUpperCase() ?? null,
          tipo: dto.tipo,
          motivo: dto.motivo,
          responsable,
          solicita,
        });
        const evento = await tx.dteEvento.create({
          data: {
            ...base(usuario, dte, 'INVALIDACION'),
            codigoGeneracion,
            claveIdempotencia: dto.claveIdempotencia,
            estado: 'GENERADO',
            motivoCodigo: dto.tipo,
            motivo: dto.motivo,
            ...deResponsable(responsable),
            solicitaNombre: solicita.nombre,
            solicitaTipoDoc: solicita.tipoDocumento,
            solicitaDocumento: solicita.documento,
            documento: validar('INVALIDACION', documento),
            proximoIntentoEn: ahora,
            documentos: { create: { dteId, reemplazoId: reemplazo?.id } },
          },
        });
        await registrarAuditoria(tx, usuario, {
          accion: 'dte.invalidar',
          entidad: 'dte',
          entidadId: dteId,
          sucursalId: dte.sucursalId,
          detalle: {
            eventoId: evento.id,
            tipo: dto.tipo,
            motivo: dto.motivo,
            reemplazoId: reemplazo?.id ?? null,
          },
        });
        return evento.id;
      },
    );
  }

  /**
   * Desde aquí la caja emite en contingencia. Se lleva también lo que no llegó
   * a salir; lo que pudo llegar a Hacienda se sigue consultando.
   */
  abrirContingencia(usuario: UsuarioSesion, dto: AbrirContingenciaDto) {
    if ((dto.tipo === 5) !== (dto.motivo !== undefined)) {
      throw new UnprocessableEntityException(
        'El motivo va solo, y siempre, con el tipo 5',
      );
    }
    return this.unaVez(
      usuario,
      'CONTINGENCIA',
      dto.claveIdempotencia,
      async (tx) => {
        const caja = await tx.puntoVenta.findFirst({
          where: { id: dto.puntoVentaId, activo: true, ...alcance(usuario) },
          include: { empresa: deEmisor.empresa, sucursal: true },
        });
        if (!caja) throw new NotFoundException('Caja no encontrada');
        await tx.$queryRaw`SELECT id FROM puntos_venta WHERE id = ${caja.id} FOR UPDATE`;
        const abierta = await tx.dteEvento.count({
          where: { puntoVentaId: caja.id, tipo: 'CONTINGENCIA', fin: null },
        });
        if (abierta > 0) {
          throw new ConflictException('La caja ya está en contingencia');
        }
        // Para no descubrir al cerrar que falta un dato.
        this.emision.emisor({ ...caja, puntoVenta: caja });
        const evento = await tx.dteEvento.create({
          data: {
            ...base(
              usuario,
              { sucursalId: caja.sucursalId, puntoVentaId: caja.id },
              'CONTINGENCIA',
            ),
            codigoGeneracion: randomUUID(),
            claveIdempotencia: dto.claveIdempotencia,
            estado: 'PENDIENTE',
            motivoCodigo: dto.tipo,
            motivo: dto.motivo ?? null,
            inicio: new Date(),
          },
        });
        const detenidos = await tx.$queryRaw<{ id: number }[]>`
          SELECT id FROM dte
          WHERE punto_venta_id = ${caja.id} AND estado IN ('GENERADO', 'FIRMADO')
            AND tipo_contingencia IS NULL AND ambiente = ${evento.ambiente}
          ORDER BY id FOR UPDATE`;
        const documentos = await tx.dte.findMany({
          where: { id: { in: detenidos.map((d) => d.id) } },
          include: { empresa: deEmisor.empresa },
          orderBy: { id: 'asc' },
        });
        for (const dte of documentos) {
          await this.emision.pasarAContingencia(tx, dte, evento);
        }
        await registrarAuditoria(tx, usuario, {
          accion: 'dte.contingencia.abrir',
          entidad: 'dte_evento',
          entidadId: evento.id,
          sucursalId: caja.sucursalId,
          detalle: {
            tipo: dto.tipo,
            puntoVentaId: caja.id,
            detenidos: documentos.length,
          },
        });
        return evento.id;
      },
    );
  }

  /**
   * Hacienda ya responde: se le informa y después se envían los documentos. Si
   * rechazó el evento, se repite con los datos corregidos.
   */
  async cerrarContingencia(
    usuario: UsuarioSesion,
    id: number,
    dto: { responsable: PersonaEventoDto },
  ) {
    const responsable = persona(dto.responsable);
    await this.contingencia(this.prisma, usuario, id);
    try {
      await this.hacienda.comprobar();
    } catch (error) {
      if (!(error instanceof NoEnviado)) throw error;
      throw new ServiceUnavailableException(
        `Sigue en contingencia. ${error.message}`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM dte_eventos WHERE id = ${id} FOR UPDATE`;
      const evento = await this.contingencia(tx, usuario, id);
      if (evento.documentos.length === 0) {
        throw new ConflictException(
          'No se emitió nada en esta contingencia: descártala',
        );
      }
      const ahora = new Date();
      const fin = evento.fin ?? ahora;
      const documento = construirContingencia({
        ambiente: leerAmbiente(process.env),
        codigoGeneracion: evento.codigoGeneracion.toUpperCase(),
        fecha: fechaLocal(ahora),
        hora: horaLocal(ahora),
        emisor: this.emision.emisor(evento),
        tipoEstablecimiento: evento.sucursal.tipoEstablecimiento!,
        responsable,
        documentos: evento.documentos.map(({ dte }) => ({
          tipoDte: dte.tipoDte,
          codigoGeneracion: dte.codigoGeneracion.toUpperCase(),
        })),
        inicio: evento.inicio!,
        fin,
        motivo: motivoDe(evento),
      });
      await tx.dteEvento.update({
        where: { id },
        data: {
          fin,
          estado: 'GENERADO',
          ...deResponsable(responsable),
          documento: validar('CONTINGENCIA', documento),
          documentoFirmado: null,
          proximoIntentoEn: ahora,
          intentos: 0,
          ultimoError: null,
        },
      });
      await registrarAuditoria(tx, usuario, {
        accion: 'dte.contingencia.cerrar',
        entidad: 'dte_evento',
        entidadId: id,
        sucursalId: evento.sucursalId,
        detalle: { documentos: evento.documentos.length },
      });
    });
  }

  /** Una contingencia en la que no se emitió nada no se informa. */
  async descartarContingencia(usuario: UsuarioSesion, id: number) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM dte_eventos WHERE id = ${id} FOR UPDATE`;
      const evento = await this.contingencia(tx, usuario, id);
      if (evento.documentos.length > 0) {
        throw new ConflictException('Ya tiene documentos: hay que cerrarla');
      }
      await tx.dteEvento.delete({ where: { id } });
      await registrarAuditoria(tx, usuario, {
        accion: 'dte.contingencia.descartar',
        entidad: 'dte_evento',
        entidadId: id,
        sucursalId: evento.sucursalId,
        detalle: { inicio: evento.inicio!.toISOString() },
      });
    });
  }

  private async contingencia(
    tx: Pick<Tx, 'dteEvento'>,
    usuario: UsuarioSesion,
    id: number,
  ) {
    const evento = await tx.dteEvento.findFirst({
      where: { id, tipo: 'CONTINGENCIA', ...alcance(usuario) },
      include: {
        ...deEmisor,
        documentos: { include: { dte: true }, orderBy: { dteId: 'asc' } },
      },
    });
    if (!evento) throw new NotFoundException('Contingencia no encontrada');
    if (evento.estado !== 'PENDIENTE' && evento.estado !== 'RECHAZADO') {
      throw new ConflictException('La contingencia ya se cerró');
    }
    if (evento.ambiente !== leerAmbiente(process.env)) {
      throw new ConflictException('La contingencia es de otro ambiente');
    }
    return evento;
  }

  /**
   * Arma y valida un retorno sobre una Factura. No se guarda ni se envía: el
   * Manual Tecnológico 2.0 no publica la dirección de este evento.
   */
  borradorRetorno(usuario: UsuarioSesion, dteId: number, dto: RetornoDto) {
    return this.prisma.$transaction(async (tx) => {
      const dte = await this.emision.citable(tx, usuario, dteId);
      if (dte.tipoDte !== '01') {
        throw new UnprocessableEntityException(
          'El retorno es solo para Facturas. Un crédito fiscal usa nota de crédito',
        );
      }
      if (hoy() > sumarMeses(dte.fechaEmision!, 3)) {
        throw new UnprocessableEntityException(
          'Pasaron más de 3 meses desde la Factura',
        );
      }
      const { emisor, receptor, cuerpoDocumento } = leer(dte);
      if (new Set(dto.lineas.map((l) => l.item)).size !== dto.lineas.length) {
        throw new UnprocessableEntityException('Hay una línea repetida');
      }
      const lineas = dto.lineas.map(({ item, monto, motivo }) => {
        const linea = cuerpoDocumento[item - 1];
        if (!linea) {
          throw new UnprocessableEntityException(
            `La Factura no tiene la línea ${item}`,
          );
        }
        const valor = new Decimal(monto);
        if (valor.lte(0) || valor.gt(linea.ventaGravada)) {
          throw new UnprocessableEntityException(
            `El retorno de la línea ${item} va de 0.01 a ${linea.ventaGravada.toFixed(2)}`,
          );
        }
        return {
          descripcion: `${motivo}: ${linea.descripcion}`.slice(0, 1500),
          monto: valor,
        };
      });
      const ahora = new Date();
      const documento = construirRetorno({
        ambiente: leerAmbiente(process.env),
        codigoGeneracion: randomUUID().toUpperCase(),
        fecha: fechaLocal(ahora),
        hora: horaLocal(ahora),
        emisor: {
          ...this.emision.emisor(dte),
          nit: emisor.nit,
          nombre: emisor.nombre,
        },
        factura: {
          codigoGeneracion: dte.codigoGeneracion.toUpperCase(),
          fecha: fechaATexto(dte.fechaEmision!),
          receptor: receptor && {
            ...receptor,
            telefono: receptor.telefono ?? null,
            correo: receptor.correo ?? null,
          },
        },
        lineas,
      });
      return {
        enviado: false,
        aviso:
          'Borrador sin validez: no se envió ni se guardó. Falta que Hacienda indique a qué dirección se envía este evento.',
        documento: JSON.parse(validar('RETORNO', documento)) as Record<
          string,
          unknown
        >,
      };
    });
  }

  /** Repetir la petición devuelve el mismo evento. */
  private async unaVez(
    usuario: UsuarioSesion,
    tipo: 'INVALIDACION' | 'CONTINGENCIA',
    claveIdempotencia: string,
    crear: (tx: Tx) => Promise<number>,
  ): Promise<number> {
    const existente = async () =>
      (
        await this.prisma.dteEvento.findFirst({
          where: { claveIdempotencia, tipo, ...alcance(usuario) },
          select: { id: true },
        })
      )?.id;
    const previo = await existente();
    if (previo) return previo;
    try {
      return await this.prisma.$transaction(crear);
    } catch (error) {
      const primero = await existente();
      if (primero) return primero;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Esa clave ya se usó en otro evento');
      }
      throw error;
    }
  }
}

const base = (
  usuario: UsuarioSesion,
  {
    sucursalId,
    puntoVentaId,
  }: { sucursalId: Origen['sucursal']['id']; puntoVentaId: number },
  tipo: 'INVALIDACION' | 'CONTINGENCIA',
) => ({
  empresaId: usuario.empresaId,
  sucursalId,
  puntoVentaId,
  ambiente: leerAmbiente(process.env),
  tipo,
  version: EVENTOS[tipo].version,
  usuarioId: usuario.id,
});

const deResponsable = (p: PersonaEventoDto) => ({
  responsableNombre: p.nombre,
  responsableTipoDoc: p.tipoDocumento,
  responsableDocumento: p.documento,
});

function persona(p: PersonaEventoDto): PersonaEventoDto {
  exigirCodigo('022', p.tipoDocumento);
  if (p.tipoDocumento !== '13' && p.tipoDocumento !== '36') return p;
  const documento = sinGuiones(p.documento);
  if (!/^(\d{9}|\d{14})$/.test(documento)) {
    throw new UnprocessableEntityException(
      `El documento de ${p.nombre} no tiene los dígitos completos`,
    );
  }
  return { ...p, documento };
}

function validar(tipo: keyof typeof EVENTOS, documento: object): string {
  const texto = aJsonDte(documento);
  const problemas = validarSchema(EVENTOS[tipo].schema, JSON.parse(texto));
  if (problemas.length > 0) {
    throw new UnprocessableEntityException({
      statusCode: 422,
      message: problemas.map((p) => `${p.campo}: ${p.mensaje}`),
      error: 'El evento no cumple las reglas de Hacienda',
    });
  }
  return texto;
}
