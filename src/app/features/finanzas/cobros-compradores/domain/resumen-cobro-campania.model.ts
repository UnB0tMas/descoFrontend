/** Importes de campaña, independientes de las liquidaciones de socios. */
export interface ResumenCobroCampania {
  ventaConfirmada: number;
  cobradoConfirmado: number;
  pendienteConfirmar: number;
  saldoPorCobrar: number;
  saldoRegistrable: number;
}

/** El servidor redondea la venta acumulada a céntimos; no redondear cada partida. */
export function resumirCobrosCampania(venta: number, cobrado: number,
  movimientos: readonly { estado?: string; importe?: number; moneda?: string }[]): ResumenCobroCampania {
  // Los registros nuevos son en céntimos. Conservar precisión histórica de cuatro decimales.
  const aDiezMiles = (valor: number) => Math.round(valor * 10000);
  const ventaCentimos = Math.round(aDiezMiles(venta) / 100);
  const confirmado = aDiezMiles(cobrado);
  const pendiente = movimientos.filter(m => m.estado === 'REGISTRADO' && (m.moneda ?? 'PEN') === 'PEN')
    .reduce((total, m) => total + aDiezMiles(m.importe ?? 0), 0);
  const saldo = ventaCentimos * 100 - confirmado;
  return {
    ventaConfirmada: ventaCentimos / 100,
    cobradoConfirmado: Math.round(confirmado / 100) / 100,
    pendienteConfirmar: Math.round(pendiente / 100) / 100,
    saldoPorCobrar: Math.max(0, Math.round(saldo / 100) / 100),
    // Nunca sugerir un céntimo que supere el saldo exacto del servidor.
    saldoRegistrable: Math.max(0, Math.floor((saldo - pendiente) / 100) / 100),
  };
}
