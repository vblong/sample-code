export const PAYMENT_PROVIDERS = ['paypal', 'manual'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_STATUSES = [
  'pending',
  'completed',
  'failed',
  'cancelled',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** A row of `/payments/me`: what a wallet screen needs, without the provider metadata. */
export interface MyPayment {
  id: string;
  bundleId: number | null;
  provider: PaymentProvider;
  amountCents: number;
  currency: string;
  tokens: number;
  status: PaymentStatus;
  createdAt: string;
  updatedAt: string;
}

/** A row of `/admin/payments`. */
export interface AdminPayment extends MyPayment {
  userId: number;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  metadata: string | null;
}

export interface PaymentFilters {
  provider?: PaymentProvider;
  status?: PaymentStatus;
  userId?: number;
  limit?: number;
  offset?: number;
}
