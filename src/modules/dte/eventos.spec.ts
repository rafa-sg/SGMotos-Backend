import { fechaATexto } from '../../common/fechas.js';
import { limiteInvalidacion } from './eventos.js';

describe('plazo para invalidar', () => {
  const limite = (tipo: '01' | '03', emision: string, sello: string) =>
    fechaATexto(limiteInvalidacion(tipo, new Date(emision), new Date(sello)));

  it('la Factura tiene 3 meses desde su fecha', () => {
    expect(limite('01', '2026-11-30', '2026-11-30T18:00:00Z')).toBe(
      '2027-02-28',
    );
  });

  it('lo demás, el décimo día hábil del mes siguiente al sello', () => {
    // Enero de 2027 empieza en viernes.
    expect(limite('03', '2026-12-22', '2026-12-22T18:00:00Z')).toBe(
      '2027-01-14',
    );
    // A las 23:30 del 31 en El Salvador ya es 1 en UTC.
    expect(limite('03', '2026-12-31', '2027-01-01T05:30:00Z')).toBe(
      '2027-01-14',
    );
  });
});
