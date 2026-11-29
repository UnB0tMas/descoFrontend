export const SUPPLY_EXIT_REASONS = [
  { code: 'CONSUMO_INTERNO', label: 'Consumo interno' },
  { code: 'ROBO', label: 'Robo' },
  { code: 'PERDIDA', label: 'Pérdida' },
  { code: 'AVERIA', label: 'Avería' },
  { code: 'VENCIMIENTO', label: 'Vencimiento' },
  { code: 'DETERIORO', label: 'Deterioro' },
  { code: 'OTRO', label: 'Otro' },
] as const;

export function isSupplyExitReason(value: string): boolean {
  return SUPPLY_EXIT_REASONS.some(reason => reason.code === value);
}

export function requiresSupplyExitDetail(value: string): boolean {
  return isSupplyExitReason(value) && value !== 'CONSUMO_INTERNO';
}

export function supplyExitReasonLabel(value?: string | null): string {
  return SUPPLY_EXIT_REASONS.find(reason => reason.code === value)?.label ?? '—';
}
