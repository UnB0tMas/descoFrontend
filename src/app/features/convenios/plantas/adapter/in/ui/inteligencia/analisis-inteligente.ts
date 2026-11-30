import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { faCamera, faVideo, faPause, faPlay, faCheck, faXmark, faUpload, faLeaf, faTree, faCodeBranch, faSeedling, faEye, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { AppButtonComponent } from '../../../../../../../shared/actions/app-button/app-button';
import { SectionPanelComponent } from '../../../../../../../shared/layout/section-panel/section-panel';
import { AnalysisMediaComponent } from '../../../../../../../shared/media/analysis-media/analysis-media';
import { ActionConfirmDialogComponent } from '../../../../../../../shared/feedback/action-confirm-dialog/action-confirm-dialog';
import { validationMessage, validationCode, suggestedMode, errorMessage, displayFindings, emptyFindingText, percentText, canFinalize, canRegister, isolatedGeneralOrgan } from '../../../../domain/inteligencia-presentacion';
import { ToastService } from '../../../../../../../shared/feedback/toast-center/toast.service';
import { CommentAttachmentUploadService } from '../../../../../../../shared/files/comment-attachment-upload.service';
import { AppAlertService } from '../../../../../../../shared/feedback/app-alert/app-alert.service';
import { IdempotencyKeyService } from '../../../../../../../core/http/services/idempotency-key.service';
import { InteligenciaUseCase } from '../../../../application/use-case/inteligencia.use-case';
import { IA_GATEWAY } from '../../../../application/port/inteligencia.gateway';
import { InteligenciaHttpAdapter, IaHttpError } from '../../../out/http/inteligencia-http.adapter';
import { IA_MODES, IaMode, IaScope, IaFrame, IaReport } from '../../../../domain/inteligencia.model';
import type { AmbitoE3 } from '../../../../domain/planta-paltera.model';

@Component({ selector: 'app-analisis-inteligente', standalone: true,
  imports: [CommonModule, FormsModule, FaIconComponent, AppButtonComponent, SectionPanelComponent, AnalysisMediaComponent, ActionConfirmDialogComponent],
  providers: [InteligenciaHttpAdapter, { provide: IA_GATEWAY, useExisting: InteligenciaHttpAdapter }, InteligenciaUseCase],
  templateUrl: './analisis-inteligente.html', styleUrl: './analisis-inteligente.css', changeDetection: ChangeDetectionStrategy.OnPush })
export class AnalisisInteligenteComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) ambito!: AmbitoE3;
  @Input({ required: true }) plantaId!: number;
  @Input() editable = false;
  @Output() readonly registered = new EventEmitter<number>();
  @ViewChild(AnalysisMediaComponent) private media!: AnalysisMediaComponent;
  @ViewChild('resultsDialog', { static: true }) private resultsDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('loadingDialog', { static: true }) private loadingDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('rejectionDialog', { static: true }) private rejectionDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('file') private fileInput?: ElementRef<HTMLInputElement>;
  @ViewChild(ActionConfirmDialogComponent) private confirm!: ActionConfirmDialogComponent;
  private readonly useCase = inject(InteligenciaUseCase);
  private readonly gateway = this.useCase.gateway;
  private readonly toast = inject(ToastService);
  private readonly keys = inject(IdempotencyKeyService);
  private readonly attachmentUploads = inject(CommentAttachmentUploadService);
  private readonly alerts = inject(AppAlertService);
  private evidenceFiles: File[] = [];
  private readonly evidenceUploadKeys = new Map<File,string>();
  readonly confidenceText = percentText;
  readonly emptyFindingText = emptyFindingText;
  readonly displayFindings = displayFindings;
  readonly operationLabel = signal('');
  readonly modes = [{id:'general',icon:faTree},{id:'hojas',icon:faLeaf},{id:'tallos',icon:faCodeBranch},{id:'frutos',icon:faSeedling}] as const;
  readonly labels = IA_MODES;
  readonly organNames: Record<string,string> = { arbol:'Árbol', hoja:'Hoja', tallo:'Tallo', fruto:'Fruto' };
  readonly icons = {camera:faCamera,video:faVideo,pause:faPause,play:faPlay,check:faCheck,close:faXmark,upload:faUpload,eye:faEye,warning:faTriangleExclamation};
  readonly mode = signal<IaMode>('general');
  readonly source = signal<'video'|'foto'>('video');
  readonly session = signal('');
  readonly running = signal(false);
  readonly busy = signal(false);
  readonly preview = signal(false);
  readonly latestCompleted = signal(false);
  readonly frame = signal<IaFrame|null>(null);
  readonly report = signal<IaReport|null>(null);
  readonly message = signal('');
  readonly review = signal('');
  readonly latency = signal(0);
  readonly evidenceUrls = signal<string[]>([]);
  readonly selectedEvidence = signal(0);
  readonly saveError = signal('');
  readonly resultFindings = computed(() => {
    const r = this.report();
    return r ? displayFindings(r.diagnostico, r.elementos) : [];
  });
  readonly rejected = computed(() => { const f = this.frame(); return !!f && !f.validacion.aceptada; });
  readonly rejectedUrl = signal('');
  private readonly discardUnverifiedSession = signal(false);
  readonly rejectionTitle = computed(() => {
    const v = this.frame()?.validacion;
    if (!v || v.aceptada) return 'Captura no válida';
    switch (validationCode(v)) {
      case 'palto_no_reconocido':
      case 'confianza_insuficiente': return 'Palto no identificado';
      case 'organo_incorrecto': return 'Zona incorrecta';
      case 'calidad_insuficiente': return 'Imagen poco clara';
      default: return 'Captura no válida';
    }
  });
  readonly rejectionMessage = computed(() => {
    const v = this.frame()?.validacion;
    return v && !v.aceptada ? validationMessage(v, this.mode()) : '';
  });
  readonly liveHasFindings = computed(() => !!this.frame()?.validacion.aceptada && this.frame()!.detecciones.some(d => d.clase !== 'healthy'));
  readonly canFinish = computed(() => this.editable && !!this.session() && !this.busy() && !this.report() && this.latestCompleted() && canFinalize(this.frame()));
  readonly canChange = computed(() => this.editable && !this.busy() && !this.running() && !this.report() && (this.discardUnverifiedSession() || (this.frame()?.resumen.fotogramas_autorizados ?? 0) === 0));
  readonly suggested = computed(() => {
    const f = this.frame(); return f && this.canChange() ? suggestedMode(f.validacion, this.mode()) : null;
  });
  readonly summary = computed(() => this.report()?.resumen ?? this.frame()?.resumen);
  readonly canSave = computed(() => this.editable && canRegister(this.report()) && !!this.review().trim() && this.evidenceUrls().length > 0 && !this.busy());
  private scope?: IaScope;
  private abort = new AbortController();
  private generation = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private saveKey = '';
  private saveText = '';
  private destroyed = false;
  private lastPhoto?: Blob;
  private lastAcceptedBlob?: Blob;
  private videoStreak = 0;
  private videoFirstAt = 0;
  private videoLastFrame = -1;
  private rejectedVideoFrames = 0;

  ngOnChanges(): void {
    const next = { ambito: { ...this.ambito }, plantaId: this.plantaId };
    if (JSON.stringify(next) === JSON.stringify(this.scope)) {
      if (!this.editable) this.reset();
      return;
    }
    this.reset(); this.scope = next;
  }
  private current(g: number): boolean { return !this.destroyed && this.generation === g; }
  async chooseMode(mode: IaMode, reusePhoto = false): Promise<void> {
    if (!this.canChange() || this.mode() === mode) return;
    const photo = reusePhoto && this.source() === 'foto' ? this.lastPhoto : undefined;
    const g = this.generation; this.busy.set(true); this.operationLabel.set('Cambiando análisis');
    this.openLoading(g);
    try {
      await this.closeCurrent();
      if (!this.current(g)) return;
      this.clearCapture(); this.mode.set(mode);
      if (photo) {
        this.lastPhoto = photo;
        this.operationLabel.set('Analizando imagen');
        await this.allowLoadingPaint();
        if (!this.current(g)) return;
        await this.open();
        if (this.current(g)) {
          await this.analyze(photo, true, g);
          if (this.current(g) && canFinalize(this.frame())) await this.complete(g);
        }
      }
    } catch (error) { if (this.current(g)) this.message.set(this.error(error)); }
    finally { this.closeLoading(g); this.endOperation(g); }
  }
  async chooseSource(source: 'video'|'foto'): Promise<void> {
    if (!this.canChange() || this.source() === source) return;
    const g = this.generation; this.busy.set(true); this.operationLabel.set('Cambiando captura');
    this.openLoading(g);
    try {
      await this.closeCurrent();
      if (this.current(g)) { this.clearCapture(); this.source.set(source); }
    } catch (error) { if (this.current(g)) this.message.set(this.error(error)); }
    finally { this.closeLoading(g); if (this.current(g)) { this.busy.set(false); this.operationLabel.set(''); } }
  }
  private async closeCurrent(): Promise<void> {
    const id = this.session(), scope = this.scope;
    if (!id || !scope) return;
    try { await this.gateway.close(scope, id); }
    catch (error) {
      // Una sesión ya caducada no impide iniciar otra. Otros errores no descartan datos.
      if (!(error instanceof IaHttpError && error.status === 404 && (!error.code || error.code === 'analisis_no_disponible'))) throw error;
    }
  }
  private clearCapture(): void {
    this.closeRejection(); this.pause(); this.discardUnverifiedSession.set(false); this.session.set(''); this.frame.set(null); this.latestCompleted.set(false); this.lastPhoto = undefined;
    this.message.set(''); this.latency.set(0); this.lastAcceptedBlob = undefined; this.resetVideoStreak(); this.media?.clear();
  }
  private error(error: unknown): string {
    const status = error instanceof IaHttpError ? error.status : (error as {status?:number}|null)?.status;
    return errorMessage(status, error instanceof IaHttpError ? error.code : undefined);
  }
  private async open(): Promise<string> {
    if (this.session()) return this.session();
    if (!this.scope || !this.editable) throw new Error('Scope unavailable');
    const g = this.generation; const scope = this.scope;
    const id = await this.gateway.open(scope, this.mode(), this.abort.signal);
    if (!this.current(g)) { void this.gateway.close(scope,id).catch(() => {}); throw new Error('Session changed'); }
    this.session.set(id); return id;
  }
  async start(): Promise<void> {
    if (!this.editable || this.busy() || this.running() || this.report()) return;
    this.closeRejection();
    const g = this.generation; this.busy.set(true); this.message.set(''); this.operationLabel.set('Abriendo cámara');
    this.openLoading(g);
    try {
      // No reutilizar una sesión que Python autorizó sin evidencia suficiente.
      if (this.discardUnverifiedSession()) {
        await this.closeCurrent();
        if (!this.current(g)) return;
        this.clearCapture();
      }
      await this.media.start();
      if (!this.current(g) || !this.media.active()) return;
      this.preview.set(true);
      if (this.source() === 'video') { await this.open(); if (this.current(g)) this.running.set(true); }
    } catch (error) { if (this.current(g)) { this.media.stop(); this.preview.set(false); this.message.set(this.error(error)); } }
    finally { this.closeLoading(g); if (this.current(g)) { this.busy.set(false); this.operationLabel.set(''); if (this.running()) this.schedule(0); } }
  }
  pause(): void { this.rejectedVideoFrames = 0; this.resetVideoStreak(); this.running.set(false); if (this.timer !== undefined) clearTimeout(this.timer); this.media?.stop(); this.preview.set(false); }
  private schedule(delay: number): void { if (this.running()) this.timer = setTimeout(() => void this.tick(), delay); }
  private resetVideoStreak(): void { this.videoStreak = 0; this.videoFirstAt = 0; this.videoLastFrame = -1; }
  private endOperation(g: number): void {
    if (!this.current(g)) return;
    this.busy.set(false); this.operationLabel.set('');
    if (this.report() || this.rejectedUrl()) requestAnimationFrame(() => {
      if (!this.current(g) || this.busy()) return;
      if (this.report()) this.openResults();
      else if (this.rejected() && this.rejectedUrl()) this.openRejection();
    });
  }
  private async tick(): Promise<void> {
    if (!this.running() || !this.scope || this.busy()) return;
    const g = this.generation, started = performance.now(); this.busy.set(true); this.operationLabel.set('Analizando imagen');
    let backoff = 0;
    try {
      const blob = await this.media.capture(this.mode() === 'general' ? 1280 : 1024, .78);
      if (!this.current(g) || !this.running()) return;
      await this.analyze(blob, false, g);
      if (!this.current(g) || !this.running()) return;
      const f = this.frame();
      if (!canFinalize(f)) {
        this.resetVideoStreak();
        // Evita interrumpir la cámara por un desenfoque momentáneo.
        if (f && !f.validacion.aceptada && ++this.rejectedVideoFrames >= 3) {
          this.pause();
          this.recordRejection(blob);
        }
      } else if (f) {
        this.rejectedVideoFrames = 0;
        if (f.repetida || f.fotograma === this.videoLastFrame) return;
        const now = performance.now();
        if (!this.videoStreak) this.videoFirstAt = now;
        this.videoLastFrame = f.fotograma; this.videoStreak++;
        // La cámara conserva varias observaciones; no termina por un único fotograma.
        if (this.videoStreak >= 3 && now - this.videoFirstAt >= 700) {
          this.pause();
          this.operationLabel.set('Preparando resultados');
          this.openLoading(g);
          try { await this.complete(g); }
          finally { this.closeLoading(g); }
        }
      }
    } catch (error) {
      if (!this.current(g) || !this.running()) return;
      this.resetVideoStreak(); this.rejectedVideoFrames = 0;
      if (error instanceof IaHttpError && error.status === 429) { backoff = 1000; this.message.set(this.error(error)); }
      else { this.pause(); this.latestCompleted.set(false); this.media.clear(); this.message.set(this.error(error)); }
    } finally {
      if (this.current(g)) { this.endOperation(g); this.schedule(Math.max(80, 400 - (performance.now() - started), backoff)); }
    }
  }
  async takePhoto(file?: File): Promise<void> {
    if (!this.editable || this.busy() || this.report() || this.source() !== 'foto' || this.canFinish()) return;
    this.closeRejection();
    const g = this.generation; this.busy.set(true); this.latestCompleted.set(false); this.frame.set(null); this.message.set(''); this.operationLabel.set('Analizando imagen');
    this.openLoading(g);
    try {
      await this.allowLoadingPaint();
      if (!this.current(g)) return;
      const blob = file ? await this.media.photo(file) : await this.media.capture(1920, .90);
      if (!this.current(g)) return;
      this.pause();
      await this.closeCurrent();
      if (!this.current(g)) return;
      this.clearCapture(); this.lastPhoto = blob;
      await this.open();
      if (!this.current(g)) return;
      await this.analyze(blob, true, g);
      if (this.current(g) && canFinalize(this.frame())) await this.complete(g);
    } catch (error) { if (this.current(g)) { this.latestCompleted.set(false); this.media.clear(); this.message.set(this.error(error)); } }
    finally { this.closeLoading(g); this.endOperation(g); }
  }
  upload(event: Event): void { const input = event.target as HTMLInputElement; const file = input.files?.[0]; input.value = ''; if (file) void this.takePhoto(file); }
  private async analyze(blob: Blob, photo: boolean, g: number): Promise<void> {
    this.latestCompleted.set(false);
    const started = performance.now();
    const r = await this.gateway.frame(this.scope!, this.session(), blob, photo, this.abort.signal);
    if (!this.current(g)) return;
    this.latency.set(Math.round(performance.now()-started));
    if (isolatedGeneralOrgan(r, this.mode())) {
      // Estado local de presentación; no altera el informe ni el comprobante de Python.
      // La sesión se descarta completa para que su captura autorizada no se acumule.
      this.discardUnverifiedSession.set(true);
      this.pause(); this.lastAcceptedBlob = undefined;
      this.frame.set({ ...r, validacion: { ...r.validacion,
        aceptada: false, codigo: 'confianza_insuficiente', codigo_normalizado: 'confianza_insuficiente',
        modo_sugerido: null }, acciones: { puede_finalizar: false, puede_registrar: false } });
      this.recordRejection(blob);
      this.message.set(''); this.latestCompleted.set(true);
      try {
        await this.closeCurrent();
        if (this.current(g)) this.session.set('');
      } catch {
        // Si no se pudo cerrar, start/chooseMode/takePhoto vuelven a exigir el cierre.
        // El estado local permanece rechazado y no habilita finalizar ni guardar.
        console.debug('[IA] Sesión no validada pendiente de cierre');
      }
      return;
    }
    this.frame.set(r);
    if (!r.validacion.aceptada) {
      this.media.clear();
      if (photo) this.recordRejection(blob);
      this.message.set('');
      this.latestCompleted.set(true);
      return;
    }
    this.lastAcceptedBlob = blob;
    this.message.set('');
    const boxes = r.validacion.aceptada ? r.organos.filter(o => !!o.caja).map(o => ({ caja: o.caja!, etiqueta: `${o.organo_nombre ?? this.organNames[o.organo] ?? 'Órgano'} ${o.id}`, alerta: false })) : [];
    if (r.validacion.aceptada) boxes.push(...r.detecciones.filter(d => d.clase !== 'healthy' && d.compatible !== false).map(d => ({ caja: d.caja, etiqueta: `${d.nombre} ${percentText(d.confianza_pct, d.confianza)}`, alerta: true })));
    // La fotografía válida o rechazada se muestra exclusivamente en su modal.
    if (!photo) {
      try { await this.media.draw(blob, r.ancho, r.alto, boxes); }
      catch { if (this.current(g)) this.media.clear(); }
    }
    if (this.current(g)) this.latestCompleted.set(true);
  }
  private openLoading(g: number): void {
    const dialog = this.loadingDialog?.nativeElement;
    if (this.current(g) && dialog?.isConnected && !dialog.open) dialog.showModal();
  }
  private closeLoading(g: number): void {
    if (this.current(g)) this.loadingDialog?.nativeElement.close();
  }
  private async allowLoadingPaint(): Promise<void> {
    if (typeof requestAnimationFrame !== 'function' || document.visibilityState !== 'visible') return;
    // Dar al navegador oportunidad de pintar antes de decodificar la imagen.
    await new Promise<void>(resolve => {
      const fallback = setTimeout(resolve, 80);
      requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(fallback); resolve(); }));
    });
  }
  private recordRejection(blob: Blob): void {
    this.closeRejection();
    this.rejectedUrl.set(URL.createObjectURL(blob));
    this.media.clear();
  }
  private openRejection(): void {
    const dialog = this.rejectionDialog?.nativeElement;
    if (!this.busy() && this.rejected() && this.rejectedUrl() && dialog?.isConnected && !dialog.open) dialog.showModal();
  }
  closeRejection(): void {
    this.rejectionDialog?.nativeElement.close();
    const url = this.rejectedUrl();
    if (url) URL.revokeObjectURL(url);
    this.rejectedUrl.set('');
  }
  retryRejection(): void {
    this.closeRejection();
    if (this.source() === 'foto') this.fileInput?.nativeElement.click();
    else void this.start();
  }
  retryMode(mode: IaMode): void {
    this.closeRejection();
    void this.chooseMode(mode, true);
  }
  openResults(): void {
    const dialog = this.resultsDialog?.nativeElement;
    if (!this.editable || !this.report() || this.busy() || !dialog || dialog.open) return;
    dialog.showModal();
  }
  closeResults(): void {
    if (this.busy()) return;
    this.resultsDialog?.nativeElement.close();
  }
  // Acción de recuperación o revisión anticipada de cámara; fotografía finaliza sola.
  async finish(): Promise<void> {
    if (!this.scope || !this.canFinish()) return;
    this.pause(); const g = this.generation; this.busy.set(true); this.operationLabel.set('Preparando resultados');
    this.openLoading(g);
    try { await this.complete(g); }
    finally { this.closeLoading(g); this.endOperation(g); }
  }
  private addEvidence(blob: Blob): void {
    if (this.evidenceFiles.length >= 5 || !blob.size) return;
    const file = new File([blob], `analisis-${this.evidenceFiles.length + 1}.jpg`, {type:'image/jpeg'});
    this.evidenceFiles.push(file);
    this.evidenceUrls.update(urls => [...urls, URL.createObjectURL(file)]);
  }
  private async complete(g: number): Promise<void> {
    if (!this.scope || !this.current(g) || !canFinalize(this.frame())) return;
    const scope = this.scope, id = this.session(), signal = this.abort.signal;
    this.operationLabel.set('Preparando resultados');
    try {
      // /finalizar sigue siendo obligatorio: entrega el informe firmado para Spring.
      const r = await this.gateway.finish(scope, id, signal);
      if (!this.current(g)) return;
      if (!canRegister(r)) { this.message.set('Realice una captura válida.'); return; }
      this.report.set(r); this.review.set(this.useCase.draft(r)); this.message.set(''); this.saveError.set(''); this.selectedEvidence.set(0);
      if (this.source() === 'foto' && this.lastAcceptedBlob) {
        // Es exactamente el JPEG enviado a Python, incluso sin enfermedad detectada.
        this.addEvidence(this.lastAcceptedBlob);
      } else {
        for (const ev of r.evidencias) {
          try {
            const blob = await this.gateway.evidence(scope, id, ev.fotograma, signal);
            if (this.current(g)) this.addEvidence(blob);
          } catch { if (!this.current(g)) return; }
        }
        if (this.current(g) && !this.evidenceUrls().length && this.lastAcceptedBlob) {
          this.addEvidence(this.lastAcceptedBlob);
        }
      }
    } catch (error) { if (this.current(g)) this.message.set(this.error(error)); }
  }
  async save(): Promise<void> {
    if (!this.editable || !this.canSave() || !this.scope) return;
    const g = this.generation, report = this.report()!, text = this.review().trim();
    if (this.saveText !== text || !this.saveKey) { this.saveKey = this.keys.create(); this.saveText = text; }
    this.busy.set(true); this.saveError.set(''); this.operationLabel.set('Guardando evaluación');
    try {
      const scope = this.scope;
      const files = [...this.evidenceFiles];
      if (!files.length) throw new Error('No hay una imagen del análisis para guardar.');
      const ids = await this.attachmentUploads.upload(scope.ambito, files, this.evidenceUploadKeys, 'IA');
      if (!this.current(g)) return;
      this.operationLabel.set('Guardando evaluación');
      await this.gateway.save(scope, report, text, this.saveKey, ids);
      if (this.current(g)) {
        const plantaId = this.scope.plantaId;
        this.toast.success('Evaluación guardada en Comentarios.');
        this.reset(); this.registered.emit(plantaId);
      }
    } catch (error) { if (this.current(g)) this.alerts.openOnce({tone:'warning',title:'No se pudo guardar la evaluación',message:error instanceof Error&&!(error as {status?:number}).status?error.message:this.error(error),confirmLabel:'Entendido'}); }
    finally { if (this.current(g)) { this.busy.set(false); this.operationLabel.set(''); } }
  }
  async cancel(): Promise<void> {
    if (this.busy() || !this.editable) return;
    const g = this.generation;
    // Detener el video antes de abrir la confirmación, evitando una captura concurrente.
    this.pause();
    if (this.session() && ((this.frame()?.resumen.fotogramas_autorizados ?? 0) > 0 || this.report())) {
      const r = await this.confirm.show({title:'Descartar análisis',message:'El resultado no guardado se perderá.',confirmLabel:'Descartar',tone:'warning'});
      if (!r.confirmed || !this.current(g) || this.busy()) return;
    }
    this.busy.set(true); this.operationLabel.set('Cancelando análisis');
    this.openLoading(g);
    try {
      await this.closeCurrent();
      if (this.current(g)) { this.session.set(''); this.reset(); }
    } catch (error) {
      if (this.current(g)) { if (this.report()) this.alerts.openOnce({tone:'warning',title:'No se pudo cancelar el análisis',message:this.error(error),confirmLabel:'Entendido'}); else this.message.set(this.error(error)); }
    } finally { this.closeLoading(g); if (this.current(g)) { this.busy.set(false); this.operationLabel.set(''); } }
  }
  private reset(): void {
    this.loadingDialog?.nativeElement.close(); this.closeRejection();
    this.resultsDialog?.nativeElement.close(); this.selectedEvidence.set(0); this.saveError.set('');
    const id = this.session(), scope = this.scope; this.generation++; this.abort.abort(); this.abort = new AbortController(); this.pause();
    if (id && scope) void this.gateway.close(scope,id).catch(() => console.debug('[IA] Sesión pendiente de caducidad'));
    for (const url of this.evidenceUrls()) URL.revokeObjectURL(url);
    this.evidenceFiles = []; this.evidenceUploadKeys.clear();
    this.evidenceUrls.set([]); this.discardUnverifiedSession.set(false); this.session.set(''); this.frame.set(null); this.latestCompleted.set(false); this.report.set(null); this.review.set(''); this.message.set(''); this.busy.set(false); this.operationLabel.set(''); this.lastPhoto = undefined; this.lastAcceptedBlob = undefined; this.resetVideoStreak(); this.latency.set(0); this.saveKey=''; this.saveText=''; this.media?.clear();
  }
  ngOnDestroy(): void { this.destroyed = true; this.reset(); }
}
