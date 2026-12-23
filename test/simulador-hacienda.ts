/**
 * SIMULADOR local del firmador y de la API de Hacienda. No es Hacienda: sirve
 * para probar el flujo sin credenciales ni certificado. Sigue el contrato del
 * Manual Tecnológico 2.0, capítulos 2 a 4.
 *
 * Solo: `node test/simulador-hacienda.ts`. Con la API: `pnpm dte:pruebas`.
 */
import {
  createSign,
  createVerify,
  generateKeyPairSync,
  randomBytes,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { Ajv } from 'ajv';

export const FALLOS = [
  /** No contesta y no guarda nada. */
  'sin-respuesta',
  /** Guarda y sella, pero la respuesta no llega. */
  'sello-perdido',
  'rechazo',
  'token-vencido',
  'error-500',
  'observado',
] as const;
export type Fallo = (typeof FALLOS)[number];

interface Recibido {
  sello: string;
  numeroControl: string;
  documento: Record<string, unknown>;
  respuesta: object;
}

type Datos = Record<string, unknown>;

export async function crearSimulador(puerto = 0) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  // Validación propia, aparte de la de la API. multipleOf falla con decimales.
  const ajv = new Ajv({ strict: false, logger: false, validateFormats: false });
  ajv.removeKeyword('multipleOf');
  ajv.addKeyword('multipleOf');
  const compilar = (archivo: string) =>
    ajv.compile(
      JSON.parse(
        readFileSync(
          join(import.meta.dirname, '../src/modules/dte/schemas', archivo),
          'utf8',
        ),
      ) as object,
    );
  const schemas = {
    '01': compilar('fe-f-v2.json'),
    '03': compilar('fe-ccf-v4.json'),
    '04': compilar('fe-nr-v4.json'),
    '05': compilar('fe-nc-v4.json'),
    '06': compilar('fe-nd-v4.json'),
  };

  const deEventos = {
    invalidacion: compilar('invalidacion-schema-v3.json'),
    contingencia: compilar('contingencia-schema-v4.json'),
  };

  const recibidos = new Map<string, Recibido>();
  /** Código del documento invalidado y el evento recibido. */
  const invalidados = new Map<string, Datos>();
  const eventos = new Set<string>();
  /** Documentos informados en contingencia, con el período. */
  const informados = new Map<string, [inicio: string, fin: string]>();
  const llamadas: string[] = [];
  const fallos: Fallo[] = [];
  let token = '';

  const respuesta = (
    codigoGeneracion: unknown,
    sello: string | null,
    codigoMsg: string,
    descripcionMsg: string,
    observaciones: string[] = [''],
  ) => ({
    version: 2,
    ambiente: '00',
    versionApp: 2,
    estado: sello ? 'PROCESADO' : 'RECHAZADO',
    codigoGeneracion,
    selloRecibido: sello,
    fhProcesamiento: sello
      ? new Date()
          .toLocaleString('en-GB', { timeZone: 'America/El_Salvador' })
          .replace(',', '')
      : null,
    clasificaMsg: sello ? '10' : '11',
    codigoMsg,
    descripcionMsg: `SIMULADOR: ${descripcionMsg}`,
    observaciones,
  });

  function firmar({ nit, activo, passwordPri, dteJson }: Datos) {
    if (!nit || activo !== true || !passwordPri || !dteJson) {
      return {
        status: 'ERROR',
        body: { codigo: 'SIMULADOR', mensaje: 'Datos requeridos' },
      };
    }
    const base64 = (texto: string) => Buffer.from(texto).toString('base64url');
    const contenido = `${base64('{"alg":"RS512"}')}.${base64(JSON.stringify(dteJson, null, 2))}`;
    const firma = createSign('RSA-SHA512')
      .update(contenido)
      .sign(privateKey, 'base64url');
    return { status: 'OK', body: `${contenido}.${firma}` };
  }

  /** Lo firmado, o null si la firma no es válida. */
  function abrir(jws: unknown) {
    const [cabeza, cuerpo, firma] = String(jws).split('.');
    const valida = createVerify('RSA-SHA512')
      .update(`${cabeza}.${cuerpo}`)
      .verify(publicKey, firma ?? '', 'base64url');
    return valida
      ? (JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8')) as {
          identificacion: Datos;
        } & Datos)
      : null;
  }

  /** Se nota que no es un sello de Hacienda. */
  const nuevoSello = () =>
    `SIMULADO${randomBytes(16).toString('hex').toUpperCase()}`;

  function invalidar(d: Datos, fallo?: Fallo) {
    const evento = abrir(d.documento);
    const codigo = evento?.identificacion.codigoGeneracion;
    const rechazar = (codigoMsg: string, mensaje: string) =>
      respuesta(codigo, null, codigoMsg, mensaje);
    if (fallo === 'rechazo') {
      return rechazar('SIM', 'rechazo programado para la prueba');
    }
    if (!evento) return rechazar('SIM', 'firma no válida');
    if (!deEventos.invalidacion(evento)) {
      return rechazar('SIM', 'no cumple el schema');
    }
    if (
      d.ambiente !== '00' ||
      d.version !== 3 ||
      typeof d.idEnvio !== 'number'
    ) {
      return rechazar('SIM', 'el sobre no coincide con el evento');
    }
    const doc = evento.documento as Record<string, string | null>;
    const { tipoAnulacion } = evento.motivo as { tipoAnulacion: number };
    if (eventos.has(codigo as string)) {
      return rechazar('004', 'YA EXISTE UN REGISTRO CON ESE VALOR');
    }
    if (invalidados.has(doc.codigoGeneracion!)) {
      return rechazar('015', 'DOCUMENTO SE ENCUENTRA INVALIDADO');
    }
    const original = recibidos.get(doc.codigoGeneracion!);
    if (!original) return rechazar('014', 'NO EXISTE UN REGISTRO');
    const { identificacion, receptor } = original.documento as {
      identificacion: Datos;
      receptor: Datos | null;
    };
    if (
      original.sello !== doc.selloRecibido ||
      original.numeroControl !== doc.numeroControl ||
      identificacion.tipoDte !== doc.tipoDte ||
      identificacion.fecEmi !== doc.fecEmi ||
      (receptor?.nit ?? receptor?.numDocumento ?? null) !== doc.numDocumento ||
      (receptor?.nombre ?? null) !== doc.nombre ||
      (doc.tipoDte !== '01' &&
        evento.identificacion.fecEmi !== identificacion.fecEmi)
    ) {
      return rechazar('027', 'DATO NO COINCIDE CON DTE');
    }
    const reemplazo = doc.codigoGeneracionR;
    const lleva = tipoAnulacion !== 2 && doc.tipoDte !== '05';
    if (lleva !== (reemplazo !== null)) {
      return rechazar('SIM', 'el reemplazo no corresponde al tipo');
    }
    if (reemplazo && !recibidos.has(reemplazo)) {
      return rechazar('112', 'el documento que reemplaza no existe');
    }
    const conNotas = [...recibidos].some(
      ([nota, r]) =>
        !invalidados.has(nota) &&
        ['05', '06'].includes(
          (r.documento.identificacion as Datos).tipoDte as string,
        ) &&
        (r.documento.documentoRelacionado as Datos[]).some(
          (c) => c.numeroDocumento === doc.codigoGeneracion,
        ),
    );
    if (conNotas) return rechazar('028', 'tiene documentos relacionados');
    eventos.add(codigo as string);
    invalidados.set(doc.codigoGeneracion!, evento);
    return respuesta(codigo, nuevoSello(), '001', 'Invalidación recibida');
  }

  function informar(d: Datos, fallo?: Fallo) {
    const responder = (mensaje: string, sello: string | null = null) => ({
      estado: sello ? 'RECIBIDO' : 'RECHAZADO',
      fechaHora: new Date().toISOString(),
      mensaje: `SIMULADOR: ${mensaje}`,
      selloRecibido: sello,
      observaciones: [],
    });
    if (fallo === 'rechazo') return responder('rechazo programado');
    const evento = abrir(d.documento);
    if (!evento) return responder('firma no válida');
    if (!deEventos.contingencia(evento)) {
      return responder('no cumple el schema');
    }
    const { nit } = evento.emisor as Datos;
    if (nit !== d.nit) return responder('el NIT no coincide');
    const codigo = evento.identificacion.codigoGeneracion as string;
    if (eventos.has(codigo)) {
      return responder('YA EXISTE UN REGISTRO CON ESE VALOR');
    }
    const detalle = evento.detalleDTE as { codigoGeneracion: string }[];
    if (detalle.some((i) => recibidos.has(i.codigoGeneracion))) {
      return responder('hay un documento que ya tiene sello');
    }
    const m = evento.motivo as Record<string, string>;
    const periodo: [string, string] = [
      `${m.fInicio} ${m.hInicio}`,
      `${m.fFin} ${m.hFin}`,
    ];
    if (periodo[1] < periodo[0]) return responder('el período no es válido');
    eventos.add(codigo);
    for (const i of detalle) informados.set(i.codigoGeneracion, periodo);
    return responder('Documento recibido', nuevoSello());
  }

  function recibir(d: Datos, fallo?: Fallo) {
    const codigo = d.codigoGeneracion as string;
    const rechazar = (codigoMsg: string, mensaje: string, obs?: string[]) =>
      respuesta(codigo, null, codigoMsg, mensaje, obs);
    if (fallo === 'rechazo') {
      return rechazar('SIM', 'rechazo programado para la prueba');
    }
    const documento = abrir(d.documento);
    if (!documento) return rechazar('SIM', 'firma no válida');
    const id = documento.identificacion;
    const validar = schemas[id.tipoDte as keyof typeof schemas];
    if (!validar?.(documento)) {
      return rechazar(
        'SIM',
        'no cumple el schema',
        validar?.errors?.map((e) => `${e.instancePath} ${e.message}`),
      );
    }
    if (
      id.codigoGeneracion !== codigo ||
      id.ambiente !== d.ambiente ||
      id.tipoDte !== d.tipoDte ||
      id.version !== d.version ||
      d.ambiente !== '00' ||
      typeof d.idEnvio !== 'number'
    ) {
      return rechazar('SIM', 'el sobre no coincide con el documento');
    }
    if (id.tipoOperacion === 2) {
      const periodo = informados.get(codigo);
      if (!periodo) {
        return rechazar('012', 'NO EXISTE EVENTO DE CONTINGENCIA');
      }
      const emitido = `${id.fecEmi as string} ${id.horEmi as string}`;
      if (emitido < periodo[0] || emitido > periodo[1]) {
        return rechazar('013', 'NO ESTA ENTRE PERIODO REPORTADO');
      }
    }
    const numeroControl = id.numeroControl as string;
    const { nit } = documento.emisor as { nit: string };
    const repetido = [...recibidos.values()].some(
      (r) =>
        r.numeroControl === numeroControl &&
        (r.documento.emisor as { nit: string }).nit === nit,
    );
    if (recibidos.has(codigo) || repetido) {
      const campo = recibidos.has(codigo)
        ? 'codigoGeneracion'
        : 'numeroControl';
      return rechazar(
        '004',
        `[identificacion.${campo}] YA EXISTE UN REGISTRO CON ESE VALOR`,
      );
    }
    // Lo citado debe tener la misma fecha y las mismas partes. El simulador
    // olvida todo al apagarse: lo de antes no lo puede comparar.
    const parte = (d: Datos) => {
      const r = d.receptor as Datos | null;
      return r && (r.nit ?? r.numDocumento);
    };
    for (const r of (documento.documentoRelacionado ?? []) as Datos[]) {
      const citado = recibidos.get(r.numeroDocumento as string)?.documento;
      if (!citado) continue;
      const datos = citado.identificacion as Datos;
      if (
        datos.tipoDte !== r.tipoDocumento ||
        datos.fecEmi !== r.fechaEmision ||
        (citado.emisor as Datos).nit !== nit ||
        (parte(citado) && parte(citado) !== parte(documento))
      ) {
        return rechazar('SIM', 'el documento relacionado no corresponde');
      }
    }
    const observado = fallo === 'observado';
    const sello = nuevoSello();
    const r = respuesta(
      codigo,
      sello,
      observado ? '002' : '001',
      observado ? 'RECIBIDO CON OBSERVACIONES' : 'RECIBIDO',
      observado ? ['Observación de prueba'] : undefined,
    );
    recibidos.set(codigo, { sello, numeroControl, documento, respuesta: r });
    return r;
  }

  async function atender(req: IncomingMessage, res: ServerResponse) {
    const partes: Buffer[] = [];
    for await (const parte of req) partes.push(parte as Buffer);
    const texto = Buffer.concat(partes).toString('utf8');
    const ruta = `${req.method} ${req.url}`;
    llamadas.push(ruta);
    const responder = (estado: number, cuerpo: object) =>
      res
        .writeHead(estado, { 'Content-Type': 'application/json' })
        .end(JSON.stringify(cuerpo));
    const json = () => JSON.parse(texto) as Datos;

    if (ruta === 'GET /') {
      return responder(200, {
        aviso: 'SIMULADOR LOCAL. No es Hacienda; nada de esto tiene valor.',
        recibidos: [...recibidos].map(([codigo, r]) => ({
          codigo,
          numeroControl: r.numeroControl,
          sello: r.sello,
          invalidado: invalidados.has(codigo),
        })),
        fallosProgramados: fallos,
        fallosPosibles: FALLOS,
      });
    }
    if (ruta === 'POST /simulador/fallos') {
      const { fallo, veces = 1 } = json();
      if (!FALLOS.includes(fallo as Fallo)) {
        return responder(400, { fallosPosibles: FALLOS });
      }
      fallar(fallo as Fallo, Number(veces));
      return responder(200, { fallosProgramados: fallos });
    }
    if (ruta === 'GET /firmardocumento/status') {
      return res.end('SIMULADOR del firmador en línea');
    }
    if (ruta === 'POST /firmardocumento/')
      return responder(200, firmar(json()));
    if (ruta === 'POST /seguridad/auth') {
      const datos = new URLSearchParams(texto);
      if (!datos.get('user') || !datos.get('pwd')) {
        return responder(401, { status: 'ERROR', body: {} });
      }
      token = `Bearer ${randomBytes(16).toString('hex')}`;
      return responder(200, { status: 'OK', body: { token } });
    }

    const receptores: Partial<Record<string, (d: Datos, f?: Fallo) => Datos>> =
      {
        'POST /fesv/recepciondte': recibir,
        'POST /fesv/anulardte': invalidar,
        'POST /fesv/contingencia': informar,
      };
    const envio = receptores[ruta];
    if (!envio && ruta !== 'POST /fesv/recepcion/consultadte') {
      return responder(404, { error: 'El SIMULADOR no tiene esa ruta' });
    }
    if (req.headers.authorization !== token) return responder(401, {});
    // Los fallos se programan para envíos; la caída afecta también a consultas.
    const fallo =
      envio || fallos[0] === 'sin-respuesta' ? fallos.shift() : undefined;
    if (fallo === 'sin-respuesta') return;
    if (fallo === 'token-vencido') {
      token = '';
      return responder(401, {});
    }
    if (fallo === 'error-500') return responder(500, { error: 'SIMULADOR' });
    if (envio) {
      const r = envio(json(), fallo);
      if (fallo === 'sello-perdido') return;
      return responder(r.selloRecibido ? 200 : 400, r);
    }
    const { codigoGeneracion, nitEmisor, tdte } = json();
    const guardado = recibidos.get(codigoGeneracion as string);
    if (
      guardado &&
      (guardado.documento.emisor as Datos).nit === nitEmisor &&
      (guardado.documento.identificacion as Datos).tipoDte === tdte
    ) {
      return responder(200, guardado.respuesta);
    }
    responder(400, respuesta(codigoGeneracion, null, '014', 'no hay registro'));
  }

  /** Programa los próximos envíos para que fallen. */
  function fallar(fallo: Fallo, veces = 1) {
    for (let i = 0; i < veces; i++) fallos.push(fallo);
  }

  const servidor = createServer((req, res) => {
    atender(req, res).catch((error: unknown) => {
      res.writeHead(400).end(`SIMULADOR: ${String(error)}`);
    });
  });
  await new Promise<void>((listo, error) => {
    servidor.once('error', error);
    servidor.listen(puerto, '127.0.0.1', listo);
  });
  return {
    url: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`,
    recibidos,
    invalidados,
    llamadas,
    fallos,
    fallar,
    cerrar: () => {
      servidor.closeAllConnections();
      servidor.close();
    },
  };
}

if (import.meta.main) {
  const { url } = await crearSimulador(Number(process.env.PORT ?? 8114));
  console.log(`SIMULADOR de Hacienda y del firmador en ${url}`);
}
