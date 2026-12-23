const formato = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/El_Salvador',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Fecha de hoy en El Salvador, como medianoche UTC (igual que las columnas DATE). */
export const hoy = (): Date => new Date(formato.format(new Date()));

export const fechaATexto = (fecha: Date): string =>
  fecha.toISOString().slice(0, 10);

/** Suma meses. Si el día no existe en el mes destino, usa el último día. */
export function sumarMeses(fecha: Date, meses: number): Date {
  const anio = fecha.getUTCFullYear();
  const mes = fecha.getUTCMonth() + meses;
  const ultimoDia = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(fecha.getUTCDate(), ultimoDia)));
}

const DIA_MS = 24 * 60 * 60 * 1000;

export const sumarDias = (fecha: Date, dias: number): Date =>
  new Date(fecha.getTime() + dias * DIA_MS);

export const diasEntre = (desde: Date, hasta: Date): number =>
  Math.round((hasta.getTime() - desde.getTime()) / DIA_MS);

/** Instante en que empieza ese día en El Salvador, que es siempre UTC-6. */
export const inicioDelDia = (fecha: Date): Date =>
  new Date(`${fechaATexto(fecha)}T00:00:00-06:00`);

/** Año y mes (1 a 12) en El Salvador de un instante. */
export function mesDe(instante: Date): { anio: number; mes: number } {
  const [anio, mes] = formato.format(instante).split('-').map(Number);
  return { anio, mes };
}

/** Primer y último día de un mes, como las columnas DATE. */
export const diasDelMes = (anio: number, mes: number) => ({
  primero: new Date(Date.UTC(anio, mes - 1, 1)),
  ultimo: new Date(Date.UTC(anio, mes, 0)),
});

/** Fecha en El Salvador de un instante, como AAAA-MM-DD. */
export const fechaLocal = (instante: Date): string => formato.format(instante);

const formatoHora = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/El_Salvador',
  timeStyle: 'medium',
});

/** Hora en El Salvador de un instante, como HH:MM:SS. */
export const horaLocal = (instante: Date): string =>
  formatoHora.format(instante);
