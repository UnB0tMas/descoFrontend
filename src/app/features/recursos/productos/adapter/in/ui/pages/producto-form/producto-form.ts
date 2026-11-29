import { SearchableSelectComponent } from '../../../../../../../../shared/forms/searchable-select/searchable-select';
import { SupplyApiService } from '../../../../../../shared/supply-api.service';
import { SupplySummaryResponse } from '../../../../../../../../infrastructure/openapi/generated/model/supplySummaryResponse';
import { ModalShellComponent } from '../../../../../../../../shared/feedback/modal-shell/modal-shell';
import { NgTemplateOutlet } from '@angular/common';
import { AppToggleComponent } from '../../../../../../../../shared/forms/app-toggle/app-toggle';
import { E3FileDropzoneComponent } from '../../../../../../../../shared/files/file-dropzone/file-dropzone';
import { ResourceImagesAttachService } from '../../../../../../../../shared/files/resource-images-attach.service';
import { PermissionService } from '../../../../../../../../core/access/permission.service';
import { ResourceProductCreatedResponse } from '../../../../../../../../infrastructure/openapi/generated/model/resourceProductCreatedResponse';
import { ResourceIdentityFieldsComponent } from '../../../../../../../../shared/forms/resource-identity-fields/resource-identity-fields';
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
import { faCoins, faFloppyDisk, faPen, faPlus, faRotate } from '@fortawesome/free-solid-svg-icons';
import { finalize, forkJoin, Observable, Subscription, switchMap } from 'rxjs';

import { ReferenceDataService } from '../../../../../../../../core/reference-data/reference-data.service';
import { ResourceProductDetailResponse } from '../../../../../../../../infrastructure/openapi/generated/model/resourceProductDetailResponse';
import { ResourceProductListItemResponse } from '../../../../../../../../infrastructure/openapi/generated/model/resourceProductListItemResponse';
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
import { ResourceApiService } from '../../../../../../shared/resource-api.service';

type ProductFormMode = 'create' | 'edit' | 'price' | 'state';
type ProductTarget = ResourceProductListItemResponse | ResourceProductDetailResponse;

@Component({
  selector: 'app-producto-form',
  standalone: true,
  imports: [ModalShellComponent, ReactiveFormsModule, FaIconComponent, FormErrorComponent, NgTemplateOutlet, ResourceIdentityFieldsComponent, AppToggleComponent, E3FileDropzoneComponent, SearchableSelectComponent],
  templateUrl: './producto-form.html',
  styleUrl: './producto-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductoFormComponent {
  @ViewChild(ModalShellComponent, { static: true })
  private readonly dialogRef!: ModalShellComponent;

  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ResourceApiService);
  private readonly suppliesApi = inject(SupplyApiService);
  private readonly refs = inject(ReferenceDataService);
  private readonly toast = inject(ToastService);
  private readonly permissions = inject(PermissionService);
  private readonly imageUploader = inject(ResourceImagesAttachService);
  readonly imageFiles = signal<File[]>([]);
  canUploadImages(): boolean {
    return this.permissions.has('ARCHIVOS_CREAR') && this.permissions.has('PRODUCTOS_IMAGENES');
  }

  readonly uot = inject(UotContextStore);
  readonly mode = signal<ProductFormMode>('create');
  readonly current = signal<ProductTarget | null>(null);
  readonly saving = signal(false);
  readonly referencesLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly units = signal<readonly { code: string; label: string }[]>([]);
  readonly supplyId = signal(0);
  readonly suppliesLoading = signal(false);
  readonly supplies = signal<readonly SupplySummaryResponse[]>([]);
  readonly supplyOptions = computed(() => this.supplies().flatMap(item => item.suministroId
    ? [{ id: item.suministroId, label: `${item.nombre ?? ''} · ${item.codigo ?? ''}`, searchText: item.unidadMedida }] : []));
  private suppliesRequest?: Subscription;
  canLinkSupply(): boolean { return this.permissions.hasAll(['INVENTARIO_LISTAR', 'INVENTARIO_EDITAR']); }
  readonly categories = signal<readonly { code: string; label: string }[]>([]);
  readonly currencies = signal<readonly { code: string; label: string }[]>([]);

  readonly addIcon = faPlus;
  readonly editIcon = faPen;
  readonly priceIcon = faCoins;
  readonly stateIcon = faRotate;
  readonly saveIcon = faFloppyDisk;

  private resolver: ((result: AdminModalResult) => void) | null = null;

  readonly productForm = this.fb.nonNullable.group({
    uotContextoId: [0, [Validators.required, Validators.min(1)]],
    nombre: ['', [Validators.required, notBlankValidator, Validators.maxLength(180)]],
    descripcion: ['', [Validators.maxLength(700)]],
    unidadMedida: ['', [Validators.required, notBlankValidator, Validators.maxLength(20)]],
    categoria: ['', [Validators.maxLength(40)]],
    requiereLote: [false],
    controlaVencimiento: [false],
    permiteVenta: [false],
    permiteSalidaTecnica: [false],
  });

  readonly priceForm = this.fb.nonNullable.group({
    uotContextoId: [0, [Validators.required, Validators.min(1)]],
    precioVenta: [0, [Validators.required, Validators.min(0.0001), Validators.pattern(/^\d+(?:\.\d{1,4})?$/)]],
    moneda: ['PEN', [Validators.required, Validators.maxLength(3)]],
  });

  readonly stateForm = this.fb.nonNullable.group({
    uotContextoId: [0, [Validators.required, Validators.min(1)]],
    estado: [true],
    motivo: ['', [Validators.required, notBlankValidator, Validators.maxLength(500)]],
  });

  openCreate(preferredUotId?: number): Promise<AdminModalResult> {
    this.resetState('create', null);
    this.productForm.reset({
      uotContextoId: this.resolveCreateUotId(preferredUotId),
      nombre: '', descripcion: '', unidadMedida: '', categoria: '',
      requiereLote: false, controlaVencimiento: false,
      permiteVenta: false,
      permiteSalidaTecnica: false,
    });
    this.productForm.controls.uotContextoId[this.uot.isSpecific() ? 'disable' : 'enable']({ emitEvent: false });
    this.loadReferences();
    this.loadSupplies();
    return this.show();
  }

  openEdit(item: ProductTarget, uotId?: number): Promise<AdminModalResult> {
    this.resetState('edit', item);
    this.productForm.reset({
      uotContextoId: Number(uotId ?? item.uotId ?? 0),
      nombre: item.nombre ?? '',
      descripcion: item.descripcion ?? '',
      unidadMedida: item.unidadMedidaCodigo ?? '',
      categoria: item.categoriaCodigo ?? '',
      requiereLote: item.requiereLote ?? false,
      controlaVencimiento: item.controlaVencimiento ?? false,
      permiteVenta: item.permiteVenta ?? false,
      permiteSalidaTecnica: false,
    });
    this.productForm.controls.uotContextoId.disable({ emitEvent: false });
    this.loadReferences();
    return this.show();
  }

  openPrice(item: ProductTarget, uotId: number): Promise<AdminModalResult> {
    this.resetState('price', item);
    this.priceForm.reset({
      uotContextoId: uotId,
      precioVenta: Number(item.precioVigente ?? 0),
      moneda: item.moneda ?? 'PEN',
    });
    this.priceForm.controls.uotContextoId.disable({ emitEvent: false });
    this.loadReferences();
    return this.show();
  }

  openState(item: ProductTarget, uotId?: number): Promise<AdminModalResult> {
    this.resetState('state', item);
    this.stateForm.reset({
      uotContextoId: Number(uotId ?? item.uotId ?? 0),
      estado: item.estado === false,
      motivo: '',
    });
    this.stateForm.controls.uotContextoId.disable({ emitEvent: false });
    return this.show();
  }

  onCreateUotChange(): void {
    this.onSupplyChange(0);
    this.loadSupplies();
  }

  private loadSupplies(): void {
    this.suppliesRequest?.unsubscribe();
    this.supplies.set([]);
    const uotId = Number(this.productForm.getRawValue().uotContextoId);
    if (!this.canLinkSupply() || uotId <= 0) return;
    this.suppliesLoading.set(true);
    this.suppliesRequest = this.suppliesApi.listAllForIdentity(uotId)
      .pipe(finalize(() => this.suppliesLoading.set(false))).subscribe({
        next: items => this.supplies.set(items.filter(item => item.uotId === uotId && !item.productoId && item.estado !== false)),
        error: () => this.errorMessage.set('No se pudieron consultar los suministros disponibles.'),
      });
  }

  onSupplyChange(id: number): void {
    const item = this.supplies().find(supply => supply.suministroId === id);
    this.supplyId.set(item ? id : 0);
    this.productForm.controls.permiteSalidaTecnica.setValue(!!item);
    const controls = this.productForm.controls;
    controls.nombre.setValue(item?.nombre ?? '');
    controls.unidadMedida.setValue(item?.unidadMedida ?? this.units()[0]?.code ?? 'UND');
    controls.nombre[item ? 'disable' : 'enable']({ emitEvent: false });
    controls.unidadMedida[item ? 'disable' : 'enable']({ emitEvent: false });
  }

  availableUnits() { return this.uot.memberships(); }
  close(): void { if (!this.saving()) this.finish({ saved: false, value: null }); }

  title(): string {
    if (this.mode() === 'edit') return 'Editar producto';
    if (this.mode() === 'price') return 'Versionar precio';
    if (this.mode() === 'state') return this.current()?.estado === false ? 'Reactivar producto' : 'Desactivar producto';
    return 'Registrar producto';
  }

  icon() {
    if (this.mode() === 'edit') return this.editIcon;
    if (this.mode() === 'price') return this.priceIcon;
    if (this.mode() === 'state') return this.stateIcon;
    return this.addIcon;
  }

  setProductOption(option: 'requiereLote' | 'controlaVencimiento' | 'permiteVenta', checked: boolean): void {
    if (this.saving()) return;
    const control = this.productForm.controls[option];
    control.setValue(checked);
    control.markAsDirty();
    control.markAsTouched();
  }

  save(): void {
    if (this.mode() === 'price') { this.savePrice(); return; }
    if (this.mode() === 'state') { this.saveState(); return; }
    this.saveProduct();
  }

  private saveProduct(): void {
    const current = this.current();
    this.productForm.markAllAsTouched();
    if (this.productForm.invalid || this.saving() || this.referencesLoading() || this.suppliesLoading()) return;
    const raw = this.productForm.getRawValue();
    const uotId = Number(raw.uotContextoId);
    if (uotId <= 0) { this.errorMessage.set('Seleccione una UOT antes de guardar.'); return; }

    this.saving.set(true); this.errorMessage.set(null);
    const common = {
      uotContextoId: uotId,
      nombre: normalizeText(raw.nombre),
      descripcion: normalizeOptionalText(raw.descripcion),
      unidadMedida: raw.unidadMedida.trim().toUpperCase(),
      categoria: raw.categoria.trim().toUpperCase() || undefined,
    };

    const operation: Observable<unknown> =
      this.mode() === 'edit' && current?.productoId
        ? this.api.updateProduct(current.productoId, {
            ...common,
            requiereLote: raw.requiereLote,
            controlaVencimiento: raw.controlaVencimiento,
            permiteVenta: raw.permiteVenta,
          })
        : this.api.createProduct({
            ...common,
            suministroId: this.supplyId() || undefined,
            permiteSalidaTecnica: raw.permiteSalidaTecnica,
            requiereLote: raw.requiereLote,
            controlaVencimiento: raw.controlaVencimiento,
            permiteVenta: raw.permiteVenta,
          });

    const images = this.imageFiles();
    operation.pipe(
      switchMap((created) => {
        const productId = this.mode() === 'edit'
          ? Number(current?.productoId ?? 0)
          : Number((created as ResourceProductCreatedResponse | null)?.productoId ?? 0);
        return this.imageUploader.attach(uotId, 'PRODUCTO', productId, 'PRODUCTO_IMAGEN', images);
      }),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: (result) => {
        this.toast.success(this.mode() === 'edit' ? 'Producto actualizado' : 'Producto registrado');
        if (result.failed) this.toast.warning('Algunas imágenes no se guardaron. Puede agregarlas desde el detalle.');
        this.finish({ saved: true, value: null });
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  private savePrice(): void {
    const product = this.current();
    this.priceForm.markAllAsTouched();
    if (!product?.productoId || this.priceForm.invalid || this.saving() || this.referencesLoading()) return;
    const raw = this.priceForm.getRawValue();
    const uotId = Number(raw.uotContextoId);
    if (uotId <= 0) { this.errorMessage.set('Seleccione una UOT antes de guardar.'); return; }
    this.saving.set(true); this.errorMessage.set(null);
    this.api.versionProductPrice(product.productoId, {
      uotContextoId: uotId,
      uotPrecioId: uotId,
      precioVenta: Number(raw.precioVenta),
      moneda: raw.moneda.trim().toUpperCase(),
    }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.toast.success('Nueva versión de precio registrada'); this.finish({ saved: true, value: null }); },
      error: (error: unknown) => this.fail(error),
    });
  }

  private saveState(): void {
    const product = this.current();
    this.stateForm.markAllAsTouched();
    if (!product?.productoId || this.stateForm.invalid || this.saving()) return;
    const raw = this.stateForm.getRawValue();
    this.saving.set(true); this.errorMessage.set(null);
    this.api.changeProductState(product.productoId, {
      uotContextoId: Number(raw.uotContextoId),
      estado: raw.estado,
      motivo: normalizeText(raw.motivo),
    }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.toast.success(raw.estado ? 'Producto reactivado' : 'Producto desactivado'); this.finish({ saved: true, value: null }); },
      error: (error: unknown) => this.fail(error),
    });
  }

  private loadReferences(): void {
    if (this.referencesLoading()) return;
    this.referencesLoading.set(true);
    forkJoin({
      units: this.refs.catalog('UNIDAD_MEDIDA'),
      categories: this.refs.catalog('CATEGORIA_PRODUCTO'),
      currencies: this.refs.catalog('MONEDA'),
    }).pipe(finalize(() => this.referencesLoading.set(false))).subscribe({
      next: ({ units, categories, currencies }) => {
        this.units.set(units.map((item) => ({ code: item.code, label: item.label })));
        this.categories.set(categories.map((item) => ({ code: item.code, label: item.label })));
        this.currencies.set(currencies.map((item) => ({ code: item.code, label: item.label })));
        if (!this.productForm.controls.unidadMedida.value) this.productForm.controls.unidadMedida.setValue(this.units()[0]?.code ?? 'UND');
        const defaultCurrency = this.currencies()[0]?.code ?? 'PEN';
        if (!this.currencies().some((item) => item.code === this.priceForm.controls.moneda.value)) this.priceForm.controls.moneda.setValue(defaultCurrency);
      },
      error: (error) => this.errorMessage.set(mapOpenApiError(error).message),
    });
  }

  private resolveCreateUotId(preferredUotId?: number): number {
    if (this.uot.isSpecific()) return this.uot.selectedId() ?? 0;
    return preferredUotId && preferredUotId > 0 ? preferredUotId : 0;
  }

  private resetState(mode: ProductFormMode, item: ProductTarget | null): void {
    this.suppliesRequest?.unsubscribe();
    this.supplyId.set(0); this.supplies.set([]);
    this.productForm.controls.nombre.enable({ emitEvent: false });
    this.productForm.controls.unidadMedida.enable({ emitEvent: false });
    this.mode.set(mode); this.current.set(item); this.errorMessage.set(null); this.imageFiles.set([]);
  }

  private fail(error: unknown): void {
    const message = mapOpenApiError(error).message;
    this.errorMessage.set(message);
    this.toast.error('No se pudo completar la operación', message);
  }

  private show(): Promise<AdminModalResult> {
    this.dialogRef.open();
    return new Promise((resolve) => { this.resolver = resolve; });
  }

  private finish(result: AdminModalResult): void {
    this.suppliesRequest?.unsubscribe();
    this.dialogRef.closeImmediately();
    this.resolver?.(result); this.resolver = null; this.current.set(null);
  }
}
