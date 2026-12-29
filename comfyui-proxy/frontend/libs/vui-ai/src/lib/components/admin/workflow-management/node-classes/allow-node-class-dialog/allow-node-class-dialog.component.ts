import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import {
  AllowedNodeClass,
  failureMessage,
  NodeClassLoaderKind,
  VuiModule,
  WorkflowAdminService,
} from '@vui/ui';
import {
  LOADER_KIND_OPTIONS,
  nodeClassProblem,
  noteProblem,
} from '../node-class.utils';

export interface AllowNodeClassDialogData {
  /** The class to allow. Without it the admin types the name. */
  className?: string;
}

/** Allows a node class: the name, whether it loads a file, and an optional note. */
@Component({
  selector: 'lib-allow-node-class-dialog',
  imports: [VuiModule],
  templateUrl: './allow-node-class-dialog.component.html',
  styleUrl: './allow-node-class-dialog.component.scss',
})
export class AllowNodeClassDialogComponent {
  private readonly service = inject(WorkflowAdminService);
  private readonly ref = inject(MatDialogRef<AllowNodeClassDialogComponent, AllowedNodeClass>);
  readonly data = inject<AllowNodeClassDialogData>(MAT_DIALOG_DATA);

  readonly kinds = LOADER_KIND_OPTIONS;
  /** The name is fixed when the dialog was opened for a class that was just refused. */
  readonly fixed = !!this.data.className;

  className = signal(this.data.className ?? '');
  loaderKind = signal<NodeClassLoaderKind | ''>('');
  note = signal('');
  busy = signal(false);
  /** Why the last attempt failed. */
  error = signal('');

  nameProblem = computed(() => nodeClassProblem(this.className()));
  notesProblem = computed(() => noteProblem(this.note()));
  canSubmit = computed(
    () => !this.nameProblem() && !this.notesProblem() && !this.busy()
  );

  onNameChange(text: string) {
    this.className.set(text);
    this.error.set('');
  }

  onSubmit() {
    if (!this.canSubmit()) return;
    this.busy.set(true);
    this.error.set('');
    this.ref.disableClose = true;
    this.service
      .allowNodeClass({
        className: this.className().trim(),
        loaderKind: this.loaderKind() || null,
        note: this.note().trim() || null,
      })
      .subscribe({
        next: (added) => this.ref.close(added),
        error: (err) => {
          this.busy.set(false);
          this.ref.disableClose = false;
          this.error.set(failureMessage(err));
        },
      });
  }

  onCancel() {
    if (!this.busy()) this.ref.close();
  }
}
