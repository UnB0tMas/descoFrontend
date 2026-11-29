import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { StatusBadgeComponent } from '../../../../../../../../shared/data-display/status-badge/status-badge';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { faRoute, faRotate } from '@fortawesome/free-solid-svg-icons';
import { PageHeaderComponent } from '../../../../../../../../shared/layout/page-header/page-header';
import { RecordCardComponent } from '../../../../../../../../shared/data-display/record-card/record-card';
import { PaginatorComponent } from '../../../../../../../../shared/data-display/paginator/paginator';
import { LoadingStateComponent } from '../../../../../../../../shared/data-display/loading-state/loading-state';
import { ErrorStateComponent } from '../../../../../../../../shared/data-display/error-state/error-state';
import { EmptyStateComponent } from '../../../../../../../../shared/data-display/empty-state/empty-state';
import { VisitasTabsComponent } from '../../components/visitas-tabs';
import { UotContextStore } from '../../../../../../../uot/state/uot-context.store';
import { SalidasTecnicasApi } from '../../../../../../salidas/e2/adapter/out/http/salidas-tecnicas.api';
import { MiSalidaResumen } from '../../../../../../salidas/e2/domain/salida-personal.model';
import { DetalleE2 } from '../../../../../../salidas/e2/domain/salida-operativa.model';
import { SalidasE2UseCase } from '../../../../../../salidas/e2/application/use-case/salidas-e2.use-case';
import { provideSalidasE2 } from '../../../../../../salidas/e2/salidas-e2.providers';
import { mapOpenApiError } from '../../../../../../../../infrastructure/openapi/openapi-http-error.mapper';
import { PrediosSalidaApi } from '../../../../../../salidas/e2/adapter/out/http/predios-salida.api';

@Component({
  selector: 'app-visitas-pendientes', standalone: true,
  imports: [DatePipe, FormsModule, RouterLink, FaIconComponent, StatusBadgeComponent, PageHeaderComponent, RecordCardComponent,
    PaginatorComponent, LoadingStateComponent, ErrorStateComponent, EmptyStateComponent, VisitasTabsComponent],
  providers: [...provideSalidasE2()],
  templateUrl: './visitas-pendientes.html', styleUrl: './visitas-pendientes.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VisitasPendientesPage {
  private readonly uot = inject(UotContextStore);
  private readonly api = inject(SalidasTecnicasApi);
  private readonly e2 = inject(SalidasE2UseCase);
  private readonly prediosApi = inject(PrediosSalidaApi);
  private readonly destroy = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  readonly icon = faRoute;
  readonly refreshIcon=faRotate;
  readonly items = signal<MiSalidaResumen[]>([]);
  readonly total = signal(0);
  readonly page = signal(Math.max(1,Number(this.route.snapshot.queryParamMap.get('pagina'))||1));
  readonly size = signal([10,20,50,100].includes(Number(this.route.snapshot.queryParamMap.get('tamano')))?Number(this.route.snapshot.queryParamMap.get('tamano')):10);
  readonly loading = signal(false);
  readonly error = signal<string|null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string|null>(null);
  readonly selected = signal(0);
  readonly detail = signal<DetalleE2|null>(null);
  readonly names = signal<Record<number,string>>({});
  readonly totalPages = computed(() => Math.ceil(this.total()/this.size()));
  buscar = this.route.snapshot.queryParamMap.get('buscar')??'';
  private request = 0;
  private scope: number|null = null;
  private detailRequest = 0;
  private requestedId = Number(this.route.snapshot.queryParamMap.get('salidaId'))||0;

  private readonly watch = effect(() => {
    const uot = this.uot.selectedId();
    untracked(() => {
      this.request++; this.detailRequest++;
      this.items.set([]); this.total.set(0); this.detail.set(null); this.selected.set(0);
      this.names.set({}); this.detailError.set(null); this.detailLoading.set(false);
      if (!uot) { this.loading.set(false); this.error.set('Seleccione una unidad territorial.'); return; }
      const initial=this.scope===null; this.scope=uot;
      if(!initial)this.requestedId=0;
      this.load(initial?this.page():1);
      this.prediosApi.listar(uot,'').pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: rows => { if(this.uot.selectedId()===uot) this.names.set(Object.fromEntries(rows.map(p=>[p.predioId,p.nombre]))); },
        error: () => {},
      });
    });
  });

  load(page = this.page(), size = this.size()): void {
    const uot = this.uot.selectedId(); if (!uot) return;
    const seq = ++this.request;
    if(this.selected()) this.requestedId=this.selected();
    this.detailRequest++; this.detail.set(null); this.selected.set(0); this.detailLoading.set(false); this.detailError.set(null);
    this.page.set(page); this.size.set(size); this.loading.set(true); this.error.set(null);
    this.api.asignadas(uot,{buscar:this.buscar.trim()||undefined,pagina:page,tamano:size})
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: result => {
          if (seq !== this.request) return;
          this.items.set(result.items??[]); this.total.set(result.total??0); this.loading.set(false);
          const last=Math.max(1,Math.ceil(this.total()/size));
          if(page>last){this.load(last,size);return;}
          const match=this.items().find(s=>s.salidaId===this.requestedId);
          this.requestedId=0;
          if(match) this.select(match.salidaId);
          else if(this.items().length) this.select(this.items()[0].salidaId);
        },
        error: e => { if(seq===this.request){this.loading.set(false);this.error.set(mapOpenApiError(e).message);} },
      });
  }

  select(id: number): void {
    const uot = this.uot.selectedId(); const seq=++this.detailRequest;
    this.selected.set(id); this.detail.set(null); this.detailError.set(null); this.detailLoading.set(false);
    if(!uot||!this.items().some(s=>s.salidaId===id))return;
    this.detailLoading.set(true);
    this.e2.ver(uot,id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: d=>{if(seq===this.detailRequest){this.detail.set(d);this.detailLoading.set(false);}},
      error: e=>{if(seq===this.detailRequest){this.detailError.set(mapOpenApiError(e).message);this.detailLoading.set(false);}},
    });
  }

  executionParams(destinoId?:number): Record<string,string|number|null> {
    return {pagina:this.page(),tamano:this.size(),buscar:this.buscar.trim()||null,destinoId:destinoId??null};
  }

  nombrePredio(id?:number, referencia?:string): string {
    return (id?this.names()[id]||`Predio #${id}`:referencia)||'Destino sin vincular';
  }
  visitaActiva(id:number) {return this.detail()?.visitas.find(v=>v.destinoId===id&&['INICIADA','EN_CURSO'].includes(v.estado));}
  visitaParams(){return {...this.executionParams(),origen:'campo',salidaId:this.selected()};}
  readonly atendidos=computed(()=> (this.detail()?.destinos||[]).filter(d=>this.destinoEstado(d.destinoId)==='Atendido').length);
  readonly abiertas=computed(()=>this.detail()?.visitas.filter(v=>['INICIADA','EN_CURSO'].includes(v.estado)).length??0);
  destinoEstado(id:number): string {
    const visitas=this.detail()?.visitas.filter(v=>v.destinoId===id)||[];
    if(visitas.some(v=>['INICIADA','EN_CURSO'].includes(v.estado))) return 'En atención';
    if(visitas.some(v=>v.estado==='FINALIZADA')) return 'Atendido';
    return 'Pendiente';
  }
  readonly pendientes = computed(()=> (this.detail()?.destinos||[]).filter(d=>this.destinoEstado(d.destinoId)!=='Atendido'));
}
