import { Injectable, inject } from '@angular/core';
import { IA_GATEWAY } from '../port/inteligencia.gateway';
import { draftReview } from '../../domain/inteligencia-presentacion';
import type { IaReport } from '../../domain/inteligencia.model';
@Injectable()
export class InteligenciaUseCase {
  readonly gateway = inject(IA_GATEWAY);
  draft(report: IaReport): string {
    return draftReview(report);
  }
}
