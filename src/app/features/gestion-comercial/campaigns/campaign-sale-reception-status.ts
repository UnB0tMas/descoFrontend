import type { SaleParticipant } from './campaign-sale-process-api.service';

export type ReceptionStatus = 'recojo' | 'recepcion' | 'confirmar' | 'confirmada';

export function receptionStatus(person: SaleParticipant): ReceptionStatus {
  if (person.recepcionConfirmada === true) return 'confirmada';
  if (person.asignadas > 0 && person.devueltas >= person.asignadas) return 'confirmar';
  if (person.estadoJabas === 'PENDIENTE_RECOJO') return 'recojo';
  return 'recepcion';
}

export function receptionStatusLabel(person: SaleParticipant): string {
  switch (receptionStatus(person)) {
    case 'confirmada': return Number(person.pesoNetoKg) > 0 ? 'Recepción confirmada' : 'Confirmada sin fruta';
    case 'confirmar': return 'Por confirmar';
    case 'recojo': return 'Pendiente de recojo';
    default: return 'En recepción';
  }
}
