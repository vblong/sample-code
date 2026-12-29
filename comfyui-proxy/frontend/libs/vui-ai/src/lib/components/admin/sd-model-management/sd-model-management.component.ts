import { Component, inject, OnInit } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import {
  ConfirmationDialogComponent,
  NotificationService,
  SDModelService,
  VuiModule,
} from '@vui/ui';
import { CreateEditDialogComponent } from './create-edit-dialog/create-edit-dialog.component';

/**
 * @deprecated Legacy page, no longer in the navigation. Delete it with the other legacy frontend
 * code (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'lib-sd-model-management',
  imports: [VuiModule],
  templateUrl: './sd-model-management.component.html',
  styleUrl: './sd-model-management.component.scss',
})
export class SdModelManagementComponent implements OnInit {
  displayedColumns: string[] = [
    'label',
    'name',
    'prompt',
    'maxSize',
    'sampler',
    'tokenType',
    'actions',
  ];
  notification = inject(NotificationService);
  sdModelService = inject(SDModelService);
  dialog = inject(MatDialog);

  sdModels: any[] = [];
  ngOnInit() {
    this.loadData();
  }

  loadData() {
    this.sdModelService.getAll().subscribe((result: any[]) => {
      this.sdModels = result;
    });
  }

  onCreate() {
    const dialog = this.dialog.open(CreateEditDialogComponent);
    dialog.afterClosed().subscribe(() => this.loadData());
  }

  onEdit(sdmodel: any) {
    const dialog = this.dialog.open(CreateEditDialogComponent, {
      data: sdmodel,
    });
    dialog.afterClosed().subscribe(() => this.loadData());
  }

  onDelete(sdmodel: any) {
    const dialog = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        title: `Delete sd model:${sdmodel?.label}`,
      },
    });
    dialog.afterClosed().subscribe((result) => {
      if (result) {
        this.sdModelService.delete(sdmodel?.id).subscribe(
          () => {
            this.notification.showDeleted();
            this.loadData();
          },
          (err) => this.notification.showHttpErrorResponse(err)
        );
      }
    });
  }
}
