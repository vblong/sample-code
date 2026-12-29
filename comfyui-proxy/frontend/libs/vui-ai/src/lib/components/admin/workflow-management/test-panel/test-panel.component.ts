import { Component, computed, inject, input, signal } from '@angular/core';
import {
  VuiModule,
  WorkflowAdminService,
  WorkflowTestResult,
} from '@vui/ui';
import {
  buildTestSkeleton,
  isPlainObject,
  itemsToParams,
  ParamItem,
  parseJson,
} from '../workflow-editor.utils';

@Component({
  selector: 'lib-workflow-test-panel',
  imports: [VuiModule],
  templateUrl: './test-panel.component.html',
  styleUrl: './test-panel.component.scss',
})
export class WorkflowTestPanelComponent {
  private readonly service = inject(WorkflowAdminService);

  workflowKey = input.required<string>();
  /** The saved version that is tested. Unsaved edits are not part of it. */
  version = input<number | null>(null);
  /** Params as currently edited, used to suggest sample values. */
  items = input<ParamItem[]>([]);

  valuesText = signal('{}');
  serverText = signal('{}');
  taskText = signal('{}');
  busy = signal(false);
  error = signal<string | null>(null);
  result = signal<WorkflowTestResult | null>(null);

  graphJson = computed(() => JSON.stringify(this.result()?.graph ?? {}, null, 2));
  resolvedJson = computed(() =>
    JSON.stringify(this.result()?.values ?? {}, null, 2)
  );

  fill() {
    const { values, server, task } = buildTestSkeleton(
      itemsToParams(this.items()).params
    );
    this.valuesText.set(JSON.stringify(values, null, 2));
    this.serverText.set(JSON.stringify(server, null, 2));
    this.taskText.set(JSON.stringify(task, null, 2));
  }

  run() {
    const version = this.version();
    const values = parseJson<unknown>(this.valuesText());
    const server = parseJson<unknown>(this.serverText());
    const task = parseJson<unknown>(this.taskText());
    if (
      version === null ||
      !isPlainObject(values.value) ||
      !isPlainObject(server.value) ||
      !isPlainObject(task.value)
    ) {
      this.error.set('All three inputs must be JSON objects');
      return;
    }
    this.error.set(null);
    this.busy.set(true);
    this.service
      .test(this.workflowKey(), {
        version,
        values: values.value,
        server: server.value,
        task: task.value,
      })
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.result.set(result);
        },
        error: (err) => {
          this.busy.set(false);
          this.result.set(null);
          this.error.set(err?.error?.message ?? 'Test failed');
        },
      });
  }
}
