import { Routes } from '@angular/router';
import { moduleAccessGuard } from '../../../core/access/module-access.guard';
import { permissionGuard } from '../../../core/access/permission.guard';

export const salidasRoutes: Routes = [
  {
    path: 'salidas',
    data: {breadcrumb: 'Salidas de campo', module: 'SALIDAS', permission: 'SALIDAS_LISTAR'},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('./e2/adapter/in/ui/pages/operativas-list/operativas-list')
      .then(m => m.OperativasListPage),
  },
  {
    path: 'salidas/mis-solicitudes',
    data: {breadcrumb: 'Mis solicitudes', module: 'SALIDAS', permission: 'SALIDAS_LISTAR'},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('../visitas/adapter/in/ui/pages/mis-salidas/mis-salidas')
      .then(m => m.MisSalidasTecnicasPage),
  },
  {
    path: 'salidas/mis-solicitudes/:id/actividad',
    data: {breadcrumb: 'Mi actividad', module: 'SALIDAS', permissions: ['SALIDAS_VER','VISITAS_VER']},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('../visitas/adapter/in/ui/pages/mi-actividad/mi-actividad')
      .then(m => m.MiActividadSalidaPage),
  },
  {
    path: 'salidas/historico',
    data: {breadcrumb: 'Histórico de salidas', module: 'SALIDAS', permission: 'SALIDAS_LISTAR'},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('./adapter/in/ui/pages/salidas-list/salidas-list')
      .then(m => m.SalidasListPage),
  },
  {
    path: 'salidas/operativas',
    data: {breadcrumb: 'Salidas operativas', module: 'SALIDAS', permission: 'SALIDAS_LISTAR'},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('./e2/adapter/in/ui/pages/operativas-list/operativas-list')
      .then(m => m.OperativasListPage),
  },
  {
    path: 'salidas/operativas/nueva',
    data: {breadcrumb: 'Nueva salida', module: 'SALIDAS', permission: 'SALIDAS_CREAR'},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('./e2/adapter/in/ui/pages/operativa-create/operativa-create')
      .then(m => m.OperativaCreatePage),
  },
  {
    path: 'salidas/responsables',
    data: {breadcrumb:'Responsables de salidas',module:'SALIDAS',permission:'USUARIOS_EDITAR'},
    canActivate:[moduleAccessGuard,permissionGuard],
    loadComponent:()=>import('./e2/adapter/in/ui/pages/responsables-salidas/responsables-salidas')
      .then(m=>m.ResponsablesSalidasPage),
  },
  {
    path: 'salidas/operativas/:id',
    data: {breadcrumb: 'Expediente de salida', module: 'SALIDAS', permission: 'SALIDAS_VER'},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('./e2/adapter/in/ui/pages/operativa-detail/operativa-detail')
      .then(m => m.OperativaDetailPage),
  },
  {
    path: 'salidas/:id',
    data: {breadcrumb: 'Detalle de salida histórica', module: 'SALIDAS', permission: 'SALIDAS_VER'},
    canActivate: [moduleAccessGuard, permissionGuard],
    loadComponent: () => import('./adapter/in/ui/pages/salida-detail/salida-detail')
      .then(m => m.SalidaDetailPage),
  },
];
