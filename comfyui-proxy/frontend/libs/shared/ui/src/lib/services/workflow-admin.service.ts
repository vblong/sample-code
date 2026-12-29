import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, throwError } from 'rxjs';
import {
  AllowedNodeClass,
  NodeClassInput,
  NodeClassList,
  WorkflowDefinition,
  WorkflowDetail,
  WorkflowDraft,
  WorkflowImportRequest,
  WorkflowImportResult,
  WorkflowSaveRequest,
  WorkflowSummary,
  WorkflowTestRequest,
  WorkflowTestResult,
  WorkflowValidationResult,
} from '../models/workflow.model';

/** Admin API of the workflow engine (`/admin/workflows`). */
@Injectable({
  providedIn: 'root',
})
export class WorkflowAdminService {
  private readonly http = inject(HttpClient);
  private readonly base = 'admin/workflows';

  private url(key: string, ...rest: (string | number)[]) {
    return [this.base, encodeURIComponent(key), ...rest].join('/');
  }

  list(): Observable<WorkflowSummary[]> {
    return this.http
      .get<{ workflows: WorkflowSummary[] }>(this.base)
      .pipe(map((result) => result.workflows));
  }

  get(key: string) {
    return this.http.get<WorkflowDetail>(this.url(key));
  }

  getVersion(key: string, version: number) {
    return this.http.get<WorkflowDefinition>(
      this.url(key, 'versions', version)
    );
  }

  /** Renames the nodes of a ComfyUI "API format" export. Nothing is saved. */
  importGraph(request: WorkflowImportRequest) {
    return this.http.post<WorkflowImportResult>(
      `${this.base}/import`,
      request
    );
  }

  /** The API answers an invalid draft with 400, which is a result here, not an error. */
  validate(draft: WorkflowDraft): Observable<WorkflowValidationResult> {
    return this.http
      .post<WorkflowValidationResult>(`${this.base}/validate`, draft)
      .pipe(
        catchError((err) =>
          err?.status === 400 && Array.isArray(err.error?.errors)
            ? of({ valid: false, errors: err.error.errors as string[] })
            : throwError(() => err)
        )
      );
  }

  /** Saves a new version; it goes live only with `activate: true`. */
  save(key: string, request: WorkflowSaveRequest) {
    return this.http.put<WorkflowDefinition>(this.url(key), request);
  }

  activate(key: string, version: number, force = false) {
    return this.http.post(
      this.url(key, 'versions', version, 'activate'),
      force ? { force: true } : {}
    );
  }

  /** Dry run of a saved version: returns the graph that would be sent to ComfyUI. */
  test(key: string, request: WorkflowTestRequest) {
    return this.http.post<WorkflowTestResult>(this.url(key, 'test'), request);
  }

  deleteVersion(key: string, version: number) {
    return this.http.delete(this.url(key, 'versions', version));
  }

  deleteWorkflow(key: string) {
    return this.http.delete(this.url(key));
  }

  /**
   * Copies a version into a new workflow, as its version 1: `version` defaults to the active one
   * (the latest when none is active). The copy starts inactive.
   */
  duplicate(key: string, newKey: string, version?: number) {
    return this.http.post<WorkflowDefinition>(
      this.url(key, 'duplicate'),
      version === undefined ? { newKey } : { newKey, version }
    );
  }

  /** Every node class workflows may use: built in, from the environment, and allowed in the app. */
  listNodeClasses() {
    return this.http.get<NodeClassList>(`${this.base}/node-classes`);
  }

  /** Allows a node class. Whatever is allowed can run on the ComfyUI machine. */
  allowNodeClass(input: NodeClassInput) {
    return this.http.post<AllowedNodeClass>(`${this.base}/node-classes`, input);
  }

  /** Takes an allowed class away. Workflows already saved keep running. */
  removeNodeClass(id: number) {
    return this.http.delete(`${this.base}/node-classes/${id}`);
  }
}
