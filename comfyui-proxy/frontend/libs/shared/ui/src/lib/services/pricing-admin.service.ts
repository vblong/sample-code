import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import {
  AdminPriceBundle,
  AppSettings,
  PriceBundleInput,
} from '../models/price-bundle.model';

/** Admin API of the coin bundles and the app settings (`/admin/price-bundles`, `/admin/settings`). */
@Injectable({ providedIn: 'root' })
export class PricingAdminService {
  private readonly http = inject(HttpClient);
  private readonly bundlesBase = 'admin/price-bundles';
  private readonly settingsBase = 'admin/settings';

  list(): Observable<AdminPriceBundle[]> {
    return this.http
      .get<{ bundles: AdminPriceBundle[] }>(this.bundlesBase)
      .pipe(map((result) => result.bundles));
  }

  create(input: PriceBundleInput) {
    return this.http.post<AdminPriceBundle>(this.bundlesBase, input);
  }

  /** Partial: only the fields that are sent change. */
  update(id: number, changes: Partial<PriceBundleInput>) {
    return this.http.put<AdminPriceBundle>(`${this.bundlesBase}/${id}`, changes);
  }

  /** Soft delete: it leaves `/system` and checkout, but old payments keep their price. */
  deactivate(id: number) {
    return this.http.delete<{ message: string }>(`${this.bundlesBase}/${id}`);
  }

  /** The bundles in the order users see them, first to last. */
  reorder(ids: number[]) {
    return this.http.put<{ changes: unknown[] }>(`${this.bundlesBase}/order`, {
      ids,
    });
  }

  getSettings(): Observable<AppSettings> {
    return this.http
      .get<{ settings: AppSettings }>(this.settingsBase)
      .pipe(map((result) => result.settings));
  }

  saveSettings(changes: Partial<AppSettings>): Observable<AppSettings> {
    return this.http
      .put<{ settings: AppSettings }>(this.settingsBase, changes)
      .pipe(map((result) => result.settings));
  }
}
