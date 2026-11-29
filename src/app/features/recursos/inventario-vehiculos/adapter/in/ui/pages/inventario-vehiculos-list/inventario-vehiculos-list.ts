import { DecimalPipe } from '@angular/common';
import {
  afterNextRender, ChangeDetectionStrategy,
  Component,
  OnInit,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
  faArrowRightArrowLeft,
  faBoxOpen,
  faClockRotateLeft,
  faEye,
  faCheck,
  faFilter,
  faMagnifyingGlass,
  faPen,
  faPlus,
  faRotate,
  faTriangleExclamation,
  faWarehouse,
} from '@fortawesome/free-solid-svg-icons';
import { Observable, Subscription, finalize, of, switchMap } from 'rxjs';

import { PermissionDirective } from '../../../../../../../../core/access/permission.directive';
import { ReferenceDataService } from '../../../../../../../../core/reference-data/reference-data.service';
import { ResourceAssetListItemResponse } from '../../../../../../../../infrastructure/openapi/generated/model/resourceAssetListItemResponse';
import { SupplySummaryResponse } from '../../../../../../../../infrastructure/openapi/generated/model/supplySummaryResponse';
import { mapOpenApiError } from '../../../../../../../../infrastructure/openapi/openapi-http-error.mapper';
import { EmptyStateComponent } from '../../../../../../../../shared/data-display/empty-state/empty-state';
import { ErrorStateComponent } from '../../../../../../../../shared/data-display/error-state/error-state';
import { LoadingStateComponent } from '../../../../../../../../shared/data-display/loading-state/loading-state';
import { PaginatorComponent } from '../../../../../../../../shared/data-display/paginator/paginator';
import { ListViewSwitchComponent, ListViewMode } from '../../../../../../../../shared/data-display/list-view-switch/list-view-switch';
import { TabsComponent, DescoTab } from '../../../../../../../../shared/navigation/tabs/tabs';
import { RecordCardComponent } from '../../../../../../../../shared/data-display/record-card/record-card';
import { PageHeaderComponent } from '../../../../../../../../shared/layout/page-header/page-header';
import { PageResult, emptyPageResult } from '../../../../../../../../shared/models/page-result.model';
import { UotContextStore } from '../../../../../../../uot/state/uot-context.store';
import { ResourceApiService } from '../../../../../../shared/resource-api.service';
import { ResourceImageComponent } from '../../../../../../shared/resource-image/resource-image';
import { SupplyApiService } from '../../../../../../shared/supply-api.service';
import { RecursoFormComponent } from '../recurso-form/recurso-form';
import { SuministroFormComponent } from '../suministro-form/suministro-form';

type InventoryTab = 'assets' | 'supplies';
type InventoryViewMode = ListViewMode;

const INVENTORY_PAGE_SIZES = [4, 8, 12, 20, 50, 100] as const;
const INVENTORY_DEFAULT_PAGE_SIZE = 8;

@Component({
  selector: 'app-inventario-vehiculos-list-page',
  standalone: true,
  imports: [DecimalPipe, RouterLink, FaIconComponent, PermissionDirective, EmptyStateComponent, ErrorStateComponent, LoadingStateComponent, PaginatorComponent, RecordCardComponent, TabsComponent, PageHeaderComponent, ListViewSwitchComponent, ResourceImageComponent, RecursoFormComponent, SuministroFormComponent],
  templateUrl: './inventario-vehiculos-list.html',
  styleUrl: './inventario-vehiculos-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventarioVehiculosListPage implements OnInit, OnDestroy {
  @ViewChild(RecursoFormComponent) private assetForm!: RecursoFormComponent;
  @ViewChild(SuministroFormComponent) private supplyForm!: SuministroFormComponent;

  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ResourceApiService);
  private readonly suppliesApi = inject(SupplyApiService);
  private readonly refs = inject(ReferenceDataService);
  readonly uot = inject(UotContextStore);

  readonly activeTab = signal<InventoryTab>('assets');
  readonly viewMode = signal<InventoryViewMode>('cards');
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly pageSizes = INVENTORY_PAGE_SIZES;
  readonly assets = signal<PageResult<ResourceAssetListItemResponse>>(emptyPageResult(INVENTORY_DEFAULT_PAGE_SIZE));
  readonly supplies = signal<PageResult<SupplySummaryResponse>>(emptyPageResult(INVENTORY_DEFAULT_PAGE_SIZE));
  readonly currentPage = computed(() => this.activeTab() === 'assets' ? this.assets() : this.supplies());
  readonly search = signal('');
  readonly stateFilter = signal('');
  readonly typeFilter = signal<number | null>(null);
  readonly assetTypes = signal<readonly { id: number; label: string }[]>([]);
  readonly unitFilter = signal<number | null>(null);

  readonly pageIcon = faWarehouse;
  readonly addIcon = faPlus;
  readonly refreshIcon = faRotate;
  readonly viewIcon = faEye;
  readonly editIcon = faPen;
  readonly enableIcon = faCheck;
  readonly filterIcon = faFilter;
  readonly incidentIcon = faTriangleExclamation;
  readonly supplyIcon = faBoxOpen;
  readonly movementIcon = faArrowRightArrowLeft;
  readonly historyIcon = faClockRotateLeft;
  readonly searchIcon = faMagnifyingGlass;

  readonly inventoryTabs: readonly DescoTab[] = [
    { id: 'assets', label: 'Bienes', icon: this.pageIcon },
    { id: 'supplies', label: 'Suministros', icon: this.supplyIcon },
  ];

  readonly isGeneral = computed(() => this.uot.modo() === 'GENERAL');
  readonly availableUnits = computed(() => this.uot.memberships());
  private appliedSearch = '';
  private readonly requestedPages: Record<InventoryTab, { page: number; size: number }> = {
    assets: { page: 1, size: INVENTORY_DEFAULT_PAGE_SIZE },
    supplies: { page: 1, size: INVENTORY_DEFAULT_PAGE_SIZE },
  };
  private request?: Subscription;
  private destroyed = false;

  constructor() {
    afterNextRender(() => {
      if (window.matchMedia('(max-width: 640px)').matches) this.viewMode.set('cards');
    });
  }

  ngOnInit(): void {
    this.activeTab.set(this.route.snapshot.queryParamMap.get('tab') === 'supplies' ? 'supplies' : 'assets');
    this.unitFilter.set(this.isGeneral() ? null : this.uot.selectedId());
    this.refs.catalog('TIPO_BIEN').subscribe({
      next: (items) => this.assetTypes.set(items.map((item) => ({ id: Number(item.id), label: item.label })).filter((item) => item.id > 0)),
    });
    this.load(1);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.request?.unsubscribe();
  }

  setTab(tab: string): void {
    if ((tab !== 'assets' && tab !== 'supplies') || tab === this.activeTab()) return;
    this.activeTab.set(tab);
    this.search.set('');
    this.applyFilters();
  }

  setView(mode: InventoryViewMode): void {
    this.viewMode.set(mode);
  }

  applyFilters(): void {
    this.appliedSearch = this.search().trim();
    this.load(1);
  }

  load(page?: number, size?: number): void {
    if (this.destroyed) return;
    const tab = this.activeTab();
    const requested = this.requestedPages[tab];
    const targetPage = page ?? requested.page;
    const targetSize = size ?? requested.size;
    const uotId = this.effectiveUotId();
    const search = this.appliedSearch;

    if (tab === 'assets') {
      const typeId = this.typeFilter() ?? undefined;
      const state = this.stateFilter() || undefined;
      this.loadPage(tab, targetPage, targetSize,
        (nextPage) => this.api.listAssets({ uotId, search, typeId, state, page: nextPage, size: targetSize }),
        (result) => this.assets.set(result));
    } else {
      this.loadPage(tab, targetPage, targetSize,
        (nextPage) => this.suppliesApi.list(uotId, nextPage, targetSize, search),
        (result) => this.supplies.set(result));
    }
  }

  private loadPage<T>(
    tab: InventoryTab,
    page: number,
    size: number,
    fetchPage: (page: number) => Observable<PageResult<T>>,
    setResult: (result: PageResult<T>) => void,
  ): void {
    this.request?.unsubscribe();
    this.requestedPages[tab] = { page, size };
    this.loading.set(true);
    this.errorMessage.set(null);

    this.request = fetchPage(page).pipe(
      switchMap((result) => {
        const lastPage = Math.max(1, result.totalPages);
        if (result.page <= lastPage) return of(result);

        // Una modificación puede dejar la página solicitada fuera del rango.
        this.requestedPages[tab] = { page: lastPage, size };
        return fetchPage(lastPage);
      }),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: (result) => {
        this.requestedPages[tab] = { page: result.page, size: result.size };
        setResult(result);
      },
      error: (error) => this.errorMessage.set(mapOpenApiError(error).message),
    });
  }

  onUnitChange(value: string): void {
    const parsed = Number(value);
    this.unitFilter.set(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
    this.applyFilters();
  }

  async create(): Promise<void> {
    const tab = this.activeTab();
    const result = tab === 'supplies'
      ? await this.supplyForm.openCreate(this.effectiveUotId())
      : await this.assetForm.openCreate(this.effectiveUotId());
    if (result.saved && this.activeTab() === tab) this.load(1);
  }

  async editAsset(item: ResourceAssetListItemResponse): Promise<void> {
    const result = await this.assetForm.openEdit(item);
    if (result.saved && this.activeTab() === 'assets') this.load();
  }

  async editSupply(item: SupplySummaryResponse): Promise<void> {
    const result = await this.supplyForm.openEdit(item, item.permiteSalidaTecnica === false);
    if (result.saved && this.activeTab() === 'supplies') this.load();
  }

  async movement(item: SupplySummaryResponse): Promise<void> {
    const result = await this.supplyForm.openMovement(item);
    if (result.saved && this.activeTab() === 'supplies') this.load();
  }

  stateLabel(value?: string): string {
    const labels: Record<string, string> = {
      DISPONIBLE: 'Disponible',
      PENDIENTE_PLACA: 'Pendiente de placa',
      ASIGNADO: 'Asignado',
      MANTENIMIENTO: 'Mantenimiento',
      AVERIADO: 'Averiado',
      NO_DISPONIBLE: 'No disponible',
      INACTIVO: 'Inactivo',
      BAJA: 'Baja',
    };

    const normalized = (value ?? '').trim().toUpperCase();
    return labels[normalized] ?? 'Sin estado';
  }

  isVehicle(item: ResourceAssetListItemResponse): boolean {
    return this.normalizeText(item.tipoBien) === 'VEHICULO';
  }

  vehicleSummary(item: ResourceAssetListItemResponse): string | null {
    if (!this.isVehicle(item)) return null;
    if (!item.placa) return 'Placa pendiente de registro';

    const type = item.tipoVehiculo?.trim() || 'Vehículo';
    const km = item.kilometrajeKm == null ? 'Kilometraje sin registrar' : `${item.kilometrajeKm} km`;
    return `${item.placa} · ${type} · ${km}`;
  }

  private normalizeText(value?: string | null): string {
    return (value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
  }
  stateClass(value?: string): string { const normalized=(value??'').toUpperCase(); if(normalized==='DISPONIBLE')return'resource-status resource-status--ok'; if(normalized==='BAJA'||normalized==='INACTIVO')return'resource-status resource-status--muted'; if(['AVERIADO','MANTENIMIENTO','NO_DISPONIBLE'].includes(normalized))return'resource-status resource-status--warning'; return'resource-status resource-status--info'; }
  supplyKey(item: SupplySummaryResponse): string { return `${item.suministroId ?? 0}-${item.uotId ?? 0}`; }
  assetKey(item: ResourceAssetListItemResponse): string { return `${item.bienInventarioId ?? 0}-${item.uotId ?? 0}`; }
  private effectiveUotId(): number | undefined { return this.isGeneral() ? this.unitFilter() ?? undefined : this.uot.selectedId() ?? undefined; }
}
