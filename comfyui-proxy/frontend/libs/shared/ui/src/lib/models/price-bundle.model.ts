export interface PriceBundle {
  id: number;
  price: number;
  tokens: number;
  save: number;
  usdPerImage: number;
  usdPerImageMax: number;
  totalImages: number;
  totalImagesMax: number;
  /**
   * The bundle's slug and its price in cents. Optional so the page also works against an older
   * backend during a rolling deploy.
   */
  code?: string;
  priceCents?: number;
  currency?: string;
}

/** A row of `/admin/price-bundles`: the stored fields, active or not. */
export interface AdminPriceBundle {
  id: number;
  code: string;
  name: string;
  priceCents: number;
  currency: string;
  tokens: number;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** The body of `POST /admin/price-bundles` and, partially, of `PUT /admin/price-bundles/:id`. */
export interface PriceBundleInput {
  code: string;
  name: string;
  priceCents: number;
  currency: string;
  tokens: number;
  isActive: boolean;
  sortOrder?: number;
}

/** The numbers an admin can change without a deploy (`/admin/settings`). */
export interface AppSettings {
  free_tokens_amount: number;
  signup_bonus: number;
}
