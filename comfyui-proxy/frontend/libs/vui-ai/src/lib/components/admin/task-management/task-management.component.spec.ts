import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { AdminTask, AdminTaskDetail, DuplicateDialogData } from '@vui/ui';
import { of } from 'rxjs';
import { TaskManagementComponent } from './task-management.component';

const task = (patch: Partial<AdminTask> = {}): AdminTask => ({
  id: 1,
  name: 'Change clothes',
  description: null,
  category: 'people',
  sortOrder: 0,
  beforeImageUrl: null,
  afterImageUrl: null,
  workflowKey: 'qwen-edit',
  activeVersion: 2,
  presets: {},
  isPremium: false,
  tokenCost: 25,
  estimatedMinutes: null,
  visibility: 'live',
  issues: [],
  isReady: true,
  createdAt: null,
  updatedAt: null,
  ...patch,
});

describe('TaskManagementComponent', () => {
  let fixture: ComponentFixture<TaskManagementComponent>;
  let component: TaskManagementComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TaskManagementComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TaskManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const load = (tasks: AdminTask[]) => {
    http.expectOne('admin/tasks').flush({ tasks });
    fixture.detectChanges();
  };
  const rows = () =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('tr[mat-row]')
    ).map((tr) => tr.textContent?.replace(/\s+/g, ' ').trim());

  it('lists the tasks with their workflow, price and status', () => {
    load([
      task(),
      task({ id: 2, name: 'Animate', workflowKey: 'animate', activeVersion: 1, isPremium: true, tokenCost: 40 }),
      task({ id: 3, name: 'Broken', isReady: false, issues: ['No workflow is assigned'], workflowKey: null, activeVersion: null }),
      task({ id: 4, name: 'Draft', visibility: 'hidden', isReady: false }),
      task({ id: 5, name: 'Trial', visibility: 'test', isReady: false }),
    ]);
    const text = rows();
    expect(text).toHaveLength(5);
    expect(text[0]).toContain('Change clothes');
    expect(text[0]).toContain('qwen-edit');
    expect(text[0]).toContain('v2');
    expect(text[0]).toContain('live');
    expect(text[1]).toContain('premium');
    expect(text[2]).toContain('none');
    expect(text[2]).toContain('needs attention');
    expect(text[3]).toContain('hidden');
    expect(text[4]).toContain('test');
  });

  it('marks a test task with its own badge', () => {
    load([task({ id: 5, name: 'Trial', visibility: 'test', isReady: false })]);
    const badge = fixture.nativeElement.querySelector('tr[mat-row] .badge.test');
    expect(badge?.textContent.trim()).toBe('test');
    expect(fixture.nativeElement.querySelector('tr[mat-row] .badge.ready')).toBeNull();
  });

  it('says so when there are no tasks', () => {
    load([]);
    expect(fixture.nativeElement.textContent).toContain('No tasks yet');
  });

  describe('filters and sorting', () => {
    const catalogue = () => [
      task({ id: 1, name: 'Change clothes', category: 'people', sortOrder: 3 }),
      task({ id: 2, name: 'Animate photo', category: 'video', workflowKey: 'wan-video', tokenCost: 60, sortOrder: 1, visibility: 'test', isReady: false }),
      task({ id: 3, name: 'Add sparkles', category: 'people', workflowKey: null, activeVersion: null, tokenCost: 5, sortOrder: 2, visibility: 'hidden', isReady: false, issues: ['No workflow is assigned'] }),
      task({ id: 4, name: 'Add hats', category: 'fun', tokenCost: 20, sortOrder: 2 }),
    ];
    const names = () => rows().map((r) => r?.match(/(Change clothes|Animate photo|Add sparkles|Add hats)/)?.[1]);
    const text = () => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    const header = (key: string) =>
      fixture.nativeElement.querySelector(`th[mat-sort-header="${key}"]`) as HTMLElement;
    const sortBy = async (key: string) => {
      header(key).click();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };

    beforeEach(() => load(catalogue()));

    it('shows every task in the order of the server, with its position, and how many there are', () => {
      expect(names()).toEqual(['Change clothes', 'Animate photo', 'Add sparkles', 'Add hats']);
      expect(rows()[0]).toMatch(/^drag_indicator\s*3\s*Change clothes/);
      expect(text()).toContain('4 tasks');
      expect(fixture.nativeElement.querySelector('button.clear')).toBeNull();
    });

    it('offers the categories and workflows that are in use', () => {
      expect(component.categories()).toEqual(['fun', 'people', 'video']);
      expect(component.workflows()).toEqual(['qwen-edit', 'wan-video']);
    });

    it('filters by category and says how many of all are shown', async () => {
      component.setFilter('category', 'people');
      await settle();
      expect(names()).toEqual(['Change clothes', 'Add sparkles']);
      expect(text()).toContain('Showing 2 of 4 tasks');
    });

    it('filters by status, workflow and no workflow', async () => {
      component.setFilter('status', 'attention');
      await settle();
      expect(names()).toEqual(['Add sparkles']);
      component.setFilter('status', '');
      component.setFilter('workflow', 'wan-video');
      await settle();
      expect(names()).toEqual(['Animate photo']);
      component.setFilter('workflow', component.noWorkflow);
      await settle();
      expect(names()).toEqual(['Add sparkles']);
    });

    it('filters while typing in the search box', async () => {
      const input = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
      input.value = 'ADD';
      input.dispatchEvent(new Event('input'));
      await settle();
      expect(names()).toEqual(['Add sparkles', 'Add hats']);
      expect(text()).toContain('Showing 2 of 4 tasks');
    });

    it('says so when nothing matches, and clears the filters from there', async () => {
      component.onSearch('zebra');
      await settle();
      expect(names()).toEqual([]);
      expect(text()).toContain('No task matches the filters.');
      expect(text()).not.toContain('No tasks yet');
      (fixture.nativeElement.querySelector('button.clear-empty') as HTMLElement).click();
      await settle();
      expect(names()).toHaveLength(4);
      expect(component.filtering()).toBe(false);
    });

    it('clears every filter at once', async () => {
      component.setFilter('category', 'people');
      component.setFilter('status', 'live');
      component.onSearch('x');
      await settle();
      expect(fixture.nativeElement.querySelector('button.clear')).not.toBeNull();
      (fixture.nativeElement.querySelector('button.clear') as HTMLElement).click();
      await settle();
      expect(component.filters()).toEqual({ search: '', category: '', status: '', workflow: '' });
      expect(names()).toHaveLength(4);
    });

    it('sorts by a column: ascending, descending, then the server order again', async () => {
      await sortBy('name');
      expect(names()).toEqual(['Add hats', 'Add sparkles', 'Animate photo', 'Change clothes']);
      await sortBy('name');
      expect(names()).toEqual(['Change clothes', 'Animate photo', 'Add sparkles', 'Add hats']);
      await sortBy('name');
      expect(component.sort()).toEqual({ active: '', direction: '' });
      expect(names()).toEqual(['Change clothes', 'Animate photo', 'Add sparkles', 'Add hats']);
    });

    it('sorts by price and by position', async () => {
      await sortBy('price');
      expect(names()).toEqual(['Add sparkles', 'Add hats', 'Change clothes', 'Animate photo']);
      await sortBy('order');
      expect(names()).toEqual(['Animate photo', 'Add sparkles', 'Add hats', 'Change clothes']);
    });

    it('sorts the tasks that are left after filtering', async () => {
      component.setFilter('category', 'people');
      await sortBy('name');
      expect(names()).toEqual(['Add sparkles', 'Change clothes']);
    });

    it('every column but the buttons can be sorted', () => {
      for (const key of ['order', 'name', 'category', 'workflow', 'price', 'status', 'visibility']) {
        expect(header(key)).not.toBeNull();
      }
    });

    it('keeps the other rows when the visibility of one changes', async () => {
      component.setFilter('category', 'people');
      component.onVisibilityChange(catalogue()[0] as AdminTask, 'hidden');
      http.expectOne('admin/tasks/1').flush(task({ id: 1, visibility: 'hidden' }));
      await settle();
      expect(names()).toEqual(['Change clothes', 'Add sparkles']);
    });
  });

  describe('drag and drop', () => {
    const catalogue = () => [
      task({ id: 1, name: 'Change clothes', category: 'people', sortOrder: 10 }),
      task({ id: 2, name: 'Animate photo', category: 'video', sortOrder: 20 }),
      task({ id: 3, name: 'Add sparkles', category: 'people', sortOrder: 30 }),
      task({ id: 4, name: 'Add hats', category: 'fun', sortOrder: 40 }),
    ];
    const names = () =>
      rows().map((r) => r?.match(/(Change clothes|Animate photo|Add sparkles|Add hats)/)?.[1]);
    const order = () => component.tasks().map((t) => t.id);
    const text = () => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const handle = (id: number) =>
      fixture.nativeElement.querySelector(`[data-drag-handle="${id}"]`) as HTMLButtonElement;
    const drop = (previousIndex: number, currentIndex: number) =>
      component.onDrop({ previousIndex, currentIndex } as never);
    const saved = (ids: number[]) => {
      const req = http.expectOne('admin/tasks/order');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ ids });
      req.flush({ updated: 2 });
    };

    beforeEach(() => load(catalogue()));

    it('has a handle on every row, and the rows can be dragged', () => {
      expect(fixture.nativeElement.querySelector('table[cdkDropList], table.cdk-drop-list')).not.toBeNull();
      expect(fixture.nativeElement.querySelectorAll('tr[mat-row].cdk-drag')).toHaveLength(4);
      expect(handle(2).getAttribute('aria-label')).toBe('Move Animate photo. Drag it, or use the up and down arrows.');
      expect(handle(2).disabled).toBe(false);
      expect(text()).toContain('Drag a row by its handle');
    });

    it('moves a row when it is dropped, shows it at once and saves the whole order', async () => {
      drop(0, 2);
      await settle();
      expect(names()).toEqual(['Animate photo', 'Add sparkles', 'Change clothes', 'Add hats']);
      expect(component.tasks().map((t) => t.sortOrder)).toEqual([10, 20, 30, 40]);
      expect(rows()[2]).toMatch(/30\s*Change clothes/);
      expect(component.saving()).toBe(true);
      saved([2, 3, 1, 4]);
      expect(component.saving()).toBe(false);
    });

    it('does nothing when a row is dropped where it was', () => {
      drop(1, 1);
      http.expectNone('admin/tasks/order');
      expect(order()).toEqual([1, 2, 3, 4]);
    });

    it('moves only the tasks that are shown, and the others stay where they are', async () => {
      component.setFilter('category', 'people');
      await settle();
      expect(names()).toEqual(['Change clothes', 'Add sparkles']);
      expect(text()).toContain('Only the tasks shown are moved among themselves');
      drop(0, 1);
      await settle();
      expect(names()).toEqual(['Add sparkles', 'Change clothes']);
      expect(order()).toEqual([3, 2, 1, 4]);
      saved([3, 2, 1, 4]);
    });

    it('cannot be dragged while a column sort is on, and says how to get back', async () => {
      component.onSort({ active: 'price', direction: 'asc' });
      await settle();
      expect(component.canReorder()).toBe(false);
      expect(handle(1).disabled).toBe(true);
      expect(text()).toContain('Dragging works in the order users see.');
      drop(0, 2);
      http.expectNone('admin/tasks/order');
      expect(order()).toEqual([1, 2, 3, 4]);

      (fixture.nativeElement.querySelector('button.user-order') as HTMLElement).click();
      await settle();
      expect(component.sort()).toEqual({ active: '', direction: '' });
      expect(handle(1).disabled).toBe(false);
      expect(text()).toContain('Drag a row by its handle');
    });

    it('does not start a second save while one is running', async () => {
      drop(0, 1);
      drop(1, 2);
      await settle();
      expect(order()).toEqual([2, 1, 3, 4]);
      expect(handle(1).disabled).toBe(true);
      saved([2, 1, 3, 4]);
      await settle();
      expect(handle(1).disabled).toBe(false);
      drop(1, 2);
      saved([2, 3, 1, 4]);
    });

    it('reads the list again and reports it when saving fails', async () => {
      const show = jest.spyOn(component['notification'], 'showHttpErrorResponse');
      drop(0, 3);
      http.expectOne('admin/tasks/order').flush({ message: 'x' }, { status: 500, statusText: 'Server Error' });
      expect(show).toHaveBeenCalled();
      expect(component.saving()).toBe(false);
      load(catalogue());
      expect(order()).toEqual([1, 2, 3, 4]);
    });

    describe('with the keyboard', () => {
      const press = (key: string, index: number) => {
        const event = new KeyboardEvent('keydown', { key, cancelable: true });
        component.onHandleKey(event, index);
        return event;
      };

      it('moves the row down with the arrow down and up with the arrow up', async () => {
        expect(press('ArrowDown', 0).defaultPrevented).toBe(true);
        saved([2, 1, 3, 4]);
        await settle();
        expect(order()).toEqual([2, 1, 3, 4]);
        press('ArrowUp', 1);
        saved([1, 2, 3, 4]);
      });

      it('moves the row that has the focus by its handle, and keeps the focus on it', async () => {
        handle(1).focus();
        handle(1).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        // the view is drawn again before the timer that gives the focus back runs, as in the app
        fixture.detectChanges();
        saved([2, 1, 3, 4]);
        await new Promise((resolve) => setTimeout(resolve, 0));
        fixture.detectChanges();
        expect(names()).toEqual(['Animate photo', 'Change clothes', 'Add sparkles', 'Add hats']);
        expect(document.activeElement).toBe(handle(1));
      });

      it('stops at the ends of the list and ignores other keys', () => {
        press('ArrowUp', 0);
        press('ArrowDown', 3);
        expect(press('Enter', 1).defaultPrevented).toBe(false);
        http.expectNone('admin/tasks/order');
        expect(order()).toEqual([1, 2, 3, 4]);
      });

      it('does nothing while a column sort is on', async () => {
        component.onSort({ active: 'name', direction: 'asc' });
        await settle();
        expect(press('ArrowDown', 0).defaultPrevented).toBe(false);
        http.expectNone('admin/tasks/order');
      });
    });
  });

  describe('filters and sorting in the address', () => {
    const setup = async (url: string) => {
      fixture.destroy();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [TaskManagementComponent],
        providers: [
          provideNoopAnimations(),
          provideRouter([]),
          provideHttpClient(),
          provideHttpClientTesting(),
        ],
      });
      http = TestBed.inject(HttpTestingController);
      await TestBed.inject(Router).navigateByUrl(url);
      fixture = TestBed.createComponent(TaskManagementComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      load([
        task({ id: 1, name: 'Change clothes', category: 'people' }),
        task({ id: 2, name: 'Add hats', category: 'fun' }),
        task({ id: 3, name: 'Animate', category: 'fun' }),
      ]);
    };
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('starts with the filters and the sort of the address', async () => {
      await setup('/?category=fun&sort=name&dir=desc&q=a');
      expect(component.filters().category).toBe('fun');
      expect(component.filters().search).toBe('a');
      expect(component.sort()).toEqual({ active: 'name', direction: 'desc' });
      expect(rows().map((r) => r?.match(/(Change clothes|Add hats|Animate)/)?.[1])).toEqual(['Animate', 'Add hats']);
      expect(fixture.nativeElement.querySelector('input[type="search"]').value).toBe('a');
    });

    it('puts a change of a filter or of the sort in the address', async () => {
      await setup('/');
      const router = TestBed.inject(Router);
      component.setFilter('category', 'fun');
      await settle();
      expect(router.url).toBe('/?category=fun');
      component.onSort({ active: 'price', direction: 'asc' });
      await settle();
      expect(router.url).toBe('/?category=fun&sort=price&dir=asc');
      component.clearFilters();
      await settle();
      expect(router.url).toBe('/?sort=price&dir=asc');
      component.onSort({ active: 'price', direction: '' });
      await settle();
      expect(router.url).toBe('/');
    });

    it('puts the search text in the address when the box is left, not at every key', async () => {
      await setup('/');
      const router = TestBed.inject(Router);
      const input = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
      input.value = 'hat';
      input.dispatchEvent(new Event('input'));
      await settle();
      expect(router.url).toBe('/');
      input.dispatchEvent(new Event('change'));
      await settle();
      expect(router.url).toBe('/?q=hat');
    });

    it('ignores an address that makes no sense', async () => {
      await setup('/?status=deleted&sort=password&dir=asc');
      expect(component.filters().status).toBe('');
      expect(component.sort()).toEqual({ active: '', direction: '' });
      expect(rows()).toHaveLength(3);
    });
  });

  it('offers the three states for every task', () => {
    load([task()]);
    expect(component.visibilityOptions.map((o) => o.value)).toEqual(['hidden', 'test', 'live']);
    const select = fixture.nativeElement.querySelector('tr[mat-row] mat-select');
    expect(select.getAttribute('aria-label')).toBe('Who can see Change clothes');
  });

  it('changes the visibility and keeps the row in place', () => {
    load([task(), task({ id: 2, name: 'Other' })]);
    component.onVisibilityChange(task(), 'test');
    const req = http.expectOne('admin/tasks/1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ visibility: 'test' });
    req.flush({ ...task({ visibility: 'test', isReady: false }), workflow: null });
    expect(component.tasks().map((t) => [t.id, t.visibility])).toEqual([
      [1, 'test'],
      [2, 'live'],
    ]);
  });

  it('reloads the list when changing the visibility fails', () => {
    load([task()]);
    component.onVisibilityChange(task(), 'hidden');
    http.expectOne('admin/tasks/1').flush({ message: 'no' }, { status: 400, statusText: 'Bad Request' });
    http.expectOne('admin/tasks').flush({ tasks: [task()] });
    expect(component.tasks()[0]?.visibility).toBe('live');
  });

  describe('duplicate', () => {
    const workflows = [
      { key: 'qwen-edit', activeVersion: 2, latestVersion: 2 },
      { key: 'animate', activeVersion: 1, latestVersion: 3 },
      { key: 'draft', activeVersion: null, latestVersion: 1 },
    ];
    type DialogCall = { data: DuplicateDialogData<AdminTaskDetail> };
    let result: AdminTaskDetail | undefined;
    let open: jest.SpyInstance;
    let navigate: jest.SpyInstance;

    const start = (source: AdminTask = task({ workflowKey: 'qwen-edit' })) => {
      load([source, task({ id: 2, name: 'Change clothes (copy)' })]);
      open = jest
        .spyOn(component['dialog'], 'open')
        .mockReturnValue({ afterClosed: () => of(result) } as never);
      navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      component.onDuplicate(source);
    };
    const answerWorkflows = (list: unknown) =>
      http.expectOne('admin/workflows').flush({ workflows: list });
    const dialogData = () => (open.mock.calls[0]?.[1] as DialogCall).data;

    beforeEach(() => (result = undefined));

    it('asks for the name, suggesting one that is free', () => {
      start();
      answerWorkflows(workflows);
      expect(open).toHaveBeenCalledTimes(1);
      const data = dialogData();
      expect(data.title).toBe('Duplicate task "Change clothes"');
      expect(data.label).toBe('Name of the new task');
      expect(data.value).toBe('Change clothes (copy 2)');
      expect(data.maxLength).toBe(120);
      expect(data.description).toContain('starts hidden');
    });

    it('offers the other workflows that are ready, and "same as the original" first', () => {
      start();
      answerWorkflows(workflows);
      expect(dialogData().select).toEqual(
        expect.objectContaining({
          label: 'Workflow of the copy',
          value: '',
          options: [
            { value: '', label: 'Same as the original (qwen-edit)' },
            { value: 'animate', label: 'animate (v1)' },
          ],
        })
      );
    });

    it('has no workflow choice when there is no other workflow to pick', () => {
      start();
      answerWorkflows([workflows[0], workflows[2]]);
      expect(dialogData().select).toBeUndefined();
    });

    it('still opens, without the choice, when the workflows cannot be loaded', () => {
      start();
      http
        .expectOne('admin/workflows')
        .flush({ message: 'down' }, { status: 500, statusText: 'Server Error' });
      expect(open).toHaveBeenCalledTimes(1);
      expect(dialogData().select).toBeUndefined();
    });

    it('says "none" for a task that has no workflow', () => {
      start(task({ workflowKey: null, activeVersion: null }));
      answerWorkflows(workflows);
      expect(dialogData().select?.options[0]).toEqual({
        value: '',
        label: 'Same as the original (none)',
      });
      expect(dialogData().select?.options.map((o) => o.value)).toEqual(['', 'qwen-edit', 'animate']);
    });

    it('makes the copy with the name only, when the workflow stays', () => {
      start();
      answerWorkflows(workflows);
      let made: unknown;
      dialogData().submit('Put on a suit', '').subscribe((r) => (made = r));
      const req = http.expectOne('admin/tasks/1/duplicate');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ name: 'Put on a suit' });
      req.flush({ id: 9 });
      expect(made).toEqual({ id: 9 });
    });

    it('sends the other workflow when one was chosen', () => {
      start();
      answerWorkflows(workflows);
      dialogData().submit('On animate', 'animate').subscribe();
      const req = http.expectOne('admin/tasks/1/duplicate');
      expect(req.request.body).toEqual({ name: 'On animate', workflowKey: 'animate' });
      req.flush({ id: 9 });
    });

    it('opens the copy in the editor and says it is hidden', () => {
      result = { ...task({ id: 9, name: 'Put on a suit', visibility: 'hidden' }), workflow: null };
      const show = jest.spyOn(component['notification'], 'show');
      start();
      answerWorkflows(workflows);
      expect(navigate).toHaveBeenCalledWith(['/admin/tasks/edit', 9]);
      expect(show).toHaveBeenCalledWith('Copied to "Put on a suit" (hidden)');
    });

    it('does nothing more when the dialog is cancelled', () => {
      const show = jest.spyOn(component['notification'], 'show');
      start();
      answerWorkflows(workflows);
      expect(navigate).not.toHaveBeenCalled();
      expect(show).not.toHaveBeenCalled();
    });

    it('has a button for it on every row', () => {
      load([task(), task({ id: 2, name: 'Other' })]);
      const buttons = fixture.nativeElement.querySelectorAll('button[aria-label="Duplicate task"]');
      expect(buttons).toHaveLength(2);
    });
  });

  describe('delete', () => {
    const answer = (ok: boolean) =>
      jest
        .spyOn(component['dialog'], 'open')
        .mockReturnValue({ afterClosed: () => of(ok) } as never);

    it('does nothing when cancelled', () => {
      load([task()]);
      answer(false);
      component.onDelete(task());
      http.expectNone('admin/tasks/1');
    });

    it('deletes and reloads', () => {
      load([task()]);
      answer(true);
      component.onDelete(task());
      const req = http.expectOne('admin/tasks/1');
      expect(req.request.method).toBe('DELETE');
      req.flush({ message: 'success', pendingOrders: 0 });
      http.expectOne('admin/tasks').flush({ tasks: [] });
      expect(component.tasks()).toEqual([]);
    });

    it('warns about open orders', () => {
      load([task()]);
      answer(true);
      const show = jest.spyOn(component['notification'], 'show');
      component.onDelete(task());
      http.expectOne('admin/tasks/1').flush({ message: 'success', pendingOrders: 3 });
      http.expectOne('admin/tasks').flush({ tasks: [] });
      expect(show.mock.calls[0]?.[0]).toContain('3 open order(s) will be declined and refunded');
    });
  });
});
