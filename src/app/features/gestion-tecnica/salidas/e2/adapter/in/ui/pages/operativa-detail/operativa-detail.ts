import { StatusBadgeComponent } from '../../../../../../../../../shared/data-display/status-badge/status-badge';
import { ListViewSwitchComponent } from '../../../../../../../../../shared/data-display/list-view-switch/list-view-switch';
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, ElementRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { Observable, finalize } from 'rxjs';
import { faRoute, faArrowLeft, faPlus, faTrash, faMagnifyingGlass, faXmark, faRotate, faClipboardList, faMapLocationDot, faScrewdriverWrench, faUserGroup, faFileLines, faCamera, faClockRotateLeft, faCheck, faPen } from '@fortawesome/free-solid-svg-icons';
import { UotContextStore } from '../../../../../../../../uot/state/uot-context.store';
import { mapOpenApiError } from '../../../../../../../../../infrastructure/openapi/openapi-http-error.mapper';
import { PageHeaderComponent } from '../../../../../../../../../shared/layout/page-header/page-header';
import { EmptyStateComponent } from '../../../../../../../../../shared/data-display/empty-state/empty-state';
import { LoadingStateComponent } from '../../../../../../../../../shared/data-display/loading-state/loading-state';
import { ErrorStateComponent } from '../../../../../../../../../shared/data-display/error-state/error-state';
import { ActionConfirmDialogComponent } from '../../../../../../../../../shared/feedback/action-confirm-dialog/action-confirm-dialog';
import { ToastService } from '../../../../../../../../../shared/feedback/toast-center/toast.service';
import { PermissionDirective } from '../../../../../../../../../core/access/permission.directive';
import { ModalShellComponent } from '../../../../../../../../../shared/feedback/modal-shell/modal-shell';
import { cantidadEnRango, cantidadParcialPosible, cantidadRetornada, pasoCantidad, rendicion, rendicionVacia, resolverRendicionGuiada, restarCantidad, unidadDiscreta, type RendicionGuiada, type UsoRecurso, type ModoDevolucion, type CondicionDevolucion, type DestinoNoDevuelto } from '../../../../../domain/salida-rendicion';
import { verificarDisponibilidadE2 } from '../../../../../domain/salida-operativa-stock';
import { DecisionModalComponent, DecisionSubmission } from '../../../../../../../../../shared/feedback/decision-modal/decision-modal';
import { opcionesSalida, esDecisionSalida, estadoSalidaTexto, estadoSalidaTono } from '../../components/salida-decision.config';
import { PermissionService } from '../../../../../../../../../core/access/permission.service';
import { ModuleAccessService } from '../../../../../../../../../core/access/module-access.service';
import { AccessStore } from '../../../../../../../../../core/access/access.store';
import { RecordCardComponent } from '../../../../../../../../../shared/data-display/record-card/record-card';
import { PaginatorComponent } from '../../../../../../../../../shared/data-display/paginator/paginator';
import { EvidencePanelComponent } from '../../../../../../../../documentos-evidencias/adapter/in/ui/components/evidence-panel/evidence-panel';
import { BienE2, CatalogosE2, CorreccionE2, DetalleE2, DestinoEntradaE2, RecursoEntradaE2, EstadoBienE2, ResultadoE2, RecursoOpcionE2 } from '../../../../../domain/salida-operativa.model';
import { SalidasE2UseCase } from '../../../../../application/use-case/salidas-e2.use-case';
import { provideSalidasE2 } from '../../../../../salidas-e2.providers';
import { SalidaDocumentoApiService, DocumentoSalida } from '../../../../../../../../../shared/files/salida-documento-api.service';
import { E3FileDropzoneComponent } from '../../../../../../../../../shared/files/file-dropzone/file-dropzone';
import { switchMap } from 'rxjs';
import { PredioDirectionsService } from '../../../../../../../../../shared/maps/predio-directions.service';
import { PrediosSalidaApi, PredioSalida } from '../../../../out/http/predios-salida.api';
import { SalidasTecnicasApi, VinculoSalidaTecnica } from '../../../../out/http/salidas-tecnicas.api';

function localDateInput(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Date(date.getTime()-date.getTimezoneOffset()*60000)
    .toISOString().slice(0,16);
}

@Component({selector:'app-operativa-detail',standalone:true,
  imports:[EmptyStateComponent,StatusBadgeComponent,ListViewSwitchComponent, DatePipe,FormsModule,RouterLink,FaIconComponent,PageHeaderComponent,LoadingStateComponent,ErrorStateComponent,
    ActionConfirmDialogComponent,ModalShellComponent,DecisionModalComponent,PermissionDirective,EvidencePanelComponent,RecordCardComponent,PaginatorComponent,E3FileDropzoneComponent],
  providers:[...provideSalidasE2()],
  templateUrl:'./operativa-detail.html',styleUrl:'./operativa-detail.css',changeDetection:ChangeDetectionStrategy.OnPush})
export class OperativaDetailPage implements OnInit {
  private readonly api=inject(SalidasE2UseCase);
  private readonly documental=inject(SalidasTecnicasApi);
  private readonly access=inject(AccessStore);
  private readonly permissions=inject(PermissionService);
  private readonly modules=inject(ModuleAccessService);
  readonly archivos=inject(SalidaDocumentoApiService);
  private readonly prediosApi=inject(PrediosSalidaApi);
  private readonly directions=inject(PredioDirectionsService);
  private readonly uot=inject(UotContextStore);
  private readonly route=inject(ActivatedRoute);
  private readonly router=inject(Router);
  private readonly toast=inject(ToastService);
  @ViewChild(ActionConfirmDialogComponent) private confirm!: ActionConfirmDialogComponent;
  @ViewChild('decisionModal',{static:true}) private decisionModal!:DecisionModalComponent;
  @ViewChild('documentoModal',{static:true}) private documentoModal!:ModalShellComponent;
  @ViewChild('generalModal',{static:true}) private generalModal!:ModalShellComponent;
  @ViewChild('operationDialog') private operationDialog!:ElementRef<HTMLDialogElement>;
  @ViewChild('recursosModal',{static:true}) private recursosModal!:ModalShellComponent;
  readonly documentoIcon=faFileLines;
  readonly icon=faRoute;readonly backIcon=faArrowLeft;readonly addIcon=faPlus;readonly removeIcon=faTrash;readonly searchIcon=faMagnifyingGlass;readonly refreshIcon=faRotate;readonly closeIcon=faXmark;readonly checkIcon=faCheck;readonly editIcon=faPen;
  readonly id=Number(this.route.snapshot.paramMap.get('id'));
  readonly modoCampo=this.route.snapshot.data['modoCampo']===true;
  get accesoCampo(): boolean {
    return !this.convenioId && this.modules.has('VISITAS') && this.permissions.hasAll(['VISITAS_LISTAR','VISITAS_VER','SALIDAS_LISTAR','SALIDAS_VER']);
  }
  get soloConsulta(): boolean {return this.origen==='documento';}
  get accionesCampo(): boolean {return !this.soloConsulta && (this.modoCampo || !this.accesoCampo);}
  get puedeModificarDocumentos(): boolean {
    return !this.soloConsulta && !this.modoCampo && this.esResponsable && this.permissions.has('SALIDAS_EDITAR');
  }
  get puedeEntregar(): boolean {
    return !this.soloConsulta && !this.modoCampo && this.permissions.has('RECURSOS_CREAR')
      && (!!this.convenioId || this.detail()?.custodiaEntregaPermitida === true);
  }
  get puedeRetornar(): boolean {
    return !this.soloConsulta && this.esResponsable && this.permissions.has('SALIDAS_EDITAR');
  }
  get puedeInspeccionar(): boolean {
    return !this.soloConsulta && !this.modoCampo && this.permissions.has('SALIDAS_CONFIRMAR')
      && (this.convenioId ? !this.esResponsable : this.detail()?.custodiaInspeccionPermitida === true);
  }
  get puedeCerrar(): boolean {
    return !this.soloConsulta && !this.modoCampo && this.permissions.has('SALIDAS_CONFIRMAR');
  }
  get evidenciasSoloLectura(): boolean {
    return this.soloConsulta || !this.esResponsable || this.detail()?.estado==='CERRADA';
  }
  get esResponsable(): boolean {return this.detail()?.solicitanteEmpleadoId === this.access.user()?.personaId;}
  get esParticipante(): boolean {return this.detail()?.participantes.some(p=>p.empleadoId===this.access.user()?.personaId) === true;}

  readonly convenioId=Number(this.route.snapshot.queryParamMap.get('convenioId'))||undefined;
  readonly uotId=this.uot.selectedId;
  readonly loading=signal(true);
  readonly saving=signal(false);
  readonly error=signal<string|null>(null);
  readonly activeTab=signal<'resumen'|'destinos'|'recursos'|'participantes'|'seguimiento'|'historial'|'evidencias'|'documentos'>(this.modoCampo||this.route.snapshot.queryParamMap.get('seccion')==='seguimiento'?'seguimiento':'resumen');
  readonly tabs=[{id:'resumen',name:'Resumen',icon:faClipboardList},{id:'destinos',name:'Destinos y actividades',icon:faMapLocationDot},
    {id:'recursos',name:'Recursos',icon:faScrewdriverWrench},{id:'participantes',name:'Participantes',icon:faUserGroup},
    {id:'seguimiento',name:'Seguimiento',icon:faRoute},{id:'documentos',name:'Documentos',icon:faFileLines},
    {id:'evidencias',name:'Evidencias',icon:faCamera},{id:'historial',name:'Historial',icon:faClockRotateLeft}] as const;
  readonly operation=signal<'cancelar'|'destino'|'vincular'|'adicional'|'visita'|'finalizar'|'entrega'|'recepcion'|'retorno'|'inspeccion'|'fecha'|null>(null);
  buscarRecurso='';filtroRecurso='';buscarParticipante='';filtroParticipante='';
  buscarVisita='';
  readonly pendingSelection=signal(false);
  vistaRecursos:'tabla'|'tarjetas'='tabla';vistaParticipantes:'tabla'|'tarjetas'='tabla';vistaDocumentos:'tabla'|'tarjetas'='tabla';
  paginaRecursos=1;paginaParticipantes=1;readonly pageSize=10;soloSeleccionados=false;
  readonly docsSearch=signal('');

  readonly detail=signal<DetalleE2|null>(null);
  readonly vinculo=signal<VinculoSalidaTecnica|null>(null);
  readonly documentos=signal<DocumentoSalida[]>([]);
  readonly documentosBusy=signal(false);
  readonly documentoPorAdjuntar=signal<File[]>([]);
  readonly documentoError=signal<string|null>(null);
  readonly observacionEntrega=signal<Record<number,string>>({});
  readonly catalogos=signal<CatalogosE2>({motivos:[],tiposVisita:[],bienes:[],participantes:[]});
  readonly decisionError=signal<string|null>(null);
  readonly estadoSalidaTexto=estadoSalidaTexto;
  readonly estadoSalidaTono=estadoSalidaTono;
  readonly origen=this.route.snapshot.queryParamMap.get('origen');
  readonly documentoOrigenId=Number(this.route.snapshot.queryParamMap.get('documentoId'))||null;
  readonly filtrosVisitas={buscar:this.route.snapshot.queryParamMap.get('buscar'),estado:this.route.snapshot.queryParamMap.get('estado'),
    pagina:Number(this.route.snapshot.queryParamMap.get('pagina'))||1,tamano:Number(this.route.snapshot.queryParamMap.get('tamano'))||20};
  readonly rutaVolver=this.modoCampo?['/gestion-tecnica/visitas/pendientes']:
    this.origen==='mis-salidas'?['/gestion-tecnica/salidas/mis-solicitudes']:
    this.origen==='mi-actividad'?['/gestion-tecnica/salidas/mis-solicitudes',this.id,'actividad']:
    this.origen==='documento'&&this.documentoOrigenId?['/documentos',this.documentoOrigenId]:['/gestion-tecnica/salidas/operativas'];
  readonly parametrosVolver=this.modoCampo?{salidaId:this.id, pagina:this.route.snapshot.queryParamMap.get('pagina'),
    tamano:this.route.snapshot.queryParamMap.get('tamano'), buscar:this.route.snapshot.queryParamMap.get('buscar')}:this.origen==='mis-salidas'||this.origen==='mi-actividad'?this.filtrosVisitas:
    this.convenioId?{convenioId:this.convenioId}:undefined;
  nombreCorreccion='';descripcionCorreccion='';motivoCancelar='';
  private originalEdicion='';
  general={nombre:'',descripcion:'',motivo:0,inicio:'',fin:''};
  motivoCorreccion=0;inicioCorreccion='';finCorreccion='';
  destinoEditIndex:number|null=null;predioModal=0;actividadModal='';
  recursoClave='';cantidadNuevo=1;tipoRecurso='TODOS';participanteSeleccionado=0;funcionParticipante='';
  readonly destinosCorreccion=signal<DestinoEntradaE2[]>([]);
  readonly bienesCorreccion=signal<RecursoEntradaE2[]>([]);
  readonly participantesCorreccion=signal<{empleadoId:number;funcion?:string}[]>([]);
  readonly cantidadesDevueltas=signal<Record<number,number|null>>({});
  readonly rendicionesGuiadas=signal<Record<number,RendicionGuiada>>({});
  readonly cantidadesDanadas=signal<Record<number,number|null>>({});
  readonly consumosAdicionales=signal<Record<number,number|null>>({});
  readonly observacionesInspeccion=signal<Record<number,string>>({});
  fechaFinRegularizada='';
  buscarPredio='';destinoVincular=0;predioVincular=0;
  readonly candidatos=signal<PredioSalida[]>([]);
  readonly prediosAdicionales=signal<PredioSalida[]>([]);
  readonly buscandoAdicional=signal(false);
  buscarAdicional='';predioAdicional=0;motivoAdicional='';
  private adicionalSeq=0;
  get puedeIncorporar():boolean {return this.modoCampo&&!this.soloConsulta&&!this.convenioId&&this.esResponsable&&this.permissions.has('SALIDAS_EDITAR')&&['APROBADA','EN_EJECUCION'].includes(this.detail()?.estado??'');}
  abrirAdicional():void {if(!this.puedeIncorporar)return;this.buscarAdicional='';this.predioAdicional=0;this.motivoAdicional='';this.prediosAdicionales.set([]);this.openOperation('adicional');this.buscarPrediosAdicionales();}
  buscarPrediosAdicionales():void {
    const u=this.uotId();if(!u||!this.puedeIncorporar)return;
    const seq=++this.adicionalSeq;this.buscandoAdicional.set(true);this.predioAdicional=0;this.errorOperacion.set(null);
    this.prediosApi.listar(u,this.buscarAdicional,this.id).subscribe({next:r=>{if(seq===this.adicionalSeq){this.prediosAdicionales.set(r);this.buscandoAdicional.set(false);}},error:e=>{if(seq===this.adicionalSeq){this.prediosAdicionales.set([]);this.buscandoAdicional.set(false);this.errorOperacion.set(mapOpenApiError(e).message);}}});
  }
  incorporarPredio():void {
    const u=this.uotId(),motivo=this.motivoAdicional.trim();
    if(!u||!this.puedeIncorporar||this.saving()||!motivo||!this.prediosAdicionales().some(x=>x.predioId===this.predioAdicional))return;
    this.run(this.api.vincularDestino(u,this.id,undefined,this.predioAdicional,undefined,motivo),'Predio incorporado');
  }
  visitaActiva(destinoId:number){return this.detail()?.visitas.find(v=>v.destinoId===destinoId&&['INICIADA','EN_CURSO'].includes(v.estado));}
  visitaTerminada(destinoId:number){return this.detail()?.visitas.find(v=>v.destinoId===destinoId&&v.estado==='FINALIZADA');}
  puedeRuta(id?:number):boolean {const p=this.candidatos().find(x=>x.predioId===id);return !!p&&this.directions.valid(p.latitud,p.longitud);}
  comoLlegar(id?:number):void {const p=this.candidatos().find(x=>x.predioId===id);if(p&&this.directions.valid(p.latitud,p.longitud))void this.directions.open(p.latitud!,p.longitud!);}

  destinoId=Number(this.route.snapshot.queryParamMap.get('destinoId'))||0;tipoVisitaId=0;objetivo='';
  visitaFinalizar=0;resumen='';
  observacionGeneral='';observacionInspeccion='';justificacionSinVisita='';
  readonly recepcion=signal<Record<number,string>>({});
  readonly errorOperacion=signal<string|null>(null);
  readonly observacionesBien=signal<Record<number,string>>({});
  readonly resultadoDeclarado=signal<Record<number,EstadoBienE2['resultado']>>({});
  readonly resultadoInspeccion=signal<Record<number,EstadoBienE2['resultado']>>({});
  ngOnInit():void {this.load();this.loadCatalogs();this.buscarPredios();}
  load():void {
    const uot=this.uotId();if(!uot){this.error.set('Seleccione una UOT.');this.loading.set(false);return;}
    this.loading.set(true);this.error.set(null);
    this.api.ver(uot,this.id,this.convenioId).pipe(finalize(()=>this.loading.set(false))).subscribe({
      next:d=>{this.detail.set(d);this.nombreCorreccion=d.nombre;this.descripcionCorreccion=d.descripcion??'';
        this.motivoCorreccion=d.motivoSalidaId;
        this.inicioCorreccion=localDateInput(d.fechaInicioPrevista);
        this.finCorreccion=localDateInput(d.fechaFinPrevista);
        this.fechaFinRegularizada=localDateInput(d.fechaFinPrevista ?? d.fechaFinReal);
        this.destinosCorreccion.set(d.destinos.map(x=>({predioId:x.predioId,actividadPrevista:x.actividadPrevista})));
        this.bienesCorreccion.set(d.bienes.map(x=>({bienId:x.bienId,suministroId:x.suministroId,cantidad:x.cantidadSolicitada})));
        this.participantesCorreccion.set(d.participantes.filter(x=>!x.responsable).map(x=>({empleadoId:x.empleadoId,funcion:x.funcion})));
        this.originalEdicion=this.huellaEdicion();
        this.pendingSelection.set(false);
        this.cantidadesDevueltas.set(Object.fromEntries(d.bienes.map(x=>[x.solicitudRecursoId,x.cantidadDevueltaValidada ?? x.cantidadDevueltaDeclarada ?? this.saldoRecurso(x)])));
        this.observacionesBien.set(Object.fromEntries(d.bienes.map(x=>[x.solicitudRecursoId,x.observacion??''])));
        this.loadDocumentos();
        if(!this.convenioId) this.documental.expediente(uot,this.id).subscribe({
          next:v=>this.vinculo.set(v), error:()=>this.vinculo.set(null)
        });
        this.resultadoDeclarado.set(Object.fromEntries(d.bienes.map(b=>[b.solicitudRecursoId,
         (b.resultadoDeclarado??'CONFORME') as EstadoBienE2['resultado']])));
        this.resultadoInspeccion.set(Object.fromEntries(d.bienes.map(b=>[b.solicitudRecursoId,
         (b.resultadoValidado??b.resultadoDeclarado??'CONFORME') as EstadoBienE2['resultado']]))) ;
      },error:e=>this.error.set(mapOpenApiError(e).message)});
  }
  loadDocumentos():void {
    const u=this.uotId();if(!u)return;
    this.archivos.listar(u,this.id).subscribe({next:r=>this.documentos.set(r),
      error:e=>this.toast.error('No se pudieron consultar los documentos',mapOpenApiError(e).message)});
  }
  generarWord():void {
    const u=this.uotId();if(!this.puedeModificarDocumentos||!u||this.documentosBusy())return;
    this.documentosBusy.set(true);
    this.archivos.generar(u,this.id).pipe(finalize(()=>this.documentosBusy.set(false)))
      .subscribe({next:()=>{this.toast.success('Solicitud Word disponible');this.loadDocumentos();},
        error:e=>this.toast.error('No se pudo generar Word',mapOpenApiError(e).message)});
  }
  get puedeAdjuntarDocumento(): boolean {
    return this.puedeModificarDocumentos && ['SOLICITADA','APROBADA','EN_EJECUCION','EN_RETORNO'].includes(this.detail()?.estado??'');
  }
  get tipoDocumentoAdjunto(): 'SOLICITUD_FIRMADA'|'EVIDENCIA_SALIDA' {
    return this.detail()?.estado==='SOLICITADA'?'SOLICITUD_FIRMADA':'EVIDENCIA_SALIDA';
  }
  abrirDocumentoModal():void {
    if(!this.puedeAdjuntarDocumento||this.documentosBusy())return;
    this.limpiarDocumentoModal();
    this.documentoModal.open();
  }
  limpiarDocumentoModal():void {
    this.documentoPorAdjuntar.set([]);
    this.documentoError.set(null);
  }
  seleccionarDocumento(files:File[]):void {
    this.documentoPorAdjuntar.set(files);
    this.documentoError.set(null);
  }
  adjuntarDocumento(tipo:'SOLICITUD_FIRMADA'|'EVIDENCIA_SALIDA'):void {
    const file=this.documentoPorAdjuntar()[0];
    const u=this.uotId();
    if(!this.puedeAdjuntarDocumento||tipo!==this.tipoDocumentoAdjunto||!file||!u||this.documentosBusy())return;
    if(file.size>25*1024*1024||file.size<1){
      this.documentoError.set('Selecciona un archivo de hasta 25 MB.');return;
    }
    this.documentosBusy.set(true);
    this.documentoError.set(null);
    this.archivos.adjuntar(u,this.id,file,tipo).pipe(finalize(()=>this.documentosBusy.set(false)))
      .subscribe({
        next:()=>{
          this.limpiarDocumentoModal();
          this.documentoModal.close(true);
          this.toast.success('Documento registrado');
          this.loadDocumentos();
        if(!this.convenioId) this.documental.expediente(u,this.id).subscribe({
          next:v=>this.vinculo.set(v), error:()=>this.vinculo.set(null)
        });
        },
        error:e=>this.documentoError.set(mapOpenApiError(e).message)
      });
  }
  observacionDeEntrega(id:number,text:string):void {
    this.observacionEntrega.update(items=>({...items,[id]:text}));
  }
  loadCatalogs():void {const uot=this.uotId();if(uot)this.api.catalogos(uot,this.convenioId).subscribe({
    next:c=>this.catalogos.set(c),error:e=>this.toast.error('No se pudieron cargar los catálogos',mapOpenApiError(e).message)});}
  run(action:Observable<ResultadoE2>,message:string):void {
    if(this.saving())return;
    this.saving.set(true);
    action.pipe(finalize(()=>this.saving.set(false))).subscribe({
      next:resultado=>{const actual=this.detail();
        if(actual&&resultado.estado&&resultado.salidaId===actual.salidaId){this.detail.set({...actual,estado:resultado.estado});}
        const abrirVisita=this.modoCampo&&this.operation()==='visita'&&resultado.visitaId;
        this.toast.success(message);this.pendingSelection.set(false);this.closeOperation(true);
        if(abrirVisita){void this.router.navigate(['/gestion-tecnica/visitas',resultado.visitaId],{queryParams:{origen:'campo',salidaId:this.id}});return;}
        this.load();this.buscarPredios();},
      error:e=>{const mensaje=mapOpenApiError(e).message;if(this.operation())this.errorOperacion.set(mensaje);else this.toast.error('No se pudo completar la acción',mensaje);},
    });
  }
  motivoNombre(id:number):string {return this.catalogos().motivos.find(x=>x.id===id)?.nombre??('Motivo #'+id);}
  editable():boolean {
    const d=this.detail();
    return !!d && !this.soloConsulta && !this.modoCampo && this.permissions.has('SALIDAS_EDITAR')
      && d.solicitanteEmpleadoId===this.access.user()?.personaId
      && (d.estado==='BORRADOR'||(!this.convenioId&&['SOLICITADA','OBSERVADA'].includes(d.estado)));
  }
  private huellaEdicion():string {
    return JSON.stringify([this.nombreCorreccion.trim(),this.descripcionCorreccion.trim(),this.motivoCorreccion,
      this.inicioCorreccion,this.finCorreccion,this.destinosCorreccion(),this.bienesCorreccion(),this.participantesCorreccion()]);
  }
  cambiosPendientes():boolean {return this.editable()&&this.huellaEdicion()!==this.originalEdicion;}
  abrirGeneral():void {
    if(!this.editable()||this.saving())return;
    this.general={nombre:this.nombreCorreccion,descripcion:this.descripcionCorreccion,motivo:this.motivoCorreccion,
      inicio:this.inicioCorreccion,fin:this.finCorreccion};
    this.generalModal.open();
  }
  guardarGeneral():void {
    if(!this.editable()||this.saving())return;
    const g=this.general;
    if(!g.nombre.trim()||!g.motivo||!g.inicio||!g.fin||new Date(g.fin)<=new Date(g.inicio)){
      this.toast.error('Complete los datos y revise las fechas.');return;
    }
    this.nombreCorreccion=g.nombre;this.descripcionCorreccion=g.descripcion;this.motivoCorreccion=g.motivo;
    this.inicioCorreccion=g.inicio;this.finCorreccion=g.fin;
    this.pendingSelection.set(true);this.generalModal.close();
  }
  puedeVerEvidencias():boolean {return ['APROBADA','EN_EJECUCION','EN_RETORNO','CERRADA'].includes(this.detail()?.estado??'');}
  puedeVerSeguimiento():boolean {return this.puedeVerEvidencias();}
  seccionCantidad(tab:typeof this.tabs[number]['id']):number|null {
    const d=this.detail();if(!d)return null;
    switch(tab){
      case 'destinos':return this.editable()?this.destinosCorreccion().length:d.destinos.length;
      case 'recursos':return this.editable()?this.bienesCorreccion().length:d.bienes.length;
      case 'participantes':return this.editable()?this.participantesCorreccion().length+1:d.participantes.length;
      case 'documentos':return this.documentos().length;
      case 'historial':return d.historial.length;
      default:return null;
    }
  }
  abrirDestino(index:number|null=null):void {
    if(!this.editable()||this.saving())return;
    const original=index===null?null:this.destinosCorreccion()[index];
    if(index!==null&&!original)return;
    this.destinoEditIndex=index;
    this.predioModal=original?.predioId??0;
    this.actividadModal=original?.actividadPrevista??'';
    this.buscarPredio='';this.buscarPredios();
    this.openOperation('destino');
  }
  guardarDestino():void {
    if(!this.editable()||this.saving())return;
    const predioId=Number(this.predioModal),actividadPrevista=this.actividadModal.trim();
    if(!predioId||!actividadPrevista){this.toast.error('Seleccione un predio e indique la actividad prevista.');return;}
    const actuales=this.destinosCorreccion();
    if(actuales.some((x,i)=>x.predioId===predioId&&i!==this.destinoEditIndex)){
      this.toast.error('Este predio ya está registrado.');return;
    }
    const registro={predioId,actividadPrevista};
    this.destinosCorreccion.set(this.destinoEditIndex===null?[...actuales,registro]:
      actuales.map((x,i)=>i===this.destinoEditIndex?registro:x));
    this.pendingSelection.set(true);
    this.closeOperation();
  }
  async quitarDestino(index:number):Promise<void> {
    if(!this.editable()||this.saving()||!this.destinosCorreccion()[index])return;
    const answer=await this.confirm.show({title:'Quitar destino',message:'El predio se retirará de la solicitud al guardar.',
      confirmLabel:'Quitar destino',tone:'warning'});
    if(!answer.confirmed||this.saving()||!this.editable())return;
    this.removeCorrectionDestination(index);
  }
  cambiarTab(tab:typeof this.tabs[number]['id']):void {
    if(this.modoCampo && !['seguimiento','evidencias','recursos','historial'].includes(tab))return;
    if(tab==='evidencias'&&!this.puedeVerEvidencias())return;
    if(tab==='seguimiento'&&!this.puedeVerSeguimiento())return;
    this.activeTab.set(tab);
  }
  recursosPaginados():RecursoOpcionE2[]{return this.searchedResources().slice((this.paginaRecursos-1)*this.pageSize,this.paginaRecursos*this.pageSize);}
  participantesPaginados():CatalogosE2['participantes']{return this.searchedParticipants().slice((this.paginaParticipantes-1)*this.pageSize,this.paginaParticipantes*this.pageSize);}
  paginasRecursos():number {return Math.max(1,Math.ceil(this.searchedResources().length/this.pageSize));}
  paginasParticipantes():number {return Math.max(1,Math.ceil(this.searchedParticipants().length/this.pageSize));}
  buscarRecursos():void {this.filtroRecurso=this.buscarRecurso.trim();this.paginaRecursos=1;}
  buscarParticipantes():void {this.filtroParticipante=this.buscarParticipante.trim();this.paginaParticipantes=1;}
  documentosFiltrados():DocumentoSalida[]{const q=this.docsSearch().trim().toLocaleLowerCase();return q?this.documentos().filter(d=>d.nombreOriginal.toLocaleLowerCase().includes(q)):this.documentos();}
  puedeEnviar():boolean {
    return this.editable()&&this.destinosCorreccion().length>0&&this.destinosCorreccion().every(x=>!!x.predioId&&!!x.actividadPrevista?.trim());
  }
  esOperacionRecursos(kind:ReturnType<typeof this.operation>):boolean {
    return kind==='entrega'||kind==='recepcion'||kind==='retorno'||kind==='inspeccion';
  }
  tituloOperacionRecursos():string {
    switch(this.operation()){
      case 'entrega':return 'Entrega de recursos';
      case 'recepcion':return 'Confirmar recojo e iniciar';
      case 'retorno':return 'Finalizar salida';
      case 'inspeccion':return 'Inspección de devolución';
      default:return 'Recursos de la salida';
    }
  }
  recursosPorEntregar():BienE2[] {return this.detail()?.bienes.filter(b=>b.estado==='SOLICITADO')??[];}
  entregaCompleta():boolean {
    const recursos=this.recursosPorEntregar();
    return recursos.length>0&&recursos.every(b=>!!this.observacionEntrega()[b.solicitudRecursoId]?.trim());
  }
  recepcionCompleta():boolean {
    return (this.detail()?.bienes??[]).filter(b=>!this.convenioId||!!b.bienId).every(b=>!!this.recepcion()[b.solicitudRecursoId]?.trim());
  }
  nombreTipoRecurso(b:BienE2):string {return b.suministroId?'Suministro':b.bienId?'Bien / equipo':'Recurso';}
  recursosPorRendir():BienE2[] {return this.detail()?.bienes.filter(b=>b.estado==='ENTREGADO')??[];}
  etiquetaRecurso(estado:string):string {
    const etiquetas:Record<string,string>={SOLICITADO:'Solicitado',ENTREGADO:'Entregado',DEVUELTO:'Devuelto',CONSUMIDO:'Consumido',CONFORME:'Conforme',DANADO:'Dañado',FALTANTE:'Faltante',RETENIDO:'Retenido',CANCELADO:'Cancelado'};
    return etiquetas[estado]??estado.replaceAll('_',' ').toLowerCase();
  }
  limpiarOperacionRecursos():void {
    if(!this.esOperacionRecursos(this.operation()))return;
    this.operation.set(null);this.errorOperacion.set(null);
    this.observacionEntrega.set({});this.recepcion.set({});
  }
  openOperation(kind:NonNullable<ReturnType<typeof this.operation>>):void {
    if(this.soloConsulta || this.saving() || (this.modoCampo&&!['visita','finalizar','recepcion','retorno','adicional'].includes(kind)))return;
    if(kind==='destino'&&!this.editable())return;
    if(kind==='adicional'&&!this.puedeIncorporar)return;
    if(kind==='entrega'&&(!this.puedeEntregar||this.detail()?.estado!=='APROBADA'||!this.recursosPorEntregar().length))return;
    if((kind==='retorno'||kind==='fecha')&&!this.puedeRetornar)return;
    if(kind==='inspeccion'&&!this.puedeInspeccionar)return;
    if(kind==='visita'&&(!this.accionesCampo||!this.esParticipante||!this.permissions.has('VISITAS_EDITAR')))return;
    if(kind==='finalizar'&&(!this.accionesCampo||!this.esParticipante||!this.permissions.has('VISITAS_CONFIRMAR')))return;
    if(kind==='recepcion'&&(!this.accionesCampo||!this.puedeRetornar||this.detail()?.estado!=='APROBADA'||this.hasUndeliveredGoods(this.detail()!)))return;
    if(kind==='retorno'&&this.detail()?.estado!=='EN_EJECUCION')return;
    this.errorOperacion.set(null);
    if(kind==='retorno'){
      this.observacionGeneral='';this.justificacionSinVisita='';
      const bienes=this.detail()?.bienes??[];
      this.cantidadesDevueltas.set(Object.fromEntries(bienes.map(b=>[b.solicitudRecursoId,this.saldoRecurso(b)])));
      this.resultadoDeclarado.set({});
      this.rendicionesGuiadas.set({});
      this.observacionesBien.set({});
      this.cantidadesDanadas.set(Object.fromEntries(bienes.map(b=>[b.solicitudRecursoId,0])));
      this.consumosAdicionales.set(Object.fromEntries(bienes.map(b=>[b.solicitudRecursoId,0])));
    }
    if(kind==='entrega')this.observacionEntrega.set(Object.fromEntries(this.recursosPorEntregar().map(b=>[b.solicitudRecursoId,b.observacionEntrega??''])));
    if(kind==='recepcion')this.recepcion.set({});
    if(kind==='inspeccion'){
      const bienes=this.detail()?.bienes??[];
      this.cantidadesDevueltas.set(Object.fromEntries(bienes.map(b=>[b.solicitudRecursoId,b.cantidadDevueltaDeclarada??this.saldoRecurso(b)])));
      this.resultadoInspeccion.set(Object.fromEntries(bienes.map(b=>[b.solicitudRecursoId,(b.resultadoDeclarado??'CONFORME') as EstadoBienE2['resultado']])));
      this.cantidadesDanadas.set(Object.fromEntries(bienes.map(b=>[b.solicitudRecursoId,
        Math.round(((b.cantidadDevueltaDeclarada??this.saldoRecurso(b))-(b.cantidadAptaDeclarada??(b.resultadoDeclarado==='DANADO'?0:b.cantidadDevueltaDeclarada??this.saldoRecurso(b))))*1000)/1000])));
      this.consumosAdicionales.set(Object.fromEntries(bienes.map(b=>[b.solicitudRecursoId,b.consumoAdicionalDeclarado??
        (b.resultadoDeclarado==='CONSUMIDO'?Math.max(0,Math.round((this.saldoRecurso(b)-(b.cantidadDevueltaDeclarada??0))*1000)/1000):0)])));
      this.observacionesInspeccion.set(Object.fromEntries(bienes.map(b=>[b.solicitudRecursoId,b.observacion??''])));
      this.observacionInspeccion='';
    }
    this.operation.set(kind);
    if(this.esOperacionRecursos(kind))this.recursosModal.open();
    else this.operationDialog.nativeElement.showModal();
  }
  closeOperation(force=false):void {
    if(this.saving()&&!force)return;
    if(this.esOperacionRecursos(this.operation())){this.recursosModal.close(force);return;}
    if(this.operationDialog?.nativeElement.open)this.operationDialog.nativeElement.close();
    this.operation.set(null);this.errorOperacion.set(null);
  }
  selectedResource(x:RecursoOpcionE2):boolean {
    return this.bienesCorreccion().some(b=>this.resourceKey(b)===`${x.tipo==='CONSUMIBLE'?'S':'B'}:${x.id}`);
  }
  selectedQty(x:RecursoOpcionE2):number {
    const found=this.bienesCorreccion().find(b=>this.resourceKey(b)===`${x.tipo==='CONSUMIBLE'?'S':'B'}:${x.id}`);
    return found?.cantidad??1;
  }
  toggleResource(x:RecursoOpcionE2,checked:boolean):void {
    if(!this.editable()||this.saving())return;
    if(checked&&x.disponible<=0){this.toast.error('No hay disponibilidad de este recurso.');return;}
    const key=`${x.tipo==='CONSUMIBLE'?'S':'B'}:${x.id}`;
    if(!checked){this.bienesCorreccion.update(a=>a.filter(b=>this.resourceKey(b)!==key));}
    else if(!this.selectedResource(x)){
      const item:RecursoEntradaE2=x.tipo==='CONSUMIBLE'?{suministroId:x.id,cantidad:1}:{bienId:x.id,cantidad:1};
      this.bienesCorreccion.update(a=>[...a,item]);
    }
    this.pendingSelection.set(true);
  }
  changeResourceQty(x:RecursoOpcionE2,value:number):void {
    if(!this.editable()||this.saving())return;
    const key=`${x.tipo==='CONSUMIBLE'?'S':'B'}:${x.id}`;
    this.bienesCorreccion.update(a=>a.map(r=>this.resourceKey(r)===key?{...r,cantidad:Number(value)}:r));
    this.pendingSelection.set(true);
  }
  searchedResources():RecursoOpcionE2[]{
    const q=this.filtroRecurso.toLocaleLowerCase();
    return this.catalogos().bienes.filter(x=>(!this.soloSeleccionados||this.selectedResource(x))&&(this.tipoRecurso==='TODOS'||x.tipo===this.tipoRecurso
     ||this.tipoRecurso==='BIEN'&&x.tipo!=='VEHICULO'&&x.tipo!=='CONSUMIBLE')
     &&(!q||(x.nombre+' '+(x.codigo??'')).toLocaleLowerCase().includes(q)));
  }
  selectedParticipant(id:number):boolean{return this.participantesCorreccion().some(p=>p.empleadoId===id);}
  toggleParticipant(id:number,checked:boolean):void {
    if(!this.editable()||this.saving())return;
    const owner=this.detail()?.participantes.find(x=>x.responsable)?.empleadoId;
    if(id===owner)return;
    if(checked&&!this.selectedParticipant(id))this.participantesCorreccion.update(a=>[...a,{empleadoId:id,funcion:'Técnico'}]);
    if(!checked)this.participantesCorreccion.update(a=>a.filter(p=>p.empleadoId!==id));
    this.pendingSelection.set(true);
  }
  searchedParticipants():CatalogosE2['participantes']{
    const q=this.filtroParticipante.toLocaleLowerCase();
    return this.catalogos().participantes.filter(p=>!q||(p.nombre+' '+(p.codigo??'')).toLocaleLowerCase().includes(q));
  }
  selectedCount():number{return this.bienesCorreccion().length;}
  async eliminarBorrador():Promise<void> {
    if(this.soloConsulta||!this.esResponsable||!this.permissions.has('SALIDAS_RETIRAR'))return;
    const d=this.detail(),u=this.uotId();if(!d||!u||d.estado!=='BORRADOR'||this.saving())return;
    const answer=await this.confirm.show({title:'Eliminar borrador',
      message:'El borrador dejará de aparecer en el listado. Esta acción no requiere motivo.',
      confirmLabel:'Eliminar borrador',tone:'danger'});
    if(!answer.confirmed||this.saving())return;
    this.saving.set(true);
    // El PA valida propietario, UOT y estado BORRADOR. El marcador NO es un motivo del usuario.
    this.api.cancelar(u,this.id,'BORRADOR_DESCARTADO',this.convenioId).pipe(finalize(()=>this.saving.set(false))).subscribe({
      next:()=>{this.toast.success('Borrador eliminado');void this.router.navigate(['/gestion-tecnica/salidas/operativas'],
        {queryParams:this.convenioId?{convenioId:this.convenioId}:undefined});},
      error:e=>this.toast.error('No se pudo eliminar el borrador',mapOpenApiError(e).message)
    });
  }
  removeCorrectionDestination(index:number):void {
    this.destinosCorreccion.update(items=>items.filter((_,i)=>i!==index));this.pendingSelection.set(true);
  }
  resourceKey(b:RecursoEntradaE2):string{return b.bienId!=null?`B:${b.bienId}`:`S:${b.suministroId}`;}
  resourceOf(b:RecursoEntradaE2):RecursoOpcionE2|undefined {
    return this.catalogos().bienes.find(x=>this.resourceKey(b)===
      `${x.tipo==='CONSUMIBLE'?'S':'B'}:${x.id}`);
  }
  resourceChoices():RecursoOpcionE2[]{
    return this.catalogos().bienes.filter(x=>this.tipoRecurso==='TODOS'
      ||(this.tipoRecurso==='BIEN'&&x.tipo!=='VEHICULO'&&x.tipo!=='CONSUMIBLE')
      ||x.tipo===this.tipoRecurso);
  }
  addCorrectionBien():void {
    const resource=this.catalogos().bienes.find(x=>`${x.tipo==='CONSUMIBLE'?'S':'B'}:${x.id}`===this.recursoClave);
    if(!resource){this.toast.error('Seleccione un recurso.');return;}
    const qty=resource.tipo==='CONSUMIBLE'?Number(this.cantidadNuevo):1;
    if(!Number.isFinite(qty)||qty<=0||qty>resource.disponible){
      this.toast.error('La cantidad supera la disponibilidad.');return;
    }
    if(this.bienesCorreccion().some(x=>this.resourceKey(x)===this.recursoClave))return;
    const item:RecursoEntradaE2=resource.tipo==='CONSUMIBLE'?{suministroId:resource.id,cantidad:qty}:
      {bienId:resource.id,cantidad:1};
    this.bienesCorreccion.update(x=>[...x,item]);this.recursoClave='';this.cantidadNuevo=1;
  }
  removeCorrectionBien(item:RecursoEntradaE2):void {
    this.bienesCorreccion.update(x=>x.filter(b=>this.resourceKey(b)!==this.resourceKey(item)));
  }
  addParticipant():void {
    if(!this.participanteSeleccionado||this.participantesCorreccion().some(x=>x.empleadoId===this.participanteSeleccionado))return;
    const leader=this.detail()?.participantes.find(x=>x.responsable)?.empleadoId;
    if(this.participanteSeleccionado===leader)return;
    this.participantesCorreccion.update(x=>[...x,{empleadoId:this.participanteSeleccionado,
      funcion:this.funcionParticipante.trim()||undefined}]);
    this.participanteSeleccionado=0;this.funcionParticipante='';
  }
  removeParticipant(id:number):void {this.participantesCorreccion.update(x=>x.filter(v=>v.empleadoId!==id));}
  participantName(id:number):string {
    return this.catalogos().participantes.find(x=>x.id===id)?.nombre
      ??this.detail()?.participantes.find(x=>x.empleadoId===id)?.nombre??`#${id}`;
  }
  corregir(enviar=true):void {
    if(!this.editable())return;
    const u=this.uotId();const d=this.detail();if(!u||!d||this.saving())return;
    if(d.estado==='SOLICITADA'&&!this.cambiosPendientes())return;
    if(d.estado!=='BORRADOR')enviar=true;
    if(!this.nombreCorreccion.trim()||!this.inicioCorreccion||!this.finCorreccion||!this.motivoCorreccion){
      this.toast.error('Complete los datos principales.');return;
    }
    if(enviar&&(!this.destinosCorreccion().length||this.destinosCorreccion().some(x=>!x.predioId||!x.actividadPrevista?.trim()))){
      this.toast.error('Complete los destinos y la actividad de cada uno.');return;
    }
    const inicio=new Date(this.inicioCorreccion);const fin=this.finCorreccion?new Date(this.finCorreccion):null;
    if(Number.isNaN(inicio.getTime())||!fin||Number.isNaN(fin.getTime())||fin<=inicio){
      this.toast.error('Revise las fechas previstas.');return;
    }
    const entrada:CorreccionE2={nombre:this.nombreCorreccion.trim(),
      descripcion:this.descripcionCorreccion.trim()||undefined,motivoSalidaId:this.motivoCorreccion,
      fechaInicioPrevista:inicio.toISOString(),fechaFinPrevista:fin?.toISOString(),
      destinos:this.destinosCorreccion(),bienes:this.bienesCorreccion(),
      participantes:this.participantesCorreccion(),enviar};
    if((entrada.bienes??[]).some(b=>{const opcion=this.resourceOf(b);
      return !opcion||!verificarDisponibilidadE2(opcion,b.cantidad).valido;})){
      this.toast.error('Revise las cantidades y la disponibilidad de los recursos.');return;
    }
    const accion = !this.convenioId && enviar
      ? (d.estado==='BORRADOR' ? this.documental.enviarBorrador(u,this.id,entrada) : this.documental.corregir(u,this.id,entrada))
      : this.api.corregir(u,this.id,entrada,this.convenioId);
    this.run(accion,d.estado==='SOLICITADA'||!enviar?'Cambios guardados':'Solicitud enviada para aprobación');
  }
  opcionesDecision(){
    const autoDecision=this.esResponsable && (!!this.convenioId || !this.access.roles().some(r=>r.codigo==='ADMINISTRADOR'));
    const autorizado=!this.soloConsulta&&!this.modoCampo&&!autoDecision&&this.permissions.has('SALIDAS_CONFIRMAR')&&!this.cambiosPendientes();
    return opcionesSalida(this.detail()?.estado,autorizado,!this.convenioId);
  }
  abrirDecision():void {
    if(this.saving()||!this.opcionesDecision().length)return;
    this.decisionError.set(null);
    this.decisionModal.open();
  }
  decidir(event:DecisionSubmission):void {
    const u=this.uotId(),decision=event.decision,motivo=event.reason.trim();
    const opcion=this.opcionesDecision().find(item=>item.value===decision);
    if(!u||this.saving()||!esDecisionSalida(decision)||!opcion||(opcion.requiresReason&&!motivo)||motivo.length>1200)return;
    this.saving.set(true);
    this.decisionError.set(null);
    const accion:Observable<unknown>=!this.convenioId
      ? this.documental.decidir(u,this.id,decision,motivo||undefined)
      : this.api.decidir(u,this.id,decision,motivo||undefined,this.convenioId);
    accion.pipe(finalize(()=>this.saving.set(false))).subscribe({
      next:()=>{this.toast.success('Decisión registrada');this.decisionModal.close(true);this.load();},
      error:e=>this.decisionError.set(mapOpenApiError(e).message),
    });
  }
  async entregar():Promise<void> {
    if(!this.puedeEntregar||this.operation()!=='entrega')return;
    const u=this.uotId();const d=this.detail();if(!u||!d||d.estado!=='APROBADA'||this.saving())return;
    const pending=this.recursosPorEntregar();if(!pending.length)return;
    this.errorOperacion.set(null);
    const notas=pending.map(x=>({solicitudRecursoId:x.solicitudRecursoId,
       observacion:this.observacionEntrega()[x.solicitudRecursoId]?.trim()??''}));
    if(notas.some(x=>!x.observacion)){
      this.errorOperacion.set('Indique la condición de entrega de cada recurso.');return;
    }
    const answer=await this.confirm.show({title:'Confirmar despacho físico',
      message:'Se registrarán las observaciones de entrega y se ocuparán los recursos asignados.',
      confirmLabel:'Confirmar entrega'});
    if(!answer.confirmed||this.saving()||!this.puedeEntregar||this.operation()!=='entrega'||this.uotId()!==u||this.detail()?.estado!=='APROBADA')return;
    this.run(this.archivos.registrarEstadoEntrega(u,this.id,notas)
      .pipe(switchMap(()=>this.api.entregar(u,this.id,this.convenioId))), 'Entrega registrada');
  }
  iniciar():void {
    if(!this.accionesCampo||!this.puedeRetornar||this.detail()?.estado!=='APROBADA')return;
    const d=this.detail();if(!d||d.fechaInicioReal||this.hasUndeliveredGoods(d))return;
    this.openOperation('recepcion');
  }
  changeRecepcion(id:number,text:string):void {this.recepcion.update(v=>({...v,[id]:text}));}
  confirmarRecepcion():void {
    const u=this.uotId(),d=this.detail();
    if(!u||!d||!this.puedeRetornar||d.estado!=='APROBADA'||d.fechaInicioReal||this.hasUndeliveredGoods(d))return;
    const recursos=d.bienes.filter(b=>!this.convenioId||!!b.bienId).map(b=>({solicitudRecursoId:b.solicitudRecursoId,
      observacion:this.recepcion()[b.solicitudRecursoId]?.trim()??''}));
    if(recursos.some(r=>!r.observacion)){this.errorOperacion.set('Indique la condición inicial de cada recurso.');return;}
    this.run(this.api.iniciar(u,this.id,this.convenioId,recursos),'Salida iniciada');
  }
  saldoRecurso(b:BienE2):number {return Math.max(0,b.cantidadPendiente??(b.cantidadEntregada??b.cantidadSolicitada)-(b.cantidadConsumida??0));}
  unidadEntera(b:BienE2):boolean {return unidadDiscreta(b.unidad);}
  guiada(b:BienE2):RendicionGuiada {return this.rendicionesGuiadas()[b.solicitudRecursoId]??rendicionVacia();}
  private actualizarGuiada(b:BienE2,cambio:Partial<RendicionGuiada>):void {
    if(this.saving()||this.operation()!=='retorno')return;
    this.rendicionesGuiadas.update(v=>({...v,[b.solicitudRecursoId]:{...this.guiada(b),...cambio}}));
  }
  cambiarUso(b:BienE2,uso:UsoRecurso):void {
    this.actualizarGuiada(b,{...rendicionVacia(),uso});
    this.resultadoDeclarado.update(v=>{const next={...v};delete next[b.solicitudRecursoId];return next;});
  }
  cambiarDevolucion(b:BienE2,devolucion:ModoDevolucion):void {
    this.actualizarGuiada(b,{devolucion,devuelta:null,condicion:'',danada:null,destino:'',consumo:null});
  }
  cambiarDevueltaGuiada(b:BienE2,devuelta:number|null):void {
    this.actualizarGuiada(b,{devuelta,condicion:'',danada:null,destino:'',consumo:null});
  }
  cambiarCondicion(b:BienE2,condicion:CondicionDevolucion):void {this.actualizarGuiada(b,{condicion,danada:null});}
  cambiarDanadaGuiada(b:BienE2,danada:number|null):void {this.actualizarGuiada(b,{danada});}
  cambiarDestino(b:BienE2,destino:DestinoNoDevuelto):void {this.actualizarGuiada(b,{destino,consumo:null});}
  cambiarConsumoGuiado(b:BienE2,consumo:number|null):void {this.actualizarGuiada(b,{consumo});}
  paso(b:BienE2):number {return pasoCantidad(b.unidad);}
  parcialPosible(b:BienE2,total:number):boolean {return cantidadParcialPosible(total,b.unidad);}
  maxParcial(b:BienE2,total:number):number {return restarCantidad(total,this.paso(b));}
  devueltaGuiada(b:BienE2):number|null {return cantidadRetornada(this.saldoRecurso(b),b.unidad,this.guiada(b));}
  noDevueltaGuiada(b:BienE2):number {return restarCantidad(this.saldoRecurso(b),this.devueltaGuiada(b));}
  parcialValida(b:BienE2,value:unknown,total:number):boolean {return cantidadEnRango(value,this.paso(b),this.maxParcial(b,total),b.unidad);}
  cantidadInspeccionValida(b:BienE2,value:unknown,max:number):boolean {return cantidadEnRango(value,0,max,b.unidad);}
  maxDevueltaInspeccion(b:BienE2):number {return restarCantidad(this.saldoRecurso(b),this.consumosAdicionales()[b.solicitudRecursoId]);}
  maxConsumoInspeccion(b:BienE2):number {return restarCantidad(this.saldoRecurso(b),this.cantidadesDevueltas()[b.solicitudRecursoId]);}
  maxDanadaInspeccion(b:BienE2):number {const value=this.cantidadesDevueltas()[b.solicitudRecursoId];return this.cantidadInspeccionValida(b,value,this.saldoRecurso(b))?value!:0;}
  desglose(b:BienE2){return this.operation()==='retorno'?resolverRendicionGuiada(this.saldoRecurso(b),b.unidad,this.guiada(b)):
    rendicion(this.saldoRecurso(b),this.cantidadesDevueltas()[b.solicitudRecursoId],
    this.cantidadesDanadas()[b.solicitudRecursoId],this.consumosAdicionales()[b.solicitudRecursoId],b.unidad);}
  changeDanada(id:number,value:number|null):void {this.cantidadesDanadas.update(x=>({...x,[id]:value}));}
  changeConsumo(b:BienE2,value:number|null):void {
    this.consumosAdicionales.update(x=>({...x,[b.solicitudRecursoId]:value}));
  }
  changeObservacionInspeccion(id:number,value:string):void {this.observacionesInspeccion.update(x=>({...x,[id]:value}));}
  notaRendicion(b:BienE2,inspeccion:boolean):string {return ((inspeccion?this.observacionesInspeccion():this.observacionesBien())[b.solicitudRecursoId]??'').trim();}
  motivoNecesario(b:BienE2):boolean {const r=this.desglose(b);return !!r&&(r.danada>0||r.faltante>0||r.consumoAdicional>0);}
  recursoRendicion(b:BienE2,inspeccion:boolean):EstadoBienE2|null {
    const id=b.solicitudRecursoId,nota=this.notaRendicion(b,inspeccion);
    const uso=this.guiada(b).uso;
    const sinSaldo=!inspeccion&&!!b.suministroId&&this.saldoRecurso(b)===0;
    if(!inspeccion&&!sinSaldo&&(!uso||!nota||nota.length>460))return null;
    const observacion=inspeccion?nota:sinSaldo?'Saldo consumido previamente. Sin devolución pendiente.':
      `${b.suministroId&&(b.cantidadConsumida??0)>0?'Uso del saldo restante':'Recurso utilizado'}: ${uso==='SI'?'Sí':'No'}. ${nota}`;
    if(b.suministroId){
      const r=this.desglose(b);if(!r||(!inspeccion||this.motivoNecesario(b))&&!observacion)return null;
      if(inspeccion&&b.cantidadAptaDeclarada!=null&&(r.cantidadApta!==b.cantidadAptaDeclarada||
        r.cantidadDevuelta!==b.cantidadDevueltaDeclarada||r.consumoAdicional!==b.consumoAdicionalDeclarado)&&
        observacion===(b.observacion??'').trim()&&!this.observacionInspeccion.trim())return null;
      return {solicitudRecursoId:id,resultado:r.resultado,cantidadDevuelta:r.cantidadDevuelta,
        cantidadApta:r.cantidadApta,consumoAdicional:r.consumoAdicional,observacion:observacion||undefined};
    }
    const resultado=(inspeccion?this.resultadoInspeccion():this.resultadoDeclarado())[id];
    if(!resultado||resultado==='CONSUMIDO'||(!inspeccion&&!observacion))return null;
    return {solicitudRecursoId:id,resultado,cantidadDevuelta:resultado==='FALTANTE'?0:1,observacion:observacion||undefined};
  }
  rendicionCompleta(inspeccion:boolean):boolean {return this.recursosPorRendir().every(b=>!!this.recursoRendicion(b,inspeccion));}
  puedeConfirmarRetorno(d:DetalleE2):boolean {
    return !this.saving()&&!this.visitasAbiertas(d)&&!!this.observacionGeneral.trim()&&
      (!this.destinosSinFinalizar(d)||!!this.justificacionSinVisita.trim())&&this.rendicionCompleta(false);
  }
  resumenRendicion(b:BienE2,validado:boolean):string {
    const apta=validado?b.cantidadAptaValidada:b.cantidadAptaDeclarada;
    const total=validado?b.cantidadDevueltaValidada:b.cantidadDevueltaDeclarada;
    const consumo=validado?b.consumoAdicionalValidado:b.consumoAdicionalDeclarado;
    if(apta==null||total==null||consumo==null)return '';
    const u=b.unidad??'';return `Devuelto ${total} ${u} · Apto ${apta} ${u} · Dañado ${Math.round((total-apta)*1000)/1000} ${u} · Consumo adicional ${consumo} ${u}`;
  }
  destinosSinFinalizar(d:DetalleE2):boolean {return d.destinos.some(x=>!d.visitas.some(v=>v.destinoId===x.destinoId&&v.estado==='FINALIZADA'));}
  visitasAbiertas(d:DetalleE2):boolean {return d.visitas.some(v=>v.estado==='INICIADA');}
  prepararVisita(destinoId:number, objetivo?:string):void {
    if(!this.accionesCampo||!this.esParticipante||this.detail()?.estado!=='EN_EJECUCION'||this.visitaActiva(destinoId))return;
    this.destinoId=destinoId;this.tipoVisitaId=0;this.objetivo=objetivo||'';
    this.openOperation('visita');
  }
  visitar():void {if(!this.accionesCampo||!this.esParticipante||!this.permissions.has('VISITAS_EDITAR'))return;const u=this.uotId();if(!u||!this.destinoId||!this.tipoVisitaId||this.visitaActiva(this.destinoId)){this.toast.error('Seleccione destino y tipo de visita.');return;}
    this.run(this.api.visitar(u,this.id,this.destinoId,this.tipoVisitaId,this.objetivo.trim()||undefined,this.convenioId),'Visita iniciada');}
  finalizarVisita():void {if(!this.accionesCampo||!this.esParticipante||!this.permissions.has('VISITAS_CONFIRMAR'))return;const u=this.uotId();if(!u||!this.visitaFinalizar||!this.resumen.trim()){
    this.toast.error('Seleccione visita e indique qué se hizo.');return;}
    this.run(this.api.finalizarVisita(u,this.id,this.visitaFinalizar,this.resumen.trim(),this.convenioId),'Visita finalizada');}
  buscarPredios():void {
    const u=this.uotId();if(!u)return;
    this.prediosApi.listar(u,this.buscarPredio).subscribe({
      next:r=>this.candidatos.set(r),
      error:e=>this.toast.error('No se pudieron consultar predios',mapOpenApiError(e).message),
    });
  }
  predioNombre(id?:number):string {
    return id?this.candidatos().find(p=>p.predioId===id)?.nombre??`Predio #${id}`:'Sin predio';
  }
  vincular():void {if(this.soloConsulta||!this.esResponsable||!this.permissions.has('SALIDAS_EDITAR'))return;const u=this.uotId();if(!u||!this.destinoVincular||!this.predioVincular)return;
    this.run(this.api.vincularDestino(u,this.id,this.destinoVincular,this.predioVincular,this.convenioId),'Destino asociado al predio');}
  async cancelar():Promise<void> {
    if(this.soloConsulta||!this.esResponsable||!this.permissions.has('SALIDAS_RETIRAR'))return;
    const u=this.uotId();
    const motivo=this.motivoCancelar.trim();
    if(this.saving())return;
    if(!u||!motivo){
      this.toast.error('Ingrese un motivo para cancelar.');
      return;
    }
    const confirmation=await this.confirm.show({
      title:'Cancelar solicitud de salida',
      message:'La solicitud quedará cancelada y conservará su historial de decisiones.',
      confirmLabel:'Cancelar solicitud',
      tone:'danger',
    });
    if(!confirmation.confirmed||this.saving())return;
    this.run(!this.convenioId && this.detail()?.estado!=='BORRADOR'
      ? this.documental.cancelar(u,this.id,motivo)
      : this.api.cancelar(u,this.id,motivo,this.convenioId),'Solicitud cancelada');
  }
  hasPendingDestinations(detail:DetalleE2):boolean {return detail.destinos.some(x=>!x.predioId);}
  changeDeclarado(id:number,value:EstadoBienE2['resultado']):void {this.resultadoDeclarado.update(s=>({...s,[id]:value}));}
  changeObservacionBien(id:number,value:string):void {
    this.observacionesBien.update(x=>({...x,[id]:value}));
  }
  regularizarFin():void {
    if(!this.puedeRetornar)return;
    const u=this.uotId();if(!u||!this.fechaFinRegularizada)return;
    const planned=new Date(this.fechaFinRegularizada);
    if(Number.isNaN(planned.getTime()))return;
    this.run(this.api.regularizarFin(u,this.id,planned.toISOString(),this.convenioId),
      'Fecha final prevista regularizada');
  }
  changeCantidad(id:number,value:number|null):void {this.cantidadesDevueltas.update(x=>({...x,[id]:value}));}
  changeInspeccion(id:number,value:EstadoBienE2['resultado']):void {this.resultadoInspeccion.update(s=>({...s,[id]:value}));}
  retornar():void {
    const u=this.uotId(),d=this.detail();if(!this.puedeRetornar||!u||!d||d.estado!=='EN_EJECUCION')return;
    this.errorOperacion.set(null);
    if(this.visitasAbiertas(d)){this.errorOperacion.set('Finalice las visitas abiertas.');return;}
    if(this.destinosSinFinalizar(d)&&!this.justificacionSinVisita.trim()){this.errorOperacion.set('Justifique los destinos sin atención.');return;}
    if(!this.observacionGeneral.trim()){this.errorOperacion.set('Escriba una observación general.');return;}
    const pendientes=d.bienes.filter(b=>b.estado==='ENTREGADO');
    const bienes=pendientes.map(b=>this.recursoRendicion(b,false)).filter((b):b is EstadoBienE2=>b!==null);
    if(bienes.length!==pendientes.length){this.errorOperacion.set('Revise las cantidades y los motivos de cada recurso.');return;}
    this.run(this.api.retornar(u,this.id,this.observacionGeneral.trim(),bienes,this.convenioId,this.justificacionSinVisita.trim()||undefined),'Retorno declarado');
  }
  async inspeccionar():Promise<void> {
    if(!this.puedeInspeccionar)return;const u=this.uotId(),d=this.detail();if(!u||!d||this.saving())return;
    const pendientes=d.bienes.filter(b=>b.estado==='ENTREGADO');
    const bienes=pendientes.map(b=>this.recursoRendicion(b,true)).filter((b):b is EstadoBienE2=>b!==null);
    if(bienes.length!==pendientes.length){this.errorOperacion.set('Revise las cantidades y los motivos de cada recurso.');return;}
    const answer=await this.confirm.show({title:'Validar devolución',message:'Los recursos conformes y las cantidades devueltas se habilitarán según la inspección.',confirmLabel:'Registrar inspección'});
    if(answer.confirmed&&!this.saving())this.run(this.api.inspeccionar(u,this.id,bienes,this.observacionInspeccion.trim()||undefined,this.convenioId),'Inspección registrada');
  }
  hasUndeliveredGoods(detail:DetalleE2):boolean {
    return detail.bienes.some(b=>b.estado==='SOLICITADO');
  }
  hasPendingInspection(detail:DetalleE2):boolean {
    return detail.bienes.some(b=>b.estado==='ENTREGADO');
  }
  cerrar():void {if(!this.puedeCerrar)return;const u=this.uotId();if(u)this.run(this.api.cerrar(u,this.id,this.convenioId),'Salida cerrada');}
}
