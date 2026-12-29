import { WorkflowSummary } from '@vui/ui';
import {
  EMPTY_WORKFLOW_FILTERS,
  filterWorkflows,
  hasWorkflowFilters,
  NO_WORKFLOW_SORT,
  sortWorkflows,
  workflowParamsFromState,
  workflowStateFromParams,
  workflowStatus,
} from './workflow-table.utils';

const flow = (
  key: string,
  activeVersion: number | null,
  latestVersion: number
): WorkflowSummary => ({ key, activeVersion, latestVersion });

const catalogue = () => [
  flow('txt2img', 2, 3),
  flow('Wan-video', null, 1),
  flow('qwen-edit 10', 10, 12),
  flow('qwen-edit 2', 1, 4),
  flow('upscale', null, 7),
];
const keys = (list: WorkflowSummary[]) => list.map((w) => w.key);

describe('workflowStatus', () => {
  it('is active when a version is active', () => {
    expect(workflowStatus(flow('a', 1, 1))).toBe('active');
    expect(workflowStatus(flow('a', null, 1))).toBe('inactive');
  });
});

describe('filterWorkflows', () => {
  it('lets everything through without filters', () => {
    expect(keys(filterWorkflows(catalogue(), EMPTY_WORKFLOW_FILTERS))).toHaveLength(5);
    expect(hasWorkflowFilters(EMPTY_WORKFLOW_FILTERS)).toBe(false);
    expect(hasWorkflowFilters({ search: '  ', status: '' })).toBe(false);
    expect(hasWorkflowFilters({ search: '', status: 'active' })).toBe(true);
  });

  it('searches the key, without regard to case', () => {
    const find = (search: string) =>
      keys(filterWorkflows(catalogue(), { search, status: '' }));
    expect(find('WAN')).toEqual(['Wan-video']);
    expect(find(' qwen ')).toEqual(['qwen-edit 10', 'qwen-edit 2']);
    expect(find('zebra')).toEqual([]);
  });

  it('filters by whether a version is active, and combines with the search', () => {
    const find = (patch: object) =>
      keys(filterWorkflows(catalogue(), { ...EMPTY_WORKFLOW_FILTERS, ...patch }));
    expect(find({ status: 'inactive' })).toEqual(['Wan-video', 'upscale']);
    expect(find({ status: 'active' })).toEqual(['txt2img', 'qwen-edit 10', 'qwen-edit 2']);
    expect(find({ status: 'active', search: 'qwen' })).toEqual(['qwen-edit 10', 'qwen-edit 2']);
    expect(find({ status: 'inactive', search: 'txt' })).toEqual([]);
  });
});

describe('sortWorkflows', () => {
  const sorted = (active: 'key' | 'status' | 'latestVersion', direction: 'asc' | 'desc') =>
    keys(sortWorkflows(catalogue(), { active, direction }));

  it('keeps the order of the server without a sort, and never changes the list it is given', () => {
    const list = catalogue();
    expect(sortWorkflows(list, NO_WORKFLOW_SORT)).toBe(list);
    expect(sortWorkflows(list, { active: 'key', direction: '' })).toBe(list);
    expect(sortWorkflows(list, { active: '', direction: 'asc' })).toBe(list);
    sortWorkflows(list, { active: 'key', direction: 'asc' });
    expect(keys(list)).toEqual(['txt2img', 'Wan-video', 'qwen-edit 10', 'qwen-edit 2', 'upscale']);
  });

  it('sorts keys without regard to case, numbers as numbers', () => {
    expect(sorted('key', 'asc')).toEqual(['qwen-edit 2', 'qwen-edit 10', 'txt2img', 'upscale', 'Wan-video']);
    expect(sorted('key', 'desc')).toEqual(['Wan-video', 'upscale', 'txt2img', 'qwen-edit 10', 'qwen-edit 2']);
  });

  it('sorts by the active version, the ones without last whichever way', () => {
    expect(sorted('status', 'asc')).toEqual(['qwen-edit 2', 'txt2img', 'qwen-edit 10', 'Wan-video', 'upscale']);
    expect(sorted('status', 'desc')).toEqual(['qwen-edit 10', 'txt2img', 'qwen-edit 2', 'Wan-video', 'upscale']);
  });

  it('sorts by the latest version as a number', () => {
    expect(sorted('latestVersion', 'asc')).toEqual(['Wan-video', 'txt2img', 'qwen-edit 2', 'upscale', 'qwen-edit 10']);
    expect(sorted('latestVersion', 'desc')).toEqual(['qwen-edit 10', 'upscale', 'qwen-edit 2', 'txt2img', 'Wan-video']);
  });

  it('keeps equal workflows in the order they came in', () => {
    const tied = [flow('b', 1, 2), flow('a', 1, 2), flow('c', 1, 2)];
    expect(keys(sortWorkflows(tied, { active: 'latestVersion', direction: 'asc' }))).toEqual(['b', 'a', 'c']);
    expect(keys(sortWorkflows(tied, { active: 'latestVersion', direction: 'desc' }))).toEqual(['b', 'a', 'c']);
  });
});

describe('the address', () => {
  const params = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

  it('reads and writes the filters and the sort', () => {
    const state = workflowStateFromParams(params({ q: 'qwen', status: 'active', sort: 'latestVersion', dir: 'desc' }));
    expect(state).toEqual({
      filters: { search: 'qwen', status: 'active' },
      sort: { active: 'latestVersion', direction: 'desc' },
    });
    const written = workflowParamsFromState(state.filters, state.sort);
    expect(written).toEqual({ q: 'qwen', status: 'active', sort: 'latestVersion', dir: 'desc' });
    expect(workflowStateFromParams({ get: (n) => written[n] ?? null })).toEqual(state);
  });

  it('starts empty, and writes null for what is not set', () => {
    expect(workflowStateFromParams(params({}))).toEqual({ filters: EMPTY_WORKFLOW_FILTERS, sort: NO_WORKFLOW_SORT });
    expect(workflowParamsFromState(EMPTY_WORKFLOW_FILTERS, NO_WORKFLOW_SORT)).toEqual({ q: null, status: null, sort: null, dir: null });
    expect(workflowParamsFromState({ search: ' x ', status: '' }, NO_WORKFLOW_SORT)['q']).toBe('x');
  });

  it('ignores what it does not know, so a made up link cannot break the page', () => {
    expect(workflowStateFromParams(params({ status: 'deleted' })).filters.status).toBe('');
    expect(workflowStateFromParams(params({ sort: 'password', dir: 'asc' })).sort).toEqual(NO_WORKFLOW_SORT);
    expect(workflowStateFromParams(params({ sort: 'key', dir: 'sideways' })).sort).toEqual(NO_WORKFLOW_SORT);
    expect(workflowStateFromParams(params({ sort: 'key' })).sort).toEqual(NO_WORKFLOW_SORT);
  });
});
