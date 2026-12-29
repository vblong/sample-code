import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { NotificationService, SDModelService, VuiModule } from '@vui/ui';

/**
 * @deprecated Part of the legacy SD model page. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'lib-create-edit-dialog',
  imports: [VuiModule],
  templateUrl: './create-edit-dialog.component.html',
  styleUrl: './create-edit-dialog.component.scss',
})
export class CreateEditDialogComponent {
  sdModelService = inject(SDModelService);
  notification = inject(NotificationService);
  dialogData = inject(MAT_DIALOG_DATA);
  editMode = true;

  form: FormGroup;

  constructor() {
    this.editMode = !!this.dialogData?.id;
    this.form = new FormGroup({
      id: new FormControl(this.dialogData?.id ?? 0, [Validators.required]),
      label: new FormControl(this.dialogData?.label ?? '', [
        Validators.required,
        Validators.minLength(1),
      ]),
      name: new FormControl(this.dialogData?.name ?? '', [
        Validators.required,
        Validators.minLength(1),
      ]),
      tokenType: new FormControl(this.dialogData?.tokenType ?? '', [
        Validators.required,
      ]),
      maxSize: new FormControl(this.dialogData?.maxSize ?? '', [
        Validators.required,
      ]),
      samplerName: new FormControl(this.dialogData?.samplerName ?? '', [
        Validators.required,
      ]),
      samplerIndex: new FormControl(this.dialogData?.samplerIndex ?? '', [
        Validators.required,
      ]),
      initialPrompt: new FormControl(this.dialogData?.initialPrompt ?? '', []),
      initialNegPrompt: new FormControl(
        this.dialogData?.initialNegPrompt ?? '',
        []
      ),
    });
  }

  onCreate() {
    if (this.form.valid) {
      if (!this.editMode) {
        this.sdModelService.create(this.form.value).subscribe(
          () => {
            this.notification.showSaved();
          },
          (err) => this.notification.showHttpErrorResponse(err)
        );
      } else {
        this.sdModelService.update(this.form.value).subscribe(
          () => this.notification.showSaved(),
          (err) => this.notification.showHttpErrorResponse(err)
        );
      }
    } else {
      this.notification.show('Form not valid');
    }
  }
}
