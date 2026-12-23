/**
 * Pruebas mínimas para que Hacienda autorice a emitir: `pnpm dte:minimas`.
 *
 * Emite las cantidades del Manual Funcional 2.0, sección XXIV, por la misma API
 * que usan las sucursales. Cuenta solo lo que recibió sello.
 *
 *   pnpm dte:minimas              contra el SIMULADOR (no vale ante Hacienda)
 *   pnpm dte:minimas --comprobar  dice qué falta para enviar a Hacienda
 *   pnpm dte:minimas --hacienda   al ambiente de pruebas de Hacienda
 *
 * Cada destino tiene su base, para no contar un sello simulado como real. Se
 * detiene en el primer rechazo; al repetirlo, sigue donde quedó.
 */
import {
  execFileSync,
  execSync,
  spawn,
  type ChildProcess,
  type ExecSyncOptions,
} from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';

const DOCUMENTOS = [
  ['01', 'Factura', 90],
  ['03', 'Comprobante de Crédito Fiscal', 75],
  ['04', 'Nota de Remisión', 50],
  ['05', 'Nota de Crédito', 50],
  ['06', 'Nota de Débito', 25],
] as const;
type Tipo = (typeof DOCUMENTOS)[number][0];
const minimo = Object.fromEntries(DOCUMENTOS.map(([t, , n]) => [t, n]));
const EVENTOS = 5;
const SIN_AVANCE_MS = 5 * 60 * 1000;

const { values: opciones } = parseArgs({
  options: {
    hacienda: { type: 'boolean', default: false },
    comprobar: { type: 'boolean', default: false },
  },
});
const real = opciones.hacienda || opciones.comprobar;
/** Se espera el sello de cada tanda antes de seguir. */
const TANDA = real ? 10 : 45;
const API = 'http://localhost:3102';
const SIMULADOR = 'http://127.0.0.1:8115';

if (existsSync('.env')) process.loadEnvFile('.env');
const principal = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1'].includes(principal.hostname)) {
  throw new Error('Las pruebas mínimas solo usan una base local');
}
if (process.env.DTE_AMBIENTE === '01') {
  throw new Error('Las pruebas van al ambiente 00. Quita DTE_AMBIENTE=01');
}
const clave = process.env.SEED_CLAVE;
if (!clave) throw new Error('Falta SEED_CLAVE en .env');
const base = new URL(principal);
base.pathname = `/sgmotos_dte_minimas_${real ? 'hacienda' : 'simulador'}`;

const env = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL: base.toString(),
  PORT: '3102',
  ARCHIVOS_DIR: mkdtempSync(join(tmpdir(), 'sgmotos-minimas-')),
  DTE_AMBIENTE: '00',
  DTE_PERMITIR_PRODUCCION: '',
  DTE_SIMULADOR_URL: '',
  ...(!real && {
    DTE_SIMULADOR_URL: SIMULADOR,
    DTE_FIRMADOR_URL: SIMULADOR,
    DTE_MH_USUARIO: 'simulador',
    DTE_MH_CLAVE: 'simulador',
    DTE_FIRMADOR_CLAVE: 'simulador',
  }),
};

const hijos: ChildProcess[] = [];
function terminar(codigo: number): never {
  for (const hijo of hijos) hijo.kill();
  process.exit(codigo);
}
const alCorrer: ExecSyncOptions = {
  env,
  stdio: ['ignore', 'ignore', 'inherit'],
};
function levantar(archivo: string, puerto: string) {
  const hijo = spawn(process.execPath, [archivo], {
    env: { ...env, PORT: puerto },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  hijo.on('exit', () => terminar(1));
  hijos.push(hijo);
}
async function responde(url: string) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}

// --- Datos de la empresa, el contribuyente que recibe y el responsable ---

interface Persona {
  nombre: string;
  tipoDocumento: string;
  documento: string;
}
interface Datos {
  fiscal: Record<string, unknown>;
  sucursales: {
    nombre: string;
    direccion: string;
    fiscal: Record<string, unknown>;
    cajas: { codigoMh: string; nombre: string }[];
  }[];
  cliente: Record<string, unknown>;
  responsable: Persona;
}

const DECISIONES = {
  preciosIncluyenIva: true,
  gastosIncluyenIva: true,
  momentoIvaInteres: 'AL_COBRAR',
  tasasIncluyenIva: false,
  tratamientoMora: 'INTERES_GRAVADO',
};

/** Los códigos de lugar son los de Hacienda; lo demás es inventado. */
const INVENTADOS: Datos = {
  fiscal: {
    razonSocial: 'EMPRESA DE PRUEBAS',
    nit: '00000000000000',
    nrc: '0000000',
    nombreComercial: 'SG Motos (PRUEBAS)',
    codActividad: '45401',
    telefono: '0000-0000',
    correo: 'pruebas@example.com',
  },
  sucursales: (
    [
      ['Metapán', '02', '14', '07'],
      ['Nueva Concepción', '04', '35', '16'],
      ['Agua Caliente', '04', '35', '01'],
    ] as const
  ).map(([nombre, codDepartamento, codMunicipio, codDistrito], i) => ({
    nombre,
    direccion: 'Dirección inventada para pruebas',
    fiscal: {
      codigoMh: `S00${i + 1}`,
      tipoEstablecimiento: '01',
      codDepartamento,
      codMunicipio,
      codDistrito,
    },
    cajas: [{ codigoMh: 'P001', nombre: 'Caja 1' }],
  })),
  cliente: {
    nombre: 'CONTRIBUYENTE DE PRUEBA',
    dui: '99999999-0',
    nit: '0000-000000-000-1',
    nrc: '000001-1',
    codActividad: '45401',
    codDepartamento: '02',
    codMunicipio: '14',
    codDistrito: '07',
    direccionCasa: 'Dirección inventada para pruebas',
    correo: 'cliente@example.com',
  },
  responsable: {
    nombre: 'PERSONA DE PRUEBA',
    tipoDocumento: '13',
    documento: '00000000-0',
  },
};

async function abrirBase(url: URL) {
  const { PrismaClient } = (await import(
    new URL('../dist/generated/prisma/client.js', import.meta.url).href
  )) as typeof import('../src/generated/prisma/client.js');
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.toString() }),
  });
}

/** Para Hacienda no se inventa nada: sale de la base principal y de .env. */
async function reales(): Promise<Datos> {
  const faltan: string[] = [];
  const exigir = <T extends object>(
    donde: string,
    datos: T,
    campos: (keyof T & string)[],
  ) => {
    for (const c of campos) if (!datos[c]) faltan.push(`${donde}: ${c}`);
  };
  exigir('.env', process.env, [
    'DTE_MH_USUARIO',
    'DTE_MH_CLAVE',
    'DTE_FIRMADOR_URL',
    'DTE_FIRMADOR_CLAVE',
    'DTE_PRUEBAS_CLIENTE_ID',
    'DTE_PRUEBAS_RESPONSABLE_NOMBRE',
    'DTE_PRUEBAS_RESPONSABLE_DUI',
  ]);
  const firmador = process.env.DTE_FIRMADOR_URL;
  if (firmador && !(await responde(firmador))) {
    faltan.push(`firmador: no responde en ${firmador}`);
  }

  const db = await abrirBase(principal);
  try {
    const [{ existe }] = await db.$queryRaw<[{ existe: boolean }]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'config_fiscal' AND column_name = 'razon_social'
      ) AS existe`;
    if (!existe) {
      console.log(
        'A la base principal le faltan migraciones: corre pnpm db:migrate',
      );
      terminar(1);
    }
    // Solo lee, y solo estas columnas: esa base puede ir una migración atrás.
    const empresa = await db.empresa.findFirstOrThrow({
      where: { usuarios: { some: { usuario: 'admin' } } },
      select: {
        nit: true,
        nrc: true,
        configFiscal: {
          select: {
            razonSocial: true,
            nombreComercial: true,
            codActividad: true,
            telefono: true,
            correo: true,
          },
        },
        sucursales: {
          where: { activa: true },
          orderBy: { id: 'asc' },
          select: {
            nombre: true,
            direccion: true,
            codigoMh: true,
            tipoEstablecimiento: true,
            codDepartamento: true,
            codMunicipio: true,
            codDistrito: true,
            puntosVenta: {
              where: { activo: true },
              orderBy: { id: 'asc' },
              select: { codigoMh: true, nombre: true },
            },
          },
        },
      },
    });
    const { nit, nrc, configFiscal, sucursales } = empresa;
    const fiscal = {
      nit,
      nrc,
      razonSocial: configFiscal?.razonSocial ?? null,
      nombreComercial: configFiscal?.nombreComercial ?? null,
      codActividad: configFiscal?.codActividad ?? null,
      telefono: configFiscal?.telefono ?? null,
      correo: configFiscal?.correo ?? null,
    };
    exigir('empresa', fiscal, [
      'nit',
      'nrc',
      'razonSocial',
      'codActividad',
      'telefono',
      'correo',
    ]);
    for (const s of sucursales) {
      exigir(`sucursal ${s.nombre}`, s, [
        'direccion',
        'codigoMh',
        'tipoEstablecimiento',
        'codDepartamento',
        'codMunicipio',
        'codDistrito',
      ]);
      if (s.puntosVenta.length === 0) {
        faltan.push(`sucursal ${s.nombre}: una caja`);
      }
    }
    if (sucursales.length < 2) faltan.push('una segunda sucursal');

    const id = Number(process.env.DTE_PRUEBAS_CLIENTE_ID);
    const cliente = id
      ? await db.cliente.findUnique({
          where: { id },
          select: {
            nombre: true,
            dui: true,
            nit: true,
            nrc: true,
            codActividad: true,
            nombreComercial: true,
            codDepartamento: true,
            codMunicipio: true,
            codDistrito: true,
            direccionCasa: true,
            correo: true,
          },
        })
      : null;
    if (id && !cliente) faltan.push(`cliente ${id}: no existe`);
    if (cliente) {
      exigir('cliente', cliente, [
        'dui',
        'nrc',
        'codActividad',
        'codDepartamento',
        'codMunicipio',
        'codDistrito',
        'direccionCasa',
        'correo',
      ]);
    }
    if (faltan.length > 0) {
      console.log(
        `Falta para enviar a Hacienda:\n${faltan.map((f) => `  - ${f}`).join('\n')}`,
      );
      terminar(1);
    }
    return {
      fiscal,
      sucursales: sucursales.map(
        ({ nombre: n, direccion, puntosVenta, ...codigos }) => ({
          nombre: n,
          direccion: direccion!,
          fiscal: codigos,
          cajas: puntosVenta,
        }),
      ),
      cliente: Object.fromEntries(
        Object.entries(cliente!).filter(([, v]) => v !== null),
      ),
      responsable: {
        nombre: process.env.DTE_PRUEBAS_RESPONSABLE_NOMBRE!,
        tipoDocumento: '13',
        documento: process.env.DTE_PRUEBAS_RESPONSABLE_DUI!,
      },
    };
  } finally {
    await db.$disconnect();
  }
}

// --- API ---

let cookie = '';
async function pedir<T>(
  metodo: string,
  ruta: string,
  cuerpo?: object,
): Promise<T> {
  const r = await fetch(API + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', cookie },
    body: cuerpo && JSON.stringify(cuerpo),
  });
  if (!r.ok) {
    throw new Error(`${metodo} ${ruta}: ${r.status} ${await r.text()}`);
  }
  cookie ||= r.headers.getSetCookie()[0]?.split(';')[0] ?? '';
  return (await r.json()) as T;
}
interface Lista<T> {
  datos: T[];
  total: number;
}
interface Dte {
  id: number;
  tipoDte: string;
  estado: string;
  numeroControl: string | null;
  ultimoError: string | null;
}
interface Evento {
  id: number;
  estado: string;
  inicio: string | null;
  fin: string | null;
  ultimoError: string | null;
  documentos?: unknown[];
}
const conClave = (datos: object) => ({
  claveIdempotencia: randomUUID(),
  ...datos,
});
const contar = async (filtro: string) =>
  (await pedir<Lista<unknown>>('GET', `${filtro}&porPagina=1`)).total;
/** Lo que recibió sello, aunque después se invalidara. */
const sellados = async (tipo: Tipo) =>
  (await contar(`/dte?tipoDte=${tipo}&estado=SELLADO`)) +
  (await contar(`/dte?tipoDte=${tipo}&estado=INVALIDADO`));
const eventosSellados = (tipo: string) =>
  contar(`/dte/eventos?tipo=${tipo}&estado=SELLADO`);

class Detenido extends Error {}

/** Espera el sello. Un rechazo detiene todo: los demás fallarían igual. */
async function esperarEstado(ruta: string, debe = 'SELLADO') {
  const limite = Date.now() + SIN_AVANCE_MS;
  for (;;) {
    const d = await pedir<Dte | Evento>('GET', ruta);
    if (d.estado === debe) return;
    if (d.estado === 'RECHAZADO') {
      throw new Detenido(`${ruta} fue rechazado: ${d.ultimoError}`);
    }
    if (Date.now() > limite) {
      throw new Detenido(
        `${ruta} sigue en ${d.estado}: ${d.ultimoError ?? 'sin respuesta'}`,
      );
    }
    await esperar(500);
  }
}

/** Emite de a poco lo que falte de un tipo. */
async function completar(
  tipo: Tipo,
  meta: number,
  emitir: (numero: number) => Promise<number>,
) {
  for (;;) {
    const van = await sellados(tipo);
    console.log(`  ${tipo}: ${van} de ${minimo[tipo]}`);
    if (van >= meta) return;
    const ids: number[] = [];
    for (let i = van; i < Math.min(van + TANDA, meta); i++) {
      ids.push(await emitir(i));
    }
    for (const id of ids) await esperarEstado(`/dte/${id}`);
  }
}

async function preparar() {
  const db = await abrirBase(base);
  try {
    // El seed borra las direcciones: solo corre la primera vez.
    if ((await db.usuario.count()) === 0) {
      execFileSync(process.execPath, ['dist/seed.js'], alCorrer);
    }
  } finally {
    await db.$disconnect();
  }
}

async function configurar(datos: Datos) {
  await pedir('POST', '/auth/login', { usuario: 'admin', clave });
  await pedir('PATCH', '/configuracion-fiscal', {
    ...datos.fiscal,
    ...DECISIONES,
  });
  const existentes = await pedir<{ id: number; nombre: string }[]>(
    'GET',
    '/sucursales',
  );
  const cajas: { id: number; sucursalId: number }[] = [];
  for (const s of datos.sucursales) {
    const sucursal = existentes.find((e) => e.nombre === s.nombre);
    if (!sucursal) throw new Error(`No existe la sucursal ${s.nombre}`);
    const { id: sucursalId } = sucursal;
    await pedir('PATCH', `/sucursales/${sucursalId}`, {
      direccion: s.direccion,
    });
    await pedir(
      'PUT',
      `/configuracion-fiscal/sucursales/${sucursalId}`,
      s.fiscal,
    );
    const { codigoMh, nombre } = s.cajas[0];
    const previas = await pedir<
      { id: number; sucursalId: number; codigoMh: string }[]
    >('GET', '/configuracion-fiscal/puntos-venta');
    cajas.push(
      previas.find(
        (p) => p.sucursalId === sucursalId && p.codigoMh === codigoMh,
      ) ??
        (await pedir('POST', '/configuracion-fiscal/puntos-venta', {
          sucursalId,
          codigoMh,
          nombre,
        })),
    );
  }
  const [caja, destino] = cajas;

  const buscarOCrear = async (
    ruta: string,
    buscar: string,
    nuevo: object,
  ): Promise<number> => {
    const { datos: previos } = await pedir<Lista<{ id: number }>>(
      'GET',
      `${ruta}?buscar=${encodeURIComponent(buscar)}`,
    );
    return (previos[0] ?? (await pedir<{ id: number }>('POST', ruta, nuevo)))
      .id;
  };
  const clienteId = await buscarOCrear(
    '/clientes',
    String(datos.cliente.nombre),
    { ...datos.cliente, sucursalId: caja.sucursalId },
  );
  const articuloId = await buscarOCrear('/articulos', 'Artículo de prueba', {
    categoria: 'Pruebas',
    nombre: 'Artículo de prueba',
    marca: 'MARCA PRUEBA',
    modelo: 'MODELO PRUEBA',
    precio: '113.00',
    stock: 1000,
    sucursalId: caja.sucursalId,
  });
  return { puntoVentaId: caja.id, caja, destino, clienteId, articuloId };
}

/** Lo que dejó a medias una corrida anterior. */
async function retomar(responsable: Persona) {
  const { datos: contingencias } = await pedir<Lista<Evento>>(
    'GET',
    '/dte/eventos?tipo=CONTINGENCIA&porPagina=100',
  );
  for (const { id, fin, estado } of contingencias) {
    if (fin && estado !== 'RECHAZADO') continue;
    const { documentos } = await pedir<Evento>('GET', `/dte/eventos/${id}`);
    if (documentos?.length) {
      await pedir('POST', `/dte/contingencias/${id}/cerrar`, { responsable });
    } else {
      const r = await fetch(`${API}/dte/contingencias/${id}`, {
        method: 'DELETE',
        headers: { cookie },
      });
      if (!r.ok) throw new Error(`No se descartó la contingencia ${id}`);
    }
  }
  const { datos: rechazados } = await pedir<Lista<Dte>>(
    'GET',
    '/dte?estado=RECHAZADO&porPagina=100',
  );
  for (const { id } of rechazados) {
    await pedir('POST', `/dte/${id}/reintentar`);
    await esperarEstado(`/dte/${id}`);
  }
}

async function emitirTodo(
  c: Awaited<ReturnType<typeof configurar>>,
  responsable: Persona,
) {
  const { puntoVentaId, clienteId, articuloId } = c;
  const serie = () => `PRUEBA-${randomUUID().slice(0, 13)}`;
  const nuevaMoto = async () => {
    const n = randomUUID().slice(0, 13);
    return (
      await pedir<{ id: number }>('POST', '/motos', {
        chasis: `CHPRUEBA${n}`,
        motor: `MOPRUEBA${n}`,
        marca: 'MARCA PRUEBA',
        modelo: 'MODELO PRUEBA',
        anio: 2026,
        precio: '1130.00',
        color: 'Rojo',
        sucursalId: c.caja.sucursalId,
      })
    ).id;
  };
  /** Una de cada cinco es una moto; las demás, electrodomésticos. */
  const vender = async (i: number, extra: object = {}) => {
    const moto = i % 5 === 0;
    const { dteId } = await pedir<{ dteId: number }>(
      'POST',
      '/ventas',
      conClave({
        puntoVentaId,
        lineas: [
          moto ? { motoId: await nuevaMoto() } : { articuloId, serie: serie() },
        ],
        pagos: [{ codigo: '01', monto: moto ? '1130.00' : '113.00' }],
        ...extra,
      }),
    );
    return dteId;
  };

  console.log('Facturas: a crédito, sus intereses y de contado');
  const contratos = await contar('/ventas?buscar=Gastos');
  for (let i = contratos; i < 5; i++) {
    const cotizacion = await pedir<{ id: number }>('POST', '/cotizaciones', {
      motoId: await nuevaMoto(),
      prima: '226.00',
      plazoMeses: 12,
      clienteId,
    });
    const contrato = await pedir<{ id: number; dteId: number; cuota: string }>(
      'POST',
      `/cotizaciones/${cotizacion.id}/firmar`,
      { puntoVentaId },
    );
    const pago = await pedir<{ documentos: { dteId: number }[] }>(
      'POST',
      `/contratos/${contrato.id}/pagos`,
      conClave({
        monto: contrato.cuota,
        recibido: contrato.cuota,
        puntoVentaId,
      }),
    );
    for (const id of [contrato.dteId, ...pago.documentos.map((d) => d.dteId)]) {
      await esperarEstado(`/dte/${id}`);
    }
  }
  const contingencias = await eventosSellados('CONTINGENCIA');
  await completar('01', minimo['01'] - (EVENTOS - contingencias), vender);

  console.log('Eventos de contingencia, con una Factura cada uno');
  for (let i = contingencias; i < EVENTOS; i++) {
    const { id } = await pedir<Evento>(
      'POST',
      '/dte/contingencias',
      conClave({ puntoVentaId, tipo: 1 }),
    );
    const dteId = await vender(1);
    await esperarEstado(`/dte/${dteId}`, 'CONTINGENCIA');
    await pedir('POST', `/dte/contingencias/${id}/cerrar`, { responsable });
    await esperarEstado(`/dte/eventos/${id}`);
    await esperarEstado(`/dte/${dteId}`);
  }
  await completar('01', minimo['01'], vender);

  console.log('Eventos de invalidación, al rescindir una venta de contado');
  for (let i = await eventosSellados('INVALIDACION'); i < EVENTOS; i++) {
    // Se saltan las Facturas cuya invalidación quedó sin sello.
    const sinSello = (await contar('/dte/eventos?tipo=INVALIDACION')) - i;
    const { datos } = await pedir<Lista<Dte & { ventaId: number | null }>>(
      'GET',
      '/dte?tipoDte=01&estado=SELLADO&porPagina=50',
    );
    const { id } = await pedir<Evento>(
      'POST',
      `/dte/${datos[sinSello].id}/invalidacion`,
      conClave({
        tipo: 2,
        motivo: 'Prueba: se rescinde la venta',
        responsable,
        solicita: responsable,
      }),
    );
    await esperarEstado(`/dte/eventos/${id}`);
  }

  console.log('Créditos fiscales y sus notas');
  await completar('03', minimo['03'], (i) =>
    vender(i, { tipoDocumento: '03', clienteId }),
  );
  const { datos: creditos } = await pedir<Lista<Dte>>(
    'GET',
    '/dte?tipoDte=03&estado=SELLADO&porPagina=100',
  );
  for (const [tipo, motivo] of [
    ['05', 'Descuento posterior'],
    ['06', 'Cargo por accesorio'],
  ] as const) {
    await completar(tipo, minimo[tipo], async (i) => {
      const nota = await pedir<Dte>(
        'POST',
        `/dte/${creditos[i % creditos.length].id}/notas`,
        conClave({ tipo, lineas: [{ item: 1, monto: '1.13', motivo }] }),
      );
      return nota.id;
    });
  }

  console.log('Notas de remisión: de una venta y entre sucursales');
  await completar('04', minimo['04'], async (i) => {
    const deVenta = i < minimo['04'] / 2;
    const remision = await pedir<Dte>(
      'POST',
      '/dte/remisiones',
      conClave({
        puntoVentaId,
        ...(deVenta
          ? { titulo: '02', dteId: creditos[i].id }
          : {
              titulo: '04',
              lineas: [{ articuloId, serie: serie() }],
              sucursalDestinoId: c.destino.sucursalId,
            }),
      }),
    );
    return remision.id;
  });

  // Comprueba que el evento se arma bien, aunque no se pueda enviar.
  const { datos: facturas } = await pedir<Lista<Dte>>(
    'GET',
    '/dte?tipoDte=01&estado=SELLADO&porPagina=1',
  );
  await pedir('POST', `/dte/${facturas[0].id}/retorno/borrador`, {
    lineas: [{ item: 1, monto: '1.13', motivo: 'Reembolso de prueba' }],
  });
}

async function resumen(): Promise<boolean> {
  const filas: [nombre: string, van: number, meta: number][] = [];
  for (const [tipo, nombre, meta] of DOCUMENTOS) {
    filas.push([nombre, await sellados(tipo), meta]);
  }
  filas.push(
    ['Evento de Invalidación', await eventosSellados('INVALIDACION'), EVENTOS],
    ['Evento de Contingencia', await eventosSellados('CONTINGENCIA'), EVENTOS],
  );
  console.log(
    real
      ? '\nSellados por el ambiente de pruebas de Hacienda:'
      : '\nSellados por el SIMULADOR. No valen ante Hacienda:',
  );
  for (const [nombre, van, meta] of filas) {
    console.log(
      `  ${van >= meta ? 'Listo ' : 'Falta '} ${nombre.padEnd(30)} ${van} de ${meta}`,
    );
  }
  console.log(
    `  Falta  ${'Evento de Retorno'.padEnd(30)} 0 de ${EVENTOS}: los manuales no dicen a qué dirección se envía`,
  );
  return filas.every(([, van, meta]) => van >= meta);
}

process.on('SIGINT', () => terminar(130));
process.on('SIGTERM', () => terminar(143));

for (const url of real ? [API] : [API, SIMULADOR]) {
  if (await responde(url)) throw new Error(`${url} ya está en uso`);
}
// Con shell: en Windows, pnpm es un .cmd y execFile no lo encuentra.
execSync('pnpm build', alCorrer);
const datos = real ? await reales() : INVENTADOS;
if (opciones.comprobar) {
  console.log(
    'Están todos los datos para enviar a Hacienda. No se envió nada.',
  );
  terminar(0);
}
console.log(
  real
    ? 'Pruebas mínimas en el ambiente de pruebas de HACIENDA'
    : 'Pruebas mínimas contra el SIMULADOR: no valen ante Hacienda',
);
execSync('pnpm exec prisma migrate deploy', alCorrer);
await preparar();
if (!real) levantar('test/simulador-hacienda.ts', '8115');
levantar('dist/main.js', '3102');
let completo = false;
try {
  for (let i = 0; !(await responde(API)); i++) {
    if (i === 60) throw new Error('La API no arrancó');
    await esperar(500);
  }
  const contexto = await configurar(datos);
  try {
    await retomar(datos.responsable);
    await emitirTodo(contexto, datos.responsable);
  } catch (error) {
    if (!(error instanceof Detenido)) throw error;
    console.error(
      `\nDetenido: ${error.message}\nCorrige la causa y repite el comando: sigue donde quedó.`,
    );
  }
  completo = await resumen();
} catch (error) {
  console.error(error);
}
terminar(completo ? 0 : 1);
