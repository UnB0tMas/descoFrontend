import { Injectable, inject, signal, computed } from '@angular/core';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { NotificationCenterStore } from '../../core/notifications/notification-center.store';
import { AccessStore } from '../../core/access/access.store';
import { UotContextStore } from '../uot/state/uot-context.store';
import { GestionDocumentariaApi } from './gestion-documentaria.api';

export interface IndicadoresCorrespondencia {
  noLeidos: number;
  pendientes: number;
  finalizados: number;
  vencidos: number;
}

@Injectable({ providedIn: 'root' })
export class GestionDocumentariaUnreadStore {
  private readonly api = inject(GestionDocumentariaApi);
  private readonly notifications = inject(NotificationCenterStore);
  private readonly access = inject(AccessStore);
  private readonly uot = inject(UotContextStore);
  private readonly stats = signal<IndicadoresCorrespondencia>({noLeidos:0,pendientes:0,finalizados:0,vencidos:0});
  readonly indicadores = this.stats.asReadonly();
  readonly pendientes = computed(() => this.stats().noLeidos);
  private loading = false;
  private dirty: number | null = null;
  private currentUot: number | null = null;
  private currentSession = '';
  refrescar(uotId: number): void {
    const session = this.access.user()?.sesionPublicaId ?? '';
    const scope = this.notifications.scope();
    if (!session || !scope) return;
    if (this.currentUot !== uotId || this.currentSession !== session) {
      this.currentSession = session;
      this.currentUot = uotId;
      this.stats.set({noLeidos:0,pendientes:0,finalizados:0,vencidos:0});
    }
    if (this.loading) { this.dirty = uotId; return; }
    this.loading = true;
    forkJoin({
      stats: this.api.indicadores(uotId),
      inbox: this.uot.isSpecific() && this.uot.selectedId() === uotId
        ? this.api.bandeja(uotId, 'RECIBIDOS', 1, 10, undefined, undefined, 'NO_LEIDOS').pipe(catchError(() => of(null)))
        : of(null),
    }).pipe(finalize(() => {
      this.loading = false;
      if (this.dirty != null) {
        const next = this.dirty;
        this.dirty = null;
        this.refrescar(next);
      }
    })).subscribe({
      next: ({ stats, inbox }) => {
        if (this.currentUot !== uotId || this.currentSession !== session ||
            this.access.user()?.sesionPublicaId !== session || this.notifications.scope() !== scope) return;
        this.stats.set(stats);
        // El indicador del trámite conserva su significado. La campana solo guarda avisos locales.
        if (this.uot.selectedId() !== uotId || !this.uot.isSpecific()) return;
        this.notifications.publishMany((inbox?.items ?? []).filter(item => item.noLeido).map(item => ({
          id: `documento:${item.documentoId}`, version: 'recibido', category: 'documentos', tone: 'info',
          title: 'Documento recibido', message: `Documento #${item.documentoId}`,
          route: `/documentos/${item.documentoId}`, destination: 'Bandeja de entrada',
          date: item.fechaEnvio,
        })), scope);
      },
      error: () => { /* Mantener los valores visibles hasta la siguiente actualización. */ },
    });
  }
  limpiar(): void {
    this.currentUot = null;
    this.currentSession = '';
    this.dirty = null;
    this.stats.set({noLeidos:0,pendientes:0,finalizados:0,vencidos:0});
  }
}
