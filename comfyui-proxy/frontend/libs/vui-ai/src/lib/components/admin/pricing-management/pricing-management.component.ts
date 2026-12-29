import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import {
  AdminPriceBundle,
  ConfirmationDialogComponent,
  NotificationService,
  PricingAdminService,
  VuiModule,
} from '@vui/ui';
import {
  PriceBundleDialogComponent,
  PriceBundleDialogData,
} from './price-bundle-dialog.component';
import { moveBundle, nextSortOrder } from './price-bundle.utils';

/**
 * The coin bundles users buy and the free-token amounts, both read by `/system` and checkout.
 * Nothing here is in a constant any more, so a change needs no deploy.
 */
@Component({
  selector: 'lib-pricing-management',
  imports: [VuiModule],
  templateUrl: './pricing-management.component.html',
  styleUrl: './pricing-management.component.scss',
})
export class PricingManagementComponent implements OnInit {
  private readonly service = inject(PricingAdminService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  readonly displayedColumns = [
    'order',
    'name',
    'code',
    'price',
    'tokens',
    'active',
    'actions',
  ];

  bundles = signal<AdminPriceBundle[]>([]);
  loading = signal(false);
  /** Saving a new order, so two saves never overlap. */
  saving = signal(false);

  freeTokens = signal<number | null>(0);
  signupBonus = signal<number | null>(0);
  savingSettings = signal(false);

  readonly settingsProblem = computed(() => {
    const free = this.freeTokens();
    if (free === null || !Number.isInteger(free) || free < 0) {
      return 'The daily free tokens must be a whole number of 0 or more.';
    }
    const bonus = this.signupBonus();
    if (bonus === null || !Number.isInteger(bonus) || bonus < 0) {
      return 'The signup bonus must be a whole number of 0 or more.';
    }
    return null;
  });

  ngOnInit() {
    this.load();
    this.loadSettings();
  }

  load() {
    this.loading.set(true);
    this.service.list().subscribe({
      next: (bundles) => {
        this.bundles.set(bundles);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  loadSettings() {
    this.service.getSettings().subscribe({
      next: (settings) => {
        this.freeTokens.set(settings.free_tokens_amount);
        this.signupBonus.set(settings.signup_bonus);
      },
      error: (err) => this.notification.showHttpErrorResponse(err),
    });
  }

  /** Up or down one place: the table shows it at once, then the order is saved. */
  move(index: number, delta: number) {
    if (this.saving()) return;
    const next = moveBundle(this.bundles(), index, index + delta);
    if (!next) return;
    this.bundles.set(next);
    this.saving.set(true);
    this.service.reorder(next.map((bundle) => bundle.id)).subscribe({
      next: () => this.saving.set(false),
      error: (err) => {
        this.saving.set(false);
        this.notification.showHttpErrorResponse(err);
        this.load();
      },
    });
  }

  onActiveChange(bundle: AdminPriceBundle, isActive: boolean) {
    this.service.update(bundle.id, { isActive }).subscribe({
      next: (updated) =>
        this.bundles.update((list) =>
          list.map((item) => (item.id === updated.id ? updated : item))
        ),
      error: (err) => {
        this.notification.showHttpErrorResponse(err);
        this.load();
      },
    });
  }

  onCreate() {
    this.openDialog(null, nextSortOrder(this.bundles()));
  }

  onEdit(bundle: AdminPriceBundle) {
    this.openDialog(bundle, bundle.sortOrder);
  }

  private openDialog(
    bundle: AdminPriceBundle | null,
    sortOrder: number
  ): void {
    const data: PriceBundleDialogData = {
      bundle,
      sortOrder,
      submit: (input) =>
        bundle
          ? this.service.update(bundle.id, input)
          : this.service.create(input),
    };
    this.dialog
      .open<
        PriceBundleDialogComponent,
        PriceBundleDialogData,
        unknown
      >(PriceBundleDialogComponent, { data })
      .afterClosed()
      .subscribe((result) => {
        if (result === undefined || result === null) return;
        this.notification.showSaved();
        this.load();
      });
  }

  /** The API deactivates instead of deleting, so old payments keep their price. */
  onDeactivate(bundle: AdminPriceBundle) {
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          title: `Deactivate "${bundle.name}"?`,
          description:
            'It disappears from the pricing page and checkout. Payments already made keep their price and tokens.',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.service.deactivate(bundle.id).subscribe({
          next: () => {
            this.notification.showSaved();
            this.load();
          },
          error: (err) => this.notification.showHttpErrorResponse(err),
        });
      });
  }

  saveSettings() {
    const free = this.freeTokens();
    const bonus = this.signupBonus();
    if (free === null || bonus === null || this.settingsProblem() !== null) {
      return;
    }
    this.savingSettings.set(true);
    this.service
      .saveSettings({
        free_tokens_amount: free,
        signup_bonus: bonus,
      })
      .subscribe({
        next: (settings) => {
          this.freeTokens.set(settings.free_tokens_amount);
          this.signupBonus.set(settings.signup_bonus);
          this.savingSettings.set(false);
          this.notification.showSaved();
        },
        error: (err) => {
          this.savingSettings.set(false);
          this.notification.showHttpErrorResponse(err);
        },
      });
  }
}
