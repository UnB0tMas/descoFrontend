import { E3FileDropzoneComponent } from '../../../../../../../../shared/files/file-dropzone/file-dropzone';
import { LocalDocumentApiService } from '../../../../../../../../shared/files/local-document-api.service';
import { IdempotencyKeyService } from '../../../../../../../../core/http/services/idempotency-key.service';
import { PermissionService } from '../../../../../../../../core/access/permission.service';
import { AppToggleComponent } from '../../../../../../../../shared/forms/app-toggle/app-toggle';
import { SearchableSelectComponent } from '../../../../../../../../shared/forms/searchable-select/searchable-select';
import { ModalShellComponent } from '../../../../../../../../shared/feedback/modal-shell/modal-shell';
import { decimalPrecisionValidator } from '../../../../../../../../shared/forms/validators/desco-input.validators';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
  faArrowRightArrowLeft,
  faBoxOpen,
  faFloppyDisk,
  faPen,
} from '@fortawesome/free-solid-svg-icons';
import { finalize, forkJoin, Observable, Subscription, of, map, switchMap } from 'rxjs';
import { ResourceIdentityFieldsComponent } from '../../../../../../../../shared/forms/resource-identity-fields/resource-identity-fields';
import { ResourceApiService } from '../../../../../../shared/resource-api.service';
import { ResourceProductListItemResponse } from '../../../../../../../../infrastructure/openapi/generated/model/resourceProductListItemResponse';

import { ReferenceDataService } from '../../../../../../../../core/reference-data/reference-data.service';
import { SupplySummaryResponse } from '../../../../../../../../infrastructure/openapi/generated/model/supplySummaryResponse';
import { mapOpenApiError } from '../../../../../../../../infrastructure/openapi/openapi-http-error.mapper';
import { ToastService } from '../../../../../../../../shared/feedback/toast-center/toast.service';
import { FormErrorComponent } from '../../../../../../../../shared/forms/form-error/form-error';
import {
  normalizeOptionalText,
  normalizeText,
  notBlankValidator,
} from '../../../../../../../../shared/forms/validators/desco-input.validators';
import { AdminModalResult } from '../../../../../../../administracion/shared/admin-modal.types';
import { UotContextStore } from '../../../../../../../uot/state/uot-context.store';
import { SupplyApiService } from '../../../../../../shared/supply-api.service';

import { SUPPLY_EXIT_REASONS, isSupplyExitReason, requiresSupplyExitDetail } from '../../../../../domain/motivo-salida-suministro';

type SupplyFormMode = 'create' | 'edit' | 'movement';
export type SupplyStockAction = 'ENTRADA' | 'AJUSTE_SALIDA';

@Component({
  selector: 'app-suministro-form',
  standalone: true,
  imports: [ModalShellComponent, ReactiveFormsModule, FaIconComponent, FormErrorComponent, ResourceIdentityFieldsComponent, SearchableSelectComponent, AppToggleComponent, E3FileDropzoneComponent],
  templateUrl: './suministro-form.html',
  styleUrl: './suministro-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuministroFormComponent {
  @ViewChild(ModalShellComponent, { static: true })
  private readonly dialogRef!: ModalShellComponent;

  private readonly fb = inject(FormBuilder);
  private readonly api = inject(SupplyApiService);
  private readonly productsApi = inject(ResourceApiService);
  private readonly refs = inject(ReferenceDataService);
  private readonly toast = inject(ToastService);
  readonly uot = inject(UotContextStore);
  private readonly documents = inject(LocalDocumentApiService);
  private readonly idempotency = inject(IdempotencyKeyService);
  private readonly permissions = inject(PermissionService);
  readonly supportFiles = signal<File[]>([]);
  readonly supportError = signal<string | null>(null);
  private uploadedFileId?: number;
  private uploadKey?: string;

  canAttach(): boolean {
    return this.permissions.has('ARCHIVOS_CREAR');
  }

  onSupportFiles(files: File[]): void {
    if (this.saving()) return;
    if (this.supportFiles()[0] !== files[0]) {
      this.uploadedFileId = undefined;
      this.uploadKey = files.length ? this.idempotency.create() : undefined;
    }
    this.supportFiles.set(files);
    this.supportError.set(null);
  }

  readonly mode = signal<SupplyFormMode>('create');
  readonly current = signal<SupplySummaryResponse | null>(null);
  readonly saving = signal(false);
  readonly referencesLoading = signal(false);
  readonly units = signal<readonly { code: string; label: string }[]>([]);
  readonly products = signal<readonly ResourceProductListItemResponse[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly productsLoading = signal(false);
  readonly productOptions = computed(() => this.products().flatMap(product =>
    product.productoId ? [{ id: product.productoId, label: `${product.nombre ?? ''} · ${product.codigo ?? ''}`,
      searchText: product.unidadMedidaCodigo }] : []));
  private productsRequest?: Subscription;

  readonly addIcon = faBoxOpen;
  readonly editIcon = faPen;
  readonly movementIcon = faArrowRightArrowLeft;
  readonly saveIcon = faFloppyDisk;

  private resolver: ((result: AdminModalResult) => void) | null = null;

  readonly form = this.fb.nonNullable.group({
    uotId: [0, [Validators.required, Validators.min(1)]],
    codigo: ['', [Validators.maxLength(40)]],
    productoId: [0],
    permiteSalidaTecnica: [true],
    nombre: ['', [Validators.required, notBlankValidator, Validators.maxLength(150)]],
    unidadMedida: ['', [Validators.required, notBlankValidator, Validators.maxLength(20)]],
    stockInicial: [0, [Validators.required, Validators.min(0), decimalPrecisionValidator(11, 3)]],
    stockMinimo: [0, [Validators.min(0), decimalPrecisionValidator(11, 3)]],
  });

  readonly exitReasons = SUPPLY_EXIT_REASONS;

  readonly movementForm = this.fb.nonNullable.group({
    uotId: [0, [Validators.required, Validators.min(1)]],
    tipoMovimiento: ['ENTRADA', [Validators.required]],
    cantidad: [0, [Validators.required, Validators.min(0.001), decimalPrecisionValidator(11, 3)]],
    motivoSalida: [''],
    observacion: ['', [Validators.maxLength(300)]],
  });

  openCreate(preferredUotId?: number): Promise<AdminModalResult> {
    this.mode.set('create');
    this.current.set(null);
    this.errorMessage.set(null);
    this.form.reset({
      uotId: this.resolveCreateUotId(preferredUotId),
      codigo: '',
      productoId: 0,
      permiteSalidaTecnica: true,
      nombre: '',
      unidadMedida: 'UND',
      stockInicial: 0,
      stockMinimo: 0,
    });

    if (this.uot.modo() === 'ESPECIFICA') {
      this.form.controls.uotId.disable({ emitEvent: false });
    } else {
      this.form.controls.uotId.enable({ emitEvent: false });
    }
    this.form.controls.codigo.disable({ emitEvent: false });
    this.form.controls.stockInicial.enable({ emitEvent: false });
    this.form.controls.productoId.enable({ emitEvent: false });
    this.form.controls.nombre.enable({ emitEvent: false });
    this.form.controls.unidadMedida.enable({ emitEvent: false });

    this.loadUnits();
    this.loadProducts();
    return this.show();
  }

  openEdit(item: SupplySummaryResponse, enableTechnicalUse = false): Promise<AdminModalResult> {
    this.mode.set('edit');
    this.current.set(item);
    this.errorMessage.set(null);
    this.form.reset({
      uotId: Number(item.uotId ?? 0),
      codigo: item.codigo ?? '',
      productoId: item.productoId ?? 0,
      permiteSalidaTecnica: enableTechnicalUse || (item.permiteSalidaTecnica ?? true),
      nombre: item.nombre ?? '',
      unidadMedida: item.unidadMedida ?? 'UND',
      stockInicial: Number(item.stockActual ?? item.stock ?? 0),
      stockMinimo: Number(item.stockMinimo ?? 0),
    });
    this.form.controls.uotId.disable({ emitEvent: false });
    this.form.controls.codigo.disable({ emitEvent: false });
    this.form.controls.stockInicial.disable({ emitEvent: false });
    this.form.controls.productoId[item.productoId ? 'disable' : 'enable']({ emitEvent: false });
    this.form.controls.nombre[item.productoId ? 'disable' : 'enable']({ emitEvent: false });
    this.form.controls.unidadMedida[item.productoId ? 'disable' : 'enable']({ emitEvent: false });
    this.loadUnits();
    this.loadProducts();
    return this.show();
  }

  openMovement(item: SupplySummaryResponse, action?: SupplyStockAction): Promise<AdminModalResult> {
    this.mode.set('movement');
    this.onSupportFiles([]);
    this.current.set(item);
    this.errorMessage.set(null);
    this.movementForm.reset({
      uotId: Number(item.uotId ?? 0),
      tipoMovimiento: action ?? 'ENTRADA',
      cantidad: 0,
      motivoSalida: '',
      observacion: '',
    });
    this.movementForm.controls.uotId.disable({ emitEvent: false });
    if (action) this.movementForm.controls.tipoMovimiento.disable({ emitEvent: false });
    else this.movementForm.controls.tipoMovimiento.enable({ emitEvent: false });
    return this.show();
  }

  availableUnits() {
    return this.uot.memberships();
  }

  onUotChange(): void {
    this.form.controls.codigo.setValue('', { emitEvent: false });
    this.onProductChange('0');
    this.form.controls.nombre.setValue('');
    this.form.controls.unidadMedida.setValue('UND');
    this.products.set([]);
    this.loadProducts();
  }

  private loadProducts(): void {
    this.productsRequest?.unsubscribe();
    this.products.set([]);
    const uotId = Number(this.form.getRawValue().uotId);
    if (uotId <= 0 || (this.mode() === 'edit' && this.current()?.productoId)) return;
    this.productsLoading.set(true);
    this.productsRequest = forkJoin({
      products: this.productsApi.listAllProducts(uotId),
      supplies: this.api.listAllForIdentity(uotId),
    }).pipe(finalize(() => this.productsLoading.set(false))).subscribe({
      next: ({ products, supplies }) => {
        const linked = new Set(supplies.filter(item => item.suministroId !== this.current()?.suministroId)
          .map(item => item.productoId));
        this.products.set(products.filter(item => item.uotId === uotId && item.estado !== false
          && !linked.has(item.productoId)
          && (this.mode() !== 'edit' || item.unidadMedidaCodigo === this.current()?.unidadMedida)));
      },
      error: () => this.errorMessage.set('No se pudieron consultar los productos disponibles.'),
    });
  }

  onProductChange(value: string | number): void {
    const id = Number(value) || 0;
    this.form.controls.productoId.setValue(id);
    const item = this.products().find((product) => product.productoId === id);
    if (!item) {
      this.form.controls.nombre.enable({ emitEvent: false });
      this.form.controls.unidadMedida.enable({ emitEvent: false });
      if (this.mode() === 'create') this.form.controls.stockInicial.enable({ emitEvent: false });
      this.form.controls.nombre.setValue(this.current()?.nombre ?? '');
      this.form.controls.unidadMedida.setValue(this.current()?.unidadMedida ?? 'UND');
      return;
    }
    this.form.controls.nombre.setValue((item.nombre ?? '').slice(0, 150));
    this.form.controls.unidadMedida.setValue(item.unidadMedidaCodigo ?? '');
    this.form.controls.stockInicial.setValue(0);
    this.form.controls.nombre.disable({ emitEvent: false });
    this.form.controls.unidadMedida.disable({ emitEvent: false });
    this.form.controls.stockInicial.disable({ emitEvent: false });
  }

  title(): string {
    if (this.mode() === 'edit') return 'Editar suministro';
    if (this.mode() === 'movement') {
      const type = this.movementForm.controls.tipoMovimiento;
      if (type.disabled) return type.value === 'ENTRADA' ? 'Registrar entrada' : 'Registrar salida';
      return 'Registrar movimiento';
    }
    return 'Registrar suministro';
  }

  icon() {
    if (this.mode() === 'edit') return this.editIcon;
    if (this.mode() === 'movement') return this.movementIcon;
    return this.addIcon;
  }

  close(): void {
    if (!this.saving()) { this.productsRequest?.unsubscribe(); this.finish({ saved: false, value: null }); }
  }

  save(): void {
    if (this.mode() === 'movement') {
      this.saveMovement();
    } else {
      this.saveSupply();
    }
  }

  private saveSupply(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving() || this.referencesLoading() || this.productsLoading()) return;

    const raw = this.form.getRawValue();
    const uotId = Number(raw.uotId);
    if (uotId <= 0) {
      this.errorMessage.set('Seleccione una UOT.');
      return;
    }

    this.saving.set(true);
    this.errorMessage.set(null);

    const operation: Observable<unknown> =
      this.mode() === 'edit' && this.current()?.suministroId
          ? this.api.update(Number(this.current()!.suministroId), {
            uotId,
            productoId: raw.productoId || undefined,
            permiteSalidaTecnica: raw.permiteSalidaTecnica,
            nombre: normalizeText(raw.nombre),
            unidadMedida: raw.unidadMedida.trim().toUpperCase(),
            stockMinimo: Number(raw.stockMinimo),
          })
        : this.api.create({
            uotId,
            codigo: undefined,
            productoId: raw.productoId || undefined,
            nombre: normalizeText(raw.nombre),
            unidadMedida: raw.unidadMedida.trim().toUpperCase(),
            stockInicial: Number(raw.stockInicial),
            stockMinimo: Number(raw.stockMinimo),
          });

    operation
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toast.success(this.mode() === 'edit' ? 'Suministro actualizado' : 'Suministro registrado');
          this.finish({ saved: true, value: null });
        },
        error: (error) => this.fail(error),
      });
  }

  isExit(): boolean {
    return this.movementForm.controls.tipoMovimiento.value === 'AJUSTE_SALIDA';
  }

  requiresExitDetail(): boolean {
    return this.isExit() && requiresSupplyExitDetail(this.movementForm.controls.motivoSalida.value);
  }

  onMovementTypeChange(): void {
    if (!this.isExit()) this.movementForm.controls.motivoSalida.setValue('');
  }

  private saveMovement(): void {
    const supply = this.current();
    this.movementForm.markAllAsTouched();
    if (!supply?.suministroId || this.movementForm.invalid || this.saving()) return;

    const raw = this.movementForm.getRawValue();
    if (this.isExit() && !isSupplyExitReason(raw.motivoSalida)) {
      this.errorMessage.set('Seleccione un motivo de salida.');
      return;
    }
    if (this.requiresExitDetail() && !raw.observacion.trim()) {
      this.errorMessage.set('Ingrese el detalle de la salida.');
      return;
    }
    if (raw.tipoMovimiento === 'AJUSTE_SALIDA' && supply.stockDisponible != null && raw.cantidad > supply.stockDisponible) {
      this.errorMessage.set('La cantidad supera el stock disponible.');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);

    const file = this.supportFiles()[0];
    const upload$ = file && !this.uploadedFileId
      ? this.documents.upload({
          uotId: Number(raw.uotId), file, category: 'DOCUMENTO',
          evidence: { tipo: 'SUMINISTRO_MOVIMIENTO', origen: 'CARGA' },
          idempotencyKey: this.uploadKey,
        }).pipe(map(uploaded => {
          const id = Number(uploaded?.archivoId ?? 0);
          if (!Number.isSafeInteger(id) || id <= 0) throw new Error('No se pudo adjuntar el documento.');
          this.uploadedFileId = id;
          return id;
        }))
      : of(this.uploadedFileId);

    upload$.pipe(switchMap(archivoSustentoId =>
      this.api.registerMovement(Number(supply.suministroId), {
        uotId: Number(raw.uotId),
        tipoMovimiento: raw.tipoMovimiento,
        cantidad: Number(raw.cantidad),
        archivoSustentoId,
        motivoSalida: raw.tipoMovimiento === 'AJUSTE_SALIDA' ? raw.motivoSalida : undefined,
        observacion: normalizeOptionalText(raw.observacion),
      })), finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toast.success('Movimiento registrado');
          this.finish({ saved: true, value: null });
        },
        error: (error) => this.fail(error),
      });
  }

  private loadUnits(): void {
    this.referencesLoading.set(true);
    this.refs.catalog('UNIDAD_MEDIDA')
      .pipe(finalize(() => this.referencesLoading.set(false)))
      .subscribe({
        next: (items) => {
          this.units.set(items.map((item) => ({ code: item.code, label: item.label })));
          const current = this.form.controls.unidadMedida.value;
          if (!this.units().some((item) => item.code === current)) {
            this.form.controls.unidadMedida.setValue(this.units()[0]?.code ?? 'UND');
          }
        },
        error: (error) => this.errorMessage.set(mapOpenApiError(error).message),
      });
  }

  private resolveCreateUotId(preferredUotId?: number): number {
    if (this.uot.isSpecific()) {
      return this.uot.selectedId() ?? 0;
    }

    return preferredUotId && preferredUotId > 0 ? preferredUotId : 0;
  }

  private fail(error: unknown): void {
    const message = mapOpenApiError(error).message;
    this.errorMessage.set(message);
    this.toast.error('No se pudo completar la operación', message);
  }

  private show(): Promise<AdminModalResult> {
    this.dialogRef.open();
    return new Promise((resolve) => {
      this.resolver = resolve;
    });
  }

  private finish(result: AdminModalResult): void {
    this.dialogRef.closeImmediately();
    this.resolver?.(result);
    this.resolver = null;
    this.current.set(null);
    this.errorMessage.set(null);
  }
}
