import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import {
  CreatedTaskOrder,
  PublicTask,
  TaskOrderOutput,
} from '../models/task.model';

/** The task side of the app: what users pick from and order. */
@Injectable({ providedIn: 'root' })
export class TaskOrderService {
  private readonly http = inject(HttpClient);

  list(): Observable<PublicTask[]> {
    return this.http
      .get<{ tasks: PublicTask[] }>('tasks')
      .pipe(map((result) => result.tasks));
  }

  /**
   * Creates an order. `files` has one entry per input slot of the task, `options` holds the
   * extras the user chose. Nothing is charged unless everything is valid.
   */
  createOrder(
    taskId: number,
    files: Record<string, Blob>,
    options: Record<string, unknown> = {}
  ) {
    const form = new FormData();
    for (const [slot, file] of Object.entries(files)) {
      form.append(slot, file, this.fileName(slot, file));
    }
    form.append('options', JSON.stringify(options));
    return this.http.post<CreatedTaskOrder>(`tasks/${taskId}/orders`, form);
  }

  /** The files of a finished order, with signed urls. */
  getOutputs(orderId: string): Observable<TaskOrderOutput[]> {
    return this.http
      .get<{ outputs: TaskOrderOutput[] }>(`order/${orderId}/outputs`)
      .pipe(map((result) => result.outputs));
  }

  // The server decides the real type from the content; the name is only a label.
  private fileName(slot: string, file: Blob): string {
    return file instanceof File ? file.name : slot;
  }
}
