import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSortModule, Sort } from '@angular/material/sort';
import { ActivatedRoute, Router } from '@angular/router';
import {
  ConfirmationDialogComponent,
  DuplicateDialogComponent,
  DuplicateDialogData,
  NotificationService,
  suggestCopyKey,
  VuiModule,
  WORKFLOW_KEY_HINT,
  WORKFLOW_KEY_PATTERN,
  WorkflowAdminService,
  WorkflowDefinition,
  WorkflowSummary,
} from '@vui/ui';
import {
  EMPTY_WORKFLOW_FILTERS,
  filterWorkflows,
  hasWorkflowFilters,
  NO_WORKFLOW_SORT,
  sortWorkflows,
  WORKFLOW_STATUS_OPTIONS,
  WorkflowFilters,
  workflowParamsFromState,
  WorkflowSort,
  WorkflowSortKey,
  workflowStateFromParams,
} from './workflow-table.utils';

@Component({
  selector: 'lib-workflow-management',
  imports: [VuiModule, MatSortModule],
  templateUrl: './workflow-management.component.html',
  styleUrl: './workflow-management.component.scss',
})
export class WorkflowManagementComponent implements OnInit {
  private readonly service = inject(WorkflowAdminService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly displayedColumns = ['key', 'status', 'latestVersion', 'actions'];
  readonly statusOptions = WORKFLOW_STATUS_OPTIONS;
  workflows = signal<WorkflowSummary[]>([]);
  loading = signal(false);

  // The filters and the sort live in the address too (?q=&status=&sort=&dir=), so they are still
  // there after editing a workflow and coming back.
  private readonly initial = workflowStateFromParams(
    this.route.snapshot.queryParamMap
  );
  filters = signal<WorkflowFilters>(this.initial.filters);
  sort = signal<WorkflowSort>(this.initial.sort);

  filtered = computed(() => filterWorkflows(this.workflows(), this.filters()));
  /** What the table shows: the filtered workflows, in the chosen order (the server's by default). */
  rows = computed(() => sortWorkflows(this.filtered(), this.sort()));
  filtering = computed(() => hasWorkflowFilters(this.filters()));

  ngOnInit() {
    this.loadData();
  }

  onSearch(search: string) {
    this.filters.update((f) => ({ ...f, search }));
  }

  setStatus(status: WorkflowFilters['status']) {
    this.filters.update((f) => ({ ...f, status }));
    this.syncAddress();
  }

  clearFilters() {
    this.filters.set(EMPTY_WORKFLOW_FILTERS);
    this.syncAddress();
  }

  onSort(event: Sort) {
    this.sort.set(
      event.direction
        ? { active: event.active as WorkflowSortKey, direction: event.direction }
        : NO_WORKFLOW_SORT
    );
    this.syncAddress();
  }

  /** The search text reaches the address when the box is left, not at every key. */
  syncAddress() {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: workflowParamsFromState(this.filters(), this.sort()),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  loadData() {
    this.loading.set(true);
    this.service.list().subscribe({
      next: (workflows) => {
        this.workflows.set(workflows);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  /** Asks for the key of the copy, makes it, and opens it in the editor. */
  onDuplicate(workflow: WorkflowSummary) {
    const data: DuplicateDialogData<WorkflowDefinition> = {
      title: `Duplicate workflow "${workflow.key}"`,
      description:
        workflow.activeVersion !== null
          ? `Copies the active version (v${workflow.activeVersion}) into a new workflow. The copy starts inactive: activate a version before tasks can use it.`
          : 'No version is active, so the latest version is copied into a new workflow. The copy starts inactive: activate a version before tasks can use it.',
      label: 'Key of the new workflow',
      value: suggestCopyKey(
        workflow.key,
        this.workflows().map((w) => w.key)
      ),
      maxLength: 64,
      pattern: WORKFLOW_KEY_PATTERN,
      patternHint: WORKFLOW_KEY_HINT,
      submit: (newKey) => this.service.duplicate(workflow.key, newKey),
    };
    this.dialog
      .open<
        DuplicateDialogComponent<WorkflowDefinition>,
        DuplicateDialogData<WorkflowDefinition>,
        WorkflowDefinition | undefined
      >(DuplicateDialogComponent, { data })
      .afterClosed()
      .subscribe((copy) => {
        if (!copy) return;
        this.notification.show(`Copied to "${copy.key}"`);
        this.router.navigate(['/admin/workflows/edit', copy.key]);
      });
  }

  onDelete(workflow: WorkflowSummary) {
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          title: `Delete workflow "${workflow.key}"?`,
          description:
            'All versions are deleted. This is refused while open or running orders use it.',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.service.deleteWorkflow(workflow.key).subscribe({
          next: () => {
            this.notification.showDeleted();
            this.loadData();
          },
          error: (err) => this.notification.showHttpErrorResponse(err),
        });
      });
  }
}
