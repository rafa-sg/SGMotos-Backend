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
