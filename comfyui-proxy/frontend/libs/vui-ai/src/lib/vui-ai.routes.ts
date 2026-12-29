import { Route } from '@angular/router';
import { GenerateComponent } from './components/generate/generate.component';
import { AuthGuard } from './guards/auth.guard';
import { MeGuard } from './guards/me.guard';
import { SystemResolver } from './shared-resolvers/system.resolver';
import { FaceswapTxtComponent } from './components/client/faceswap-txt/faceswap-txt.component';
import { PageLayoutComponent } from './components/layout/page-layout.component';
import { HistoryComponent } from './components/history/history.component';
import { EditComponent } from './components/client/edit/edit.component';

export const VUI_AI_ROUTES: Route[] = [
  {
    path: '',
    component: PageLayoutComponent,
    data: { navigationView: 'user' },
    children: [
      {
        path: '',
        redirectTo: 'tasks',
        pathMatch: 'full',
      },
      {
        path: 'tasks',
        loadComponent: () =>
          import('./components/client/tasks/task-list/task-list.component').then(
            (m) => m.TaskListComponent,
          ),
        // Open to visitors: MeGuard loads the user when there is a login, and lets everybody in.
        canActivate: [MeGuard],
        data: { pageTitle: 'Tasks' },
      },
      {
        path: 'tasks/:id',
        loadComponent: () =>
          import('./components/client/tasks/task-order/task-order.component').then(
            (m) => m.TaskOrderComponent,
          ),
        canActivate: [MeGuard],
        data: { pageTitle: 'Task' },
      },
      {
        // Deprecated: not in the navigation any more; remove with the legacy frontend code.
        path: 'generate',
        component: GenerateComponent,
        canActivate: [AuthGuard],
        resolve: [SystemResolver],
        data: { pageTitle: 'Image generator' },
      },
      {
        // Deprecated: not in the navigation any more; remove with the legacy frontend code.
        path: 'faceswap',
        component: FaceswapTxtComponent,
        canActivate: [AuthGuard],
        resolve: [SystemResolver],
        data: { pageTitle: 'Face swap' },
      },
      {
        // Deprecated: not in the navigation any more; remove with the legacy frontend code.
        path: 'video-generation',
        loadComponent: () =>
          import('./components/client/video-edit/video-edit.component').then(
            (m) => m.VideoEditComponent,
          ),
        canActivate: [AuthGuard],
        resolve: [SystemResolver],
        data: { pageTitle: 'Video generation' },
      },
      {
        // Deprecated: not in the navigation any more; remove with the legacy frontend code.
        path: 'edit',
        component: EditComponent,
        canActivate: [AuthGuard],
        resolve: [SystemResolver],
        data: {
          pageTitle: 'Image editor',
          pageHeadline: 'Edit images with custom options',
          editorLayout: true,
        },
      },
      {
        path: 'history',
        component: HistoryComponent,
        canActivate: [AuthGuard],
        resolve: [SystemResolver],
        data: {
          pageTitle: 'Generated images',
          galleryLayout: true,
          fixedWidth: false,
        },
      },
    ],
  },
];
