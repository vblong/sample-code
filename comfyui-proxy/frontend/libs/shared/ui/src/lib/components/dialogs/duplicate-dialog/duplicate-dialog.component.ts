import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { VuiModule } from '../../../modules/vui.module';

export interface DuplicateDialogSelect {
  label: string;
  /** The option that is chosen when the dialog opens. */
  value: string;
  options: { value: string; label: string }[];
  hint?: string;
}

/** What the dialog asks for, and what it does with the answer. */
export interface DuplicateDialogData<T = unknown> {
  title: string;
  description?: string;
  /** Label of the text field: the name or key of the copy. */
  label: string;
  /** The text the field starts with, usually a free suggestion. */
  value: string;
  maxLength: number;
  pattern?: RegExp;
  /** Shown under the field, and as the reason when the pattern does not match. */
  patternHint?: string;
  select?: DuplicateDialogSelect;
  /**
   * Makes the copy. The dialog stays open and shows the reason when it fails, so what the user
   * typed is not lost, and closes with the result when it works.
   */
  submit: (value: string, selected: string) => Observable<T>;
}

/** Why the text cannot be used, or null when it can. */
export function duplicateProblem(
  text: string,
  rules: Pick<DuplicateDialogData, 'maxLength' | 'pattern' | 'patternHint'>
): string | null {
  const value = text.trim();
  if (!value) return 'This is required';
  if (value.length > rules.maxLength) {
    return `At most ${rules.maxLength} characters`;
  }
  if (rules.pattern && !rules.pattern.test(value)) {
    return rules.patternHint ?? 'This value is not allowed';
  }
  return null;
}

/** The reason an API call failed, as text for the dialog. */
export function failureMessage(err: unknown): string {
  const e = err as {
    error?: { errors?: unknown; message?: unknown };
    message?: unknown;
  };
  const errors = e?.error?.errors;
  if (Array.isArray(errors) && errors.length) return errors.join('\n');
  if (typeof e?.error?.message === 'string') return e.error.message;
  if (typeof e?.message === 'string') return e.message;
  return 'Something went wrong';
}

/** Asks for the new name or key of a copy and makes the copy. */
@Component({
  selector: 'vui-duplicate-dialog',
  imports: [VuiModule],
  templateUrl: './duplicate-dialog.component.html',
  styleUrl: './duplicate-dialog.component.scss',
})
export class DuplicateDialogComponent<T = unknown> {
  private readonly ref = inject(MatDialogRef<DuplicateDialogComponent<T>, T>);
  readonly data = inject<DuplicateDialogData<T>>(MAT_DIALOG_DATA);

  value = signal(this.data.value);
  selected = signal(this.data.select?.value ?? '');
  busy = signal(false);
  /** Why the last attempt failed. */
  error = signal('');

  problem = computed(() => duplicateProblem(this.value(), this.data));
  /** The rule while the text is fine, the reason when it is not. */
  hint = computed(() => this.problem() ?? this.data.patternHint ?? '');

  onValueChange(text: string) {
    this.value.set(text);
    this.error.set('');
  }

  onSubmit() {
    if (this.problem() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.ref.disableClose = true;
    this.data.submit(this.value().trim(), this.selected()).subscribe({
      next: (result) => this.ref.close(result),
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
