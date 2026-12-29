import {
  TransferNodeClassPlan,
  TransferResult,
  TransferTaskPlan,
  TransferWorkflowPlan,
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

const classPlan = (
  status: TransferNodeClassPlan['status']
): TransferNodeClassPlan => ({
  className: 'A',
  loaderKind: null,
  note: null,
  status,
  defaultSelected: status === 'new',
});
const workflowPlan = (
  status: TransferWorkflowPlan['status'],
  currentVersion: number | null = 2
): TransferWorkflowPlan => ({
  key: 'w',
  sourceVersion: 5,
  status,
  currentVersion,
  errors: [],
  defaultSelected: false,
});

describe('exportFileName', () => {
  it('names the file after the local date', () => {
    expect(exportFileName(new Date(2026, 10, 9))).toBe(
      'vui-export-2026-11-09.json'
    );
    expect(exportFileName(new Date(2027, 0, 31))).toBe(
      'vui-export-2027-01-31.json'
    );
  });
});

describe('parseBundleText', () => {
  const file = JSON.stringify({
    format: 'vui-transfer',
    formatVersion: 1,
    nodeClasses: [],
    workflows: [],
    tasks: [],
  });

  it('accepts a file of this app', () => {
    const { bundle, error } = parseBundleText(file);
    expect(error).toBeNull();
    expect(bundle?.format).toBe('vui-transfer');
  });

  it('says when it is not JSON', () => {
    const { bundle, error } = parseBundleText('{ nope');
    expect(bundle).toBeNull();
    expect(error).toMatch(/^Not valid JSON/);
  });

  it('refuses JSON that is not an export file', () => {
    for (const text of [
      'null',
      '"text"',
      '[]',
      '{}',
      '{"format":"other"}',
      '42',
    ]) {
      const { bundle, error } = parseBundleText(text);
      expect(bundle).toBeNull();
      expect(error).toBe('This is not an export file of this app');
    }
  });
});

describe('describeCounts', () => {
  it('names what is there, in the singular or the plural', () => {
    expect(describeCounts({ workflows: 2, tasks: 1, nodeClasses: 1 })).toBe(
      '2 workflows, 1 task, 1 node class'
    );
    expect(describeCounts({ workflows: 1, tasks: 0, nodeClasses: 3 })).toBe(
      '1 workflow, 3 node classes'
    );
  });

  it('says nothing when it is empty', () => {
    expect(describeCounts({ workflows: 0, tasks: 0, nodeClasses: 0 })).toBe(
      'nothing'
    );
  });
});

describe('status texts', () => {
  it('describes a node class', () => {
    expect(nodeClassStatusText(classPlan('new'))).toMatch(/will be allowed/);
    expect(nodeClassStatusText(classPlan('exists'))).toMatch(/Already allowed/);
    expect(nodeClassStatusText(classPlan('differs'))).toMatch(/another loader type/);
    expect(nodeClassStatusText(classPlan('builtIn'))).toBe('Built in');
    expect(nodeClassStatusText(classPlan('environment'))).toMatch(/configuration/);
  });

  it('describes a workflow, with the version it is compared with', () => {
    expect(workflowStatusText(workflowPlan('new', null))).toMatch(/version 1/);
    expect(workflowStatusText(workflowPlan('changed'))).toBe(
      'Differs from version 2 here: will be saved as a new version'
    );
    expect(workflowStatusText(workflowPlan('unchanged'))).toBe(
      'Identical to version 2 here'
    );
    expect(workflowStatusText(workflowPlan('invalid'))).toMatch(/cannot be imported/);
  });

  it('describes a task, and says a copy is hidden', () => {
    const task = (status: TransferTaskPlan['status']): TransferTaskPlan => ({
      name: 't',
      workflowKey: null,
      status,
      warnings: [],
      defaultSelected: false,
    });
    expect(taskStatusText(task('new'))).toBe('New: will be created, hidden');
    expect(taskStatusText(task('exists'))).toMatch(/exists here.*copy, hidden/);
  });

  it('lets only a new class and a valid workflow be picked', () => {
    expect(nodeClassSelectable(classPlan('new'))).toBe(true);
    for (const status of ['exists', 'differs', 'builtIn', 'environment'] as const) {
      expect(nodeClassSelectable(classPlan(status))).toBe(false);
    }
    expect(workflowSelectable(workflowPlan('invalid'))).toBe(false);
    for (const status of ['new', 'changed', 'unchanged'] as const) {
      expect(workflowSelectable(workflowPlan(status))).toBe(true);
    }
  });
});

describe('results', () => {
  const results: TransferResult[] = [
    { kind: 'nodeClass', name: 'A', outcome: 'created' },
    { kind: 'workflow', name: 'w', outcome: 'created', version: 2 },
    { kind: 'task', name: 't', outcome: 'skipped' },
    { kind: 'task', name: 'u', outcome: 'failed', detail: 'no' },
  ];

  it('counts the outcomes', () => {
    expect(resultsSummary(results)).toBe('2 created, 1 skipped, 1 failed');
    expect(resultsSummary([])).toBe('0 created, 0 skipped, 0 failed');
  });

  it('has an icon and a label for each outcome and kind', () => {
    expect(resultIcon('created')).toBe('check_circle');
    expect(resultIcon('failed')).toBe('error');
    expect(resultIcon('skipped')).toBe('remove_circle_outline');
    expect(kindLabel('nodeClass')).toBe('Node class');
    expect(kindLabel('workflow')).toBe('Workflow');
    expect(kindLabel('task')).toBe('Task');
  });
});

describe('downloadJson', () => {
  const readBlob = (blob: Blob) =>
    new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });

  afterEach(() => jest.restoreAllMocks());

  it('saves the data as a pretty JSON file and cleans up after itself', async () => {
    const create = jest.fn().mockReturnValue('blob:file');
    const revoke = jest.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    let saved: { name: string; href: string } | null = null;
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        saved = { name: this.download, href: this.href };
      });

    downloadJson('out.json', { a: 1 });

    expect(saved).toEqual({ name: 'out.json', href: 'blob:file' });
    expect(revoke).toHaveBeenCalledWith('blob:file');
    const blob = create.mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe('application/json');
    expect(await readBlob(blob)).toBe('{\n  "a": 1\n}');
    expect(document.querySelector('a[download]')).toBeNull();
  });
});
