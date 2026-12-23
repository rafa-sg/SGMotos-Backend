import { redondear, type Decimal } from '../../common/dinero.js';

const MENORES =
  'CERO UNO DOS TRES CUATRO CINCO SEIS SIETE OCHO NUEVE DIEZ ONCE DOCE TRECE CATORCE QUINCE DIECISÉIS DIECISIETE DIECIOCHO DIECINUEVE VEINTE VEINTIUNO VEINTIDÓS VEINTITRÉS VEINTICUATRO VEINTICINCO VEINTISÉIS VEINTISIETE VEINTIOCHO VEINTINUEVE'.split(
    ' ',
  );
const DECENAS =
  'TREINTA CUARENTA CINCUENTA SESENTA SETENTA OCHENTA NOVENTA'.split(' ');
const CENTENAS =
  'CIENTO DOSCIENTOS TRESCIENTOS CUATROCIENTOS QUINIENTOS SEISCIENTOS SETECIENTOS OCHOCIENTOS NOVECIENTOS'.split(
    ' ',
  );

function entero(n: number): string {
  if (n < 30) return MENORES[n];
  if (n < 100) {
    const resto = n % 10;
    return (
      DECENAS[Math.floor(n / 10) - 3] + (resto ? ` Y ${entero(resto)}` : '')
    );
  }
  if (n === 100) return 'CIEN';
  const partir = (base: number, nombre: string) =>
    nombre + (n % base ? ` ${entero(n % base)}` : '');
  if (n < 1000) return partir(100, CENTENAS[Math.floor(n / 100) - 1]);
  const miles = Math.floor(n / 1000);
  if (n < 1_000_000) {
    return partir(1000, miles === 1 ? 'MIL' : `${apocope(miles)} MIL`);
  }
  const millones = Math.floor(n / 1_000_000);
  return partir(
    1_000_000,
    millones === 1 ? 'UN MILLÓN' : `${apocope(millones)} MILLONES`,
  );
}

/** "VEINTIUNO" delante de otra palabra es "VEINTIÚN"; "UNO" es "UN". */
const apocope = (n: number) =>
  entero(n)
    .replace(/VEINTIUNO$/, 'VEINTIÚN')
    .replace(/UNO$/, 'UN');

/** 1130.5 → "MIL CIENTO TREINTA 50/100 DÓLARES" */
export function montoEnLetras(monto: Decimal): string {
  const [enteros, centavos] = redondear(monto).toFixed(2).split('.');
  const n = Number(enteros);
  const de = n >= 1_000_000 && n % 1_000_000 === 0 ? ' DE' : '';
  return `${apocope(n)}${de} ${centavos}/100 DÓLARES`;
}
