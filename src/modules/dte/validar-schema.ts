import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv';
import { Decimal } from '../../common/dinero.js';
import type { NombreSchema, Problema } from './tipos-dte.js';

// Los schemas de Hacienda traen descuidos menores (como "minimum" en textos),
// por eso no se usa el modo estricto. No se modifican.
const ajv = new Ajv({ allErrors: true, strict: false, logger: false });

// El de Ajv divide en float y rechaza montos correctos, como 2243.36283186.
ajv.removeKeyword('multipleOf');
ajv.addKeyword({
  keyword: 'multipleOf',
  type: 'number',
  schemaType: 'number',
  validate: (multiplo: number, dato: number) =>
    new Decimal(dato).modulo(new Decimal(multiplo)).isZero(),
  error: { message: 'tiene demasiados decimales' },
});
ajv.addFormat('date', (texto: string) => {
  const fecha = new Date(`${texto}T00:00:00Z`);
  return (
    !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto
  );
});

const compilados = new Map<NombreSchema, ValidateFunction>();

function compilar(nombre: NombreSchema): ValidateFunction {
  let validar = compilados.get(nombre);
  if (!validar) {
    const ruta = join(import.meta.dirname, 'schemas', `${nombre}.json`);
    validar = ajv.compile(JSON.parse(readFileSync(ruta, 'utf8')) as object);
    compilados.set(nombre, validar);
  }
  return validar;
}

function aProblema(e: ErrorObject): Problema {
  const params = e.params as {
    missingProperty?: string;
    additionalProperty?: string;
  };
  const partes = e.instancePath.split('/').slice(1);
  const extra = params.missingProperty ?? params.additionalProperty;
  if (extra) partes.push(extra);
  return {
    campo: partes.join('.') || '(documento)',
    mensaje: `Schema: ${e.message ?? e.keyword}`,
  };
}

/** Compara el documento con el JSON Schema oficial. Vacío si cumple. */
export function validarSchema(
  nombre: NombreSchema,
  documento: unknown,
): Problema[] {
  const validar = compilar(nombre);
  return validar(documento) ? [] : (validar.errors ?? []).map(aProblema);
}
