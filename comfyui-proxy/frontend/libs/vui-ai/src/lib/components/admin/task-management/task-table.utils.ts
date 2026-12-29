import { AdminTask } from '@vui/ui';

/** What the status column shows: a problem first, then who can see the task. */
export type TaskStatus = 'attention' | 'live' | 'test' | 'hidden';

export const NO_WORKFLOW = '__none__';

export interface TaskFilters {
  /** Matches the name, description, category and workflow key. */
  search: string;
  /** A category, or '' for all. */
  category: string;
  status: TaskStatus | '';
  /** A workflow key, NO_WORKFLOW for tasks without one, or '' for all. */
  workflow: string;
}

export const EMPTY_FILTERS: TaskFilters = {
  search: '',
  category: '',
  status: '',
  workflow: '',
};

export type SortKey =
  | 'order'
  | 'name'
  | 'category'
  | 'workflow'
  | 'price'
  | 'status'
  | 'visibility';

export interface TaskSort {
  active: SortKey | '';
  direction: 'asc' | 'desc' | '';
}

export const NO_SORT: TaskSort = { active: '', direction: '' };

export const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: 'attention', label: 'Needs attention' },
  { value: 'live', label: 'Live' },
  { value: 'test', label: 'Test' },
  { value: 'hidden', label: 'Hidden' },
];

const SORT_KEYS: SortKey[] = [
  'order',
  'name',
  'category',
  'workflow',
  'price',
  'status',
  'visibility',
];

export function taskStatus(task: AdminTask): TaskStatus {
  return task.issues.length ? 'attention' : task.visibility;
}

export const hasFilters = (filters: TaskFilters) =>
  !!(filters.search.trim() || filters.category || filters.status || filters.workflow);

export function filterTasks(
  tasks: AdminTask[],
  filters: TaskFilters
): AdminTask[] {
  const text = filters.search.trim().toLowerCase();
  return tasks.filter((task) => {
    if (filters.category && task.category !== filters.category) return false;
    if (filters.status && taskStatus(task) !== filters.status) return false;
    if (filters.workflow) {
      const matches =
        filters.workflow === NO_WORKFLOW
          ? !task.workflowKey
          : task.workflowKey === filters.workflow;
      if (!matches) return false;
    }
    if (text) {
      const haystack =
        `${task.name} ${task.description ?? ''} ${task.category} ${task.workflowKey ?? ''}`.toLowerCase();
      if (!haystack.includes(text)) return false;
    }
    return true;
  });
}

const text = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

const STATUS_RANK: Record<TaskStatus, number> = {
  attention: 0,
  live: 1,
  test: 2,
  hidden: 3,
};
// By how many people can see it: hidden, then test (admins), then live.
const VISIBILITY_RANK = { hidden: 0, test: 1, live: 2 } as const;

/** Sorts a copy. A task without a workflow always comes last; equal tasks keep the order they came in. */
export function sortTasks(tasks: AdminTask[], sort: TaskSort): AdminTask[] {
  if (!sort.active || !sort.direction) return tasks;
  const sign = sort.direction === 'asc' ? 1 : -1;

  const compare = (a: AdminTask, b: AdminTask): number => {
    switch (sort.active) {
      case 'order':
        return (a.sortOrder - b.sortOrder) * sign || (a.id - b.id) * sign;
      case 'name':
        return text(a.name, b.name) * sign;
      case 'category':
        return text(a.category, b.category) * sign;
      case 'workflow':
        if (!a.workflowKey || !b.workflowKey) {
          return a.workflowKey === b.workflowKey ? 0 : a.workflowKey ? -1 : 1;
        }
        return text(a.workflowKey, b.workflowKey) * sign;
      case 'price':
        return (
          (a.tokenCost - b.tokenCost) * sign ||
          (Number(a.isPremium) - Number(b.isPremium)) * sign
        );
      case 'status':
        return (STATUS_RANK[taskStatus(a)] - STATUS_RANK[taskStatus(b)]) * sign;
      case 'visibility':
        return (
          (VISIBILITY_RANK[a.visibility] - VISIBILITY_RANK[b.visibility]) * sign
        );
      default:
        return 0;
    }
  };
  return [...tasks].sort(compare);
}

/** The categories in use, to filter by. */
export function categoryOptions(tasks: AdminTask[]): string[] {
  return [...new Set(tasks.map((t) => t.category))].sort(text);
}

/** The workflows in use, to filter by. */
export function workflowOptions(tasks: AdminTask[]): string[] {
  return [
    ...new Set(tasks.map((t) => t.workflowKey).filter((k): k is string => !!k)),
  ].sort(text);
}

/** The filters and the sort of an address (`?q=...&category=...&sort=name&dir=desc`). */
export function stateFromParams(params: { get(name: string): string | null }): {
  filters: TaskFilters;
  sort: TaskSort;
} {
  const status = params.get('status');
  const sort = params.get('sort');
  const dir = params.get('dir');
  const known = SORT_KEYS.includes(sort as SortKey);
  return {
    filters: {
      search: params.get('q') ?? '',
      category: params.get('category') ?? '',
      status: STATUS_OPTIONS.some((o) => o.value === status)
        ? (status as TaskStatus)
        : '',
      workflow: params.get('workflow') ?? '',
    },
    sort:
      known && (dir === 'asc' || dir === 'desc')
        ? { active: sort as SortKey, direction: dir }
        : NO_SORT,
  };
}

/** The other way round; what is not set is null, which removes it from the address. */
export function paramsFromState(
  filters: TaskFilters,
  sort: TaskSort
): Record<string, string | null> {
  return {
    q: filters.search.trim() || null,
    category: filters.category || null,
    status: filters.status || null,
    workflow: filters.workflow || null,
    sort: sort.active && sort.direction ? sort.active : null,
    dir: sort.active && sort.direction ? sort.direction : null,
  };
}

/** The gap between two positions, the same as the server uses when it numbers the tasks. */
export const SORT_ORDER_STEP = 10;

/**
 * The whole list after one shown task moves from one place to another. `shown` is what the table
 * shows now, in the order of `all` (so no sort is active), possibly only some of the tasks because
 * of the filters. The shown tasks are put in their new order into the places that the shown tasks
 * occupied, so the tasks that are filtered out stay exactly where they were. Returns `all` itself
 * when nothing moves.
 */
export function moveShownTask(
  all: AdminTask[],
  shown: AdminTask[],
  from: number,
  to: number
): AdminTask[] {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= shown.length ||
    to >= shown.length
  ) {
    return all;
  }
  const reordered = [...shown];
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved as AdminTask);

  const shownIds = new Set(shown.map((t) => t.id));
  const slots = all.flatMap((t, index) => (shownIds.has(t.id) ? [index] : []));
  const result = [...all];
  slots.forEach((slot, i) => (result[slot] = reordered[i] as AdminTask));
  return result;
}

/** The same tasks with the positions the server gives them after a reorder. */
export function withSortOrder(tasks: AdminTask[]): AdminTask[] {
  return tasks.map((t, i) => ({ ...t, sortOrder: (i + 1) * SORT_ORDER_STEP }));
}
