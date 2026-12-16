export class PlanRespuesta {
  id: number;
  nombre: string;
  plazoMinimo: number;
  plazoMaximo: number;
  /** Porcentaje mensual sobre el monto financiado: "3" significa 3 % */
  tasa: string;
  primaMinimaPorcentaje: string;
  /** Porcentaje del capital pendiente de cada cuota vencida */
  moraPorcentaje: string;
  gastosAdministrativos: string;
}
