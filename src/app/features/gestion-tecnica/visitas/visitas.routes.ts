import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { PermissionService } from '../../../core/access/permission.service';
import { ModuleAccessService } from '../../../core/access/module-access.service';
import { moduleAccessGuard } from '../../../core/access/module-access.guard';
import { permissionGuard } from '../../../core/access/permission.guard';

const fieldPermissions = ['VISITAS_LISTAR','VISITAS_VER','SALIDAS_LISTAR','SALIDAS_VER'];
const fieldGuard: CanActivateFn = () =>
  inject(ModuleAccessService).has('SALIDAS') || inject(Router).createUrlTree(['/forbidden']);

const visitsHome: CanActivateFn = (route) => {
  const router = inject(Router);
  const permissions = inject(PermissionService);
  if (route.queryParamMap.get('solicitar') === '1' && permissions.has('SALIDAS_LISTAR')) {
    return router.createUrlTree(['/gestion-tecnica/salidas/mis-solicitudes'], {queryParams: route.queryParams});
  }
  const pending = inject(ModuleAccessService).has('SALIDAS') && permissions.hasAll(fieldPermissions);
  return router.createUrlTree(['/gestion-tecnica/visitas',pending ? 'pendientes' : 'registradas']);
};

export const visitasRoutes: Routes = [
  {path:'visitas/mis-salidas/:id', pathMatch:'full', redirectTo:({params,queryParams})=>
    inject(Router).createUrlTree(['/gestion-tecnica/salidas/mis-solicitudes',params['id'],'actividad'], {queryParams})},
  {
    path: 'visitas/pendientes',
    data: {breadcrumb: 'Visitas pendientes', module: 'VISITAS', permissions: fieldPermissions},
    canActivate: [moduleAccessGuard, permissionGuard, fieldGuard],
    loadComponent: () => import('./adapter/in/ui/pages/visitas-pendientes/visitas-pendientes')
      .then(m => m.VisitasPendientesPage),
  },
  {
    path: 'visitas/ejecucion/:id',
    data: {breadcrumb: 'Trabajo en campo', module: 'VISITAS', permissions: fieldPermissions, modoCampo: true},
    canActivate: [moduleAccessGuard, permissionGuard, fieldGuard],
    loadComponent: () => import('../salidas/e2/adapter/in/ui/pages/operativa-detail/operativa-detail')
      .then(m => m.OperativaDetailPage),
  },
  {
    path: 'visitas/registradas',
    data: {breadcrumb: 'Visitas registradas', module: 'VISITAS', permission: 'VISITAS_LISTAR'},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('./adapter/in/ui/pages/visitas-list/visitas-list')
      .then(m => m.VisitasListPage),
  },
  {
    path: 'visitas', pathMatch:'full',
    data: {breadcrumb: 'Visitas técnicas', module: 'VISITAS', permission: 'VISITAS_LISTAR'},
    canActivate: [moduleAccessGuard, permissionGuard, visitsHome],
    loadComponent: () => import('./adapter/in/ui/pages/visitas-list/visitas-list').then(m => m.VisitasListPage),
  },
  {
    path: 'visitas/:id',
    data: {breadcrumb: 'Detalle de visita', module: 'VISITAS', permission: 'VISITAS_VER'},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('./adapter/in/ui/pages/visita-detail/visita-detail').then(m => m.VisitaDetailPage),
  },
];
