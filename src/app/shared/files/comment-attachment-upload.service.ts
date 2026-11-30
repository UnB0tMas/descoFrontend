import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { LocalDocumentApiService } from './local-document-api.service';
import { IdempotencyKeyService } from '../../core/http/services/idempotency-key.service';

export interface CommentAttachmentScope { uotId:number; predioId:number; }
@Injectable({providedIn:'root'})
export class CommentAttachmentUploadService {
 private readonly api=inject(LocalDocumentApiService);
 private readonly keys=inject(IdempotencyKeyService);
 async upload(scope:CommentAttachmentScope, files:readonly File[], pending:Map<File,string>, source:'MANUAL'|'IA'):Promise<number[]> {
  if(files.length>5)throw new Error('Puede adjuntar hasta cinco archivos.');
  if(files.some(f=>!f.size||f.size>6*1024*1024))throw new Error('Cada archivo debe pesar como máximo 6 MB.');
  const ids:number[]=[];
  for(const file of files){
   let key=pending.get(file);if(!key){key=this.keys.create();pending.set(file,key);}
   const result=await firstValueFrom(this.api.upload({uotId:scope.uotId,file,
    category:file.type.startsWith('image/')?'FOTOGRAFIA':'DOCUMENTO',
    description:source==='IA'?'Captura de análisis inteligente':'Adjunto de comentario de planta',
    linkType:'PREDIO',linkId:scope.predioId,idempotencyKey:key}).pipe(timeout(60000)));
   const id=result?.archivoId;
   if(typeof id!=='number'||!Number.isSafeInteger(id)||id<=0)throw new Error('No se pudo almacenar el archivo.');
   ids.push(id);
  }
  return ids;
 }
}
