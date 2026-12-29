import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import {
  AdminPayment,
  MyPayment,
  PaymentFilters,
} from '../models/payment.model';

/** The user's own purchases (`/payments/me`) and the admin ledger (`/admin/payments`). */
@Injectable({ providedIn: 'root' })
export class PaymentService {
  private readonly http = inject(HttpClient);

  mine(limit = 50, offset = 0): Observable<MyPayment[]> {
    return this.http
      .get<{ payments: MyPayment[] }>('payments/me', {
        params: new HttpParams().set('limit', limit).set('offset', offset),
      })
      .pipe(map((result) => result.payments));
  }

  list(filters: PaymentFilters = {}): Observable<AdminPayment[]> {
    let params = new HttpParams();
    if (filters.provider) params = params.set('provider', filters.provider);
    if (filters.status) params = params.set('status', filters.status);
    if (filters.userId !== undefined) {
      params = params.set('userId', filters.userId);
    }
    if (filters.limit !== undefined) params = params.set('limit', filters.limit);
    if (filters.offset !== undefined) {
      params = params.set('offset', filters.offset);
    }

    return this.http
      .get<{ payments: AdminPayment[] }>('admin/payments', { params })
      .pipe(map((result) => result.payments));
  }
}
