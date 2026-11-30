import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, effect, inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  BehaviorSubject, Observable, NEVER, catchError, defer, exhaustMap, filter, finalize,
  firstValueFrom, fromEvent, map, of, shareReplay, switchMap, take, takeUntil, tap, timeout, timer,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import { AccessStore } from '../access/access.store';
import { SessionStore } from '../session/session.store';
import { healthDelay, isFreshHealthConfirmation, isUpResponse } from './render-availability.policy';

const RETRY_MS = 5_000;
const PROBE_TIMEOUT_MS = 25_000;
const HEALTH_PATH = '/actuator/health/readiness';

@Injectable({ providedIn: 'root' })
export class RenderAvailabilityService {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly session = inject(SessionStore);
  private readonly access = inject(AccessStore);
  // Mismo flujo en ambos ambientes; la URL se obtiene del environment activo.
  readonly enabled: boolean = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly previewSignal = signal<boolean>(this.enabled && !environment.production &&
    /^\/dev\/loading\/?$/.test(this.document.defaultView?.location.pathname ?? ''));
  readonly preview = this.previewSignal.asReadonly();
  private readonly api = environment.apiBaseUrl.replace(/\/+$/, '');
  private readonly storageKey = `desco.render.last-up.v2:${this.api}`;
  private readonly lastUpSignal = signal<number | null>(this.restoreConfirmation());
  private readonly initialReadySignal = signal<boolean>(!this.enabled || this.lastUpSignal() !== null);
  private readonly blockingSignal = signal<boolean>(this.enabled && this.lastUpSignal() === null);
  private readonly visibleSignal = signal<boolean>(!this.document.hidden);
  private readonly visibility = new BehaviorSubject<boolean>(this.visibleSignal());
  readonly initialReady = this.initialReadySignal.asReadonly();
  readonly blocking = this.blockingSignal.asReadonly();
  private pageHidden = false;
  private flight: Observable<void> | null = null;

  constructor() {
    if (!this.enabled) return;
    const onVisibility = () => this.updateVisibility(!this.document.hidden && !this.pageHidden);
    const onPageHide = () => { this.pageHidden = true; this.updateVisibility(false); };
    const onPageShow = () => { this.pageHidden = false; this.updateVisibility(!this.document.hidden); };
    const onOffline = () => this.recheckAfterFailure();
    const onOnline = () => {
      if (!this.preview() && this.visibleSignal() && !this.hasFreshConfirmation()) this.startRecovery();
    };
    this.document.addEventListener('visibilitychange', onVisibility);
    const win = this.document.defaultView;
    win?.addEventListener('pagehide', onPageHide);
    win?.addEventListener('pageshow', onPageShow);
    win?.addEventListener('offline', onOffline);
    win?.addEventListener('online', onOnline);
    this.destroyRef.onDestroy(() => {
      this.document.removeEventListener('visibilitychange', onVisibility);
      win?.removeEventListener('pagehide', onPageHide);
      win?.removeEventListener('pageshow', onPageShow);
      win?.removeEventListener('offline', onOffline);
      win?.removeEventListener('online', onOnline);
      this.visibility.complete();
    });

    // El contador se calcula desde el último UP real, no desde cada login o navegación.
    // No hay keepalive periódico antes de recuperar el contexto autenticado ni en pestañas ocultas.
    effect(onCleanup => {
      const ready = this.initialReady();
      const visible = this.visibleSignal();
      const active = this.hasActiveSession();
      const lastUp = this.lastUpSignal();
      if (this.preview() || !ready || !visible || !active) return;
      const subscription = timer(healthDelay(lastUp, Date.now())).pipe(
        filter(() => this.hasActiveSession() && this.visibleSignal()),
        switchMap(() => this.ensureReady(true)),
      ).subscribe();
      onCleanup(() => subscription.unsubscribe());
    });
  }

  private hasActiveSession(): boolean {
    if (!this.session.authenticated() || !this.access.loaded()) return false;
    const expiresAt = this.session.tokens()?.refreshTokenExpiresAt;
    const expiry = expiresAt ? Date.parse(expiresAt) : NaN;
    return !Number.isFinite(expiry) || expiry > Date.now();
  }

  hasFreshConfirmation(): boolean {
    return !this.enabled || isFreshHealthConfirmation(this.lastUpSignal(), Date.now());
  }

  private restoreConfirmation(): number | null {
    if (!this.enabled) return null;
    try {
      const value = this.document.defaultView?.sessionStorage.getItem(this.storageKey);
      const timestamp = value ? Number(value) : null;
      if (isFreshHealthConfirmation(timestamp, Date.now())) return timestamp;
      this.document.defaultView?.sessionStorage.removeItem(this.storageKey);
    } catch { /* El almacenamiento puede estar bloqueado: se usará memoria. */ }
    return null;
  }

  private confirmUp(): void {
    const now = Date.now();
    try { this.document.defaultView?.sessionStorage.setItem(this.storageKey, String(now)); }
    catch { /* La aplicación sigue funcionando si sessionStorage no está disponible. */ }
    this.lastUpSignal.set(now);
    this.initialReadySignal.set(true);
    this.blockingSignal.set(false);
  }

  private invalidateConfirmation(): void {
    try { this.document.defaultView?.sessionStorage.removeItem(this.storageKey); }
    catch { /* También se invalida el estado en memoria. */ }
    this.lastUpSignal.set(null);
    this.blockingSignal.set(true);
  }

  /** Solo solicitudes hacia Spring Boot, nunca hacia IA, Cloudinary u otros orígenes. */
  isBackendRequest(url: string): boolean {
    if (!this.enabled) return false;
    try {
      const target = new URL(url, this.document.baseURI);
      const base = new URL(this.api, this.document.baseURI);
      const prefix = base.pathname.replace(/\/+$/, '');
      const path = target.pathname;
      return target.origin === base.origin &&
        (path === prefix || path.startsWith(prefix + '/')) &&
        path !== prefix + HEALTH_PATH;
    } catch { return false; }
  }

  /** Una única verificación compartida. Los controles periódicos son silenciosos hasta un DOWN. */
  ensureReady(force = false, showImmediately = false): Observable<void> {
    if (!this.enabled) return of(undefined);
    return defer(() => {
      if (this.flight) {
        if (showImmediately && !this.initialReady()) this.blockingSignal.set(true);
        return this.flight;
      }
      if (!force && this.hasFreshConfirmation()) return of(undefined);
      // Tras el primer UP, solo un sondeo fallido puede activar el loading.
      if (!this.initialReady()) this.blockingSignal.set(true);
      const check = this.visibility.pipe(
        switchMap(visible => visible ? timer(0, RETRY_MS).pipe(exhaustMap(() => this.probe())) : NEVER),
        tap(up => { if (!up) this.invalidateConfirmation(); }),
        filter(up => up),
        take(1),
        tap(() => this.confirmUp()),
        map(() => undefined),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => { this.flight = null; }),
        // Un cambio de ruta o de sesión no cancela una recuperación ya iniciada.
        // Al ocultar la pestaña, visibility cancela el fetch y pausa los reintentos.
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.flight = check;
      return check;
    });
  }

  /** Los SSE usan el mismo control sin interferir con su AbortSignal. */
  waitForConnection(abort: AbortSignal): Promise<void> {
    if (abort.aborted) return Promise.reject(new DOMException('Solicitud cancelada', 'AbortError'));
    return firstValueFrom(this.ensureReady().pipe(takeUntil(fromEvent(abort, 'abort'))));
  }

  /** No se reenvía la solicitud fallida: solo se recupera la disponibilidad. */
  recheckAfterFailure(): void {
    if (!this.enabled || this.preview()) return;
    // Un error funcional, de integración o de transporte no prueba por sí solo un DOWN.
    // La primera comprobación es silenciosa; el sondeo decide si se bloquea la UI.
    if (this.visibleSignal()) this.startRecovery();
  }

  /** La vista previa no consulta el backend. Al salir, se restablece la barrera normal. */
  leavePreview(): void {
    if (!this.preview()) return;
    this.previewSignal.set(false);
    if (!this.hasFreshConfirmation()) this.startRecovery();
  }

  private startRecovery(): void {
    if (this.flight || this.preview()) return;
    this.ensureReady(true).pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  private updateVisibility(visible: boolean): void {
    this.visibleSignal.set(visible);
    if (this.visibility.value !== visible) this.visibility.next(visible);
    if (!visible || this.preview()) return;
    if (!this.hasFreshConfirmation()) {
      this.startRecovery();
    }
  }

  private probe(): Observable<boolean> {
    return new Observable<boolean>(subscriber => {
      const controller = new AbortController();
      // Sin JWT, interceptores, cookies ni caché; no se acepta una página HTML de Render como UP.
      void fetch(this.api + HEALTH_PATH, {
        method: 'GET', cache: 'no-store', credentials: 'omit', signal: controller.signal,
      }).then(async response => response.status === 200 && isUpResponse(response.status, await response.json()))
        .then(up => {
          if (!subscriber.closed) { subscriber.next(up); subscriber.complete(); }
        }).catch(() => {
          if (!subscriber.closed) { subscriber.next(false); subscriber.complete(); }
        });
      return () => controller.abort();
    }).pipe(timeout(PROBE_TIMEOUT_MS), catchError(() => of(false)));
  }
}
