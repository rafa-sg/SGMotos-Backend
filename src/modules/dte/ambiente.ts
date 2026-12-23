export type Ambiente = '00' | '01';

/**
 * Ambiente de Hacienda. Todo va a pruebas ("00") salvo que las dos variables
 * pidan producción: con una sola, la API no arranca.
 */
export function leerAmbiente(
  env: Record<string, string | undefined>,
): Ambiente {
  const ambiente = env.DTE_AMBIENTE || '00';
  const permitido = env.DTE_PERMITIR_PRODUCCION || '';
  if (ambiente !== '00' && ambiente !== '01') {
    throw new Error('DTE_AMBIENTE debe ser 00 (pruebas) o 01 (producción)');
  }
  if ((ambiente === '01') !== (permitido === 'SI')) {
    throw new Error(
      'Para usar producción hacen falta DTE_AMBIENTE=01 y DTE_PERMITIR_PRODUCCION=SI',
    );
  }
  return ambiente;
}
