import { AdminTask } from '@vui/ui';
import {
  categoryOptions,
  EMPTY_FILTERS,
  filterTasks,
  hasFilters,
  moveShownTask,
  NO_SORT,
  NO_WORKFLOW,
  paramsFromState,
  sortTasks,
  stateFromParams,
  taskStatus,
  withSortOrder,
  workflowOptions,
} from './task-table.utils';

const task = (patch: Partial<AdminTask> = {}): AdminTask => ({
  id: 1,
  name: 'Change clothes',
  description: null,
  category: 'people',
  sortOrder: 0,
  beforeImageUrl: null,
  afterImageUrl: null,
  workflowKey: 'qwen-edit',
  activeVersion: 1,
  presets: {},
  isPremium: false,
  tokenCost: 20,
  estimatedMinutes: null,
  visibility: 'live',
  issues: [],
  isReady: true,
  createdAt: null,
  updatedAt: null,
  ...patch,
});

const catalogue = () => [
  task({ id: 1, name: 'Change clothes', category: 'people', workflowKey: 'qwen-edit', tokenCost: 20, sortOrder: 3 }),
  task({ id: 2, name: 'animate photo', category: 'video', workflowKey: 'wan-video', tokenCost: 60, isPremium: true, sortOrder: 1, visibility: 'test' }),
  task({ id: 3, name: 'Add 10 sparkles', category: 'people', workflowKey: null, tokenCost: 5, sortOrder: 2, visibility: 'hidden', issues: ['No workflow is assigned'] }),
  task({ id: 4, name: 'Add 2 hats', category: 'fun', workflowKey: 'qwen-edit', tokenCost: 20, sortOrder: 2, description: 'Funny HATS' }),
];
const ids = (tasks: AdminTask[]) => tasks.map((t) => t.id);

describe('taskStatus', () => {
  it('puts a problem before who can see the task', () => {
    expect(taskStatus(task({ issues: ['x'], visibility: 'live' }))).toBe('attention');
    expect(taskStatus(task({ visibility: 'live' }))).toBe('live');
    expect(taskStatus(task({ visibility: 'test' }))).toBe('test');
    expect(taskStatus(task({ visibility: 'hidden' }))).toBe('hidden');
  });
});

describe('filterTasks', () => {
  it('lets everything through without filters', () => {
    expect(ids(filterTasks(catalogue(), EMPTY_FILTERS))).toEqual([1, 2, 3, 4]);
    expect(hasFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasFilters({ ...EMPTY_FILTERS, search: '   ' })).toBe(false);
  });

  it('searches name, description, category and workflow, without regard to case', () => {
    const find = (search: string) => ids(filterTasks(catalogue(), { ...EMPTY_FILTERS, search }));
    expect(find('CLOTHES')).toEqual([1]);
    expect(find('hats')).toEqual([4]);
    expect(find('video')).toEqual([2]);
    expect(find('qwen')).toEqual([1, 4]);
    expect(find('  sparkles ')).toEqual([3]);
    expect(find('zebra')).toEqual([]);
  });

  it('filters by category, status and workflow', () => {
    const find = (patch: object) => ids(filterTasks(catalogue(), { ...EMPTY_FILTERS, ...patch }));
    expect(find({ category: 'people' })).toEqual([1, 3]);
    expect(find({ status: 'live' })).toEqual([1, 4]);
    expect(find({ status: 'test' })).toEqual([2]);
    expect(find({ status: 'attention' })).toEqual([3]);
    expect(find({ status: 'hidden' })).toEqual([]);
    expect(find({ workflow: 'qwen-edit' })).toEqual([1, 4]);
    expect(find({ workflow: NO_WORKFLOW })).toEqual([3]);
  });

  it('combines the filters', () => {
    const found = filterTasks(catalogue(), { search: 'add', category: 'people', status: 'attention', workflow: NO_WORKFLOW });
    expect(ids(found)).toEqual([3]);
    expect(ids(filterTasks(catalogue(), { ...EMPTY_FILTERS, category: 'fun', status: 'test' }))).toEqual([]);
    expect(hasFilters({ ...EMPTY_FILTERS, status: 'live' })).toBe(true);
  });
});

describe('sortTasks', () => {
  const sorted = (active: Parameters<typeof sortTasks>[1]['active'], direction: 'asc' | 'desc') =>
    ids(sortTasks(catalogue(), { active, direction }));

  it('keeps the order of the server without a sort, and never changes the list it is given', () => {
    const list = catalogue();
    expect(sortTasks(list, NO_SORT)).toBe(list);
    sortTasks(list, { active: 'name', direction: 'asc' });
    expect(ids(list)).toEqual([1, 2, 3, 4]);
  });

  it('sorts names without regard to case, numbers as numbers', () => {
    expect(sorted('name', 'asc')).toEqual([4, 3, 2, 1]);
    expect(sorted('name', 'desc')).toEqual([1, 2, 3, 4]);
  });

  it('sorts by category', () => {
    expect(sorted('category', 'asc')).toEqual([4, 1, 3, 2]);
    expect(sorted('category', 'desc')).toEqual([2, 1, 3, 4]);
  });

  it('sorts by price, the premium one after an equal price', () => {
    expect(sorted('price', 'asc')).toEqual([3, 1, 4, 2]);
    expect(sorted('price', 'desc')).toEqual([2, 1, 4, 3]);
    const tied = [task({ id: 1, tokenCost: 10, isPremium: true }), task({ id: 2, tokenCost: 10 })];
    expect(ids(sortTasks(tied, { active: 'price', direction: 'asc' }))).toEqual([2, 1]);
  });

  it('sorts by the position users see, then by id', () => {
    expect(sorted('order', 'asc')).toEqual([2, 3, 4, 1]);
    expect(sorted('order', 'desc')).toEqual([1, 4, 3, 2]);
  });

  it('sorts by status: problems first', () => {
    expect(sorted('status', 'asc')).toEqual([3, 1, 4, 2]);
    expect(sorted('status', 'desc')).toEqual([2, 1, 4, 3]);
  });

  it('sorts by visibility: hidden, test, live', () => {
    expect(sorted('visibility', 'asc')).toEqual([3, 2, 1, 4]);
    expect(sorted('visibility', 'desc')).toEqual([1, 4, 2, 3]);
  });

  it('puts a task without a workflow last, whichever way it is sorted', () => {
    expect(sorted('workflow', 'asc')).toEqual([1, 4, 2, 3]);
    expect(sorted('workflow', 'desc')).toEqual([2, 1, 4, 3]);
  });

  it('keeps tasks that are equal in the order they came in, in both directions', () => {
    expect(sorted('workflow', 'asc').slice(0, 2)).toEqual([1, 4]);
    expect(sorted('workflow', 'desc').slice(1, 3)).toEqual([1, 4]);
  });

  it('does nothing for a sort that is not complete', () => {
    const list = catalogue();
    expect(sortTasks(list, { active: 'name', direction: '' })).toBe(list);
    expect(sortTasks(list, { active: '', direction: 'asc' })).toBe(list);
  });
});

describe('moveShownTask and withSortOrder', () => {
  const list = () => [1, 2, 3, 4, 5].map((id) => task({ id, name: `T${id}` }));
  const order = (tasks: AdminTask[]) => tasks.map((t) => t.id);

  it('moves a task down and up among all the tasks', () => {
    const all = list();
    expect(order(moveShownTask(all, all, 0, 2))).toEqual([2, 3, 1, 4, 5]);
    expect(order(moveShownTask(all, all, 4, 0))).toEqual([5, 1, 2, 3, 4]);
    expect(order(moveShownTask(all, all, 1, 2))).toEqual([1, 3, 2, 4, 5]);
  });

  it('does not touch the list it is given', () => {
    const all = list();
    moveShownTask(all, all, 0, 4);
    expect(order(all)).toEqual([1, 2, 3, 4, 5]);
  });

  it('returns the same list when nothing moves or the places are wrong', () => {
    const all = list();
    expect(moveShownTask(all, all, 2, 2)).toBe(all);
    expect(moveShownTask(all, all, -1, 2)).toBe(all);
    expect(moveShownTask(all, all, 0, 5)).toBe(all);
    expect(moveShownTask(all, all, 7, 0)).toBe(all);
  });

  it('moves only the shown tasks among themselves, so the others stay where they are', () => {
    const all = list();
    // 2, 4 and 5 are shown (a filter); 1 and 3 are not
    const shown = [all[1], all[3], all[4]] as AdminTask[];
    expect(order(moveShownTask(all, shown, 2, 0))).toEqual([1, 5, 3, 2, 4]);
    expect(order(moveShownTask(all, shown, 0, 1))).toEqual([1, 4, 3, 2, 5]);
    expect(order(moveShownTask(all, shown, 0, 2))).toEqual([1, 4, 3, 5, 2]);
  });

  it('numbers the tasks in steps of ten, as the server does', () => {
    const numbered = withSortOrder(list());
    expect(numbered.map((t) => t.sortOrder)).toEqual([10, 20, 30, 40, 50]);
    expect(order(numbered)).toEqual([1, 2, 3, 4, 5]);
    expect(list()[0]?.sortOrder).toBe(0);
  });
});

describe('options', () => {
  it('lists the categories and workflows in use, each once, sorted', () => {
    expect(categoryOptions(catalogue())).toEqual(['fun', 'people', 'video']);
    expect(workflowOptions(catalogue())).toEqual(['qwen-edit', 'wan-video']);
    expect(categoryOptions([])).toEqual([]);
    expect(workflowOptions([task({ workflowKey: null })])).toEqual([]);
  });
});

describe('the address', () => {
  const params = (values: Record<string, string>) => ({
    get: (name: string) => values[name] ?? null,
  });

  it('reads the filters and the sort', () => {
    const state = stateFromParams(
      params({ q: 'hat', category: 'fun', status: 'live', workflow: NO_WORKFLOW, sort: 'price', dir: 'desc' })
    );
    expect(state.filters).toEqual({ search: 'hat', category: 'fun', status: 'live', workflow: NO_WORKFLOW });
    expect(state.sort).toEqual({ active: 'price', direction: 'desc' });
  });

  it('starts empty without any', () => {
    const state = stateFromParams(params({}));
    expect(state.filters).toEqual(EMPTY_FILTERS);
    expect(state.sort).toEqual(NO_SORT);
  });

  it('ignores what it does not know, so a made up link cannot break the page', () => {
    expect(stateFromParams(params({ status: 'deleted' })).filters.status).toBe('');
    expect(stateFromParams(params({ sort: 'password', dir: 'asc' })).sort).toEqual(NO_SORT);
    expect(stateFromParams(params({ sort: 'name', dir: 'sideways' })).sort).toEqual(NO_SORT);
    expect(stateFromParams(params({ sort: 'name' })).sort).toEqual(NO_SORT);
  });

  it('writes what is set, and null for what is not, which removes it from the address', () => {
    expect(
      paramsFromState(
        { search: ' hat ', category: '', status: 'test', workflow: '' },
        { active: 'name', direction: 'asc' }
      )
    ).toEqual({ q: 'hat', category: null, status: 'test', workflow: null, sort: 'name', dir: 'asc' });
    expect(paramsFromState(EMPTY_FILTERS, NO_SORT)).toEqual({
      q: null,
      category: null,
      status: null,
      workflow: null,
      sort: null,
      dir: null,
    });
  });

  it('gives back what was written', () => {
    const filters = { search: 'hat', category: 'fun', status: 'attention' as const, workflow: 'qwen-edit' };
    const sort = { active: 'visibility' as const, direction: 'desc' as const };
    const written = paramsFromState(filters, sort);
    const state = stateFromParams({ get: (name) => written[name] ?? null });
    expect(state).toEqual({ filters, sort });
  });
});
