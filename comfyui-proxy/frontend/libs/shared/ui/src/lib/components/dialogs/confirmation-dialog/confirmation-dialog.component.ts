import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { VuiModule } from '../../../modules/vui.module';

@Component({
  selector: 'vui-confirmation-dialog',
  imports: [VuiModule],
  templateUrl: './confirmation-dialog.component.html',
  styleUrl: './confirmation-dialog.component.scss',
})
export class ConfirmationDialogComponent {
  dialogRef = inject(MatDialogRef);

  dialogData = inject(MAT_DIALOG_DATA);

  onCancel() {
    this.dialogRef.close();
  }
  onOK() {
    this.dialogRef.close(true);
  }
}
