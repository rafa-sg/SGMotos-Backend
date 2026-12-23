import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import { leerAmbiente, type Ambiente } from './ambiente.js';

/** Manual Tecnológico 2.0, capítulo 4. */
const SERVIDORES: Record<Ambiente, string> = {
  '00': 'https://apitest.dtes.mh.gob.sv',
  '01': 'https://api.dtes.mh.gob.sv',
};
/** El token dura 24 horas en producción y 48 en pruebas. */
const VIDA_TOKEN_MS = 23 * 60 * 60 * 1000;

/** No se llegó a enviar el documento. */
export class NoEnviado extends Error {
  constructor(
    mensaje: string,
    /** Hacienda o el firmador no responden; si es false, hay que corregir algo. */
    readonly caido: boolean,
  ) {
    super(mensaje);
  }
}

export interface Respuesta {
  /**
   * PROCESADO: tiene sello. RECHAZADO: Hacienda respondió que no.
   * INCIERTO: no se sabe si lo recibió.
   */
  resultado: 'PROCESADO' | 'RECHAZADO' | 'INCIERTO';
  estadoHttp: number | null;
  cuerpo: Record<string, unknown> | null;
  error: string | null;
}

/**
 * Habla con el firmador y con Hacienda. Es el único archivo que lee las claves;
 * ningún error las incluye.
 */
@Injectable()
export class HaciendaCliente {
  /** Umbral del manual (3.3). */
  esperaMs = 8000;
  private token?: { valor: string; vence: number };

  /** Qué falta en .env para poder enviar. */
  faltantes(): string[] {
    return [
      'DTE_MH_USUARIO',
      'DTE_MH_CLAVE',
      'DTE_FIRMADOR_URL',
      'DTE_FIRMADOR_CLAVE',
    ].filter((nombre) => !process.env[nombre]);
  }

  private servidor(): string {
    const ambiente = leerAmbiente(process.env);
    const simulador = process.env.DTE_SIMULADOR_URL;
    if (!simulador) return SERVIDORES[ambiente];
    const { hostname, origin } = new URL(simulador);
    if (ambiente !== '00' || !['localhost', '127.0.0.1'].includes(hostname)) {
      throw new NoEnviado(
        'DTE_SIMULADOR_URL solo se usa en pruebas y en esta máquina',
        false,
      );
    }
    return origin;
  }

  private async post(
    url: string,
    cuerpo: string,
    headers: Record<string, string>,
  ) {
    const r = await fetch(url, {
      method: 'POST',
      body: cuerpo,
      headers: { 'User-Agent': 'ERP-DTE/1.0', ...headers },
      redirect: 'error',
      signal: AbortSignal.timeout(this.esperaMs),
    });
    const texto = await r.text();
    let json: Record<string, unknown> | null = null;
    try {
      const valor: unknown = JSON.parse(texto);
      if (valor && typeof valor === 'object') {
        json = valor as Record<string, unknown>;
      }
    } catch {
      // Una página de error no es JSON.
    }
    return { estadoHttp: r.status, json };
  }

  /** Firma el texto exacto y comprueba que lo firmado sea lo mismo. */
  async firmar(nit: string, documento: string): Promise<string> {
    const base = process.env.DTE_FIRMADOR_URL?.replace(/\/+$/, '');
    // El documento va tal cual: pasarlo por JSON.parse podría cambiar montos.
    const cuerpo = `{"nit":${JSON.stringify(nit)},"activo":true,"passwordPri":${JSON.stringify(
      process.env.DTE_FIRMADOR_CLAVE,
    )},"dteJson":${documento}}`;
    let r;
    try {
      r = await this.post(`${base}/firmardocumento/`, cuerpo, {
        'Content-Type': 'application/json',
      });
    } catch {
      throw new NoEnviado('El firmador no responde', true);
    }
    const firma = r.json?.body;
    if (r.json?.status !== 'OK' || typeof firma !== 'string') {
      const codigo = (firma as { codigo?: unknown } | undefined)?.codigo;
      throw new NoEnviado(
        `El firmador rechazó el documento (código ${JSON.stringify(codigo ?? r.estadoHttp)})`,
        false,
      );
    }
    let igual = false;
    try {
      const contenido = Buffer.from(firma.split('.')[1], 'base64url');
      igual = isDeepStrictEqual(
        JSON.parse(contenido.toString('utf8')),
        JSON.parse(documento),
      );
    } catch {
      // Una firma que no se puede leer cuenta como distinta.
    }
    if (!igual) {
      throw new NoEnviado('El firmador devolvió otro documento', false);
    }
    return firma;
  }

  private async autenticar(): Promise<string> {
    if (this.token && this.token.vence > Date.now()) return this.token.valor;
    const servidor = this.servidor();
    let r;
    try {
      r = await this.post(
        `${servidor}/seguridad/auth`,
        new URLSearchParams({
          user: process.env.DTE_MH_USUARIO ?? '',
          pwd: process.env.DTE_MH_CLAVE ?? '',
        }).toString(),
        { 'Content-Type': 'application/x-www-form-urlencoded' },
      );
    } catch {
      throw new NoEnviado('Hacienda no responde al iniciar sesión', true);
    }
    const token = (r.json?.body as { token?: unknown } | undefined)?.token;
    if (r.json?.status !== 'OK' || typeof token !== 'string') {
      throw new NoEnviado(
        r.estadoHttp >= 500
          ? 'Hacienda no responde al iniciar sesión'
          : 'Hacienda no aceptó el usuario o la clave',
        r.estadoHttp >= 500,
      );
    }
    this.token = { valor: token, vence: Date.now() + VIDA_TOKEN_MS };
    return token;
  }

  /** Error si Hacienda no responde. Pide un token nuevo para saberlo. */
  async comprobar(): Promise<void> {
    this.token = undefined;
    await this.autenticar();
  }

  private async llamar(
    ruta: string,
    datos: object,
    exito = 'PROCESADO',
  ): Promise<Respuesta> {
    for (let vuelta = 1; ; vuelta++) {
      const token = await this.autenticar();
      let r;
      try {
        r = await this.post(this.servidor() + ruta, JSON.stringify(datos), {
          'Content-Type': 'application/json',
          Authorization: token,
        });
      } catch {
        return {
          resultado: 'INCIERTO',
          estadoHttp: null,
          cuerpo: null,
          error: 'Hacienda no respondió a tiempo',
        };
      }
      const { estadoHttp, json } = r;
      if (estadoHttp === 401 || estadoHttp === 403) {
        this.token = undefined;
        if (vuelta === 1) continue;
        throw new NoEnviado('Hacienda no aceptó el token', false);
      }
      const estado = json?.estado;
      const resultado =
        estadoHttp === 200 && estado === exito
          ? 'PROCESADO'
          : estadoHttp < 500 && estado === 'RECHAZADO'
            ? 'RECHAZADO'
            : 'INCIERTO';
      return {
        resultado,
        estadoHttp,
        cuerpo: json,
        error:
          resultado === 'INCIERTO'
            ? `Respuesta inesperada de Hacienda (HTTP ${estadoHttp})`
            : null,
      };
    }
  }

  enviar(dte: {
    id: number;
    ambiente: string;
    version: number;
    tipoDte: string;
    documentoFirmado: string;
    codigoGeneracion: string;
  }): Promise<Respuesta> {
    return this.llamar('/fesv/recepciondte', {
      ambiente: dte.ambiente,
      idEnvio: dte.id,
      version: dte.version,
      tipoDte: dte.tipoDte,
      documento: dte.documentoFirmado,
      codigoGeneracion: dte.codigoGeneracion,
    });
  }

  /** Manual Tecnológico 4.5. */
  invalidar(evento: {
    id: number;
    ambiente: string;
    version: number;
    documentoFirmado: string;
  }): Promise<Respuesta> {
    return this.llamar('/fesv/anulardte', {
      ambiente: evento.ambiente,
      idEnvio: evento.id,
      version: evento.version,
      documento: evento.documentoFirmado,
    });
  }

  /** Manual Tecnológico 4.4. Su respuesta es distinta a las demás. */
  informarContingencia(nit: string, documento: string): Promise<Respuesta> {
    return this.llamar('/fesv/contingencia', { nit, documento }, 'RECIBIDO');
  }

  consultar(
    nitEmisor: string,
    tipoDte: string,
    codigoGeneracion: string,
  ): Promise<Respuesta> {
    return this.llamar('/fesv/recepcion/consultadte', {
      nitEmisor,
      tdte: tipoDte,
      codigoGeneracion,
    });
  }
}
