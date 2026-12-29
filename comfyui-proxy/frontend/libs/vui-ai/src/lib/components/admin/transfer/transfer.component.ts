import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AdminTask,
  AllowedNodeClass,
  failureMessage,
  NotificationService,
  TaskAdminService,
  TransferAdminService,
  TransferBundle,
  TransferPlan,
  TransferResult,
  VuiModule,
  WorkflowAdminService,
  WorkflowSummary,
} from '@vui/ui';
import {
  describeCounts,
  downloadJson,
  exportFileName,
  kindLabel,
  nodeClassSelectable,
  nodeClassStatusText,
  parseBundleText,
  resultIcon,
  resultsSummary,
  taskStatusText,
  workflowSelectable,
  workflowStatusText,
} from './transfer.utils';

type ExportGroup = 'workflows' | 'tasks' | 'nodeClasses';

/**
 * Moves workflows, tasks and the node classes they need between environments through a file:
 * export in dev, import in production. An import never overwrites anything, and it shows what
 * it would do before it does it.
 */
@Component({
  selector: 'lib-transfer',
  imports: [VuiModule],
  templateUrl: './transfer.component.html',
  styleUrl: './transfer.component.scss',
})
export class TransferComponent implements OnInit {
  private readonly transfer = inject(TransferAdminService);
  private readonly workflowService = inject(WorkflowAdminService);
  private readonly taskService = inject(TaskAdminService);
  private readonly notification = inject(NotificationService);

  readonly describe = describeCounts;
  readonly nodeClassStatus = nodeClassStatusText;
  readonly workflowStatus = workflowStatusText;
  readonly taskStatus = taskStatusText;
  readonly classSelectable = nodeClassSelectable;
  readonly workflowSelectable = workflowSelectable;
  readonly icon = resultIcon;
  readonly kind = kindLabel;
  readonly summary = resultsSummary;

  // --- export ---
  workflows = signal<WorkflowSummary[]>([]);
  tasks = signal<AdminTask[]>([]);
  nodeClasses = signal<AllowedNodeClass[]>([]);
  loading = signal(false);
  exporting = signal(false);
  withDependencies = signal(true);
  chosenWorkflows = signal<ReadonlySet<string>>(new Set());
  chosenTasks = signal<ReadonlySet<number>>(new Set());
  chosenClasses = signal<ReadonlySet<number>>(new Set());

  chosenCount = computed(
    () =>
      this.chosenWorkflows().size +
      this.chosenTasks().size +
      this.chosenClasses().size
  );

  // --- import ---
  fileName = signal<string | null>(null);
  bundle = signal<TransferBundle | null>(null);
  plan = signal<TransferPlan | null>(null);
  fileError = signal<string | null>(null);
  previewing = signal(false);
  importing = signal(false);
  importError = signal<string | null>(null);
  activate = signal(false);
  results = signal<TransferResult[] | null>(null);
  pickedClasses = signal<ReadonlySet<string>>(new Set());
  pickedWorkflows = signal<ReadonlySet<string>>(new Set());
  pickedTasks = signal<ReadonlySet<string>>(new Set());

  pickedCount = computed(
    () =>
      this.pickedClasses().size +
      this.pickedWorkflows().size +
      this.pickedTasks().size
  );

  ngOnInit() {
    this.loadData();
  }

  loadData() {
    this.loading.set(true);
    let pending = 3;
    const done = () => {
      if (--pending === 0) this.loading.set(false);
    };
    const failed = (err: HttpErrorResponse) => {
      this.notification.showHttpErrorResponse(err);
      done();
    };
    this.workflowService.list().subscribe({
      next: (list) => {
        this.workflows.set(list);
        done();
      },
      error: failed,
    });
    this.taskService.list().subscribe({
      next: (list) => {
        this.tasks.set(list);
        done();
      },
      error: failed,
    });
    this.workflowService.listNodeClasses().subscribe({
      next: (list) => {
        this.nodeClasses.set(list.custom);
        done();
      },
      error: failed,
    });
  }

  // --- export ---

  toggleWorkflow(key: string, on: boolean) {
    this.chosenWorkflows.update((set) => toggled(set, key, on));
  }

  toggleTask(id: number, on: boolean) {
    this.chosenTasks.update((set) => toggled(set, id, on));
  }

  toggleClass(id: number, on: boolean) {
    this.chosenClasses.update((set) => toggled(set, id, on));
  }

  /** Chooses or clears a whole group at once. */
  setAll(group: ExportGroup, on: boolean) {
    if (group === 'workflows') {
      this.chosenWorkflows.set(
        new Set(on ? this.workflows().map((w) => w.key) : [])
      );
    } else if (group === 'tasks') {
      this.chosenTasks.set(new Set(on ? this.tasks().map((t) => t.id) : []));
    } else {
      this.chosenClasses.set(
        new Set(on ? this.nodeClasses().map((c) => c.id) : [])
      );
    }
  }

  onExport() {
    if (!this.chosenCount() || this.exporting()) return;
    this.exporting.set(true);
    this.transfer
      .exportBundle({
        workflows: [...this.chosenWorkflows()],
        tasks: [...this.chosenTasks()],
        nodeClasses: [...this.chosenClasses()],
        withDependencies: this.withDependencies(),
      })
      .subscribe({
        next: (bundle) => {
          this.exporting.set(false);
          downloadJson(exportFileName(), bundle);
          this.notification.show(
            `Exported ${describeCounts({
              workflows: bundle.workflows.length,
              tasks: bundle.tasks.length,
              nodeClasses: bundle.nodeClasses.length,
            })}`
          );
        },
        error: (err) => {
          this.exporting.set(false);
          this.notification.showHttpErrorResponse(err);
        },
      });
  }

  // --- import ---

  async onFileChosen(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // So that choosing the same file again (after fixing something) still fires an event.
    input.value = '';
    if (!file) return;
    this.resetImport();
    this.fileName.set(file.name);

    const { bundle, error } = parseBundleText(await file.text());
    if (!bundle) {
      this.fileError.set(error);
      return;
    }
    this.bundle.set(bundle);
    this.previewing.set(true);
    this.transfer.preview(bundle).subscribe({
      next: (plan) => {
        this.previewing.set(false);
        this.plan.set(plan);
        this.pickedClasses.set(
          new Set(
            plan.nodeClasses.filter((c) => c.defaultSelected).map((c) => c.className)
          )
        );
        this.pickedWorkflows.set(
          new Set(
            plan.workflows.filter((w) => w.defaultSelected).map((w) => w.key)
          )
        );
        this.pickedTasks.set(
          new Set(plan.tasks.filter((t) => t.defaultSelected).map((t) => t.name))
        );
      },
      error: (err) => {
        this.previewing.set(false);
        this.fileError.set(failureMessage(err));
      },
    });
  }

  pickClass(name: string, on: boolean) {
    this.pickedClasses.update((set) => toggled(set, name, on));
  }

  pickWorkflow(key: string, on: boolean) {
    this.pickedWorkflows.update((set) => toggled(set, key, on));
  }

  pickTask(name: string, on: boolean) {
    this.pickedTasks.update((set) => toggled(set, name, on));
  }

  onImport() {
    const bundle = this.bundle();
    if (!bundle || !this.pickedCount() || this.importing()) return;
    this.importing.set(true);
    this.importError.set(null);
    this.transfer
      .importBundle({
        bundle,
        selection: {
          nodeClasses: [...this.pickedClasses()],
          workflows: [...this.pickedWorkflows()],
          tasks: [...this.pickedTasks()],
        },
        activateWorkflows: this.activate(),
      })
      .subscribe({
        next: ({ results }) => {
          this.importing.set(false);
          this.results.set(results);
          this.plan.set(null);
          this.loadData();
        },
        error: (err) => {
          this.importing.set(false);
          this.importError.set(failureMessage(err));
        },
      });
  }

  /** Back to choosing a file. */
  resetImport() {
    this.fileName.set(null);
    this.bundle.set(null);
    this.plan.set(null);
    this.fileError.set(null);
    this.importError.set(null);
    this.results.set(null);
    this.activate.set(false);
    this.pickedClasses.set(new Set());
    this.pickedWorkflows.set(new Set());
    this.pickedTasks.set(new Set());
  }

  versionText(item: WorkflowSummary): string {
    return item.activeVersion !== null
      ? `version ${item.activeVersion} is active`
      : `no active version, latest is ${item.latestVersion}`;
  }
}

function toggled<T>(set: ReadonlySet<T>, value: T, on: boolean): ReadonlySet<T> {
  const next = new Set(set);
  if (on) next.add(value);
  else next.delete(value);
  return next;
}
