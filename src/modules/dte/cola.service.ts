import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Prisma, type Dte } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { leerAmbiente } from './ambiente.js';
import { INFORMADA } from './emision.service.js';
import { HaciendaCliente, NoEnviado, type Respuesta } from './hacienda.js';

/** Más que lo que tardan juntas todas las llamadas de un turno. */
const TURNO_MS = 3 * 60 * 1000;
/** El primer envío y dos reintentos (Manual Tecnológico 3.3). */
const MAX_INTENTOS = 3;
const ENTRE_INTENTOS_MS = 5000;
/** Cuando hay que corregir algo a mano, y en caídas largas (Normativa 13.2.1). */
const ESPERA_LARGA_MS = 15 * 60 * 1000;

const ES_SELLO = /^[A-Z0-9]{40}$/;

type Texto = Record<string, unknown>;
const enSegundos = (ms: number) => new Date(Date.now() + ms);

/** El turno venció y otro proceso tomó el documento. */
class TurnoPerdido extends Error {}

/**
 * Firma y envía a Hacienda. La cola es la tabla dte: el documento se crea en
 * la misma transacción que la venta, así que ninguno se pierde.
 *
 * Un documento que pudo haberse enviado nunca se reenvía sin consultar antes.
 */
@Injectable()
export class ColaDteService implements OnModuleDestroy {
  private readonly log = new Logger(ColaDteService.name);
  private reloj?: NodeJS.Timeout;
  private enCurso?: Promise<unknown>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly hacienda: HaciendaCliente,
  ) {}

  /** Lo llama main.ts. Las pruebas procesan la cola a mano. */
  iniciar() {
    const faltan = this.hacienda.faltantes();
    if (faltan.length > 0) {
      this.log.warn(`No se envían DTE. Falta en .env: ${faltan.join(', ')}`);
      return;
    }
    if (process.env.DTE_SIMULADOR_URL) {
      this.log.warn('Los DTE van al SIMULADOR, no a Hacienda');
    }
    this.reloj = setInterval(() => {
      this.enCurso ??= this.procesarPendientes()
        .catch((e: unknown) => this.log.error('Falló la cola de DTE', e))
        .finally(() => (this.enCurso = undefined));
    }, 5000);
  }

  async onModuleDestroy() {
    clearInterval(this.reloj);
    await this.enCurso;
  }

  async procesarPendientes(): Promise<number> {
    let cuenta = 0;
    for (;;) {
      const turno = enSegundos(TURNO_MS);
      // Los documentos van primero: el evento los necesita firmados.
      const dte = await this.tomar(Prisma.sql`"dte"`, turno);
      if (dte) {
        await this.procesar(dte, turno);
      } else {
        const evento = await this.tomar(Prisma.sql`"dte_eventos"`, turno);
        if (!evento) return cuenta;
        await this.procesarEvento(evento, turno);
      }
      cuenta++;
    }
  }

  private async tomar(tabla: Prisma.Sql, turno: Date) {
    const [tomado] = await this.prisma.$queryRaw<{ id: number }[]>`
      UPDATE ${tabla} SET "proximo_intento_en" = ${turno}
      WHERE "id" = (
        SELECT "id" FROM ${tabla}
        WHERE "proximo_intento_en" <= now()
          AND "ambiente" = ${leerAmbiente(process.env)}
        ORDER BY "proximo_intento_en", "id"
        FOR UPDATE SKIP LOCKED LIMIT 1
      )
      RETURNING "id"`;
    return tomado?.id;
  }

  private async procesar(id: number, turno: Date) {
    const guardar = async (data: Prisma.DteUncheckedUpdateManyInput) => {
      const { count } = await this.prisma.dte.updateMany({
        where: { id, proximoIntentoEn: turno },
        data,
      });
      if (count === 0) throw new TurnoPerdido();
    };
    let dte = await this.prisma.dte.findUniqueOrThrow({ where: { id } });
    /**
     * Suma un intento; al agotarlos sigue cada 15 minutos. FIRMADO es que no
     * salió de aquí, así que todavía puede pasar a contingencia.
     */
    const fallo = (estado: 'FIRMADO' | 'INCIERTO', error: string | null) => {
      const intentos = dte.intentos + 1;
      const agotado = intentos >= MAX_INTENTOS;
      return guardar({
        intentos,
        estado: agotado && estado === 'INCIERTO' ? 'CONTINGENCIA' : estado,
        proximoIntentoEn: enSegundos(
          agotado ? ESPERA_LARGA_MS : ENTRE_INTENTOS_MS,
        ),
        ultimoError: error,
      });
    };

    try {
      const { emisor } = JSON.parse(dte.documento!) as {
        emisor: { nit: string };
      };
      if (dte.estado === 'GENERADO') {
        const documentoFirmado = await this.hacienda.firmar(
          emisor.nit,
          dte.documento!,
        );
        await guardar({ estado: 'FIRMADO', documentoFirmado });
        dte = { ...dte, estado: 'FIRMADO', documentoFirmado };
      }
      // En contingencia primero se informa el evento (Manual Tecnológico 3.2).
      if (
        dte.tipoContingencia !== null &&
        dte.estado === 'FIRMADO' &&
        !(await this.informado(id))
      ) {
        return await guardar({
          estado: 'CONTINGENCIA',
          proximoIntentoEn: null,
        });
      }

      const consultar = () =>
        this.registrar({ dteId: id }, 'CONSULTA', () =>
          this.hacienda.consultar(
            emisor.nit,
            dte.tipoDte,
            dte.codigoGeneracion.toUpperCase(),
          ),
        );
      // TRANSMITIENDO aquí significa que el servidor se cayó a medio envío.
      if (dte.estado !== 'FIRMADO') {
        const consulta = await consultar();
        if (consulta.resultado === 'PROCESADO') {
          return await this.sellar(dte, consulta, guardar, fallo);
        }
        if (consulta.resultado === 'INCIERTO') {
          return await fallo('INCIERTO', consulta.error);
        }
      }

      const envio = await this.registrar({ dteId: id }, 'ENVIO', async () => {
        await guardar({ estado: 'TRANSMITIENDO' });
        return this.hacienda.enviar({
          ...dte,
          documentoFirmado: dte.documentoFirmado!,
          codigoGeneracion: dte.codigoGeneracion.toUpperCase(),
        });
      });
      if (envio.resultado === 'PROCESADO') {
        return await this.sellar(dte, envio, guardar, fallo);
      }
      if (envio.resultado === 'INCIERTO') {
        return await fallo('INCIERTO', envio.error);
      }
      // «Ya existe» puede ser un envío anterior que sí llegó.
      const consulta = await consultar();
      if (consulta.resultado === 'PROCESADO') {
        return await this.sellar(dte, consulta, guardar, fallo);
      }
      if (consulta.resultado === 'INCIERTO') {
        return await fallo('INCIERTO', consulta.error);
      }
      await guardar({
        estado: 'RECHAZADO',
        proximoIntentoEn: null,
        respuesta: envio.cuerpo as Prisma.InputJsonObject,
        ultimoError: resumir(envio.cuerpo),
      });
    } catch (error) {
      if (error instanceof TurnoPerdido) {
        this.log.warn(`DTE ${id}: otro proceso tomó el turno`);
      } else if (error instanceof NoEnviado) {
        // Lo ya enviado sigue incierto: hay que consultarlo primero.
        const { estado } = dte;
        if (error.caido && estado !== 'GENERADO') {
          await fallo(
            estado === 'FIRMADO' ? 'FIRMADO' : 'INCIERTO',
            error.message,
          );
        } else {
          await guardar({
            estado,
            proximoIntentoEn: enSegundos(
              error.caido ? 60_000 : ESPERA_LARGA_MS,
            ),
            ultimoError: error.message,
          });
        }
      } else {
        // El turno vence solo y se vuelve a intentar.
        throw error;
      }
    }
  }

  private async informado(dteId: number) {
    const cuenta = await this.prisma.dteEventoDocumento.count({
      where: { dteId, evento: { tipo: 'CONTINGENCIA', ...INFORMADA } },
    });
    return cuenta > 0;
  }

  /** Lo emitido en la contingencia ya se puede enviar, uno por uno. */
  private liberar(tx: Prisma.TransactionClient, eventoId: number) {
    return tx.dte.updateMany({
      where: { eventos: { some: { eventoId } }, estado: 'CONTINGENCIA' },
      data: {
        estado: 'FIRMADO',
        intentos: 0,
        ultimoError: null,
        proximoIntentoEn: new Date(),
      },
    });
  }

  /**
   * Firma y envía un evento. El manual no tiene consulta de eventos: ante la
   * duda se reenvía el mismo, que Hacienda no puede registrar dos veces.
   */
  private async procesarEvento(id: number, turno: Date) {
    const guardar = async (data: Prisma.DteEventoUncheckedUpdateManyInput) => {
      const { count } = await this.prisma.dteEvento.updateMany({
        where: { id, proximoIntentoEn: turno },
        data,
      });
      if (count === 0) throw new TurnoPerdido();
    };
    let evento = await this.prisma.dteEvento.findUniqueOrThrow({
      where: { id },
      include: { documentos: { include: { dte: true } } },
    });
    const fallo = (estado: 'FIRMADO' | 'INCIERTO', error: string | null) => {
      const intentos = evento.intentos + 1;
      return guardar({
        intentos,
        estado,
        proximoIntentoEn: enSegundos(
          intentos >= MAX_INTENTOS ? ESPERA_LARGA_MS : ENTRE_INTENTOS_MS,
        ),
        ultimoError: error,
      });
    };

    try {
      const esContingencia = evento.tipo === 'CONTINGENCIA';
      if (
        esContingencia &&
        evento.documentos.some(({ dte }) => dte.estado === 'GENERADO')
      ) {
        return await guardar({
          proximoIntentoEn: enSegundos(ENTRE_INTENTOS_MS),
          ultimoError: 'Falta firmar algún documento',
        });
      }
      const { emisor } = JSON.parse(evento.documento!) as {
        emisor: { nit: string };
      };
      if (evento.estado === 'GENERADO') {
        const documentoFirmado = await this.hacienda.firmar(
          emisor.nit,
          evento.documento!,
        );
        await guardar({ estado: 'FIRMADO', documentoFirmado });
        evento = { ...evento, estado: 'FIRMADO', documentoFirmado };
      }

      const envio = await this.registrar(
        { eventoId: id },
        'ENVIO',
        async () => {
          await guardar({ estado: 'TRANSMITIENDO' });
          const documentoFirmado = evento.documentoFirmado!;
          return esContingencia
            ? this.hacienda.informarContingencia(emisor.nit, documentoFirmado)
            : this.hacienda.invalidar({ ...evento, documentoFirmado });
        },
      );
      if (envio.resultado === 'INCIERTO') {
        return await fallo('INCIERTO', envio.error);
      }
      const cuerpo = envio.cuerpo as Texto;
      if (envio.resultado === 'RECHAZADO') {
        const motivo = resumir(cuerpo);
        // Pudo registrarse en un envío cuya respuesta no llegó.
        const quiza =
          evento.estado !== 'FIRMADO' && /YA EXISTE|INVALIDADO/i.test(motivo);
        await guardar({
          estado: quiza ? 'INCIERTO' : 'RECHAZADO',
          proximoIntentoEn: null,
          respuesta: cuerpo as Prisma.InputJsonObject,
          ultimoError: quiza
            ? `Hacienda quizá ya lo tiene. Revísalo en su portal: ${motivo}`.slice(
                0,
                1000,
              )
            : motivo,
        });
        // Si no lo tuviera, Hacienda rechaza cada documento y se reintenta.
        if (quiza && esContingencia) await this.liberar(this.prisma, id);
        return;
      }

      const sello = cuerpo.selloRecibido;
      const esSuyo =
        esContingencia ||
        (cuerpo.codigoGeneracion === evento.codigoGeneracion.toUpperCase() &&
          cuerpo.ambiente === evento.ambiente);
      if (typeof sello !== 'string' || !ES_SELLO.test(sello) || !esSuyo) {
        return await fallo(
          'INCIERTO',
          'El sello recibido no es de este evento',
        );
      }
      await this.sellarEvento(evento, turno, sello, cuerpo);
    } catch (error) {
      if (error instanceof TurnoPerdido) {
        this.log.warn(`Evento ${id}: otro proceso tomó el turno`);
      } else if (error instanceof NoEnviado) {
        const { estado } = evento;
        await guardar({
          // TRANSMITIENDO: el servidor se cayó a medio envío.
          estado: estado === 'TRANSMITIENDO' ? 'INCIERTO' : estado,
          proximoIntentoEn: enSegundos(error.caido ? 60_000 : ESPERA_LARGA_MS),
          ultimoError: error.message,
        });
      } else {
        throw error;
      }
    }
  }

  /** El sello del evento y su efecto en los documentos se guardan juntos. */
  private async sellarEvento(
    evento: Prisma.DteEventoGetPayload<{
      include: { documentos: { include: { dte: true } } };
    }>,
    turno: Date,
    selloRecepcion: string,
    respuesta: Texto,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.dteEvento.updateMany({
        where: { id: evento.id, proximoIntentoEn: turno },
        data: {
          estado: 'SELLADO',
          selloRecepcion,
          selladoEn: new Date(),
          respuesta: respuesta as Prisma.InputJsonObject,
          proximoIntentoEn: null,
          ultimoError: null,
        },
      });
      if (count === 0) throw new TurnoPerdido();
      if (evento.tipo === 'CONTINGENCIA') {
        await this.liberar(tx, evento.id);
        return;
      }
      for (const { dte, reemplazoId } of evento.documentos) {
        await tx.dte.update({
          where: { id: dte.id },
          data: { estado: 'INVALIDADO', esVigente: false },
        });
        if (reemplazoId) {
          await tx.dte.update({
            where: { id: reemplazoId },
            data: { esVigente: true },
          });
        }
      }
    });
  }

  /** Guarda la llamada antes de hacerla y la completa con la respuesta. */
  private async registrar(
    de: { dteId: number } | { eventoId: number },
    accion: 'ENVIO' | 'CONSULTA',
    llamar: () => Promise<Respuesta>,
  ): Promise<Respuesta> {
    const { id } = await this.prisma.dteTransmision.create({
      data: { ...de, accion },
    });
    const cerrar = (data: Prisma.DteTransmisionUpdateInput) =>
      this.prisma.dteTransmision.update({
        where: { id },
        data: { ...data, terminadaEn: new Date() },
      });
    try {
      const r = await llamar();
      await cerrar({
        estadoHttp: r.estadoHttp,
        respuesta: (r.cuerpo as Prisma.InputJsonObject) ?? undefined,
        error: r.error,
      });
      return r;
    } catch (error) {
      await cerrar({
        error: error instanceof NoEnviado ? error.message : 'No se envió',
      });
      throw error;
    }
  }

  private async sellar(
    dte: Dte,
    { cuerpo }: Respuesta,
    guardar: (data: Prisma.DteUncheckedUpdateManyInput) => Promise<void>,
    fallo: (estado: 'INCIERTO', error: string) => Promise<void>,
  ) {
    const { selloRecibido, codigoGeneracion, ambiente, observaciones } =
      cuerpo as Texto;
    if (
      typeof selloRecibido !== 'string' ||
      !ES_SELLO.test(selloRecibido) ||
      codigoGeneracion !== dte.codigoGeneracion.toUpperCase() ||
      ambiente !== dte.ambiente
    ) {
      return fallo('INCIERTO', 'El sello recibido no es de este documento');
    }
    await guardar({
      estado: 'SELLADO',
      selloRecepcion: selloRecibido,
      selladoEn: new Date(),
      respuesta: cuerpo as Prisma.InputJsonObject,
      // Sin observaciones, Hacienda manda una lista con un texto vacío.
      observado: Array.isArray(observaciones) && observaciones.some(Boolean),
      proximoIntentoEn: null,
      ultimoError: null,
    });
  }
}

function resumir(cuerpo: Texto | null): string {
  const { codigoMsg, descripcionMsg, mensaje, observaciones } = cuerpo ?? {};
  const partes = [
    // El evento de contingencia solo trae mensaje.
    mensaje,
    codigoMsg,
    descripcionMsg,
    ...(Array.isArray(observaciones) ? (observaciones as unknown[]) : []),
  ].filter((p) => typeof p === 'string' && p !== '');
  return (partes.join(' · ') || 'Hacienda lo rechazó').slice(0, 1000);
}
