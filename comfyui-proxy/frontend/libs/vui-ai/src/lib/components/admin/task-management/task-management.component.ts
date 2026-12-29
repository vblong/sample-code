import { Component, computed, ElementRef, inject, OnInit, signal } from '@angular/core';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { MatDialog } from '@angular/material/dialog';
import { MatSortModule, Sort } from '@angular/material/sort';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, of } from 'rxjs';
import {
  AdminTask,
  AdminTaskDetail,
  ConfirmationDialogComponent,
  DuplicateDialogComponent,
  DuplicateDialogData,
  MAX_TASK_NAME_LENGTH,
  NotificationService,
  suggestCopyName,
  TaskAdminService,
  TaskVisibility,
  VuiModule,
  WorkflowAdminService,
  WorkflowSummary,
} from '@vui/ui';
import { VISIBILITY_OPTIONS } from './task-editor.utils';
import {
  categoryOptions,
  EMPTY_FILTERS,
  filterTasks,
  hasFilters,
  moveShownTask,
  NO_SORT,
  NO_WORKFLOW,
  paramsFromState,
  SortKey,
  sortTasks,
  stateFromParams,
  STATUS_OPTIONS,
  TaskFilters,
  TaskSort,
  withSortOrder,
  workflowOptions,
} from './task-table.utils';

@Component({
  selector: 'lib-task-management',
  imports: [VuiModule, MatSortModule, DragDropModule],
  templateUrl: './task-management.component.html',
  styleUrl: './task-management.component.scss',
})
export class TaskManagementComponent implements OnInit {
  private readonly service = inject(TaskAdminService);
  private readonly workflowService = inject(WorkflowAdminService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly displayedColumns = [
    'drag',
    'order',
    'name',
    'category',
    'workflow',
    'price',
    'status',
    'visibility',
    'actions',
  ];
  readonly visibilityOptions = VISIBILITY_OPTIONS;
  readonly statusOptions = STATUS_OPTIONS;
  readonly noWorkflow = NO_WORKFLOW;
  tasks = signal<AdminTask[]>([]);
  loading = signal(false);

  // The filters and the sort live in the address too (?q=&category=&status=&workflow=&sort=&dir=),
  // so they are still there after editing a task and coming back.
  private readonly initial = stateFromParams(this.route.snapshot.queryParamMap);
  filters = signal<TaskFilters>(this.initial.filters);
  sort = signal<TaskSort>(this.initial.sort);

  categories = computed(() => categoryOptions(this.tasks()));
  workflows = computed(() => workflowOptions(this.tasks()));
  filtered = computed(() => filterTasks(this.tasks(), this.filters()));
  /** What the table shows: the filtered tasks, in the chosen order (the server's order by default). */
  rows = computed(() => sortTasks(this.filtered(), this.sort()));
  filtering = computed(() => hasFilters(this.filters()));

  /** Saving a new order: the table cannot be dragged meanwhile, so two saves never overlap. */
  saving = signal(false);
  /** Dragging changes the order users see, so it only makes sense in that order (no column sort). */
  canReorder = computed(() => !this.sort().active);
  dragDisabled = computed(() => !this.canReorder() || this.saving());

  ngOnInit() {
    this.loadData();
  }

  /** Dropped after dragging: the row at `previousIndex` of the shown rows goes to `currentIndex`. */
  onDrop(event: CdkDragDrop<AdminTask[]>) {
    this.move(event.previousIndex, event.currentIndex);
  }

  /** Up and down arrows on the handle of a row do the same as dragging it, for the keyboard. */
  onHandleKey(event: KeyboardEvent, index: number) {
    const delta = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!delta || this.dragDisabled()) return;
    event.preventDefault();
    const task = this.rows()[index];
    this.move(index, index + delta);
    // The row is drawn again in its new place; the handle gets the focus back.
    if (task) setTimeout(() => this.focusHandle(task.id));
  }

  /**
   * Moves a shown task to another place among the shown ones (the tasks that are filtered out
   * keep theirs), shows the result at once and saves it. When saving fails the list is read again.
   */
  move(from: number, to: number) {
    if (this.dragDisabled()) return;
    const all = moveShownTask(this.tasks(), this.rows(), from, to);
    if (all === this.tasks()) return;
    const ordered = withSortOrder(all);
    this.tasks.set(ordered);
    this.saving.set(true);
    this.service.reorder(ordered.map((t) => t.id)).subscribe({
      next: () => this.saving.set(false),
      error: (err) => {
        this.saving.set(false);
        this.notification.showHttpErrorResponse(err);
        this.loadData();
      },
    });
  }

  /** Rows are followed by task id, so a reorder moves the rows that exist instead of building new ones. */
  readonly trackById = (_index: number, task: AdminTask) => task.id;

  /** Back to the order users see, so the rows can be dragged. */
  showUserOrder() {
    this.onSort({ active: '', direction: '' });
  }

  private focusHandle(id: number) {
    this.host.nativeElement
      .querySelector<HTMLElement>(`[data-drag-handle="${id}"]`)
      ?.focus();
  }

  onSearch(search: string) {
    this.filters.update((f) => ({ ...f, search }));
  }

  /** A change of any filter except the text; the text reaches the address when the box is left. */
  setFilter<K extends 'category' | 'status' | 'workflow'>(
    name: K,
    value: TaskFilters[K]
  ) {
    this.filters.update((f) => ({ ...f, [name]: value }));
    this.syncAddress();
  }

  clearFilters() {
    this.filters.set(EMPTY_FILTERS);
    this.syncAddress();
  }

  onSort(event: Sort) {
    this.sort.set(
      event.direction
        ? { active: event.active as SortKey, direction: event.direction }
        : NO_SORT
    );
    this.syncAddress();
  }

  syncAddress() {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: paramsFromState(this.filters(), this.sort()),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  loadData() {
    this.loading.set(true);
    this.service.list().subscribe({
      next: (tasks) => {
        this.tasks.set(tasks);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  /** Hides a task, shows it to admins only (test), or shows it to everybody. Pending orders still run. */
  onVisibilityChange(task: AdminTask, visibility: TaskVisibility) {
    this.service.update(task.id, { visibility }).subscribe({
      next: (updated) =>
        this.tasks.update((list) =>
          list.map((t) => (t.id === updated.id ? updated : t))
        ),
      error: (err) => {
        this.notification.showHttpErrorResponse(err);
        this.loadData();
      },
    });
  }

  /**
   * Asks for the name of the copy (and optionally another workflow), makes a hidden copy and opens
   * it in the editor. A failing list of workflows only means the dialog has no workflow choice.
   */
  onDuplicate(task: AdminTask) {
    this.workflowService
      .list()
      .pipe(catchError(() => of([] as WorkflowSummary[])))
      .subscribe((workflows) => {
        const usable = workflows.filter(
          (w) => w.activeVersion !== null && w.key !== task.workflowKey
        );
        const data: DuplicateDialogData<AdminTaskDetail> = {
          title: `Duplicate task "${task.name}"`,
          description:
            'Creates a copy with the same price, presets and pictures. The copy starts hidden: show it to users when it is ready.',
          label: 'Name of the new task',
          value: suggestCopyName(
            task.name,
            this.tasks().map((t) => t.name)
          ),
          maxLength: MAX_TASK_NAME_LENGTH,
          ...(usable.length
            ? {
                select: {
                  label: 'Workflow of the copy',
                  value: '',
                  hint: 'Another workflow only works when it has the same task params as this one.',
                  options: [
                    {
                      value: '',
                      label: `Same as the original (${task.workflowKey ?? 'none'})`,
                    },
                    ...usable.map((w) => ({
                      value: w.key,
                      label: `${w.key} (v${w.activeVersion})`,
                    })),
                  ],
                },
              }
            : {}),
          submit: (name, workflowKey) =>
            this.service.duplicate(task.id, name, workflowKey || undefined),
        };
        this.dialog
          .open<
            DuplicateDialogComponent<AdminTaskDetail>,
            DuplicateDialogData<AdminTaskDetail>,
            AdminTaskDetail | undefined
          >(DuplicateDialogComponent, { data })
          .afterClosed()
          .subscribe((copy) => {
            if (!copy) return;
            this.notification.show(`Copied to "${copy.name}" (hidden)`);
            this.router.navigate(['/admin/tasks/edit', copy.id]);
          });
      });
  }

  onDelete(task: AdminTask) {
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          title: `Delete task "${task.name}"?`,
          description:
            'Users no longer see it. Orders that are still open for it are declined and refunded.',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.service.delete(task.id).subscribe({
          next: (result) => {
            if (result.pendingOrders > 0) {
              this.notification.show(
                `Deleted. ${result.pendingOrders} open order(s) will be declined and refunded.`,
                undefined,
                6000
              );
            } else {
              this.notification.showDeleted();
            }
            this.loadData();
          },
          error: (err) => this.notification.showHttpErrorResponse(err),
        });
      });
  }
}
