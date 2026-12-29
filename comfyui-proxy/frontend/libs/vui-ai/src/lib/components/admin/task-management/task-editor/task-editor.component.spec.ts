import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import {
  AdminTaskDetail,
  WorkflowForTask,
  WorkflowSummary,
} from '@vui/ui';
import { TaskEditorComponent } from './task-editor.component';

const workflowInfo = (patch: Partial<WorkflowForTask> = {}): WorkflowForTask => ({
  key: 'qwen-edit',
  version: 2,
  inputs: [{ slot: 'person', kind: 'image', label: 'Your photo', required: true }],
  options: [
    {
      name: 'lighting', type: 'bool', label: 'Better light', default: false, required: false,
      values: null, min: null, max: null, maxLength: null, extraTokenCost: 5,
    },
  ],
  presetSchema: [
    { name: 'editPrompt', type: 'string', label: 'Prompt', default: null, required: true, values: null, min: null, max: null, maxLength: null },
    { name: 'strength', type: 'int', label: 'Strength', default: 5, required: false, values: null, min: 1, max: 10, maxLength: null },
  ],
  outputs: [{ name: 'image', kind: 'image', role: 'final' }],
  ...patch,
});

const detail = (patch: Partial<AdminTaskDetail> = {}): AdminTaskDetail => ({
  id: 5,
  name: 'Change clothes',
  description: 'desc',
  category: 'people',
  sortOrder: 1,
  beforeImageUrl: null,
  afterImageUrl: null,
  workflowKey: 'qwen-edit',
  activeVersion: 2,
  presets: { editPrompt: 'a suit' },
  isPremium: false,
  tokenCost: 25,
  estimatedMinutes: null,
  visibility: 'live',
  issues: [],
  isReady: true,
  createdAt: null,
  updatedAt: null,
  workflow: workflowInfo(),
  ...patch,
});

const workflows: WorkflowSummary[] = [
  { key: 'qwen-edit', activeVersion: 2, latestVersion: 2 },
  { key: 'animate', activeVersion: 1, latestVersion: 1 },
  { key: 'draft', activeVersion: null, latestVersion: 1 },
];

describe('TaskEditorComponent', () => {
  let fixture: ComponentFixture<TaskEditorComponent>;
  let component: TaskEditorComponent;
  let http: HttpTestingController;

  const setup = (id: string | null) => {
    TestBed.configureTestingModule({
      imports: [TaskEditorComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TaskEditorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne('admin/workflows').flush({ workflows });
  };

  afterEach(() => http.verify());

  describe('existing task', () => {
    beforeEach(() => {
      setup('5');
      http.expectOne('admin/tasks/5').flush(detail());
      fixture.detectChanges();
    });

    it('fills the form and the presets from the task', () => {
      expect(component.isNew()).toBe(false);
      expect(component.form.name).toBe('Change clothes');
      expect(component.form.tokenCost).toBe('25');
      expect(component.form.estimatedMinutes).toBe('');
      expect(component.form.workflowKey).toBe('qwen-edit');
      expect(component.presetForm).toEqual({ editPrompt: 'a suit', strength: '5' });
      expect(fixture.nativeElement.textContent).toContain('Upload an image');
      expect(fixture.nativeElement.textContent).toContain('Better light');
    });

    it('shows the price including the extras', () => {
      expect(component.maxCost()).toBe(30);
      component.onCostChange('40');
      expect(component.maxCost()).toBe(45);
    });

    describe('link to the workflow', () => {
      const link = () =>
        fixture.nativeElement.querySelector('a.open-workflow') as HTMLAnchorElement | null;

      it('opens the editor of the assigned workflow, in a new tab so unsaved edits are not lost', () => {
        expect(link()?.getAttribute('href')).toBe('/admin/workflows/edit/qwen-edit');
        expect(link()?.getAttribute('target')).toBe('_blank');
        expect(link()?.getAttribute('rel')).toContain('noopener');
        expect(link()?.textContent).toContain('Open workflow "qwen-edit"');
      });

      it('follows the workflow chosen in the form, and goes when it is cleared', () => {
        component.onWorkflowChange('animate');
        http.expectOne('admin/tasks/workflow-schema/animate').flush(workflowInfo());
        fixture.detectChanges();
        expect(link()?.getAttribute('href')).toBe('/admin/workflows/edit/animate');

        component.onWorkflowChange('');
        fixture.detectChanges();
        expect(link()).toBeNull();
      });
    });

    describe('estimated running time', () => {
      const hint = () =>
        (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');

      it('shows the saved estimate in the field', () => {
        component['load'](5);
        http.expectOne('admin/tasks/5').flush(detail({ estimatedMinutes: 90 }));
        fixture.detectChanges();
        expect(component.form.estimatedMinutes).toBe('90');
        expect(component.estimatePreview()).toBe('It should take about 1 hour 30 minutes');
      });

      it('previews what users read while typing, nothing for a wrong value', () => {
        expect(hint()).toContain('Optional, shown to users');

        component.form.estimatedMinutes = '1500';
        fixture.detectChanges();
        expect(component.estimatePreview()).toBe('It should take about 1 day 1 hour');
        expect(hint()).toContain('Users read: "It should take about 1 day 1 hour"');

        for (const wrong of ['', ' ', 'ten', '1.5', '-3', '0', '999999']) {
          component.form.estimatedMinutes = wrong;
          expect(component.estimatePreview()).toBeNull();
        }
      });

      it('sends the minutes, and null when the field was emptied', () => {
        component.form.estimatedMinutes = '45';
        component.save();
        let req = http.expectOne('admin/tasks/5');
        expect(req.request.body.estimatedMinutes).toBe(45);
        req.flush(detail({ estimatedMinutes: 45 }));
        http.expectOne('admin/tasks/5').flush(detail({ estimatedMinutes: 45 }));

        component.form.estimatedMinutes = '';
        component.save();
        req = http.expectOne('admin/tasks/5');
        expect(req.request.body.estimatedMinutes).toBeNull();
        req.flush(detail());
        http.expectOne('admin/tasks/5').flush(detail());
      });

      it('does not call the API for a wrong estimate', () => {
        component.form.estimatedMinutes = '1.5';
        component.save();
        expect(component.errors()).toEqual([
          'Estimated running time must be a whole number between 1 and 525600',
        ]);
        http.expectNone('admin/tasks/5');
      });
    });

    describe('visibility', () => {
      const badge = () =>
        (fixture.nativeElement.querySelector('.header .badge')?.textContent as string | undefined)?.trim();

      it('shows the saved state in the select and explains it', () => {
        expect(component.form.visibility).toBe('live');
        expect(component.visibilityOptions.map((o) => o.value)).toEqual(['hidden', 'test', 'live']);
        expect(component.visibilityHint()).toMatch(/Every user/);
        expect(badge()).toBe('live');

        component.form.visibility = 'test';
        expect(component.visibilityHint()).toMatch(/Only admins .* Users cannot see it/);
        component.form.visibility = 'hidden';
        expect(component.visibilityHint()).toMatch(/Nobody/);
        fixture.detectChanges();
        expect(fixture.nativeElement.textContent).toContain('Who can see this task');
      });

      it('sends the chosen state', () => {
        component.form.visibility = 'test';
        component.save();
        const req = http.expectOne('admin/tasks/5');
        expect(req.request.body.visibility).toBe('test');
        expect('isActive' in req.request.body).toBe(false);
        req.flush(detail({ visibility: 'test', isReady: false }));
        http.expectOne('admin/tasks/5').flush(detail({ visibility: 'test', isReady: false }));
        fixture.detectChanges();
        expect(component.form.visibility).toBe('test');
        expect(badge()).toBe('test');
        expect(fixture.nativeElement.querySelector('.header .badge.test')).toBeTruthy();
      });
    });

    it('sends only the changed fields: a rename does not send the presets', () => {
      component.form.name = 'Put on a suit';
      component.save();
      const req = http.expectOne('admin/tasks/5');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body.name).toBe('Put on a suit');
      expect('presets' in req.request.body).toBe(false);
      req.flush(detail({ name: 'Put on a suit' }));
      http.expectOne('admin/tasks/5').flush(detail({ name: 'Put on a suit' }));
    });

    it('sends the presets once one of them was edited', () => {
      component.presetForm['editPrompt'] = 'a tuxedo';
      component.presetsTouched = true;
      component.presetForm['strength'] = '8';
      component.save();
      const req = http.expectOne('admin/tasks/5');
      expect(req.request.body.presets).toEqual({ editPrompt: 'a tuxedo', strength: 8 });
      req.flush(detail());
      http.expectOne('admin/tasks/5').flush(detail());
      expect(component.presetsTouched).toBe(false);
    });

    it('does not call the API when something is wrong', () => {
      component.form.name = ' ';
      component.form.tokenCost = '-3';
      component.presetForm['editPrompt'] = '';
      component.save();
      expect(component.errors()).toHaveLength(3);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Prompt is required');
      http.expectNone('admin/tasks/5');
    });

    it('shows what the API refuses', () => {
      component.presetsTouched = true;
      component.save();
      http.expectOne('admin/tasks/5').flush(
        { message: 'x', errors: ['Preset "ghost" is not a param of this workflow'] },
        { status: 400, statusText: 'Bad Request' }
      );
      expect(component.errors()).toEqual(['Preset "ghost" is not a param of this workflow']);
      expect(component.saving()).toBe(false);
    });

    it('loads the schema of another workflow and keeps the presets they share', () => {
      component.presetForm['editPrompt'] = 'keep me';
      component.onWorkflowChange('animate');
      http.expectOne('admin/tasks/workflow-schema/animate').flush(
        workflowInfo({
          key: 'animate',
          presetSchema: [
            { name: 'editPrompt', type: 'string', label: 'Prompt', default: null, required: true, values: null, min: null, max: null, maxLength: null },
            { name: 'motion', type: 'enum', label: 'Motion', default: 'slow', required: false, values: ['slow', 'fast'], min: null, max: null, maxLength: null },
          ],
        })
      );
      expect(component.presetForm).toEqual({ editPrompt: 'keep me', motion: 'slow' });
      expect(component.presetsTouched).toBe(true);

      component.save();
      const req = http.expectOne('admin/tasks/5');
      expect(req.request.body.workflowKey).toBe('animate');
      expect(req.request.body.presets).toEqual({ editPrompt: 'keep me' });
      req.flush(detail({ workflowKey: 'animate' }));
      http.expectOne('admin/tasks/5').flush(detail({ workflowKey: 'animate' }));
    });

    it('unassigns the workflow without sending presets', () => {
      component.onWorkflowChange('');
      expect(component.workflow()).toBeNull();
      component.save();
      const req = http.expectOne('admin/tasks/5');
      expect(req.request.body.workflowKey).toBeNull();
      expect('presets' in req.request.body).toBe(false);
      req.flush(detail({ workflowKey: null, workflow: null, issues: ['No workflow is assigned'], isReady: false }));
      http.expectOne('admin/tasks/5').flush(detail({ workflowKey: null, workflow: null }));
    });

    it('does not offer a workflow without an active version', () => {
      expect(workflows.filter((w) => component.selectable(w)).map((w) => w.key)).toEqual([
        'qwen-edit',
        'animate',
      ]);
    });
  });

  describe('task with problems', () => {
    it('lists why it cannot be ordered, and stays editable without a workflow version', () => {
      setup('5');
      http.expectOne('admin/tasks/5').flush(
        detail({
          isReady: false,
          issues: ['Workflow "qwen-edit" does not exist or has no active version'],
          workflow: null,
        })
      );
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('This task cannot be ordered yet');
      expect(fixture.nativeElement.textContent).toContain('has no active version');
      component.form.name = 'Renamed';
      component.save();
      const req = http.expectOne('admin/tasks/5');
      expect('presets' in req.request.body).toBe(false);
      req.flush(detail());
      http.expectOne('admin/tasks/5').flush(detail());
    });
  });

  describe('new task', () => {
    beforeEach(() => setup(null));

    it('has no link to a workflow until one is chosen', () => {
      expect(fixture.nativeElement.querySelector('a.open-workflow')).toBeNull();
    });

    it('starts empty', () => {
      expect(component.isNew()).toBe(true);
      expect(component.form.workflowKey).toBe('');
      expect(component.form.visibility).toBe('hidden');
    });

    it('creates a task without a workflow', () => {
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      component.form.name = 'Draft';
      component.save();
      const req = http.expectOne('admin/tasks');
      expect(req.request.method).toBe('POST');
      expect(req.request.body.name).toBe('Draft');
      expect(req.request.body.workflowKey).toBeNull();
      expect('presets' in req.request.body).toBe(false);
      req.flush(detail({ id: 9, workflowKey: null, workflow: null }));
      expect(navigate).toHaveBeenCalledWith(['/admin/tasks/edit', 9]);
    });

    it('creates a task with a workflow and its presets', () => {
      jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      component.form.name = 'Change clothes';
      component.onWorkflowChange('qwen-edit');
      http.expectOne('admin/tasks/workflow-schema/qwen-edit').flush(workflowInfo());
      expect(component.presetForm).toEqual({ editPrompt: '', strength: '5' });

      component.save();
      expect(component.errors()).toEqual(['Prompt is required']);
      http.expectNone('admin/tasks');

      component.presetForm['editPrompt'] = 'a suit';
      component.save();
      const req = http.expectOne('admin/tasks');
      expect(req.request.body.workflowKey).toBe('qwen-edit');
      expect(req.request.body.presets).toEqual({ editPrompt: 'a suit' });
      req.flush(detail({ id: 9 }));
    });

    it('reports a workflow whose schema could not be loaded', () => {
      component.onWorkflowChange('draft');
      http.expectOne('admin/tasks/workflow-schema/draft').flush(
        { message: 'Workflow does not exist or has no active version' },
        { status: 404, statusText: 'Not Found' }
      );
      expect(component.workflow()).toBeNull();
      component.form.name = 'x';
      component.save();
      expect(component.errors()).toEqual(['The workflow has no active version']);
      http.expectNone('admin/tasks');
    });

    describe('pictures', () => {
      const picked = (file: File | null) =>
        ({ target: { files: file ? [file] : [], value: 'C:\\fakepath\\x' } }) as unknown as Event;
      const png = () => new File([new Uint8Array(10)], 'before.png', { type: 'image/png' });

      beforeEach(() => {
        // jsdom has no object URLs.
        Object.defineProperty(URL, 'createObjectURL', {
          value: jest.fn(() => 'blob:preview'),
          configurable: true,
          writable: true,
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
          value: jest.fn(),
          configurable: true,
          writable: true,
        });
      });

      it('keeps a picked picture for later and shows it', () => {
        component.onImagePicked('before', picked(png()));
        http.expectNone('admin/tasks/undefined/images/before');
        expect(component.imageSrc('before')).toBe('blob:preview');
        expect(component.imageSrc('after')).toBeNull();
        fixture.detectChanges();
        expect(fixture.nativeElement.textContent).toContain('uploaded when you save');
      });

      it('rejects a file that is not a jpg, png, gif or webp without any request', () => {
        component.onImagePicked(
          'after',
          picked(new File(['x'], 'a.svg', { type: 'image/svg+xml' }))
        );
        expect(component.imageSrc('after')).toBeNull();
      });

      it('takes a gif like any other picture', () => {
        component.onImagePicked(
          'after',
          picked(new File([new Uint8Array(10)], 'a.gif', { type: 'image/gif' }))
        );
        expect(component.imageSrc('after')).toBe('blob:preview');
      });

      it('takes an mp4 or webm, previews it as a video, and refuses one over 15 MB', () => {
        const mp4 = new File([new Uint8Array(10)], 'a.mp4', { type: 'video/mp4' });
        component.onImagePicked('after', picked(mp4));
        component.onImagePicked(
          'before',
          picked(new File([new Uint8Array(10)], 'b.webm', { type: 'video/webm' }))
        );
        expect(component.imageSrc('after')).toBe('blob:preview');
        expect(component.imageMediaKind('after')).toBe('video');
        expect(component.imageMediaKind('before')).toBe('video');
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelectorAll('[data-image] video')).toHaveLength(2);

        const huge = new File([new Uint8Array(1)], 'big.mp4', { type: 'video/mp4' });
        Object.defineProperty(huge, 'size', { value: 16 * 1024 * 1024 });
        component.removeImage('after');
        component.onImagePicked('after', picked(huge));
        expect(component.imageSrc('after')).toBeNull();
      });

      it('lets the file picker offer images and videos', () => {
        fixture.detectChanges();
        const input = fixture.nativeElement.querySelector('[data-image] input[type=file]') as HTMLInputElement;
        expect(input.getAttribute('accept')).toContain('video/mp4');
        expect(input.getAttribute('accept')).toContain('video/webm');
        expect(input.getAttribute('accept')).toContain('image/gif');
      });

      it('drops a picked picture again', () => {
        component.onImagePicked('before', picked(png()));
        component.removeImage('before');
        expect(component.imageSrc('before')).toBeNull();
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
      });

      it('uploads the picked pictures after the task was created, then opens it', async () => {
        const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        const append = jest.spyOn(FormData.prototype, 'append');
        const file = png();
        component.onImagePicked('before', picked(file));
        component.onImagePicked('after', picked(file));
        component.form.name = 'With pictures';
        component.save();
        http.expectOne('admin/tasks').flush(detail({ id: 9 }));
        expect(navigate).not.toHaveBeenCalled();

        const before = http.expectOne('admin/tasks/9/images/before');
        expect(before.request.method).toBe('PUT');
        expect(before.request.body).toBeInstanceOf(FormData);
        expect(append).toHaveBeenCalledWith('image', file, 'before.png');
        before.flush(detail({ id: 9 }));
        await Promise.resolve();
        await Promise.resolve();
        http.expectOne('admin/tasks/9/images/after').flush(detail({ id: 9 }));
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();

        expect(navigate).toHaveBeenCalledWith(['/admin/tasks/edit', 9]);
        expect(component.pendingImages()).toEqual({});
        expect(component.saving()).toBe(false);
        append.mockRestore();
      });

      it('still opens the new task when a picture could not be uploaded', async () => {
        const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        component.onImagePicked('after', picked(png()));
        component.form.name = 'With pictures';
        component.save();
        http.expectOne('admin/tasks').flush(detail({ id: 9 }));
        http.expectOne('admin/tasks/9/images/after').flush(
          { message: 'The file is not a valid image' },
          { status: 400, statusText: 'Bad Request' }
        );
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        expect(navigate).toHaveBeenCalledWith(['/admin/tasks/edit', 9]);
      });
    });
  });

  describe('pictures of a saved task', () => {
    const picked = (file: File) =>
      ({ target: { files: [file], value: 'x' } }) as unknown as Event;

    beforeEach(() => {
      setup('5');
      http.expectOne('admin/tasks/5').flush(detail({ afterImageUrl: 'https://signed.example/after.webp?sig=1' }));
      fixture.detectChanges();
    });

    it('shows the saved pictures', () => {
      expect(component.imageSrc('after')).toBe('https://signed.example/after.webp?sig=1');
      expect(component.imageSrc('before')).toBeNull();
      const slots = fixture.nativeElement.querySelectorAll('[data-image]');
      expect(slots).toHaveLength(2);
      expect(slots[0].textContent).toContain('Upload');
      expect(slots[1].textContent).toContain('Replace');
      expect(slots[1].textContent).toContain('Remove');
      expect(slots[1].querySelector('img').getAttribute('src')).toContain('after.webp');
    });

    it('uploads a picked picture at once and shows the new link', () => {
      const append = jest.spyOn(FormData.prototype, 'append');
      const file = new File([new Uint8Array(10)], 'b.webp', { type: 'image/webp' });
      component.onImagePicked('before', picked(file));
      expect(component.imageBusy()).toBe('before');
      const req = http.expectOne('admin/tasks/5/images/before');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toBeInstanceOf(FormData);
      expect(append).toHaveBeenCalledWith('image', file, 'b.webp');
      req.flush(detail({ beforeImageUrl: 'https://signed.example/before.webp?sig=2' }));
      expect(component.imageBusy()).toBeNull();
      expect(component.imageSrc('before')).toBe('https://signed.example/before.webp?sig=2');
      append.mockRestore();
    });

    it('does not send the form with a picture', () => {
      component.form.name = 'Renamed';
      component.save();
      const req = http.expectOne('admin/tasks/5');
      expect('beforeImageUrl' in req.request.body).toBe(false);
      expect('afterImageUrl' in req.request.body).toBe(false);
      expect('thumbnailUrl' in req.request.body).toBe(false);
      req.flush(detail());
      http.expectOne('admin/tasks/5').flush(detail());
    });

    it('shows a saved video as a video, and uploads a picked one at once', () => {
      jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
      component.task.set(detail({ afterImageUrl: 'https://signed.example/after.mp4?sig=1', afterMediaKind: 'video' }));
      fixture.detectChanges();
      expect(component.imageMediaKind('after')).toBe('video');
      expect(component.imageMediaKind('before')).toBe('image');
      const slot = fixture.nativeElement.querySelector('[data-image="after"]');
      expect(slot.querySelector('video')?.getAttribute('src')).toBe('https://signed.example/after.mp4?sig=1#t=0.001');
      expect(slot.querySelector('img')).toBeNull();

      component.onImagePicked('before', picked(new File([new Uint8Array(10)], 'b.mp4', { type: 'video/mp4' })));
      const req = http.expectOne('admin/tasks/5/images/before');
      expect(req.request.method).toBe('PUT');
      req.flush(detail({ beforeImageUrl: 'https://signed.example/before.mp4?sig=2', beforeMediaKind: 'video' }));
      expect(component.imageMediaKind('before')).toBe('video');
    });

    it('removes a picture', () => {
      component.removeImage('after');
      const req = http.expectOne('admin/tasks/5/images/after');
      expect(req.request.method).toBe('DELETE');
      req.flush(detail({ afterImageUrl: null }));
      expect(component.imageSrc('after')).toBeNull();
    });

    it('reports what the server refuses and keeps the old picture', () => {
      component.onImagePicked('after', picked(new File([new Uint8Array(10)], 'a.png', { type: 'image/png' })));
      http.expectOne('admin/tasks/5/images/after').flush(
        { message: 'The file is not a valid image' },
        { status: 400, statusText: 'Bad Request' }
      );
      expect(component.imageBusy()).toBeNull();
      expect(component.imageSrc('after')).toBe('https://signed.example/after.webp?sig=1');
    });
  });

  describe('pictures of option values', () => {
    const section = () =>
      fixture.nativeElement.querySelector('.option-pictures') as HTMLElement;
    const child = () => section().querySelector('lib-option-pictures');

    it('shows the options of the saved workflow with their pictures', () => {
      setup('5');
      http
        .expectOne('admin/tasks/5')
        .flush(detail({ optionImages: { lighting: { true: 'https://s/on.webp' } } }));
      fixture.detectChanges();
      expect(child()).not.toBeNull();
      expect(section().querySelector('[data-option="lighting"] [data-value="true"] img')?.getAttribute('src')).toBe(
        'https://s/on.webp'
      );
      expect(section().querySelector('[data-option="lighting"] [data-value="false"] img')).toBeNull();
    });

    it('takes the task the server returns after a picture was set', () => {
      setup('5');
      http.expectOne('admin/tasks/5').flush(detail());
      fixture.detectChanges();

      const file = new File(['x'], 'a.webp', { type: 'image/webp' });
      const input = section().querySelector(
        '[data-value="true"] input[type=file]'
      ) as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      http
        .expectOne('admin/tasks/5/option-images/lighting/true')
        .flush(detail({ optionImages: { lighting: { true: 'https://s/new.webp' } } }));
      fixture.detectChanges();

      expect(component.task()?.optionImages).toEqual({ lighting: { true: 'https://s/new.webp' } });
      expect(section().querySelector('[data-value="true"] img')?.getAttribute('src')).toBe(
        'https://s/new.webp'
      );
    });

    it('waits for a save when another workflow was chosen in the form', () => {
      setup('5');
      http.expectOne('admin/tasks/5').flush(detail());
      component.onWorkflowChange('animate');
      http.expectOne('admin/tasks/workflow-schema/animate').flush(workflowInfo());
      fixture.detectChanges();
      expect(child()).toBeNull();
      expect(section().textContent).toContain('Save the task with this workflow first');
    });

    it('waits for a workflow with an active version', () => {
      setup('5');
      http.expectOne('admin/tasks/5').flush(detail({ workflow: null }));
      fixture.detectChanges();
      expect(child()).toBeNull();
      expect(section().textContent).toContain('Choose a workflow that has an active version');
    });

    it('waits for the first save of a new task', () => {
      setup(null);
      fixture.detectChanges();
      expect(child()).toBeNull();
      expect(section().textContent).toContain('Save the task first');
    });
  });
});
