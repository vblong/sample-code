import { WorkflowSummary } from '@vui/ui';

/** Whether a version is live: tasks can only use a workflow that has an active version. */
export type WorkflowStatus = 'active' | 'inactive';

export interface WorkflowFilters {
  /** Matches the key. */
  search: string;
  status: WorkflowStatus | '';
}

export const EMPTY_WORKFLOW_FILTERS: WorkflowFilters = {
  search: '',
  status: '',
};

export type WorkflowSortKey = 'key' | 'status' | 'latestVersion';

export interface WorkflowSort {
  active: WorkflowSortKey | '';
  direction: 'asc' | 'desc' | '';
}

export const NO_WORKFLOW_SORT: WorkflowSort = { active: '', direction: '' };

export const WORKFLOW_STATUS_OPTIONS: { value: WorkflowStatus; label: string }[] = [
  { value: 'active', label: 'Has an active version' },
  { value: 'inactive', label: 'No active version' },
];

const SORT_KEYS: WorkflowSortKey[] = ['key', 'status', 'latestVersion'];

export const workflowStatus = (workflow: WorkflowSummary): WorkflowStatus =>
  workflow.activeVersion !== null ? 'active' : 'inactive';

export const hasWorkflowFilters = (filters: WorkflowFilters) =>
  !!(filters.search.trim() || filters.status);

export function filterWorkflows(
  workflows: WorkflowSummary[],
  filters: WorkflowFilters
): WorkflowSummary[] {
  const text = filters.search.trim().toLowerCase();
  return workflows.filter((workflow) => {
    if (filters.status && workflowStatus(workflow) !== filters.status) {
      return false;
    }
    return !text || workflow.key.toLowerCase().includes(text);
  });
}

const compareText = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

/**
 * Sorts a copy. A workflow without an active version always comes last when sorting by the
 * active version, whichever way; equal workflows keep the order they came in.
 */
export function sortWorkflows(
  workflows: WorkflowSummary[],
  sort: WorkflowSort
): WorkflowSummary[] {
  if (!sort.active || !sort.direction) return workflows;
  const sign = sort.direction === 'asc' ? 1 : -1;

  const compare = (a: WorkflowSummary, b: WorkflowSummary): number => {
    switch (sort.active) {
      case 'key':
        return compareText(a.key, b.key) * sign;
      case 'status':
        if (a.activeVersion === null || b.activeVersion === null) {
          return a.activeVersion === b.activeVersion
            ? 0
            : a.activeVersion === null
            ? 1
            : -1;
        }
        return (a.activeVersion - b.activeVersion) * sign;
      case 'latestVersion':
        return (a.latestVersion - b.latestVersion) * sign;
      default:
        return 0;
    }
  };
  return [...workflows].sort(compare);
}

/** The filters and the sort of an address (`?q=...&status=active&sort=key&dir=desc`). */
export function workflowStateFromParams(params: {
  get(name: string): string | null;
}): { filters: WorkflowFilters; sort: WorkflowSort } {
  const status = params.get('status');
  const sort = params.get('sort');
  const dir = params.get('dir');
  return {
    filters: {
      search: params.get('q') ?? '',
      status: WORKFLOW_STATUS_OPTIONS.some((o) => o.value === status)
        ? (status as WorkflowStatus)
        : '',
    },
    sort:
      SORT_KEYS.includes(sort as WorkflowSortKey) &&
      (dir === 'asc' || dir === 'desc')
        ? { active: sort as WorkflowSortKey, direction: dir }
        : NO_WORKFLOW_SORT,
  };
}

/** The other way round; what is not set is null, which removes it from the address. */
export function workflowParamsFromState(
  filters: WorkflowFilters,
  sort: WorkflowSort
): Record<string, string | null> {
  const sorted = !!(sort.active && sort.direction);
  return {
    q: filters.search.trim() || null,
    status: filters.status || null,
    sort: sorted ? sort.active : null,
    dir: sorted ? sort.direction : null,
  };
}
