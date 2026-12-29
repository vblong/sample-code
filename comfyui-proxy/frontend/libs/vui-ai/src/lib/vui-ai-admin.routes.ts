import { Route } from '@angular/router';
import { ManagementComponent } from './components/admin/management/management.component';
import { OptionGroupManagementComponent } from './components/admin/option-group-management/option-group-management.component';
import { OptionsManagementComponent } from './components/admin/options-management/options-management.component';
import { SdModelManagementComponent } from './components/admin/sd-model-management/sd-model-management.component';
import { AdminGuard } from './guards/admin.guard';
import { AuthGuard } from './guards/auth.guard';
import { PageLayoutComponent } from './components/layout/page-layout.component';
import { AllGeneratedImagesComponent } from './components/all-generated-images/all-generated-images.component';
import { WorkflowManagementComponent } from './components/admin/workflow-management/workflow-management.component';
import { NodeClassesComponent } from './components/admin/workflow-management/node-classes/node-classes.component';
import { TransferComponent } from './components/admin/transfer/transfer.component';
import { WorkflowEditorComponent } from './components/admin/workflow-management/workflow-editor/workflow-editor.component';
import { TaskManagementComponent } from './components/admin/task-management/task-management.component';
import { TaskEditorComponent } from './components/admin/task-management/task-editor/task-editor.component';
import { PricingManagementComponent } from './components/admin/pricing-management/pricing-management.component';
import { PaymentManagementComponent } from './components/admin/payment-management/payment-management.component';

export const VUI_AI_ADMIN_ROUTES: Route[] = [
  {
    path: '',
    component: PageLayoutComponent,
    canActivate: [AuthGuard, AdminGuard],
    data: { navigationView: 'admin' },
    children: [
      { path: '', component: ManagementComponent, data: { pageTitle: 'Admin' } },
      {
        // Deprecated: not in the navigation any more; remove with the legacy frontend code.
        path: 'sd-model',
        component: SdModelManagementComponent,
        data: { pageTitle: 'SD Model Management' },
      },
      {
        // Deprecated: not in the navigation any more; remove with the legacy frontend code.
        path: 'option-management',
        component: OptionsManagementComponent,
        data: { pageTitle: 'Option management' },
      },
      {
        // Deprecated: not in the navigation any more; remove with the legacy frontend code.
        path: 'option-group-management',
        component: OptionGroupManagementComponent,
        data: { pageTitle: 'Option Group Management' },
      },
      {
        path: 'workflows',
        component: WorkflowManagementComponent,
        data: { pageTitle: 'Workflows' },
      },
      {
        path: 'workflows/new',
        component: WorkflowEditorComponent,
        data: { pageTitle: 'New workflow' },
      },
      {
        path: 'workflows/edit/:key',
        component: WorkflowEditorComponent,
        data: { pageTitle: 'Edit workflow' },
      },
      {
        path: 'node-classes',
        component: NodeClassesComponent,
        data: { pageTitle: 'Node classes' },
      },
      {
        path: 'transfer',
        component: TransferComponent,
        data: { pageTitle: 'Export / import' },
      },
      {
        path: 'tasks',
        component: TaskManagementComponent,
        data: { pageTitle: 'Tasks' },
      },
      {
        path: 'tasks/new',
        component: TaskEditorComponent,
        data: { pageTitle: 'New task' },
      },
      {
        path: 'tasks/edit/:id',
        component: TaskEditorComponent,
        data: { pageTitle: 'Edit task' },
      },
      {
        path: 'pricing',
        component: PricingManagementComponent,
        data: { pageTitle: 'Pricing' },
      },
      {
        path: 'payments',
        component: PaymentManagementComponent,
        data: { pageTitle: 'Payments' },
      },
      {
        path: 'all-generated-images',
        component: AllGeneratedImagesComponent,
        data: {
          pageTitle: 'Generated images',
          galleryLayout: true,
          fixedWidth: false,
        },
      },
    ],
  },
];
