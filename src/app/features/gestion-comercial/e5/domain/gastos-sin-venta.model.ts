/** Gastos asignados a participantes cuya venta todavía no está confirmada. */
export function resumirGastosSinVenta(socios: readonly {
  kilogramos?: number | null; gastos?: number | null; participacionId?: number | null;
}[]) {
  const pendientes = socios.filter(s => (s.kilogramos ?? 0) <= 0 && (s.gastos ?? 0) > 0);
  return {
    socios: pendientes.length,
    importe: pendientes.reduce((total, s) => total + Math.round((s.gastos ?? 0) * 100), 0) / 100,
  };
}
