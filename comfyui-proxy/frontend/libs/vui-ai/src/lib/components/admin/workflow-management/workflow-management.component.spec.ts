import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import {
  DuplicateDialogData,
  WorkflowDefinition,
  WorkflowSummary,
} from '@vui/ui';
import { of } from 'rxjs';
import { WorkflowManagementComponent } from './workflow-management.component';

const summaries: WorkflowSummary[] = [
  { key: 'qwen-edit', activeVersion: 2, latestVersion: 3 },
  { key: 'qwen-edit-copy', activeVersion: null, latestVersion: 1 },
  { key: 'animate', activeVersion: null, latestVersion: 2 },
];

describe('WorkflowManagementComponent', () => {
  let fixture: ComponentFixture<WorkflowManagementComponent>;
  let component: WorkflowManagementComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WorkflowManagementComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(WorkflowManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne('admin/workflows').flush({ workflows: summaries });
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  describe('filters and sorting', () => {
    const keys = () =>
      Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('tr[mat-row]')
      ).map((tr) => tr.querySelector('td')?.textContent?.trim());
    const text = () => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    const header = (key: string) =>
      fixture.nativeElement.querySelector(`th[mat-sort-header="${key}"]`) as HTMLElement;
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const sortBy = async (key: string) => {
      header(key).click();
      await settle();
    };

    it('shows every workflow in the order of the server, and how many there are', () => {
      expect(keys()).toEqual(['qwen-edit', 'qwen-edit-copy', 'animate']);
      expect(text()).toContain('3 workflows');
      expect(fixture.nativeElement.querySelector('button.clear')).toBeNull();
    });

    it('filters while typing in the search box', async () => {
      const input = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
      input.value = 'COPY';
      input.dispatchEvent(new Event('input'));
      await settle();
      expect(keys()).toEqual(['qwen-edit-copy']);
      expect(text()).toContain('Showing 1 of 3 workflows');
    });

    it('filters by whether a version is active', async () => {
      component.setStatus('active');
      await settle();
      expect(keys()).toEqual(['qwen-edit']);
      component.setStatus('inactive');
      await settle();
      expect(keys()).toEqual(['qwen-edit-copy', 'animate']);
    });

    it('says so when nothing matches, and clears the filters from there', async () => {
      component.onSearch('zebra');
      await settle();
      expect(keys()).toEqual([]);
      expect(text()).toContain('No workflow matches the filters.');
      expect(text()).not.toContain('No workflows yet');
      (fixture.nativeElement.querySelector('button.clear-empty') as HTMLElement).click();
      await settle();
      expect(keys()).toHaveLength(3);
      expect(component.filtering()).toBe(false);
    });

    it('sorts by a column: ascending, descending, then the server order again', async () => {
      await sortBy('key');
      expect(keys()).toEqual(['animate', 'qwen-edit', 'qwen-edit-copy']);
      await sortBy('key');
      expect(keys()).toEqual(['qwen-edit-copy', 'qwen-edit', 'animate']);
      await sortBy('key');
      expect(component.sort()).toEqual({ active: '', direction: '' });
      expect(keys()).toEqual(['qwen-edit', 'qwen-edit-copy', 'animate']);
    });

    it('sorts by the latest version, and the filtered workflows only', async () => {
      await sortBy('latestVersion');
      expect(keys()).toEqual(['qwen-edit-copy', 'animate', 'qwen-edit']);
      component.setStatus('inactive');
      await settle();
      expect(keys()).toEqual(['qwen-edit-copy', 'animate']);
    });

    it('can sort by every column but the buttons', () => {
      for (const key of ['key', 'status', 'latestVersion']) {
        expect(header(key)).not.toBeNull();
      }
    });

    it('puts the filters and the sort in the address, and takes them from it', async () => {
      const router = TestBed.inject(Router);
      component.setStatus('inactive');
      await settle();
      expect(router.url).toBe('/?status=inactive');
      component.onSort({ active: 'key', direction: 'desc' });
      await settle();
      expect(router.url).toBe('/?status=inactive&sort=key&dir=desc');
      component.clearFilters();
      component.onSort({ active: 'key', direction: '' });
      await settle();
      expect(router.url).toBe('/');

      const search = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
      search.value = 'qwen';
      search.dispatchEvent(new Event('input'));
      await settle();
      expect(router.url).toBe('/');
      search.dispatchEvent(new Event('change'));
      await settle();
      expect(router.url).toBe('/?q=qwen');
    });

    it('starts with the filters and the sort of the address', async () => {
      fixture.destroy();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [WorkflowManagementComponent],
        providers: [
          provideNoopAnimations(),
          provideRouter([]),
          provideHttpClient(),
          provideHttpClientTesting(),
        ],
      });
      http = TestBed.inject(HttpTestingController);
      await TestBed.inject(Router).navigateByUrl('/?status=inactive&sort=key&dir=desc&q=e');
      fixture = TestBed.createComponent(WorkflowManagementComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      http.expectOne('admin/workflows').flush({ workflows: summaries });
      fixture.detectChanges();
      expect(keys()).toEqual(['qwen-edit-copy', 'animate']);
      expect(component.sort()).toEqual({ active: 'key', direction: 'desc' });
      await settle();
      expect((fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('e');
    });
  });

  describe('duplicate', () => {
    type DialogCall = { data: DuplicateDialogData<WorkflowDefinition> };
    let result: WorkflowDefinition | undefined;
    let open: jest.SpyInstance;
    let navigate: jest.SpyInstance;

    const start = (workflow: WorkflowSummary) => {
      open = jest
        .spyOn(component['dialog'], 'open')
        .mockReturnValue({ afterClosed: () => of(result) } as never);
      navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      component.onDuplicate(workflow);
    };
    const dialogData = () => (open.mock.calls[0]?.[1] as DialogCall).data;

    beforeEach(() => (result = undefined));

    it('has a button for it on every row', () => {
      const buttons = fixture.nativeElement.querySelectorAll('button[aria-label="Duplicate workflow"]');
      expect(buttons).toHaveLength(3);
    });

    it('asks for the key, suggesting one that is free', () => {
      start(summaries[0] as WorkflowSummary);
      const data = dialogData();
      expect(data.title).toBe('Duplicate workflow "qwen-edit"');
      expect(data.label).toBe('Key of the new workflow');
      expect(data.value).toBe('qwen-edit-copy-2');
      expect(data.maxLength).toBe(64);
      expect(data.pattern?.test('qwen-edit-copy-2')).toBe(true);
      expect(data.pattern?.test('Not A Key')).toBe(false);
      expect(data.patternHint).toMatch(/Lowercase letters/);
    });

    it('says which version is copied, and that the copy starts inactive', () => {
      start(summaries[0] as WorkflowSummary);
      expect(dialogData().description).toContain('active version (v2)');
      expect(dialogData().description).toContain('starts inactive');
    });

    it('says it is the latest version that is copied when none is active', () => {
      start(summaries[2] as WorkflowSummary);
      expect(dialogData().description).toContain('latest version is copied');
    });

    it('makes the copy of that workflow', () => {
      start(summaries[0] as WorkflowSummary);
      let made: unknown;
      dialogData().submit('qwen-edit-v3', '').subscribe((r) => (made = r));
      const req = http.expectOne('admin/workflows/qwen-edit/duplicate');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ newKey: 'qwen-edit-v3' });
      req.flush({ key: 'qwen-edit-v3', version: 1 });
      expect(made).toEqual({ key: 'qwen-edit-v3', version: 1 });
    });

    it('opens the copy in the editor', () => {
      result = { key: 'qwen-edit-v3', version: 1 } as WorkflowDefinition;
      const show = jest.spyOn(component['notification'], 'show');
      start(summaries[0] as WorkflowSummary);
      expect(navigate).toHaveBeenCalledWith(['/admin/workflows/edit', 'qwen-edit-v3']);
      expect(show).toHaveBeenCalledWith('Copied to "qwen-edit-v3"');
    });

    it('does nothing more when the dialog is cancelled', () => {
      const show = jest.spyOn(component['notification'], 'show');
      start(summaries[0] as WorkflowSummary);
      expect(navigate).not.toHaveBeenCalled();
      expect(show).not.toHaveBeenCalled();
    });
  });
});
