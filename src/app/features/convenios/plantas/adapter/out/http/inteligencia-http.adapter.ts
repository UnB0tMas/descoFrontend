import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { BASE_PATH } from '../../../../../../infrastructure/openapi/generated';
import { environment } from '../../../../../../../environments/environment';
import type { IaGateway } from '../../../application/port/inteligencia.gateway';
import type { IaScope, IaMode, IaFrame, IaReport, IaHistory } from '../../../domain/inteligencia.model';
interface Envelope<T> { exitoso: boolean; datos: T; }
interface Ticket { token: string; expiraEn: number; modoConexion: 'local' | 'external'; }
export class IaHttpError extends Error {
  constructor(readonly status: number, readonly code?: string, readonly action?: string) { super('IA request failed'); }
}

@Injectable()
export class InteligenciaHttpAdapter implements IaGateway {
  private readonly http = inject(HttpClient);
  private readonly api = inject(BASE_PATH).replace(/\/$/, '');
  private ticket?: Ticket;
  private ticketScope = '';
  private base(s: IaScope) { return `${this.api}/api/v1/apappss/plantas/${s.plantaId}/inteligencia`; }
  private params(s: IaScope) {
    const a = s.ambito;
    let p = new HttpParams().set('uotId', a.uotId).set('convenioId', a.convenioId).set('predioId', a.predioId);
    if (a.parcelaCultivoId) p = p.set('parcelaCultivoId', a.parcelaCultivoId);
    return p;
  }
  private unwrap<T>(r: Envelope<T>): T { if (!r.exitoso) throw new Error('Operation failed'); return r.datos; }
  private async authorization(s: IaScope): Promise<Ticket> {
    const key = this.base(s) + '?' + this.params(s).toString();
    if (!this.ticket || this.ticketScope !== key || this.ticket.expiraEn * 1000 < Date.now() + 30000) {
      const result = await firstValueFrom(this.http.post<Envelope<Ticket>>(`${this.base(s)}/acceso`, {}, { params: this.params(s), transferCache: false }).pipe(timeout(15000)));
      this.ticket = this.unwrap(result); this.ticketScope = key;
    }
    return this.ticket;
  }
  private iaBase(ticket: Ticket): string {
    if (ticket.modoConexion === 'external') return environment.production ? environment.iaBaseUrl : '/ia-remota';
    if (ticket.modoConexion === 'local' && !environment.production) return environment.iaBaseUrl;
    throw new IaHttpError(503, 'IA_NO_DISPONIBLE');
  }
  private async request(s: IaScope, path: string, method: string, signal: AbortSignal, body?: Blob | string, retry = true): Promise<Response> {
    const ticket = await this.authorization(s);
    const token = ticket.token;
    const base = this.iaBase(ticket);
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const started = performance.now();
    console.info('[IA] Inicio', method, path.split('?')[0]);
    // Sin interceptores DESCO: solo se envía la credencial limitada a IA.
    const local = new AbortController();
    const abort = () => local.abort(); signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 60000);
    try {
      const r = await fetch(`${base}/api${path}`, { method, signal: local.signal, cache: 'no-store', credentials: 'omit',
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': typeof body === 'string' ? 'application/json' : body.type } : {}) }, body });
      console.info('[IA] Resultado', method, path.split('?')[0], r.status, Math.round(performance.now() - started), 'ms', r.headers.get('X-IA-Correlation'));
      if (!r.ok) {
        const data = await r.json().catch(() => null) as { codigo?: unknown; accion_sugerida?: unknown } | null;
        const code = typeof data?.codigo === 'string' ? data.codigo : undefined;
        const action = typeof data?.accion_sugerida === 'string' ? data.accion_sugerida : undefined;
        if (r.status === 401) {
          if (this.ticket?.token === token) this.ticket = undefined;
          if (retry && !signal.aborted) return await this.request(s, path, method, signal, body, false);
        }
        console.warn('[IA] Operación rechazada', r.status, code, r.headers.get('X-IA-Correlation'));
        throw new IaHttpError(r.status, code, action);
      }
      return r;
    } catch (error) { console.warn('[IA] Solicitud no completada', method, path.split('?')[0]); throw error; }
    finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
  }
  async open(s: IaScope, mode: IaMode, signal: AbortSignal) { const r = await this.request(s, '/sesiones', 'POST', signal, JSON.stringify({ modo: mode })); return ((await r.json()) as { id: string }).id; }
  async frame(s: IaScope, id: string, blob: Blob, photo: boolean, signal: AbortSignal): Promise<IaFrame> {
    const data: IaFrame = await (await this.request(s, `/sesiones/${id}/fotogramas?fuente=${photo ? 'foto' : 'video'}`, 'POST', signal, blob)).json();
    console.info('[IA] Evaluación', { fotograma: data.fotograma, aceptada: data.validacion.aceptada, organos: data.organos.length, hallazgos: data.detecciones.length, bytes: blob.size, inferenciaMs: data.latencia_ms });
    return data;
  }
  async finish(s: IaScope, id: string, signal: AbortSignal): Promise<IaReport> { return (await this.request(s, `/sesiones/${id}/finalizar`, 'POST', signal)).json(); }
  async evidence(s: IaScope, id: string, frame: number, signal: AbortSignal): Promise<Blob> { return (await this.request(s, `/sesiones/${id}/evidencias/${frame}`, 'GET', signal)).blob(); }
  async close(s: IaScope, id: string): Promise<void> { await this.request(s, `/sesiones/${id}`, 'DELETE', new AbortController().signal); }
  async history(s: IaScope): Promise<IaHistory[]> { const r = await firstValueFrom(this.http.get<Envelope<{ items: IaHistory[] }>>(this.base(s), { params: this.params(s), transferCache: false }).pipe(timeout(15000))); return this.unwrap(r).items ?? []; }
  async save(s: IaScope, report: IaReport, review: string, key: string, archivoIds: number[] = []): Promise<void> {
    this.unwrap(await firstValueFrom(this.http.post<Envelope<unknown>>(this.base(s), { comprobante: report.comprobante, resultado: review, archivoIds }, { params: this.params(s), headers: new HttpHeaders({ 'X-Idempotency-Key': key }) }).pipe(timeout(30000))));
  }
}
