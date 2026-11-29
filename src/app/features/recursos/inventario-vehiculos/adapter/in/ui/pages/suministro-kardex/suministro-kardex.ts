import { LocalDocumentApiService } from '../../../../../../../../shared/files/local-document-api.service';
import { BrowserFileDownloadService } from '../../../../../../../../shared/files/browser-file-download.service';
import { ToastService } from '../../../../../../../../shared/feedback/toast-center/toast.service';
import { faFileArrowDown } from '@fortawesome/free-solid-svg-icons';
import { formatNumber } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, LOCALE_ID, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { faArrowDown, faArrowUp, faBoxOpen, faClockRotateLeft, faRotate, faWarehouse } from '@fortawesome/free-solid-svg-icons';
import { EMPTY, Subscription, defaultIfEmpty, expand, filter, finalize, forkJoin, mergeMap, take } from 'rxjs';

import { PermissionDirective } from '../../../../../../../../core/access/permission.directive';
import { PermissionService } from '../../../../../../../../core/access/permission.service';
import { SupplyMovementResponse } from '../../../../../../../../infrastructure/openapi/generated/model/supplyMovementResponse';
import { SupplySummaryResponse } from '../../../../../../../../infrastructure/openapi/generated/model/supplySummaryResponse';
import { mapOpenApiError } from '../../../../../../../../infrastructure/openapi/openapi-http-error.mapper';
import { AppButtonComponent } from '../../../../../../../../shared/actions/app-button/app-button';
import { DataTableComponent } from '../../../../../../../../shared/data-display/data-table/data-table';
import { DataTableColumn } from '../../../../../../../../shared/data-display/data-table/data-table.types';
import { DetailCardComponent } from '../../../../../../../../shared/data-display/detail-card/detail-card';
import { DetailFieldComponent } from '../../../../../../../../shared/data-display/detail-field/detail-field';
import { DetailGridComponent } from '../../../../../../../../shared/data-display/detail-grid/detail-grid';
import { ErrorStateComponent } from '../../../../../../../../shared/data-display/error-state/error-state';
import { LoadingStateComponent } from '../../../../../../../../shared/data-display/loading-state/loading-state';
import { PaginatorComponent } from '../../../../../../../../shared/data-display/paginator/paginator';
import { ResourceDatePipe } from '../../../../../../../../shared/formatting/resource-date.pipe';
import { PageHeaderComponent } from '../../../../../../../../shared/layout/page-header/page-header';
import { UotContextStore } from '../../../../../../../uot/state/uot-context.store';
import { SupplyApiService } from '../../../../../../shared/supply-api.service';
import { SuministroFormComponent, SupplyStockAction } from '../suministro-form/suministro-form';

import { supplyExitReasonLabel } from '../../../../../domain/motivo-salida-suministro';

const MOVEMENT_LABELS: Readonly<Record<string, string>> = {
  ENTRADA: 'Entrada',
  SALIDA: 'Salida técnica',
  DEVOLUCION: 'Devolución',
  AJUSTE_ENTRADA: 'Ajuste de entrada',
  AJUSTE_SALIDA: 'Salida de stock',
  TRANSFERENCIA_ENTRADA: 'Traslado desde almacén',
};
const ENTRY_TYPES = new Set(['ENTRADA', 'DEVOLUCION', 'AJUSTE_ENTRADA', 'TRANSFERENCIA_ENTRADA']);

@Component({
  selector: 'app-suministro-kardex-page',
  standalone: true,
  imports: [AppButtonComponent, DataTableComponent, DetailCardComponent, DetailFieldComponent,
    DetailGridComponent, ErrorStateComponent, LoadingStateComponent, PageHeaderComponent,
    PaginatorComponent, PermissionDirective, SuministroFormComponent],
  providers: [ResourceDatePipe],
  templateUrl: './suministro-kardex.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuministroKardexPage implements OnInit {
  @ViewChild(SuministroFormComponent) private form!: SuministroFormComponent;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(SupplyApiService);
  private readonly permissions = inject(PermissionService);
  private readonly documents = inject(LocalDocumentApiService);
  private readonly downloads = inject(BrowserFileDownloadService);
  private readonly toast = inject(ToastService);
  readonly downloading = signal<number | null>(null);
  readonly documentIcon = faFileArrowDown;
  private readonly uot = inject(UotContextStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locale = inject(LOCALE_ID);
  private readonly date = inject(ResourceDatePipe);
  private request?: Subscription;
  private supplyId = 0;
  private uotId = 0;

  readonly supply = signal<SupplySummaryResponse | null>(null);
  readonly movements = signal<readonly SupplyMovementResponse[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly movementOpen = signal(false);
  readonly page = signal(1);
  readonly size = signal(20);
  readonly totalPages = computed(() => Math.ceil(this.movements().length / this.size()));
  readonly rows = computed(() => {
    const start = (this.page() - 1) * this.size();
    return this.movements().slice(start, start + this.size());
  });

  readonly pageIcon = faClockRotateLeft;
  readonly supplyIcon = faBoxOpen;
  readonly stockIcon = faWarehouse;
  readonly entryIcon = faArrowDown;
  readonly exitIcon = faArrowUp;
  readonly refreshIcon = faRotate;

  readonly columns: readonly DataTableColumn<SupplyMovementResponse>[] = [
    { key: 'fechaHora', label: 'Fecha y hora', format: (_, row) => this.date.transform(row.fechaHora) ?? '—' },
    { key: 'tipoMovimiento', label: 'Movimiento', format: (_, row) => MOVEMENT_LABELS[row.tipoMovimiento ?? ''] ?? 'Otro movimiento' },
    { key: 'motivoSalida', label: 'Motivo', format: (_, row) => supplyExitReasonLabel(row.motivoSalida) },
    { key: 'entrada', label: 'Entrada', align: 'right', format: (_, row) => this.isEntry(row) ? this.quantity(row.cantidad) : '—' },
    { key: 'salida', label: 'Salida', align: 'right', format: (_, row) => this.isEntry(row) ? '—' : this.quantity(row.cantidad) },
    { key: 'saldo', label: 'Saldo', align: 'right', format: (_, row) => this.quantity(row.saldo) },
    { key: 'documentoReferencia', label: 'Documento' },
    { key: 'observacion', label: 'Observación' },
    { key: 'usuario', label: 'Usuario' },
  ];

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.supplyId = Number(params.get('id'));
      this.uotId = Number(params.get('uotId'));
      this.page.set(1);
      this.load();
    });
  }

  load(): void {
    this.request?.unsubscribe();
    this.errorMessage.set(null);
    this.supply.set(null);
    this.movements.set([]);
    if (!Number.isSafeInteger(this.supplyId) || this.supplyId <= 0 ||
        !Number.isSafeInteger(this.uotId) || this.uotId <= 0 ||
        (this.uot.isSpecific() && this.uot.selectedId() !== this.uotId)) {
      this.errorMessage.set('El suministro no está disponible en la UOT activa.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    const id = this.supplyId;
    const uotId = this.uotId;
    const size = 100;
    // Se reutiliza el listado autorizado y se detiene al encontrar la identidad exacta.
    const summary = this.api.list(uotId, 1, size).pipe(
      expand(result => result.page < result.totalPages ? this.api.list(uotId, result.page + 1, size) : EMPTY),
      mergeMap(result => result.items),
      filter(item => item.suministroId === id && item.uotId === uotId),
      take(1),
      defaultIfEmpty(null),
    );

    this.request = forkJoin({ summary, movements: this.api.kardex(id, uotId) }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: result => {
        if (!result.summary) {
          this.errorMessage.set('No se encontró el suministro.');
          return;
        }
        this.supply.set(result.summary);
        this.movements.set(result.movements);
        this.page.set(Math.max(1, Math.min(this.page(), this.totalPages())));
      },
      error: error => this.errorMessage.set(mapOpenApiError(error).message),
    });
  }

  async move(action: SupplyStockAction): Promise<void> {
    const item = this.supply();
    if (!item || this.loading() || this.movementOpen() || !this.permissions.has('INVENTARIO_EDITAR')) return;
    if (action === 'AJUSTE_SALIDA' && (item.stockDisponible ?? 0) <= 0) return;
    this.movementOpen.set(true);
    try {
      const result = await this.form.openMovement(item, action);
      if (result.saved && !this.destroyRef.destroyed) {
        this.page.set(1);
        this.load();
      }
    } finally {
      this.movementOpen.set(false);
    }
  }

  back(): void {
    void this.router.navigate(['/recursos/inventario-vehiculos'], { queryParams: { tab: 'supplies' } });
  }

  changeSize(size: number): void {
    this.size.set(size);
    this.page.set(1);
  }

  quantity(value?: number | null): string {
    return value == null ? '—' : formatNumber(value, this.locale, '1.0-3');
  }

  downloadDocument(row: SupplyMovementResponse): void {
    const id = row.archivoSustentoId;
    if (!id || this.downloading() !== null) return;
    this.downloading.set(id);
    this.documents.content(id).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.downloading.set(null)),
    ).subscribe({
      next: blob => {
        try { this.downloads.save(blob, row.archivoSustentoNombre || row.documentoReferencia || 'Documento'); }
        catch { this.toast.error('No se pudo descargar el documento'); }
      },
      error: () => this.toast.error('No se pudo descargar el documento'),
    });
  }

  private isEntry(row: SupplyMovementResponse): boolean {
    return ENTRY_TYPES.has(row.tipoMovimiento ?? '');
  }
}
