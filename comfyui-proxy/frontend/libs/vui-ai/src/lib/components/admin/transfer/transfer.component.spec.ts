import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import {
  AdminTask,
  NodeClassList,
  TransferBundle,
  TransferPlan,
  WorkflowSummary,
} from '@vui/ui';
import { TransferComponent } from './transfer.component';

const workflows: WorkflowSummary[] = [
  { key: 'qwen-edit', activeVersion: 3, latestVersion: 3 },
  { key: 'draft-flow', activeVersion: null, latestVersion: 1 },
];
const tasks = [
  { id: 1, name: 'Qwen edit', visibility: 'live' },
  { id: 2, name: 'Other task', visibility: 'hidden' },
] as AdminTask[];
const nodeClasses: NodeClassList = {
  builtIn: [],
  fromEnvironment: [],
  custom: [
    {
      id: 7,
      className: 'MyCustomNode',
      loaderKind: null,
      note: null,
      createdBy: 1,
      createdAt: '2026-11-10T10:00:00.000Z',
    },
  ],
};

const bundle: TransferBundle = {
  format: 'vui-transfer',
  formatVersion: 1,
  exportedAt: '2026-11-10T20:00:00.000Z',
  nodeClasses: [{ className: 'MyCustomNode' }],
  workflows: [{ key: 'qwen-edit' }],
  tasks: [{ name: 'Qwen edit' }],
};
const fileText = JSON.stringify(bundle);

const plan: TransferPlan = {
  exportedAt: '2026-11-10T20:00:00.000Z',
  nodeClasses: [
    { className: 'MyCustomNode', loaderKind: null, note: null, status: 'new', defaultSelected: true },
    { className: 'KSampler', loaderKind: null, note: null, status: 'builtIn', defaultSelected: false },
  ],
  workflows: [
    { key: 'qwen-edit', sourceVersion: 3, status: 'new', currentVersion: null, errors: [], defaultSelected: true },
    { key: 'same-flow', sourceVersion: 1, status: 'unchanged', currentVersion: 1, errors: [], defaultSelected: false },
    { key: 'bad-flow', sourceVersion: 1, status: 'invalid', currentVersion: null, errors: ['Node "x" uses a class that is not allowed: Evil'], defaultSelected: false },
  ],
  tasks: [
    { name: 'Qwen edit', workflowKey: 'qwen-edit', status: 'new', warnings: [], defaultSelected: true },
    { name: 'Other task', workflowKey: null, status: 'exists', warnings: ['No workflow is assigned'], defaultSelected: false },
  ],
};

describe('TransferComponent', () => {
  let fixture: ComponentFixture<TransferComponent>;
  let component: TransferComponent;
  let http: HttpTestingController;

  const flushLists = () => {
    http.expectOne('admin/workflows').flush({ workflows });
    http.expectOne('admin/tasks').flush({ tasks });
    http.expectOne('admin/workflows/node-classes').flush(nodeClasses);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TransferComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TransferComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const button = (selector: string) => el().querySelector(selector) as HTMLButtonElement;
  const checkboxes = (selector: string) =>
    Array.from(el().querySelectorAll<HTMLInputElement>(`${selector} input[type="checkbox"]`));

  /** Picks a file as the browser would, then waits for the file to be read. */
  const choose = async (content: string, name = 'vui-export.json') => {
    const file = { name, text: () => Promise.resolve(content) };
    const input = { files: [file], value: 'C:\\fakepath\\x' };
    await component.onFileChosen({ target: input } as unknown as Event);
    return input;
  };
  const chooseAndPreview = async () => {
    flushLists();
    await choose(fileText);
    http.expectOne('admin/transfer/preview').flush(plan);
    fixture.detectChanges();
  };

  describe('export', () => {
    it('loads the workflows, tasks and node classes of this environment', () => {
      flushLists();
      expect(text()).toContain('Workflows (2)');
      expect(text()).toContain('Tasks (2)');
      expect(text()).toContain('Node classes (1)');
      expect(text()).toContain('qwen-edit');
      expect(text()).toContain('version 3 is active');
      expect(text()).toContain('draft-flow');
      expect(text()).toContain('no active version, latest is 1');
      expect(text()).toContain('Other task hidden');
      expect(text()).toContain('MyCustomNode');
      expect(component.loading()).toBe(false);
    });

    it('reports a list that could not be loaded', () => {
      const show = jest.spyOn(component['notification'], 'showHttpErrorResponse');
      http.expectOne('admin/workflows').flush({}, { status: 500, statusText: 'Server Error' });
      http.expectOne('admin/tasks').flush({ tasks });
      http.expectOne('admin/workflows/node-classes').flush(nodeClasses);
      expect(show).toHaveBeenCalledTimes(1);
      expect(component.loading()).toBe(false);
    });

    it('cannot download before something is chosen', () => {
      flushLists();
      expect(button('button.export').disabled).toBe(true);
      component.onExport();
      http.expectNone('admin/transfer/export');
    });

    it('enables the download once an item is ticked', () => {
      flushLists();
      checkboxes('.groups .group:nth-child(2) mat-checkbox:first-of-type')[0]?.click();
      fixture.detectChanges();
      expect([...component.chosenTasks()]).toEqual([1]);
      expect(button('button.export').disabled).toBe(false);
    });

    it('chooses or clears a whole group', () => {
      flushLists();
      component.setAll('workflows', true);
      component.setAll('tasks', true);
      component.setAll('nodeClasses', true);
      expect(component.chosenCount()).toBe(5);
      component.setAll('tasks', false);
      expect([...component.chosenWorkflows()]).toEqual(['qwen-edit', 'draft-flow']);
      expect(component.chosenTasks().size).toBe(0);
      expect([...component.chosenClasses()]).toEqual([7]);
      component.setAll('workflows', false);
      component.setAll('nodeClasses', false);
      expect(component.chosenCount()).toBe(0);
    });

    describe('downloading', () => {
      let saved: { name: string } | null;
      beforeEach(() => {
        Object.assign(URL, {
          createObjectURL: jest.fn().mockReturnValue('blob:x'),
          revokeObjectURL: jest.fn(),
        });
        saved = null;
        jest
          .spyOn(HTMLAnchorElement.prototype, 'click')
          .mockImplementation(function (this: HTMLAnchorElement) {
            saved = { name: this.download };
          });
        flushLists();
        component.toggleTask(1, true);
        component.toggleWorkflow('draft-flow', true);
        component.toggleClass(7, true);
      });
      afterEach(() => jest.restoreAllMocks());

      it('sends the choice with the dependencies, then saves the file and says what is in it', () => {
        const show = jest.spyOn(component['notification'], 'show');
        component.onExport();
        expect(component.exporting()).toBe(true);
        const req = http.expectOne('admin/transfer/export');
        expect(req.request.method).toBe('POST');
        expect(req.request.body).toEqual({
          workflows: ['draft-flow'],
          tasks: [1],
          nodeClasses: [7],
          withDependencies: true,
        });
        req.flush({ ...bundle, workflows: [{}, {}], tasks: [{}], nodeClasses: [{}] });

        expect(component.exporting()).toBe(false);
        expect(saved?.name).toMatch(/^vui-export-\d{4}-\d{2}-\d{2}\.json$/);
        expect(show).toHaveBeenCalledWith('Exported 2 workflows, 1 task, 1 node class');
      });

      it('leaves the dependencies out when asked', () => {
        component.withDependencies.set(false);
        component.onExport();
        expect(http.expectOne('admin/transfer/export').request.body.withDependencies).toBe(false);
      });

      it('does not start a second export while one runs', () => {
        component.onExport();
        component.onExport();
        http.expectOne('admin/transfer/export');
      });

      it('reports a failure and does not save anything', () => {
        const show = jest.spyOn(component['notification'], 'showHttpErrorResponse');
        component.onExport();
        http
          .expectOne('admin/transfer/export')
          .flush({ message: 'Task 9 was not found' }, { status: 404, statusText: 'Not Found' });
        expect(show).toHaveBeenCalled();
        expect(saved).toBeNull();
        expect(component.exporting()).toBe(false);
      });
    });
  });

  describe('import: choosing the file', () => {
    beforeEach(() => flushLists());

    it('lets the browser fire again for the same file', async () => {
      const input = await choose('{ nope');
      expect(input.value).toBe('');
    });

    it('refuses text that is not JSON, without asking the server', async () => {
      await choose('{ nope', 'broken.json');
      fixture.detectChanges();
      expect(component.fileName()).toBe('broken.json');
      expect(component.fileError()).toMatch(/^Not valid JSON/);
      expect(el().querySelector('.error')?.getAttribute('role')).toBe('alert');
      http.expectNone('admin/transfer/preview');
    });

    it('refuses a file that is not an export of this app', async () => {
      await choose('{"hello": 1}');
      expect(component.fileError()).toBe('This is not an export file of this app');
      http.expectNone('admin/transfer/preview');
    });

    it('does nothing when no file was chosen', async () => {
      await component.onFileChosen({ target: { files: [], value: '' } } as unknown as Event);
      expect(component.fileName()).toBeNull();
    });

    it('shows the reason when the server refuses the file', async () => {
      await choose(fileText);
      expect(component.previewing()).toBe(true);
      http
        .expectOne('admin/transfer/preview')
        .flush(
          { message: 'x', errors: ['tasks[0]: tokenCost must be a whole number between 0 and 1000000'] },
          { status: 400, statusText: 'Bad Request' }
        );
      expect(component.previewing()).toBe(false);
      expect(component.fileError()).toContain('tokenCost');
      expect(component.plan()).toBeNull();
    });

    it('sends the file for a preview and nothing else', async () => {
      await choose(fileText);
      const req = http.expectOne('admin/transfer/preview');
      expect(req.request.body).toEqual({ bundle });
      req.flush(plan);
    });
  });

  describe('import: the preview', () => {
    beforeEach(async () => {
      await chooseAndPreview();
    });

    it('lists every item with what would happen to it', () => {
      expect(text()).toContain('Node classes (2)');
      expect(text()).toContain('Workflows (3)');
      expect(text()).toContain('Tasks (2)');
      expect(text()).toContain('New: will be allowed');
      expect(text()).toContain('Built in');
      expect(text()).toContain('New: will be saved as version 1');
      expect(text()).toContain('Identical to version 1 here');
      expect(text()).toContain('Not valid: cannot be imported');
      expect(text()).toContain('New: will be created, hidden');
      expect(text()).toContain('will be created as a copy, hidden');
      expect(text()).toContain('Exported 2026-11-10');
    });

    it('warns about what a node class can do', () => {
      expect(text()).toContain('can run on the ComfyUI machine');
    });

    it('shows why a workflow is not valid, and warnings of a task', () => {
      expect(el().querySelector('.workflows .problem')?.textContent).toContain('not allowed: Evil');
      expect(el().querySelector('.tasks .problem')?.textContent).toContain('No workflow is assigned');
    });

    it('ticks what the server recommends, and counts it', () => {
      expect([...component.pickedClasses()]).toEqual(['MyCustomNode']);
      expect([...component.pickedWorkflows()]).toEqual(['qwen-edit']);
      expect([...component.pickedTasks()]).toEqual(['Qwen edit']);
      expect(button('button.import').textContent).toContain('Import 3 selected');
      expect(button('button.import').disabled).toBe(false);
    });

    it('cannot pick a class that is known, or a workflow that is not valid', () => {
      const classBoxes = checkboxes('.classes mat-checkbox');
      expect(classBoxes.map((b) => b.disabled)).toEqual([false, true]);
      const workflowBoxes = checkboxes('.workflows mat-checkbox');
      expect(workflowBoxes.map((b) => b.disabled)).toEqual([false, false, true]);
    });

    it('lets an identical workflow and an existing task be picked on purpose', () => {
      checkboxes('.workflows mat-checkbox')[1]?.click();
      checkboxes('.tasks mat-checkbox')[1]?.click();
      fixture.detectChanges();
      expect([...component.pickedWorkflows()]).toEqual(['qwen-edit', 'same-flow']);
      expect([...component.pickedTasks()]).toEqual(['Qwen edit', 'Other task']);
      expect(button('button.import').textContent).toContain('Import 5 selected');
    });

    it('cannot import when everything is unticked', () => {
      component.pickClass('MyCustomNode', false);
      component.pickWorkflow('qwen-edit', false);
      component.pickTask('Qwen edit', false);
      fixture.detectChanges();
      expect(button('button.import').disabled).toBe(true);
      component.onImport();
      http.expectNone('admin/transfer/import');
    });

    it('does not activate by default', () => {
      expect(component.activate()).toBe(false);
      expect(text()).toContain('Make the imported workflow versions active');
    });

    it('forgets the file and the plan on Clear', () => {
      button('button.clear').click();
      fixture.detectChanges();
      expect(component.fileName()).toBeNull();
      expect(component.plan()).toBeNull();
      expect(component.bundle()).toBeNull();
      expect(component.pickedCount()).toBe(0);
    });

    it('starts over when another file is chosen', async () => {
      component.activate.set(true);
      component.pickTask('Other task', true);
      await choose(fileText, 'second.json');
      expect(component.fileName()).toBe('second.json');
      expect(component.plan()).toBeNull();
      expect(component.activate()).toBe(false);
      expect(component.pickedCount()).toBe(0);
      http.expectOne('admin/transfer/preview').flush({ ...plan, tasks: [] });
      expect(component.plan()?.tasks).toEqual([]);
    });
  });

  describe('import: running it', () => {
    beforeEach(async () => {
      await chooseAndPreview();
    });

    it('sends the file and exactly what is ticked, then shows one line per item', () => {
      component.activate.set(true);
      component.onImport();
      expect(component.importing()).toBe(true);
      const req = http.expectOne('admin/transfer/import');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        bundle,
        selection: { nodeClasses: ['MyCustomNode'], workflows: ['qwen-edit'], tasks: ['Qwen edit'] },
        activateWorkflows: true,
      });
      req.flush({
        results: [
          { kind: 'nodeClass', name: 'MyCustomNode', outcome: 'created' },
          { kind: 'workflow', name: 'qwen-edit', outcome: 'created', version: 1, detail: 'Activated' },
          { kind: 'task', name: 'Qwen edit', outcome: 'failed', detail: 'boom' },
        ],
      });
      // this environment changed, so the lists are read again
      flushLists();

      expect(component.importing()).toBe(false);
      expect(component.plan()).toBeNull();
      expect(text()).toContain('Result: 2 created, 0 skipped, 1 failed');
      const lines = Array.from(el().querySelectorAll('.results li'));
      expect(lines.map((l) => l.className)).toEqual(['created', 'created', 'failed']);
      expect(lines[1]?.textContent).toContain('Workflow');
      expect(lines[1]?.textContent).toContain('version 1');
      expect(lines[1]?.textContent).toContain('Activated');
      expect(lines[2]?.textContent).toContain('boom');
      expect(text()).toContain('Imported tasks are hidden and have no pictures yet');
    });

    it('says so when nothing was imported', () => {
      component.onImport();
      http.expectOne('admin/transfer/import').flush({ results: [] });
      flushLists();
      expect(text()).toContain('Nothing was selected, so nothing was imported.');
    });

    it('does not run twice at once', () => {
      component.onImport();
      component.onImport();
      http.expectOne('admin/transfer/import');
    });

    it('keeps the plan and the choices when the server refuses, and says why', () => {
      component.onImport();
      http
        .expectOne('admin/transfer/import')
        .flush(
          { message: 'x', errors: ['Task "Nope" is not in the file'] },
          { status: 400, statusText: 'Bad Request' }
        );
      fixture.detectChanges();
      expect(component.importing()).toBe(false);
      expect(component.plan()).not.toBeNull();
      expect(component.pickedCount()).toBe(3);
      expect(el().querySelector('.error')?.textContent).toContain('is not in the file');
    });

    it('goes back to choosing a file after the result', () => {
      component.onImport();
      http.expectOne('admin/transfer/import').flush({ results: [] });
      flushLists();
      button('button.another').click();
      fixture.detectChanges();
      expect(component.results()).toBeNull();
      expect(component.fileName()).toBeNull();
      expect(el().querySelector('.results')).toBeNull();
    });
  });
});
