import { Route } from '@angular/router';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { AdminGuard, AuthGuard, MeGuard, SystemResolver } from '@vui/vui-ai';

export const appRoutes: Route[] = [
  {
    // The task list is the front page for everybody: a visitor can look around and fill in an
    // order, and is asked to log in when they generate.
    path: '',
    pathMatch: 'full',
    redirectTo: 'app/tasks',
  },
  {
    path: '',
    children: [
      {
        path: 'app',
        loadChildren: () =>
          import('@vui/vui-ai').then((m) => m.VUI_AI_ROUTES),
      },
      {
        path: 'admin',
        loadChildren: () =>
          import('@vui/vui-ai').then((m) => m.VUI_AI_ADMIN_ROUTES),
        canActivate: [AdminGuard],
      },
    ],
  },
  {
    path: 'vui-demo',
    loadComponent: () => import('@vui/ui').then((m) => m.ButtonComponent),
  },
  {
    path: 'home',
    loadComponent: () => import('@vui/vui-ai').then((m) => m.HomeComponent),
    canActivate: [MeGuard],
    resolve: [SystemResolver],
  },
  {
    path: 'history',
    pathMatch: 'full',
    redirectTo: 'app/history',
  },
  {
    path: 'all-generated-images',
    pathMatch: 'full',
    redirectTo: 'admin/all-generated-images',
  },
  {
    path: 'login',
    loadComponent: () => import('@vui/vui-ai').then((m) => m.LoginComponent),
  },
  {
    path: 'register',
    loadComponent: () => import('@vui/vui-ai').then((m) => m.RegisterComponent),
  },
  {
    path: 'pricing',
    loadComponent: () => import('@vui/vui-ai').then((m) => m.PricingComponent),
    canActivate: [AuthGuard],
    resolve: [SystemResolver],
  },
  {
    path: 'generate',
    pathMatch: 'full',
    redirectTo: 'app/generate',
  },
];
