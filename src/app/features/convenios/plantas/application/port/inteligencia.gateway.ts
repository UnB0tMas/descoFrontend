import { InjectionToken } from '@angular/core';
import type { IaScope, IaMode, IaFrame, IaReport, IaHistory } from '../../domain/inteligencia.model';
export interface IaGateway {
  open(scope: IaScope, mode: IaMode, signal: AbortSignal): Promise<string>;
  frame(scope: IaScope, id: string, blob: Blob, photo: boolean, signal: AbortSignal): Promise<IaFrame>;
  finish(scope: IaScope, id: string, signal: AbortSignal): Promise<IaReport>;
  close(scope: IaScope, id: string): Promise<void>;
  evidence(scope: IaScope, id: string, frame: number, signal: AbortSignal): Promise<Blob>;
  history(scope: IaScope): Promise<IaHistory[]>;
  save(scope: IaScope, report: IaReport, review: string, key: string, archivoIds?: number[]): Promise<void>;
}
export const IA_GATEWAY = new InjectionToken<IaGateway>('APAPPSS_IA_GATEWAY');
