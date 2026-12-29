import { Component, computed, inject, OnInit, signal } from '@angular/core';
import {
  AdminPayment,
  NotificationService,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  PaymentProvider,
  PaymentService,
  PaymentStatus,
  VuiModule,
} from '@vui/ui';

/**
 * The payment ledger, read-only: tokens are credited by the provider flow, never from here.
 * A row is one checkout attempt, so a failed attempt stays visible next to the completed ones.
 */
@Component({
  selector: 'lib-payment-management',
  imports: [VuiModule],
  templateUrl: './payment-management.component.html',
  styleUrl: './payment-management.component.scss',
})
export class PaymentManagementComponent implements OnInit {
  private readonly service = inject(PaymentService);
  private readonly notification = inject(NotificationService);

  readonly displayedColumns = [
    'createdAt',
    'userId',
    'provider',
    'amount',
    'tokens',
    'status',
  ];
  readonly providers = PAYMENT_PROVIDERS;
  readonly statuses = PAYMENT_STATUSES;
  readonly limit = 50;

  payments = signal<AdminPayment[]>([]);
  loading = signal(false);

  provider = signal<PaymentProvider | ''>('');
  status = signal<PaymentStatus | ''>('');
  userId = signal<number | null>(null);
  offset = signal(0);

  hasFilters = computed(
    () =>
      this.provider() !== '' || this.status() !== '' || this.userId() !== null
  );
  /** No total is returned, so a full page means there is probably more. */
  canGoNext = computed(() => this.payments().length === this.limit);

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading.set(true);
    const provider = this.provider();
    const status = this.status();
    const userId = this.userId();
    this.service
      .list({
        ...(provider ? { provider } : {}),
        ...(status ? { status } : {}),
        ...(userId !== null && userId >= 1 ? { userId } : {}),
        limit: this.limit,
        offset: this.offset(),
      })
      .subscribe({
        next: (payments) => {
          this.payments.set(payments);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.notification.showHttpErrorResponse(err);
        },
      });
  }

  applyFilters() {
    this.offset.set(0);
    this.load();
  }

  clearFilters() {
    this.provider.set('');
    this.status.set('');
    this.userId.set(null);
    this.applyFilters();
  }

  previous() {
    if (this.offset() === 0) return;
    this.offset.update((offset) => Math.max(0, offset - this.limit));
    this.load();
  }

  next() {
    if (!this.canGoNext()) return;
    this.offset.update((offset) => offset + this.limit);
    this.load();
  }
}
