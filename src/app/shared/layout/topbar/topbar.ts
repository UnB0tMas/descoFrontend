import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Output,
  computed,
  inject,
  DestroyRef,
  effect,
  PLATFORM_ID,
  HostListener,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AppNotification, NotificationCenterStore, NotificationInput } from '../../../core/notifications/notification-center.store';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PermissionService } from '../../../core/access/permission.service';
import { ExcelJob, ExcelReportService } from '../../../features/reportes-control/reportes/adapter/out/http/excel-report.service';
import { ReportJobEventService } from '../../../features/reportes-control/reportes/application/service/report-job-event.service';
import { EspecialJob, EspecialReportService } from '../../../features/reportes-control/dashboard/adapter/in/ui/pages/dashboard-bi/apappss-insights.service';
import { ToastService } from '../../feedback/toast-center/toast.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
  faBars,
  faChevronDown,
  faCircleUser,
  faClockRotateLeft,
  faDisplay,
  faMoon,
  faShieldHalved,
  faSun,
  faBell,
  faFileExcel,
  faEnvelope,
  faCircleExclamation,
  faCheckDouble,
  faDownload,
  faChevronRight,
} from '@fortawesome/free-solid-svg-icons';

import { AccessStore } from '../../../core/access/access.store';
import { UotContextStore } from '../../../features/uot/state/uot-context.store';
import { ThemeService } from '../../../core/ui/theme.service';
import { UotContextSwitcherComponent } from '../../../features/uot/adapter/in/ui/components/uot-context-switcher/uot-context-switcher';
import { BreadcrumbComponent } from '../breadcrumb/breadcrumb';

@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [
    RouterLink,
    DatePipe,
    FaIconComponent,
    BreadcrumbComponent,
    UotContextSwitcherComponent,
  ],
  templateUrl: './topbar.html',
  styleUrl: './topbar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopbarComponent {
  readonly excel = inject(ExcelReportService);
  readonly especiales = inject(EspecialReportService);
  readonly perms = inject(PermissionService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly uot = inject(UotContextStore);
  private readonly events = inject(ReportJobEventService);
  private readonly reportScope = signal('');
  readonly notifications = inject(NotificationCenterStore);
  private readonly router = inject(Router);
  readonly notificationsOpen = signal(false);
  readonly documentIcon = faEnvelope;
  readonly alertIcon = faCircleExclamation;
  readonly readIcon = faCheckDouble;
  readonly downloadIcon = faDownload;
  readonly openIcon = faChevronRight;
  readonly bellIcon = faBell;
  readonly excelIcon = faFileExcel;
  private readonly accessStore = inject(AccessStore);
  readonly theme = inject(ThemeService);

  @Output() menuToggle = new EventEmitter<void>();

  readonly menuIcon = faBars;
  readonly userIcon = faCircleUser;
  readonly sessionsIcon = faClockRotateLeft;
  readonly devicesIcon = faDisplay;
  readonly securityIcon = faShieldHalved;
  readonly chevronIcon = faChevronDown;
  readonly lightIcon = faSun;
  readonly darkIcon = faMoon;
  readonly user = this.accessStore.user;
  readonly mostrarReportes = computed(() => this.perms.has('REPORTES_CONTROL_VER') && this.perms.has('REPORTES_LISTAR'));
  private readonly reportContext = computed(() => {
    const session = this.accessStore.user()?.sesionPublicaId;
    const scope = this.notifications.scope();
    return this.mostrarReportes() && this.uot.isSpecific() && scope && session ? `${scope}:${session}` : '';
  });
  readonly visibleNotifications = computed(() => this.notifications.items().filter(item =>
    item.category !== 'reportes' || this.mostrarReportes()));
  readonly unreadCount = computed(() => this.visibleNotifications().filter(item => !item.read).length);
  constructor() {
    void this.events;
    effect((onCleanup) => {
      const context = this.reportContext();
      if (!isPlatformBrowser(this.platformId)) return;
      untracked(() => {
        this.reportScope.set('');
        this.excel.trabajos.set([]);
        this.especiales.trabajos.set([]);
        if (!context) return;
        this.reportScope.set(context);
        // Recupera trabajos activos al ingresar o cambiar de ámbito.
        const excelRequest = this.excel.actualizar().pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: () => console.warn('No se pudieron recuperar los reportes.') });
        const specialRequest = this.especiales.actualizar().pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: () => console.warn('No se pudieron recuperar los informes.') });
        onCleanup(() => { excelRequest.unsubscribe(); specialRequest.unsubscribe(); });
      });
    });
    effect(() => {
      const scope = this.notifications.scope();
      const readyScope = this.reportScope();
      const excel = this.excel.trabajos();
      const specials = this.especiales.trabajos();
      if (!scope || !readyScope || readyScope !== this.reportContext()) return;
      const notice = (id: string, name: string, estado: ExcelJob['estado'], date: string, visto: boolean): NotificationInput => ({
        id, version: estado, category: 'reportes',
        tone: estado === 'LISTO' ? 'success' : estado === 'ERROR' ? 'error' : 'info',
        title: estado === 'LISTO' ? 'Reporte listo' : estado === 'ERROR' ? 'Reporte no disponible' : 'Preparando reporte',
        message: name, route: '/reportes', destination: 'Reportes', date,
        readInitially: visto || estado === 'PENDIENTE' || estado === 'PROCESANDO',
      });
      untracked(() => this.notifications.publishMany([
        ...excel.map(job => notice(`excel:${job.id}`, this.excel.nombre(job.codigo), job.estado, job.creadoUtc, job.visto)),
        ...specials.map(job => notice(`especial:${job.id}`, `Informe ${job.formato}`, job.estado, job.creadoUtc, job.visto)),
      ], scope));
    });
    effect(() => {
      this.notifications.scope();
      this.notificationsOpen.set(false);
    });
  }

  @HostListener('document:click', ['$event'])
  closeNotificationsOutside(event: MouseEvent): void {
    if (this.notificationsOpen() && !(event.target instanceof Element && event.target.closest('.topbar-notifications'))) {
      this.notificationsOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  closeNotifications(): void { this.notificationsOpen.set(false); }

  async openNotification(item: AppNotification): Promise<void> {
    if (item.category === 'reportes' && !this.mostrarReportes()) return;
    const scope = this.notifications.scope();
    try {
      const navigated = await this.router.navigateByUrl(item.route);
      if (scope === this.notifications.scope() && (navigated || this.router.url === item.route)) {
        this.notifications.markRead(item.id);
        this.notificationsOpen.set(false);
      }
    } catch { this.toast.error('No se pudo abrir la notificación.'); }
  }

  markVisibleRead(): void {
    for (const item of this.visibleNotifications()) this.notifications.markRead(item.id);
  }

  canDownload(item: AppNotification): boolean {
    if (item.category !== 'reportes' || !this.mostrarReportes()) return false;
    return this.excel.trabajos().some(job => `excel:${job.id}` === item.id && job.estado === 'LISTO') ||
      this.especiales.trabajos().some(job => `especial:${job.id}` === item.id && job.estado === 'LISTO');
  }

  downloadNotification(item: AppNotification): void {
    if (!this.canDownload(item)) return;
    const excel = this.excel.trabajos().find(job => `excel:${job.id}` === item.id && job.estado === 'LISTO');
    const special = this.especiales.trabajos().find(job => `especial:${job.id}` === item.id && job.estado === 'LISTO');
    if (excel) this.descargarReporte(excel);
    else if (special) this.descargarEspecial(special);
  }

  descargarEspecial(job: EspecialJob): void {
    const scope = this.notifications.scope();
    this.especiales.descargar(job).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: file => {
        if (scope !== this.notifications.scope()) return;
        try { this.especiales.guardar(file, job); this.notifications.markRead(`especial:${job.id}`); }
        catch { this.toast.error('No se pudo descargar el informe.'); }
      },
      error: () => this.toast.error('No se pudo descargar el informe.'),
    });
  }
  descargarReporte(job: ExcelJob): void {
    const scope = this.notifications.scope();
    this.excel.descargar(job).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: file => {
        if (scope !== this.notifications.scope()) return;
        try { this.excel.guardar(file, job); this.notifications.markRead(`excel:${job.id}`); }
        catch { this.toast.error('No se pudo descargar el archivo.'); }
      },
      error: () => this.toast.error('No se pudo descargar el archivo.'),
    });
  }

  readonly displayName = computed(
    () =>
      this.user()?.nombreCompleto ||
      this.user()?.nombreUsuario ||
      'Usuario DESCO',
  );

  readonly initials = computed(() =>
    this.displayName()
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join(''),
  );
}
