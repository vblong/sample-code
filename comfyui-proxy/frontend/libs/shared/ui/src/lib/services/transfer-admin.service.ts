import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  TransferBundle,
  TransferExportRequest,
  TransferImportRequest,
  TransferPlan,
  TransferResult,
} from '../models/transfer.model';

/** Admin API to move workflows, tasks and allowed node classes between environments. */
@Injectable({ providedIn: 'root' })
export class TransferAdminService {
  private readonly http = inject(HttpClient);
  private readonly base = 'admin/transfer';

  /** The file to save: the chosen items, and what they need when `withDependencies` is set. */
  exportBundle(request: TransferExportRequest) {
    return this.http.post<TransferBundle>(`${this.base}/export`, request);
  }

  /** What importing the file would do here. Nothing is changed. */
  preview(bundle: TransferBundle) {
    return this.http.post<TransferPlan>(`${this.base}/preview`, { bundle });
  }

  /** Imports the selected items. They are independent: one that fails does not stop the others. */
  importBundle(request: TransferImportRequest) {
    return this.http.post<{ results: TransferResult[] }>(
      `${this.base}/import`,
      request
    );
  }
}
