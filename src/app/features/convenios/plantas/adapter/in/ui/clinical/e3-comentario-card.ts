import {CommonModule} from '@angular/common';
import {AfterViewInit,ChangeDetectionStrategy,Component,ElementRef,Input,OnChanges,OnDestroy,inject,signal} from '@angular/core';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faCommentDots,faFileLines,faImage,faSeedling} from '@fortawesome/free-solid-svg-icons';
import {Subscription,finalize} from 'rxjs';
import {LocalDocumentApiService} from '../../../../../../../shared/files/local-document-api.service';
import {ProtectedFileViewerComponent} from '../../../../../../../shared/files/protected-file-viewer/protected-file-viewer';
import {AppAlertService} from '../../../../../../../shared/feedback/app-alert/app-alert.service';
import {IA_MODES} from '../../../../domain/inteligencia.model';
import type {ComentarioE3,ComentarioArchivoE3} from './e3-clinical.service';

@Component({selector:'app-e3-comentario-card',standalone:true,imports:[CommonModule,FaIconComponent,ProtectedFileViewerComponent],
 templateUrl:'./e3-comentario-card.html',styleUrl:'./e3-comentario-card.css',changeDetection:ChangeDetectionStrategy.OnPush})
export class E3ComentarioCardComponent implements OnChanges,AfterViewInit,OnDestroy {
 @Input({required:true}) comentario!:ComentarioE3;
 private readonly api=inject(LocalDocumentApiService);private readonly alerts=inject(AppAlertService);
 private readonly host=inject(ElementRef<HTMLElement>);
 readonly modes=IA_MODES;readonly commentIcon=faCommentDots;readonly fileIcon=faFileLines;readonly imageIcon=faImage;readonly plantIcon=faSeedling;
 readonly thumbnail=signal<string|null>(null);readonly viewing=signal<{file:ComentarioArchivoE3;blob:Blob}|null>(null);
 readonly opening=signal(false);
 private observer?:IntersectionObserver;private thumbSub?:Subscription;private viewSub?:Subscription;
 private visible=false;private thumbId=0;private thumbBlob?:Blob;
 get files(){return this.comentario.archivos??[];}
 get cover(){return this.files.find(f=>this.isImage(f));}
 isImage(f:ComentarioArchivoE3){return ['image/jpeg','image/png','image/webp'].includes(f.mimeType);}
 ngOnChanges(){if(this.visible)this.loadCover();}
 ngAfterViewInit(){
  if(typeof IntersectionObserver==='undefined'){this.visible=true;this.loadCover();return;}
  this.observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){this.visible=true;this.observer?.disconnect();this.loadCover();}},{rootMargin:'160px'});
  this.observer.observe(this.host.nativeElement);
 }
 private loadCover(){
  const file=this.cover;if(this.thumbId===(file?.archivoId??0))return;
  this.thumbSub?.unsubscribe();this.releaseCover();this.thumbId=file?.archivoId??0;
  if(file)this.thumbSub=this.api.content(file.archivoId).subscribe({next:blob=>{
   this.thumbBlob=blob;this.thumbnail.set(URL.createObjectURL(blob));
  },error:()=>this.releaseCover()});
 }
 private releaseCover(){const url=this.thumbnail();if(url)URL.revokeObjectURL(url);this.thumbnail.set(null);this.thumbBlob=undefined;}
 open(file:ComentarioArchivoE3){
  if(this.opening()||this.viewing())return;
  if(file.archivoId===this.thumbId&&this.thumbBlob){this.viewing.set({file,blob:this.thumbBlob});return;}
  this.opening.set(true);this.viewSub=this.api.content(file.archivoId).pipe(finalize(()=>this.opening.set(false))).subscribe({
   next:blob=>this.viewing.set({file,blob}),error:()=>this.alerts.openOnce({tone:'warning',title:'Archivo no disponible',message:'No se pudo abrir el archivo.',confirmLabel:'Entendido'})});
 }
 ngOnDestroy(){this.observer?.disconnect();this.thumbSub?.unsubscribe();this.viewSub?.unsubscribe();this.releaseCover();}
}
