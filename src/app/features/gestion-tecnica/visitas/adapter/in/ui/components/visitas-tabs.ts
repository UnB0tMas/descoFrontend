import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { Router } from '@angular/router';
import { PermissionService } from '../../../../../../../core/access/permission.service';
import { ModuleAccessService } from '../../../../../../../core/access/module-access.service';
import { DescoTab, TabsComponent } from '../../../../../../../shared/navigation/tabs/tabs';

@Component({
  selector: 'app-visitas-tabs', standalone: true, imports: [TabsComponent],
  template: `@if (tabs().length > 1) {
    <app-tabs appearance="panel" [label]="area === 'salidas' ? 'Salidas de campo' : 'Visitas técnicas'"
      [tabs]="tabs()" [active]="active" (activeChange)="navigate($event)" />
  }`,
  styles: [':host { display: block; min-width: 0; } :host:empty { display: none; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VisitasTabsComponent {
  @Input() area: 'salidas' | 'visitas' = 'visitas';
  @Input({ required: true }) active!: 'mis-salidas' | 'uot' | 'pendientes' | 'registradas';
  private readonly permissions = inject(PermissionService);
  private readonly modules = inject(ModuleAccessService);
  private readonly router = inject(Router);

  // Input clásico: la lectura se realiza en cada comprobación de plantilla.
  tabs(): DescoTab[] {
    if (this.area === 'salidas') {
      return this.permissions.has('SALIDAS_LISTAR') && this.modules.has('SALIDAS')
        ? [{ id: 'mis-salidas', label: 'Mis solicitudes' }, { id: 'uot', label: 'Solicitudes de la UOT' }] : [];
    }
    const tabs: DescoTab[] = [];
    if (this.modules.has('SALIDAS') && this.permissions.hasAll(['VISITAS_LISTAR','VISITAS_VER','SALIDAS_LISTAR','SALIDAS_VER'])) {
      tabs.push({ id: 'pendientes', label: 'Visitas pendientes' });
    }
    if (this.permissions.has('VISITAS_LISTAR')) tabs.push({ id: 'registradas', label: 'Visitas registradas' });
    return tabs;
  }

  navigate(id: string): void {
    if (!this.tabs().some(tab => tab.id === id)) return;
    const paths: Record<string,string> = {
      'mis-salidas': '/gestion-tecnica/salidas/mis-solicitudes',
      uot: '/gestion-tecnica/salidas',
      pendientes: '/gestion-tecnica/visitas/pendientes',
      registradas: '/gestion-tecnica/visitas/registradas',
    };
    void this.router.navigate([paths[id]]);
  }
}
