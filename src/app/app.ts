import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationCancellationCode, NavigationEnd, NavigationError, NavigationSkipped, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { RenderAvailabilityService } from './core/availability/render-availability.service';
import { RenderLoaderComponent } from './core/availability/render-loader';
import { AppAlertComponent } from './shared/feedback/app-alert/app-alert';
import { DialogHierarchyService } from './shared/feedback/dialog-lifecycle/dialog-hierarchy.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RenderLoaderComponent, AppAlertComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  readonly availability = inject(RenderAvailabilityService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly initialNavigationPendingSignal = signal<boolean>(this.availability.enabled && !this.availability.preview());
  private readonly initialNavigationFailedSignal = signal<boolean>(false);
  private readonly initialMask = !this.availability.hasFreshConfirmation();
  readonly initialNavigationPending = this.initialNavigationPendingSignal.asReadonly();
  readonly initialNavigationFailed = this.initialNavigationFailedSignal.asReadonly();
  readonly showLoading = computed(() => !this.availability.preview() && (this.availability.blocking() ||
    (this.initialNavigationPending() && this.initialMask)));
  private fallbackRequested = false;

  constructor() {
    inject(DialogHierarchyService).start();
    // El router se inicia manualmente en DEV y PROD.
    if (!this.availability.enabled) { this.router.initialNavigation(); return; }
    // No mostrar una ruta intermedia: mantener la máscara inicial hasta resolver sesión, guards y redirecciones.
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(event => {
      if (event instanceof NavigationStart && this.availability.preview() &&
          !/^\/dev\/loading\/?$/.test(event.url.split(/[?#]/)[0])) {
        this.availability.leavePreview();
      }
      if (!this.initialNavigationPending()) return;
      if (event instanceof NavigationEnd) {
        this.initialNavigationPendingSignal.set(false);
        return;
      }
      if (event instanceof NavigationCancel &&
          (event.code === NavigationCancellationCode.Redirect ||
           event.code === NavigationCancellationCode.SupersededByNewNavigation)) return;
      if (event instanceof NavigationError || event instanceof NavigationCancel || event instanceof NavigationSkipped) {
        this.resolveInitialNavigationFailure();
      }
    });
    // Vista previa directa de DEV, independiente del estado de localhost.
    if (this.availability.preview()) { this.router.initialNavigation(); return; }
    // Reutilizar un UP vigente o esperar uno real antes de navegar en ambos ambientes.
    this.availability.ensureReady(false, this.initialMask).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.router.initialNavigation(),
    });
  }

  private resolveInitialNavigationFailure(): void {
    if (this.fallbackRequested) { this.showInitialNavigationFailure(); return; }
    this.fallbackRequested = true;
    void Promise.resolve().then(() => {
      if (!this.initialNavigationPending()) return;
      return this.router.navigateByUrl('/service-unavailable', { replaceUrl: true });
    }).then(success => {
      if (success === false && this.initialNavigationPending()) this.showInitialNavigationFailure();
    }).catch(() => this.showInitialNavigationFailure());
  }

  private showInitialNavigationFailure(): void {
    if (!this.initialNavigationPending()) return;
    this.initialNavigationFailedSignal.set(true);
    this.initialNavigationPendingSignal.set(false);
  }

  reload(): void { window.location.reload(); }
}
