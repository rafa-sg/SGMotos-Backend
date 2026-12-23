/**
 * Ambiente de pruebas de facturación: `pnpm dte:pruebas`.
 *
 * Levanta el SIMULADOR de Hacienda y otra copia de la API, con su propia base
 * (sgmotos_dte_pruebas). No toca la base de desarrollo, no usa las claves de
 * .env y no se conecta a Hacienda. Los datos fiscales son inventados.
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

const API = 'http://localhost:3101';
const SIMULADOR = 'http://127.0.0.1:8114';

if (existsSync('.env')) process.loadEnvFile('.env');
const base = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1'].includes(base.hostname)) {
  throw new Error('El ambiente de pruebas solo usa una base local');
}
const clave = process.env.SEED_CLAVE;
if (!clave) throw new Error('Falta SEED_CLAVE en .env');
base.pathname = '/sgmotos_dte_pruebas';

const env = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL: base.toString(),
  PORT: '3101',
  ARCHIVOS_DIR: mkdtempSync(join(tmpdir(), 'sgmotos-dte-')),
  DTE_AMBIENTE: '00',
  DTE_PERMITIR_PRODUCCION: '',
  DTE_SIMULADOR_URL: SIMULADOR,
  DTE_FIRMADOR_URL: SIMULADOR,
  DTE_MH_USUARIO: 'simulador',
  DTE_MH_CLAVE: 'simulador',
  DTE_FIRMADOR_CLAVE: 'simulador',
};

const opciones: ExecSyncOptions = {
  env,
  stdio: ['ignore', 'ignore', 'inherit'],
};

const hijos: ChildProcess[] = [];
function terminar(codigo: number) {
  for (const hijo of hijos) hijo.kill();
  process.exit(codigo);
}
function levantar(archivo: string, puerto: string) {
  const hijo = spawn(process.execPath, [archivo], {
    env: { ...env, PORT: puerto },
    stdio: 'inherit',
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
}

/** Los códigos de lugar son los de Hacienda; lo demás es inventado. */
const LUGARES: Record<string, [string, string, string]> = {
  Metapán: ['02', '14', '07'],
  'Nueva Concepción': ['04', '35', '16'],
  'Agua Caliente': ['04', '35', '01'],
};

async function configurar() {
  await pedir('POST', '/auth/login', { usuario: 'admin', clave });
  const fiscal = await pedir<{
    nit: string | null;
    razonSocial: string | null;
  }>('GET', '/configuracion-fiscal');
  const sucursales = await pedir<
    { id: number; nombre: string; direccion: string | null }[]
  >('GET', '/sucursales');
  // El seed borra las direcciones cada vez.
  for (const s of sucursales) {
    await pedir('PATCH', `/sucursales/${s.id}`, {
      direccion: 'Dirección inventada para pruebas',
    });
  }
  // Lo que confirmó el equipo el 2026-12-22.
  await pedir('PATCH', '/configuracion-fiscal', {
    preciosIncluyenIva: true,
    // Supuesto solo para probar: falta que el contador lo confirme.
    gastosIncluyenIva: true,
    momentoIvaInteres: 'AL_COBRAR',
    tasasIncluyenIva: false,
    tratamientoMora: 'INTERES_GRAVADO',
    ...(!fiscal.razonSocial && { razonSocial: 'EMPRESA DE PRUEBAS' }),
  });
  if (fiscal.nit) {
    await ejemplosDeNotas();
    await ejemplosDeEventos();
    return ejemploDeCredito();
  }

  await pedir('PATCH', '/configuracion-fiscal', {
    nit: '00000000000000',
    nrc: '0000000',
    nombreComercial: 'SG Motos (PRUEBAS)',
    codActividad: '45401',
    telefono: '0000-0000',
    correo: 'pruebas@example.com',
  });
  for (const [i, s] of sucursales.entries()) {
    const [codDepartamento, codMunicipio, codDistrito] = LUGARES[s.nombre];
    await pedir('PUT', `/configuracion-fiscal/sucursales/${s.id}`, {
      codigoMh: `S00${i + 1}`,
      tipoEstablecimiento: '01',
      codDepartamento,
      codMunicipio,
      codDistrito,
    });
    for (const n of [1, 2]) {
      await pedir('POST', '/configuracion-fiscal/puntos-venta', {
        sucursalId: s.id,
        codigoMh: `P00${n}`,
        nombre: `Caja ${n}`,
      });
    }
  }
  await ejemplos();
  await ejemplosDeNotas();
  await ejemplosDeEventos();
  await ejemploDeCredito();
}

/** Tres motos con color y dos artículos con modelo, y una venta de cada uno. */
async function ejemplos() {
  const [caja] = await pedir<{ id: number; sucursalId: number }[]>(
    'GET',
    '/configuracion-fiscal/puntos-venta',
  );
  const { datos: motos } = await pedir<Lista<{ id: number; precio: string }>>(
    'GET',
    `/motos?estado=DISPONIBLE&porPagina=3&sucursalId=${caja.sucursalId}`,
  );
  for (const m of motos) {
    await pedir('PATCH', `/motos/${m.id}`, { color: 'Rojo' });
  }
  const { datos } = await pedir<
    Lista<{ id: number; precio: string | null; marca: string | null }>
  >(
    'GET',
    `/articulos?conStock=true&porPagina=100&sucursalId=${caja.sucursalId}`,
  );
  const articulos = datos.filter((a) => a.precio && a.marca).slice(0, 2);
  for (const a of articulos) {
    await pedir('PATCH', `/articulos/${a.id}`, { modelo: 'MODELO-PRUEBA' });
  }
  for (const [linea, precio] of [
    [{ motoId: motos[0].id }, motos[0].precio],
    [
      { articuloId: articulos[0].id, serie: 'SERIE-PRUEBA-1' },
      articulos[0].precio,
    ],
  ]) {
    await pedir('POST', '/ventas', {
      claveIdempotencia: randomUUID(),
      puntoVentaId: caja.id,
      lineas: [linea],
      pagos: [{ codigo: '01', monto: precio }],
    });
  }
}

/** Un crédito fiscal con sus notas de crédito, de débito y de remisión. */
async function ejemplosDeNotas() {
  const previos = await pedir<Lista<unknown>>('GET', '/dte?tipoDte=03');
  if (previos.datos.length > 0) return;
  const [caja] = await pedir<{ id: number; sucursalId: number }[]>(
    'GET',
    '/configuracion-fiscal/puntos-venta',
  );
  const { datos: motos } = await pedir<Lista<{ id: number; precio: string }>>(
    'GET',
    `/motos?estado=DISPONIBLE&porPagina=1&sucursalId=${caja.sucursalId}`,
  );
  const [moto] = motos;
  await pedir('PATCH', `/motos/${moto.id}`, { color: 'Azul' });
  const cliente = await pedir<{ id: number }>('POST', '/clientes', {
    nombre: 'CONTRIBUYENTE DE PRUEBA',
    sucursalId: caja.sucursalId,
    nit: '0000-000000-000-1',
    nrc: '000001-1',
    codActividad: '45401',
    codDepartamento: '02',
    codMunicipio: '14',
    codDistrito: '07',
    direccionCasa: 'Dirección inventada para pruebas',
    correo: 'cliente@example.com',
  });
  const { dteId } = await pedir<{ dteId: number }>('POST', '/ventas', {
    claveIdempotencia: randomUUID(),
    puntoVentaId: caja.id,
    tipoDocumento: '03',
    clienteId: cliente.id,
    lineas: [{ motoId: moto.id }],
    pagos: [{ codigo: '01', monto: moto.precio }],
  });
  // Solo se cita un documento con sello.
  await hastaQue(`/dte/${dteId}`, 'SELLADO');
  for (const [tipo, monto, motivo] of [
    ['05', '100.00', 'Descuento posterior'],
    ['06', '25.00', 'Cargo por accesorio'],
  ]) {
    await pedir('POST', `/dte/${dteId}/notas`, {
      claveIdempotencia: randomUUID(),
      tipo,
      lineas: [{ item: 1, monto, motivo }],
    });
  }
  await pedir('POST', '/dte/remisiones', {
    claveIdempotencia: randomUUID(),
    puntoVentaId: caja.id,
    titulo: '02',
    dteId,
  });
}

async function hastaQue(ruta: string, debe: string) {
  for (let i = 0; ; i++) {
    const { estado } = await pedir<{ estado: string }>('GET', ruta);
    if (estado === debe) return;
    if (i === 60) throw new Error(`${ruta} quedó en ${estado}`);
    await esperar(500);
  }
}

/** Una Factura invalidada y otra emitida en una contingencia ya cerrada. */
async function ejemplosDeEventos() {
  const previos = await pedir<Lista<unknown>>('GET', '/dte/eventos');
  if (previos.datos.length > 0) return;
  const persona = {
    nombre: 'PERSONA DE PRUEBA',
    tipoDocumento: '13',
    documento: '00000000-0',
  };
  const [caja] = await pedir<{ id: number; sucursalId: number }[]>(
    'GET',
    '/configuracion-fiscal/puntos-venta',
  );
  const { datos: motos } = await pedir<Lista<{ id: number; precio: string }>>(
    'GET',
    `/motos?estado=DISPONIBLE&porPagina=2&sucursalId=${caja.sucursalId}`,
  );
  const vender = async (moto: { id: number; precio: string }) => {
    await pedir('PATCH', `/motos/${moto.id}`, { color: 'Negro' });
    const venta = await pedir<{ dteId: number }>('POST', '/ventas', {
      claveIdempotencia: randomUUID(),
      puntoVentaId: caja.id,
      lineas: [{ motoId: moto.id }],
      pagos: [{ codigo: '01', monto: moto.precio }],
    });
    return venta.dteId;
  };
  const invalidada = await vender(motos[0]);
  await hastaQue(`/dte/${invalidada}`, 'SELLADO');
  await pedir('POST', `/dte/${invalidada}/invalidacion`, {
    claveIdempotencia: randomUUID(),
    tipo: 2,
    motivo: 'Se rescinde la venta (prueba)',
    responsable: persona,
    solicita: persona,
  });
  await hastaQue(`/dte/${invalidada}`, 'INVALIDADO');

  const contingencia = await pedir<{ id: number }>(
    'POST',
    '/dte/contingencias',
    { claveIdempotencia: randomUUID(), puntoVentaId: caja.id, tipo: 1 },
  );
  const transitoria = await vender(motos[1]);
  await hastaQue(`/dte/${transitoria}`, 'CONTINGENCIA');
  await pedir('POST', `/dte/contingencias/${contingencia.id}/cerrar`, {
    responsable: persona,
  });
  await hastaQue(`/dte/${transitoria}`, 'SELLADO');
}

/** Un contrato con su Factura y el interés de la primera cuota. */
async function ejemploDeCredito() {
  const previas = await pedir<Lista<unknown>>('GET', '/ventas?buscar=Gastos');
  if (previas.datos.length > 0) return;
  const [caja] = await pedir<{ id: number; sucursalId: number }[]>(
    'GET',
    '/configuracion-fiscal/puntos-venta',
  );
  const { datos } = await pedir<Lista<{ id: number; precio: string }>>(
    'GET',
    `/motos?estado=DISPONIBLE&porPagina=1&sucursalId=${caja.sucursalId}`,
  );
  const [moto] = datos;
  await pedir('PATCH', `/motos/${moto.id}`, { color: 'Gris' });
  const cotizacion = await pedir<{ id: number }>('POST', '/cotizaciones', {
    motoId: moto.id,
    prima: (Number(moto.precio) * 0.2).toFixed(2),
    plazoMeses: 12,
    cliente: { nombre: 'CLIENTE DE CRÉDITO (PRUEBA)', dui: '00000009-9' },
  });
  const contrato = await pedir<{ id: number; cuota: string }>(
    'POST',
    `/cotizaciones/${cotizacion.id}/firmar`,
    { puntoVentaId: caja.id },
  );
  await pedir('POST', `/contratos/${contrato.id}/pagos`, {
    claveIdempotencia: randomUUID(),
    monto: contrato.cuota,
    recibido: contrato.cuota,
    puntoVentaId: caja.id,
  });
}

process.on('SIGINT', () => terminar(0));
process.on('SIGTERM', () => terminar(0));

for (const url of [API, SIMULADOR]) {
  if (await responde(url)) throw new Error(`${url} ya está en uso`);
}
console.log('Preparando la base sgmotos_dte_pruebas…');
// Con shell: en Windows, pnpm es un .cmd y execFile no lo encuentra.
execSync('pnpm exec prisma migrate deploy', opciones);
execSync('pnpm build', opciones);
execFileSync(process.execPath, ['dist/seed.js'], opciones);
levantar('test/simulador-hacienda.ts', '8114');
levantar('dist/main.js', '3101');
try {
  for (let i = 0; !(await responde(API)); i++) {
    if (i === 60) throw new Error('La API no arrancó');
    await esperar(500);
  }
  await configurar();
} catch (error) {
  console.error(error);
  terminar(1);
}
console.log(`
Ambiente de PRUEBAS listo. Nada de esto llega a Hacienda.
  API y rutas para probar:  ${API}/docs  (usuario admin, clave SEED_CLAVE de .env)
  Lo que recibió Hacienda (simulada):  ${SIMULADOR}
  Ctrl+C para apagarlo. Los datos se conservan.`);
