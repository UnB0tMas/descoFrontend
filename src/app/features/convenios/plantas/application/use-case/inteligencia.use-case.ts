import { Injectable, inject } from '@angular/core';
import { IA_GATEWAY } from '../port/inteligencia.gateway';
import { diagnosisLabel, percentText } from '../../domain/inteligencia-presentacion';
import type { IaReport } from '../../domain/inteligencia.model';
@Injectable()
export class InteligenciaUseCase {
  readonly gateway = inject(IA_GATEWAY);
  draft(report: IaReport): string {
    const labels: Record<string, string> = { arbol: 'Árbol', hoja: 'Hoja', tallo: 'Tallo', fruto: 'Fruto' };
    const lines = report.elementos.flatMap(o => o.hallazgos.filter(f => f.clase !== 'healthy').map(f =>
      `${o.organo_nombre ?? labels[o.organo] ?? 'Órgano'} ${o.id}: posible ${f.nombre.toLowerCase()} (${percentText(f.confianza_pct, f.confianza_maxima)}; ${diagnosisLabel(f.estado_hallazgo ?? (f.consistente ? 'consistente' : 'preliminar'))}).`));
    const unassigned = [...new Set(report.hallazgos_sin_atribucion.map(f => f.nombre))];
    if (unassigned.length) lines.push(`Observaciones sin órgano identificado: ${unassigned.join(', ')}.`);
    if (!lines.length) lines.push(`${diagnosisLabel(report.diagnostico?.estado ?? 'sin_hallazgos')}.`);
    else if (report.diagnostico?.estado === 'ambiguo') lines.unshift('Hallazgos en conflicto. Requiere revisión.');
    return lines.join('\n').slice(0, 12000);
  }
}
