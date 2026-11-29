import { ModalShellComponent } from '../../../../../../../../shared/feedback/modal-shell/modal-shell';
import { AppButtonComponent } from '../../../../../../../../shared/actions/app-button/app-button';
import { E3FileDropzoneComponent } from '../../../../../../../../shared/files/file-dropzone/file-dropzone';
import { LocalDocumentApiService } from '../../../../../../../../shared/files/local-document-api.service';
import { IdempotencyKeyService } from '../../../../../../../../core/http/services/idempotency-key.service';
import { ResourceDatePipe } from '../../../../../../../../shared/formatting/resource-date.pipe';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faBoxesStacked, faRotate, faArrowLeft, faEye, faPlus, faFloppyDisk, faCheck, faTrash, faClipboardList, faCalendarDays, faFileLines, faClockRotateLeft, faSliders } from '@fortawesome/free-solid-svg-icons';
import { finalize, forkJoin, map, of, switchMap } from 'rxjs';

import { PermissionService } from '../../../../../../../../core/access/permission.service';
import { mapOpenApiError } from '../../../../../../../../infrastructure/openapi/openapi-http-error.mapper';
import { ResourceWarehouseResponse } from '../../../../../../../../infrastructure/openapi/generated/model/resourceWarehouseResponse';
import { ResourceStockResponse } from '../../../../../../../../infrastructure/openapi/generated/model/resourceStockResponse';
import { ToastService } from '../../../../../../../../shared/feedback/toast-center/toast.service';
import { PageHeaderComponent } from '../../../../../../../../shared/layout/page-header/page-header';
import { PaginatorComponent } from '../../../../../../../../shared/data-display/paginator/paginator';
import { UotContextStore } from '../../../../../../../uot/state/uot-context.store';
import { LogisticsOperationsApiService, ProductUotPolicy, TechnicalProductProgram, ProductRequestEvent } from '../../../../../../shared/logistics-operations-api.service';
import { ResourceApiService } from '../../../../../../shared/resource-api.service';

@Component({
  selector: 'app-programacion-productos', standalone: true,
  imports: [ModalShellComponent, AppButtonComponent, DecimalPipe, ResourceDatePipe, RouterLink, FaIconComponent, PageHeaderComponent, PaginatorComponent, E3FileDropzoneComponent],
  templateUrl: './programacion-productos.html', styleUrl: './programacion-productos.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramacionProductosPage implements OnInit {
  @ViewChild('createModal', { static: true }) private createModal!: ModalShellComponent;
  @ViewChild('operationModal', { static: true }) private operationModal!: ModalShellComponent;
  readonly formError = signal<string | null>(null);
  readonly modalUotId = signal<number | null>(null);
  readonly addIcon = faPlus;
  readonly saveIcon = faFloppyDisk;
  readonly confirmIcon = faCheck;
  readonly removeIcon = faTrash;
  readonly types = [
    { value: 'ADMINISTRATIVA', label: 'Administrativa' },
    { value: 'CAPACITACION', label: 'Capacitación' },
    { value: 'CAMPANIA', label: 'Campaña' },
    { value: 'FERIA_EVENTO', label: 'Feria o evento' },
    { value: 'GESTION_PRODUCTIVA', label: 'Gestión productiva' },
    { value: 'CONSUMO_INTERNO', label: 'Consumo interno' },
    { value: 'OTRA', label: 'Otra actividad' },
  ];
  readonly activityType = signal('');
  readonly typeFilter = signal('');
  readonly productSearch = signal('');
  readonly lines = signal<{ productoId: number; cantidad: number }[]>([]);
  readonly events = signal<readonly ProductRequestEvent[]>([]);
  readonly historyLoading = signal(false);
  readonly historyError = signal<string | null>(null);
  typeName(value?: string | null): string {
    return this.types.find(t => t.value === value)?.label ?? 'Sin clasificar';
  }
  productName(id: number): string {
    return this.policies().find(p => p.productoId === id)?.nombre ?? 'Producto';
  }
  stockAvailable(id: number): number {
    return Number(this.stock().find(row => row.almacenId === this.warehouseId() && row.productoId === id)?.stockDisponible ?? 0);
  }
  readonly productOptions = computed(() => {
    const term = this.productSearch().trim().toLocaleLowerCase();
    const used = new Set(this.lines().map(line => line.productoId));
    return this.warehouseProducts().filter(p => !used.has(p.productoId) && `${p.nombre} ${p.codigo}`.toLocaleLowerCase().includes(term));
  });
  changeWarehouse(id: number): void {
    if (this.saving()) return;
    this.warehouseId.set(id); this.productId.set(0); this.productSearch.set(''); this.lines.set([]);
  }
  addLine(): void {
    const id = this.productId(); const quantity = this.amount();
    if (this.saving() || this.lines().length >= 50 || !this.productOptions().some(p => p.productoId === id)
      || !this.validQuantity(quantity)) { this.formError.set('Seleccione un producto y una cantidad válida.'); return; }
    this.lines.update(lines => [...lines, { productoId: id, cantidad: quantity }]);
    this.productId.set(0); this.amount.set(1); this.productSearch.set(''); this.formError.set(null);
  }
  removeLine(id: number): void {
    if (!this.saving()) this.lines.update(lines => lines.filter(line => line.productoId !== id));
  }
  private validQuantity(quantity: number): boolean {
    return Number.isFinite(quantity) && quantity > 0 && Number.isSafeInteger(Math.round(quantity * 1000))
      && Math.abs(quantity * 1000 - Math.round(quantity * 1000)) <= 0.000001;
  }
  changeTypeFilter(value: string): void { this.typeFilter.set(value); this.page.set(1); }
  canViewHistory(): boolean { return this.permissions.has('RECURSOS_VER'); }
  groupProducts(item: TechnicalProductProgram): readonly TechnicalProductProgram[] {
    return this.programs().filter(p => (p.solicitudId ?? p.programacionId) === (item.solicitudId ?? item.programacionId));
  }
  private readonly operations = inject(LogisticsOperationsApiService);
  private readonly resources = inject(ResourceApiService);
  private readonly permissions = inject(PermissionService);
  private readonly toast = inject(ToastService);
  readonly uot = inject(UotContextStore);
  readonly icon = faClipboardList;
  readonly productsIcon = faBoxesStacked;
  readonly activityIcon = faCalendarDays;
  readonly documentIcon = faFileLines;
  readonly historyIcon = faClockRotateLeft;
  readonly operationIcon = faSliders;
  readonly refreshIcon = faRotate;
  readonly backIcon = faArrowLeft;
  readonly viewIcon = faEye;
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly programs = signal<readonly TechnicalProductProgram[]>([]);
  readonly policies = signal<readonly ProductUotPolicy[]>([]);
  readonly warehouses = signal<readonly ResourceWarehouseResponse[]>([]);
  readonly stock = signal<readonly ResourceStockResponse[]>([]);
  readonly requestWarehouses = computed(() => this.warehouses().filter(w => w.permiteSalida !== false));
  readonly warehouseProducts = computed(() => {
    const ids = new Set(this.stock().filter(s => s.almacenId === this.warehouseId() && s.estado !== false).map(s => s.productoId));
    return this.policies().filter(p => ids.has(p.productoId));
  });
  readonly employees = signal<readonly { id: number; name: string }[]>([]);
  readonly estado = signal('');
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly filteredPrograms = computed(() => {
    const term = this.search().trim().toLocaleLowerCase();
    return this.programs().filter(item =>
      (!this.estado() || item.estadoProceso === this.estado()) &&
      (!this.typeFilter() || (item.tipoActividad ?? 'LEGACY') === this.typeFilter()) &&
      (!term || [item.solicitudId ?? item.programacionId, item.productoNombre, item.actividad, item.lugar,
        item.estadoProceso, item.receptor, item.solicitante, this.typeName(item.tipoActividad)]
        .some(value => String(value ?? '').toLocaleLowerCase().includes(term))));
  });
  readonly totalPages = computed(() => Math.ceil(this.filteredPrograms().length / this.pageSize()));
  readonly visiblePrograms = computed(() => {
    const offset = (this.page() - 1) * this.pageSize();
    return this.filteredPrograms().slice(offset, offset + this.pageSize());
  });
  changeSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
    this.selected.set(null);
  }
  changeStatus(value: string): void {
    this.estado.set(value);
    this.page.set(1);
    this.selected.set(null);
  }
  changePage(page: number): void {
    this.page.set(Math.max(1, Math.min(page, Math.max(1, this.totalPages()))));
    this.selected.set(null);
  }
  changePageSize(size: number): void {
    if (![10, 20, 50, 100].includes(size)) return;
    this.pageSize.set(size);
    this.page.set(1);
    this.selected.set(null);
  }
  readonly warehouseId = signal(0);
  readonly productId = signal(0);
  readonly employeeId = signal(0);
  readonly amount = signal(1);
  readonly activity = signal('');
  readonly place = signal('');
  readonly start = signal('');
  readonly end = signal('');
  readonly observation = signal('');
  private readonly documents = inject(LocalDocumentApiService);
  private readonly idempotency = inject(IdempotencyKeyService);
  readonly authorizationFiles = signal<File[]>([]);
  readonly authorizationError = signal<string | null>(null);
  private authorizationFileId?: number;
  private authorizationUploadKey?: string;
  private authorizationUotId?: number;

  canAttach(): boolean { return this.permissions.has('ARCHIVOS_CREAR'); }
  onAuthorizationFiles(files: File[]): void {
    if (this.saving()) return;
    if (this.authorizationFiles()[0] !== files[0]) {
      this.authorizationFileId = undefined;
      this.authorizationUploadKey = files.length ? this.idempotency.create() : undefined;
      this.authorizationUotId = undefined;
    }
    this.authorizationFiles.set(files);
    this.authorizationError.set(null);
  }
  readonly selected = signal<TechnicalProductProgram | null>(null);
  readonly operation = signal('');
  readonly operationQuantity = signal(1);
  readonly operationNote = signal('');

  ngOnInit(): void { this.load(); }
  private uotId(): number | null {
    const id = this.uot.selectedId();
    return this.uot.isGeneral() || !id || id <= 0 ? null : id;
  }
  canCreate() { return this.permissions.has('RECURSOS_CREAR'); }
  canApprove() { return this.permissions.has('RECURSOS_CONFIRMAR'); }
  canEdit() { return this.permissions.has('RECURSOS_EDITAR'); }
  canMove() { return this.permissions.has('ALMACENES_MOVIMIENTO'); }
  load(): void {
    const uotId = this.uotId();
    if (!uotId) {
      this.errorMessage.set('Seleccione una UOT específica para gestionar estas solicitudes.');
      this.programs.set([]);
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    this.employees.set([]);
    forkJoin({
      programs: this.operations.listPrograms(uotId),
      policies: this.operations.listPolicies(uotId),
      warehouses: this.resources.listWarehouses(uotId),
      stock: this.resources.listStock(uotId),
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: ({ programs, policies, warehouses, stock }) => {
        if (this.uotId() !== uotId) return;
        this.programs.set(programs);
        this.page.set(Math.min(this.page(), Math.max(1, Math.ceil(this.filteredPrograms().length / this.pageSize()))));
        this.policies.set(policies.filter((p) => p.configurado && p.permiteUsoInterno));
        this.stock.set(stock);
        if (!this.warehouseProducts().some(p => p.productoId === this.productId())) this.productId.set(0);
        this.warehouses.set(warehouses.filter((w) => w.estado !== false
          && Number(w.uotPropietariaId) === uotId));
        if (!this.warehouses().some((w) => Number(w.almacenId) === this.warehouseId())) this.warehouseId.set(0);
      },
      error: (error) => this.errorMessage.set(mapOpenApiError(error).message),
    });
    if (this.canCreate()) {
      this.operations.listRecipients(uotId).subscribe({
        next: rows => {
          if (this.uotId() !== uotId) return;
          this.employees.set(rows.map(e => ({ id: Number(e.empleadoId), name: e.empleado })).filter(e => e.id > 0));
        },
        error: () => { if (this.uotId() === uotId) this.employees.set([]); },
      });
    }
  }
  openCreate(): void {
    if (!this.canCreate() || this.loading() || this.saving() || !this.uotId()) return;
    this.modalUotId.set(this.uotId());
    this.formError.set(null);
    this.warehouseId.set(0); this.productId.set(0); this.employeeId.set(0); this.amount.set(1);
    this.activity.set(''); this.place.set(''); this.start.set(''); this.end.set(''); this.observation.set('');
    this.lines.set([]); this.activityType.set(''); this.productSearch.set('');
    this.onAuthorizationFiles([]);
    this.createModal.open();
  }
  closeForm(): void {
    this.formError.set(null);
    this.modalUotId.set(null);
    this.selected.set(null);
  }
  create(): void {
    const uotId = this.uotId();
    const detail = this.lines();
    if (uotId !== this.modalUotId()) { this.formError.set('La unidad cambió. Cierre y vuelva a abrir el formulario.'); return; }
    if (!this.canCreate() || this.saving() || !uotId || !this.requestWarehouses().some(w => w.almacenId === this.warehouseId())
      || !detail.length || detail.length > 50 || detail.some(line => !this.validQuantity(line.cantidad)
        || !this.warehouseProducts().some(p => p.productoId === line.productoId))
      || !this.employees().some(e => e.id === this.employeeId()) || !this.types.some(t => t.value === this.activityType())
      || !this.activity().trim() || !this.place().trim() || !this.start() || this.productId() !== 0
      || this.activity().length > 250 || this.place().length > 300
      || (this.end() !== '' && this.end() < this.start())) {
      this.formError.set('Complete la actividad, receptor y productos. Añada el producto seleccionado antes de guardar.');
      return;
    }
    if (this.authorizationError()) { this.formError.set('Revise el documento adjunto.'); return; }
    this.saving.set(true);
    this.formError.set(null);
    const payload = {
      uotId, almacenId: this.warehouseId(),
      empleadoId: this.employeeId(), tipoActividad: this.activityType(), detalle: [...detail].sort((a,b) => a.productoId-b.productoId),
      actividad: this.activity().trim(), lugar: this.place().trim(),
      fechaInicio: this.start(), fechaFin: this.end() || undefined,
      observacion: this.observation().trim() || undefined,
    };
    const file = this.authorizationFiles()[0];
    if (this.authorizationUotId !== uotId) {
      this.authorizationFileId = undefined;
      this.authorizationUploadKey = file ? this.idempotency.create() : undefined;
      this.authorizationUotId = uotId;
    }
    const upload$ = file && !this.authorizationFileId
      ? this.documents.upload({
          uotId, file, category: 'DOCUMENTO',
          evidence: { tipo: 'PROGRAMACION_PRODUCTO', origen: 'CARGA' },
          idempotencyKey: this.authorizationUploadKey,
        }).pipe(map(uploaded => {
          const id = Number(uploaded?.archivoId ?? 0);
          if (!Number.isSafeInteger(id) || id <= 0) throw new Error('No se pudo adjuntar el documento.');
          this.authorizationFileId = id;
          return id;
        }))
      : of(this.authorizationFileId);
    upload$.pipe(
      switchMap(archivoAutorizacionId => this.operations.createMultiple({ ...payload, archivoAutorizacionId })),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: () => {
        this.createModal.close(true);
        this.toast.success('Solicitud registrada', 'Pendiente de aprobación.');
        this.productId.set(0); this.amount.set(1); this.activity.set('');
        this.place.set(''); this.start.set(''); this.end.set('');
        this.observation.set('');
        this.authorizationFileId = undefined; this.authorizationUploadKey = undefined;
        this.authorizationUotId = undefined; this.authorizationFiles.set([]); this.authorizationError.set(null);
        this.load();
      },
      error: (error) => this.formError.set(mapOpenApiError(error).message),
    });
  }
  warehouseName(id: number): string {
    return this.warehouses().find(w => w.almacenId === id)?.nombre || 'Almacén';
  }
  selectProgram(item: TechnicalProductProgram): void {
    if (this.saving() || this.loading() || item.uotId !== this.uotId()) return;
    this.modalUotId.set(this.uotId());
    this.formError.set(null);
    this.selected.set(item);
    this.operation.set('');
    this.operationQuantity.set(item.estadoProceso === 'APROBADA' ? item.cantidadProgramada
      : item.cantidadPendiente > 0 ? item.cantidadPendiente : 1);
    this.operationNote.set('');
    this.events.set([]); this.historyError.set(null); this.historyLoading.set(false);
    this.operationModal.open();
    if (this.canViewHistory()) {
      this.historyLoading.set(true);
      this.operations.programHistory(item.programacionId).pipe(finalize(() => {
        if (this.selected()?.programacionId === item.programacionId) this.historyLoading.set(false);
      })).subscribe({
        next: rows => { if (this.selected()?.programacionId === item.programacionId && this.uotId() === item.uotId) this.events.set(rows); },
        error: () => { if (this.selected()?.programacionId === item.programacionId) this.historyError.set('No se pudo consultar el historial.'); },
      });
    }
  }
  changeOperation(action: string, item: TechnicalProductProgram): void {
    this.operation.set(action);
    this.operationQuantity.set(action === 'ENTREGAR' ? item.cantidadProgramada : item.cantidadPendiente > 0 ? item.cantidadPendiente : 1);
    this.formError.set(null);
  }
  availableActions(item: TechnicalProductProgram): readonly string[] {
    if (item.estadoProceso === 'PENDIENTE') return [...(this.canApprove() ? ['APROBAR', 'RECHAZAR'] : []), ...(this.canEdit() ? ['CANCELAR'] : [])];
    if (item.estadoProceso === 'APROBADA') {
      return [...(this.canMove() ? ['ENTREGAR'] : []), ...(this.canEdit() ? ['CANCELAR'] : [])];
    }
    if (item.estadoProceso === 'ENTREGADA' || item.estadoProceso === 'FINALIZADA') {
      return [...(item.estadoProceso === 'ENTREGADA' && this.canMove() && item.cantidadPendiente > 0 ? ['DEVOLVER', 'CONSUMIR'] : []),
        ...(this.canEdit() && item.cantidadPendiente === 0 ? ['CERRAR'] : [])];
    }
    return [];
  }
  applyOperation(): void {
    const item = this.selected();
    const operacion = this.operation();
    const quantity = Number(this.operationQuantity());
    const requiresQuantity = ['ENTREGAR', 'DEVOLVER', 'CONSUMIR'].includes(operacion);
    if (this.uotId() !== this.modalUotId() || item?.uotId !== this.uotId()) {
      this.formError.set('La unidad cambió. Cierre y vuelva a abrir el formulario.'); return;
    }
    if (!item || !this.availableActions(item).includes(operacion) || this.saving() ||
      (['RECHAZAR','CANCELAR'].includes(operacion) && !this.operationNote().trim()) ||
      (requiresQuantity && (!Number.isFinite(quantity) || quantity <= 0
        || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.000001
        || (operacion === 'ENTREGAR' && quantity !== item.cantidadProgramada)
        || (operacion !== 'ENTREGAR' && quantity > item.cantidadPendiente)))) {
      this.formError.set('Seleccione una operación válida y revise la cantidad permitida.');
      return;
    }
    this.saving.set(true);
    this.formError.set(null);
    this.operations.operateProgram(item.programacionId, operacion,
      requiresQuantity ? quantity : undefined, this.operationNote().trim() || undefined)
      .pipe(finalize(() => this.saving.set(false))).subscribe({
        next: () => {
          this.toast.success(`Operación ${operacion.toLowerCase()} registrada`);
          this.operationModal.close(true);
          this.load();
        },
        error: (error) => this.formError.set(mapOpenApiError(error).message),
      });
  }
}
