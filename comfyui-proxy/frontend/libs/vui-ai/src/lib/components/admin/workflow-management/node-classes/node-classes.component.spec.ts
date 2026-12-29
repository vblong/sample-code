import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { AllowedNodeClass, NodeClassList } from '@vui/ui';
import { of } from 'rxjs';
import { AllowNodeClassDialogComponent } from './allow-node-class-dialog/allow-node-class-dialog.component';
import { NodeClassesComponent } from './node-classes.component';

const item = (patch: Partial<AllowedNodeClass> = {}): AllowedNodeClass => ({
  id: 1,
  className: 'TextEncodeQwenImageEditPlus',
  loaderKind: null,
  note: 'Qwen image edit',
  createdBy: 1,
  createdAt: '2026-11-10T16:02:24.000Z',
  ...patch,
});

const list = (patch: Partial<NodeClassList> = {}): NodeClassList => ({
  builtIn: ['KSampler', 'LoadImage', 'SaveImage'],
  fromEnvironment: [],
  custom: [
    item(),
    item({ id: 2, className: 'MyVideoLoader', loaderKind: 'video', note: null, createdBy: null }),
  ],
  ...patch,
});

describe('NodeClassesComponent', () => {
  let fixture: ComponentFixture<NodeClassesComponent>;
  let component: NodeClassesComponent;
  let http: HttpTestingController;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [NodeClassesComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(NodeClassesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  const load = (value: NodeClassList = list()) => {
    http.expectOne('admin/workflows/node-classes').flush(value);
    fixture.detectChanges();
  };
  const rows = () =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tr[mat-row]')).map((tr) =>
      tr.textContent?.replace(/\s+/g, ' ').trim()
    );
  const text = () => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');

  beforeEach(setup);
  afterEach(() => http.verify());

  it('explains what the list is for, and the risk', () => {
    load();
    expect(text()).toContain('a workflow can only use the node classes listed here');
    expect(text()).toContain('Only allow nodes you trust');
  });

  it('lists the classes allowed in the app with their type, note and author', () => {
    load();
    expect(text()).toContain('Allowed in the app (2)');
    const table = rows();
    expect(table).toHaveLength(2);
    expect(table[0]).toContain('TextEncodeQwenImageEditPlus');
    expect(table[0]).toContain('Ordinary node');
    expect(table[0]).toContain('Qwen image edit');
    expect(table[0]).toContain('by user 1');
    expect(table[1]).toContain('MyVideoLoader');
    expect(table[1]).toContain('Video loader');
    expect(table[1]).not.toContain('by user');
  });

  it('says so when nothing was allowed yet', () => {
    load(list({ custom: [] }));
    expect(text()).toContain('Allowed in the app (0)');
    expect(text()).toContain('No node class was allowed in the app yet');
    expect(rows()).toHaveLength(0);
  });

  it('shows the built-in classes and the ones from the configuration, read only', () => {
    load(list({ fromEnvironment: ['EnvOnlyClass', 'Other'] }));
    expect(text()).toContain('Built in (3)');
    expect(text()).toContain('KSampler, LoadImage, SaveImage');
    expect(text()).toContain('From the server configuration (2)');
    expect(text()).toContain('EnvOnlyClass, Other');
    expect(fixture.nativeElement.querySelectorAll('tr[mat-row] button')).toHaveLength(2);
  });

  it('does not show a configuration section when there is nothing in it', () => {
    load();
    expect(text()).not.toContain('From the server configuration');
  });

  it('reports a list that could not be loaded', () => {
    const show = jest.spyOn(component['notification'], 'showHttpErrorResponse');
    http
      .expectOne('admin/workflows/node-classes')
      .flush({ message: 'down' }, { status: 500, statusText: 'Server Error' });
    expect(show).toHaveBeenCalled();
    expect(component.loading()).toBe(false);
    expect(component.list()).toBeNull();
  });

  describe('allow', () => {
    let open: jest.SpyInstance;
    const answer = (added: AllowedNodeClass | undefined) =>
      (open = jest
        .spyOn(component['dialog'], 'open')
        .mockReturnValue({ afterClosed: () => of(added) } as never));

    it('opens the dialog without a fixed name, and loads the list again when something was allowed', () => {
      load();
      const show = jest.spyOn(component['notification'], 'show');
      answer(item({ id: 3, className: 'Seed (rgthree)' }));
      component.onAllow();
      expect(open).toHaveBeenCalledWith(AllowNodeClassDialogComponent, { data: {} });
      expect(show).toHaveBeenCalledWith('Allowed "Seed (rgthree)"');
      load(list({ custom: [item(), item({ id: 3, className: 'Seed (rgthree)' })] }));
      expect(rows()).toHaveLength(2);
      expect(rows()[1]).toContain('Seed (rgthree)');
    });

    it('does nothing when the dialog is cancelled', () => {
      load();
      const show = jest.spyOn(component['notification'], 'show');
      answer(undefined);
      component.onAllow();
      expect(show).not.toHaveBeenCalled();
      http.expectNone('admin/workflows/node-classes');
    });

    it('has a button for it', () => {
      load();
      expect(text()).toContain('+ Allow a node class');
    });
  });

  describe('remove', () => {
    const confirm = (ok: boolean) =>
      jest
        .spyOn(component['dialog'], 'open')
        .mockReturnValue({ afterClosed: () => of(ok) } as never);

    it('asks first, and says what removing means', () => {
      load();
      const open = confirm(false);
      component.onRemove(item());
      const data = open.mock.calls[0]?.[1] as { data: { title: string; description: string } };
      expect(data.data.title).toBe('Remove "TextEncodeQwenImageEditPlus"?');
      expect(data.data.description).toContain('Workflows already saved keep running');
      expect(data.data.description).toContain('refused from now on');
    });

    it('does nothing when cancelled', () => {
      load();
      confirm(false);
      component.onRemove(item());
      http.expectNone('admin/workflows/node-classes/1');
    });

    it('removes by id and loads the list again', () => {
      load();
      confirm(true);
      component.onRemove(item({ id: 2, className: 'MyVideoLoader' }));
      const req = http.expectOne('admin/workflows/node-classes/2');
      expect(req.request.method).toBe('DELETE');
      req.flush({ message: 'success' });
      load(list({ custom: [item()] }));
      expect(rows()).toHaveLength(1);
    });

    it('reports a failure and keeps the list as it was', () => {
      load();
      confirm(true);
      const show = jest.spyOn(component['notification'], 'showHttpErrorResponse');
      component.onRemove(item());
      http.expectOne('admin/workflows/node-classes/1').flush({ message: 'no' }, { status: 404, statusText: 'Not Found' });
      expect(show).toHaveBeenCalled();
      expect(rows()).toHaveLength(2);
    });

    it('has a remove button on every row', () => {
      load();
      const buttons = fixture.nativeElement.querySelectorAll('button[aria-label="Remove node class"]');
      expect(buttons).toHaveLength(2);
    });
  });
});
