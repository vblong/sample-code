import { Component, inject, OnInit, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import {
  AllowedNodeClass,
  ConfirmationDialogComponent,
  NodeClassList,
  NotificationService,
  VuiModule,
  WorkflowAdminService,
} from '@vui/ui';
import { AllowNodeClassDialogComponent } from './allow-node-class-dialog/allow-node-class-dialog.component';
import { loaderKindLabel } from './node-class.utils';

/** The node classes workflows may use, and the ones an admin allowed on top of the built-in list. */
@Component({
  selector: 'lib-node-classes',
  imports: [VuiModule],
  templateUrl: './node-classes.component.html',
  styleUrl: './node-classes.component.scss',
})
export class NodeClassesComponent implements OnInit {
  private readonly service = inject(WorkflowAdminService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  readonly displayedColumns = ['className', 'type', 'note', 'added', 'actions'];
  readonly kindLabel = loaderKindLabel;

  list = signal<NodeClassList | null>(null);
  loading = signal(false);

  ngOnInit() {
    this.loadData();
  }

  loadData() {
    this.loading.set(true);
    this.service.listNodeClasses().subscribe({
      next: (list) => {
        this.list.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  onAllow() {
    this.dialog
      .open<AllowNodeClassDialogComponent, object, AllowedNodeClass | undefined>(
        AllowNodeClassDialogComponent,
        { data: {} }
      )
      .afterClosed()
      .subscribe((added) => {
        if (!added) return;
        this.notification.show(`Allowed "${added.className}"`);
        this.loadData();
      });
  }

  onRemove(item: AllowedNodeClass) {
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          title: `Remove "${item.className}"?`,
          description:
            'Workflows already saved keep running. Saving a new version that uses this class is refused from now on.',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.service.removeNodeClass(item.id).subscribe({
          next: () => {
            this.notification.showDeleted();
            this.loadData();
          },
          error: (err) => this.notification.showHttpErrorResponse(err),
        });
      });
  }
}
