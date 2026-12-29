import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import {
  AdminPriceBundle,
  failureMessage,
  PriceBundleInput,
  VuiModule,
} from '@vui/ui';
import {
  bundleForm,
  bundleFormProblem,
  BundleForm,
  emptyBundleForm,
  toBundleInput,
} from './price-bundle.utils';

export interface PriceBundleDialogData {
  /** The bundle to edit, or null to create one. */
  bundle: AdminPriceBundle | null;
  /** Where a new bundle goes in the order. */
  sortOrder: number;
  /** Saves it. The dialog stays open and shows the reason when it fails. */
  submit: (input: PriceBundleInput) => Observable<unknown>;
}

/** Creates or edits a coin bundle. */
@Component({
  selector: 'lib-price-bundle-dialog',
  imports: [VuiModule],
  templateUrl: './price-bundle-dialog.component.html',
  styleUrl: './price-bundle-dialog.component.scss',
})
export class PriceBundleDialogComponent {
  private readonly ref = inject<
    MatDialogRef<PriceBundleDialogComponent, unknown>
  >(MatDialogRef);
  readonly data = inject<PriceBundleDialogData>(MAT_DIALOG_DATA);

  readonly title = this.data.bundle
    ? `Edit "${this.data.bundle.name}"`
    : 'New price bundle';

  form = signal<BundleForm>(
    this.data.bundle ? bundleForm(this.data.bundle) : emptyBundleForm()
  );
  busy = signal(false);
  /** Why the last save failed. */
  error = signal('');

  problem = computed(() => bundleFormProblem(this.form()));

  set<K extends keyof BundleForm>(key: K, value: BundleForm[K]) {
    this.form.update((form) => ({ ...form, [key]: value }));
    this.error.set('');
  }

  onSubmit() {
    if (this.problem() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.ref.disableClose = true;
    this.data
      .submit({ ...toBundleInput(this.form()), sortOrder: this.data.sortOrder })
      .subscribe({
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
