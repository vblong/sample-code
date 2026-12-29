import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import {
  AdminTask,
  AdminTaskDetail,
  TaskImageKind,
  TaskInput,
  WorkflowForTask,
} from '../models/task.model';

/** Admin API of the tasks (`/admin/tasks`). */
@Injectable({ providedIn: 'root' })
export class TaskAdminService {
  private readonly http = inject(HttpClient);
  private readonly base = 'admin/tasks';

  list(): Observable<AdminTask[]> {
    return this.http
      .get<{ tasks: AdminTask[] }>(this.base)
      .pipe(map((result) => result.tasks));
  }

  get(id: number) {
    return this.http.get<AdminTaskDetail>(`${this.base}/${id}`);
  }

  /** The inputs, options and task params of a workflow, to build the preset form. */
  describeWorkflow(key: string) {
    return this.http.get<WorkflowForTask>(
      `${this.base}/workflow-schema/${encodeURIComponent(key)}`
    );
  }

  create(task: Partial<TaskInput> & { name: string }) {
    return this.http.post<AdminTaskDetail>(this.base, task);
  }

  /** Partial: only the fields that are sent change. `workflowKey: null` unassigns the workflow. */
  update(id: number, changes: Partial<TaskInput>) {
    return this.http.put<AdminTaskDetail>(`${this.base}/${id}`, changes);
  }

  /** Soft delete. `pendingOrders` counts the open or running orders of the task. */
  delete(id: number) {
    return this.http.delete<{ message: string; pendingOrders: number }>(
      `${this.base}/${id}`
    );
  }

  /**
   * A hidden copy of a task, with the same price, presets and pictures. `workflowKey` gives the
   * copy another workflow; the presets must then fit it.
   */
  duplicate(id: number, name: string, workflowKey?: string) {
    return this.http.post<AdminTaskDetail>(
      `${this.base}/${id}/duplicate`,
      workflowKey === undefined ? { name } : { name, workflowKey }
    );
  }

  /**
   * Puts the tasks in the order users see them, first to last. Tasks that are not in the list
   * follow the others, so the list may be stale without losing anything.
   */
  reorder(ids: number[]) {
    return this.http.put<{ updated: number }>(`${this.base}/order`, { ids });
  }

  /** Replaces the before or after picture. Resolves with the updated task. */
  uploadImage(id: number, kind: TaskImageKind, file: File) {
    const form = new FormData();
    form.append('image', file, file.name);
    return this.http.put<AdminTaskDetail>(
      `${this.base}/${id}/images/${kind}`,
      form
    );
  }

  removeImage(id: number, kind: TaskImageKind) {
    return this.http.delete<AdminTaskDetail>(
      `${this.base}/${id}/images/${kind}`
    );
  }

  /**
   * Sets the example picture of one value of one option. `value` is the value as text, in the
   * form of `optionValueKey` ("true", "5", "Beach"); it is checked against the option on the server.
   */
  uploadOptionImage(id: number, param: string, value: string, file: File) {
    const form = new FormData();
    form.append('image', file, file.name);
    return this.http.put<AdminTaskDetail>(this.optionImageUrl(id, param, value), form);
  }

  removeOptionImage(id: number, param: string, value: string) {
    return this.http.delete<AdminTaskDetail>(this.optionImageUrl(id, param, value));
  }

  private optionImageUrl(id: number, param: string, value: string) {
    return `${this.base}/${id}/option-images/${encodeURIComponent(param)}/${encodeURIComponent(value)}`;
  }
}
