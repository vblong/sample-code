import { AdminPriceBundle, PriceBundleInput } from '@vui/ui';

/** Same rules as the backend (`src/modules/pricing/pricing-validation.ts`). */
export const BUNDLE_CODE_RE = /^[a-z][a-z0-9_-]{1,63}$/;
export const MAX_PRICE_CENTS = 100_000_000;
export const MAX_TOKENS = 100_000_000;
export const SORT_ORDER_STEP = 10;

/** The dialog's fields, as typed. The price and the tokens stay text until they are checked. */
export interface BundleForm {
  code: string;
  name: string;
  price: string;
  tokens: string;
  currency: string;
  isActive: boolean;
}

export function emptyBundleForm(): BundleForm {
  return {
    code: '',
    name: '',
    price: '',
    tokens: '',
    currency: 'USD',
    isActive: true,
  };
}

export function bundleForm(bundle: AdminPriceBundle): BundleForm {
  return {
    code: bundle.code,
    name: bundle.name,
    price: centsToDollars(bundle.priceCents),
    tokens: String(bundle.tokens),
    currency: bundle.currency,
    isActive: bundle.isActive,
  };
}

/** "5.00" for 500. */
export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** Cents for "5", "5.5" or "5.99"; null when it is not an amount with at most two decimals. */
export function dollarsToCents(text: string): number | null {
  const value = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const cents = Math.round(Number(value) * 100);
  return Number.isSafeInteger(cents) && cents > 0 && cents <= MAX_PRICE_CENTS
    ? cents
    : null;
}

/** Why the form cannot be saved, or null when it can. */
export function bundleFormProblem(form: BundleForm): string | null {
  if (!BUNDLE_CODE_RE.test(form.code.trim())) {
    return 'The code must start with a letter and use lowercase letters, digits, - or _ (2 to 64 characters).';
  }
  const name = form.name.trim();
  if (!name || name.length > 120) {
    return 'The name must be 1 to 120 characters.';
  }
  if (dollarsToCents(form.price) === null) {
    return 'The price must be an amount like 5 or 5.99, above 0.';
  }
  if (!/^\d+$/.test(form.tokens.trim())) {
    return 'The tokens must be a whole number.';
  }
  const tokens = Number(form.tokens.trim());
  if (tokens < 1 || tokens > MAX_TOKENS) {
    return `The tokens must be from 1 to ${MAX_TOKENS}.`;
  }
  if (!/^[A-Za-z]{3}$/.test(form.currency.trim())) {
    return 'The currency must be a three letter code like USD.';
  }
  return null;
}

/** The body of the create or update call. Only call it when the form has no problem. */
export function toBundleInput(form: BundleForm): PriceBundleInput {
  return {
    code: form.code.trim(),
    name: form.name.trim(),
    priceCents: dollarsToCents(form.price) ?? 0,
    tokens: Number(form.tokens.trim()),
    currency: form.currency.trim().toUpperCase(),
    isActive: form.isActive,
  };
}

/** A new bundle goes after the existing ones. */
export function nextSortOrder(bundles: readonly AdminPriceBundle[]): number {
  return (
    bundles.reduce((max, bundle) => Math.max(max, bundle.sortOrder), 0) +
    SORT_ORDER_STEP
  );
}

/**
 * The list with the bundle at `from` moved to `to`, or null when that is not a move (an edge of
 * the list, or the same place). The caller saves the new order.
 */
export function moveBundle(
  bundles: readonly AdminPriceBundle[],
  from: number,
  to: number
): AdminPriceBundle[] | null {
  if (from === to || to < 0 || to >= bundles.length) return null;
  if (from < 0 || from >= bundles.length) return null;
  const next = [...bundles];
  const [moved] = next.splice(from, 1);
  if (!moved) return null;
  next.splice(to, 0, moved);
  return next;
}
