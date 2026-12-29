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
import { WorkflowDefinition, WorkflowDetail } from '@vui/ui';
import { of } from 'rxjs';
import { WorkflowEditorComponent } from './workflow-editor.component';

const definition: WorkflowDefinition = {
  key: 'txt2img',
  version: 2,
  graph: {
    checkpoint: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: '' } },
    sampler: { class_type: 'KSampler', inputs: { steps: 20, model: ['checkpoint', 0] } },
    save_image: { class_type: 'SaveImage', inputs: { images: ['sampler', 0] } },
  },
  params: {
    checkpointName: {
      type: 'string',
      scope: 'server',
      targets: ['checkpoint.inputs.ckpt_name'],
    },
    steps: {
      type: 'int',
      label: 'Steps',
      default: 20,
      min: 10,
      max: 40,
      targets: ['sampler.inputs.steps'],
    },
    lighting: {
      type: 'bool',
      default: false,
      extraTokenCost: 5,
      patches: {
        true: [
          {
            op: 'insertNode',
            id: 'lora_light',
            class_type: 'LoraLoader',
            after: 'checkpoint',
            inputs: { lora_name: 'light.safetensors' },
          },
        ],
      },
    },
  },
  outputs: [{ name: 'image', kind: 'image', node: 'save_image', role: 'final' }],
  contextProviders: ['order-datas'],
  sourceIds: { checkpoint: '1', sampler: '5', save_image: '7' },
};

const detail: WorkflowDetail = {
  key: 'txt2img',
  versions: [
    { version: 2, isActive: true, note: 'more steps', createdBy: 1, createdAt: '2026-10-22T14:50:00.000Z' },
    { version: 1, isActive: false, note: null, createdBy: null, createdAt: '2026-10-09T09:00:00.000Z' },
  ],
  active: definition,
};

describe('WorkflowEditorComponent', () => {
  let fixture: ComponentFixture<WorkflowEditorComponent>;
  let component: WorkflowEditorComponent;
  let http: HttpTestingController;

  const setup = (key: string | null) => {
    TestBed.configureTestingModule({
      imports: [WorkflowEditorComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap(key ? { key } : {}) },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(WorkflowEditorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  afterEach(() => http.verify());

  describe('existing workflow', () => {
    beforeEach(() => {
      setup('txt2img');
      http.expectOne('admin/workflows/txt2img').flush(detail);
      fixture.detectChanges();
    });

    it('opens the active version into the editor without a second request', () => {
      expect(component.isNew()).toBe(false);
      expect(component.loadedVersion()).toBe(2);
      expect(component.nodeCount()).toBe(3);
      expect(component.paramItems().map((p) => p.name)).toEqual([
        'checkpointName',
        'steps',
        'lighting',
      ]);
      expect(component.outputs()).toHaveLength(1);
      expect(component.contextProviders()).toEqual(['order-datas']);
      expect(fixture.nativeElement.textContent).toContain('editing version 2');
      expect(fixture.nativeElement.textContent).toContain('Params (3)');
    });

    it('saves exactly what was loaded as a new version', () => {
      component.note.set('  tweak  ');
      component.save();

      const put = http.expectOne('admin/workflows/txt2img');
      expect(put.request.method).toBe('PUT');
      expect(put.request.body).toEqual({
        graph: definition.graph,
        params: definition.params,
        outputs: definition.outputs,
        contextProviders: ['order-datas'],
        sourceIds: definition.sourceIds,
        note: 'tweak',
        activate: true,
      });
      put.flush({ ...definition, version: 3 });

      // reloads the detail and opens the saved version
      http.expectOne('admin/workflows/txt2img').flush({
        ...detail,
        versions: [{ ...detail.versions[0], version: 3 }, ...detail.versions],
        active: { ...definition, version: 3 },
      });
      expect(component.loadedVersion()).toBe(3);
      expect(component.saving()).toBe(false);
    });

    it('shows the errors of the API when saving fails', () => {
      component.save();
      http.expectOne('admin/workflows/txt2img').flush(
        { message: 'Output "image" points to a missing node', errors: ['Output "image" points to a missing node'] },
        { status: 400, statusText: 'Bad Request' }
      );
      fixture.detectChanges();
      expect(component.errors()).toEqual(['Output "image" points to a missing node']);
      expect(fixture.nativeElement.textContent).toContain('points to a missing node');
      expect(component.saving()).toBe(false);
    });

    it('does not call the API when the form itself is invalid', () => {
      component.graphText.set('{ not json');
      component.outputs.set([]);
      component.save();
      fixture.detectChanges();
      expect(component.errors().join()).toMatch(/Graph:/);
      expect(component.errors().join()).toMatch(/at least one output/);
      http.expectNone('admin/workflows/txt2img');
    });

    it('validates through the API', () => {
      component.validate();
      http.expectOne('admin/workflows/validate').flush({ valid: true, errors: [] });
      expect(component.validMessage()).toMatch(/Valid/);
      expect(component.errors()).toEqual([]);
    });

    describe('node classes that are not allowed', () => {
      const refuse = () => {
        component.validate();
        http.expectOne('admin/workflows/validate').flush({
          valid: false,
          errors: [
            'Node "qwen" uses a class that is not allowed: TextEncodeQwenImageEditPlus',
            'Node "qwen2" uses a class that is not allowed: TextEncodeQwenImageEditPlus',
            'Node "x" uses a class that is not allowed: Other',
            'Something else is wrong',
          ],
          disallowedClasses: ['TextEncodeQwenImageEditPlus', 'Other'],
        });
        fixture.detectChanges();
      };
      const allowButtons = () =>
        Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button[data-allow]'));

      it('offers one Allow button per class, however often it is used', () => {
        refuse();
        expect(component.disallowedClasses()).toEqual(['TextEncodeQwenImageEditPlus', 'Other']);
        expect(allowButtons().map((b) => b.dataset['allow'])).toEqual([
          'TextEncodeQwenImageEditPlus',
          'Other',
        ]);
        expect(allowButtons()[0]?.textContent).toContain('Allow TextEncodeQwenImageEditPlus');
      });

      it('offers nothing for other problems', () => {
        component.errors.set(['Something else is wrong']);
        fixture.detectChanges();
        expect(allowButtons()).toHaveLength(0);
      });

      it('validates again after the class was allowed', () => {
        refuse();
        const open = jest
          .spyOn(component['dialog'], 'open')
          .mockReturnValue({
            afterClosed: () => of({ id: 1, className: 'Other' }),
          } as never);
        allowButtons()[1]?.click();
        expect(open).toHaveBeenCalledWith(expect.anything(), { data: { className: 'Other' } });
        http.expectOne('admin/workflows/validate').flush({ valid: true, errors: [] });
        fixture.detectChanges();
        expect(component.errors()).toEqual([]);
        expect(allowButtons()).toHaveLength(0);
      });

      it('does not validate again when the dialog is cancelled', () => {
        refuse();
        jest
          .spyOn(component['dialog'], 'open')
          .mockReturnValue({ afterClosed: () => of(undefined) } as never);
        component.onAllowClass('Other');
        http.expectNone('admin/workflows/validate');
        expect(component.disallowedClasses()).toHaveLength(2);
      });
    });

    it('reports a problem in a param before calling the API', () => {
      component.paramItems.update((items) => [
        ...items,
        { ...items[1]!, name: 'steps' },
      ]);
      component.validate();
      expect(component.errors().join()).toMatch(/used twice/);
      http.expectNone('admin/workflows/validate');
    });

    it('activates a version and refreshes the version list', () => {
      component.onActivate(1);
      http.expectOne('admin/workflows/txt2img/versions/1/activate').flush({});
      http.expectOne('admin/workflows/txt2img').flush({
        ...detail,
        versions: [
          { ...detail.versions[0]!, isActive: false },
          { ...detail.versions[1]!, isActive: true },
        ],
      });
      expect(component.detail()?.versions.map((v) => v.isActive)).toEqual([false, true]);
    });

    describe('when tasks would stop working (409)', () => {
      const conflict = {
        errors: ['Task "Put on a suit": Preset "style" is required'],
        message: 'Task "Put on a suit": Preset "style" is required',
      };
      const answer = (ok: boolean) =>
        jest
          .spyOn(component as unknown as { confirm: () => unknown }, 'confirm')
          .mockReturnValue(of(ok));

      it('asks before activating anyway on save, then saves with force', () => {
        const confirm = answer(true);
        component.save();
        http
          .expectOne('admin/workflows/txt2img')
          .flush(conflict, { status: 409, statusText: 'Conflict' });

        expect(confirm).toHaveBeenCalledTimes(1);
        expect(String(confirm.mock.calls[0]?.[1 as never])).toContain('Preset "style" is required');
        const retry = http.expectOne('admin/workflows/txt2img');
        expect(retry.request.method).toBe('PUT');
        expect(retry.request.body.force).toBe(true);
        retry.flush({ ...definition, version: 3 });
        http
          .expectOne('admin/workflows/txt2img')
          .flush({ ...detail, active: { ...definition, version: 3 } });
        expect(component.loadedVersion()).toBe(3);
      });

      it('does not retry when the answer is no, and shows no error', () => {
        answer(false);
        component.save();
        http
          .expectOne('admin/workflows/txt2img')
          .flush(conflict, { status: 409, statusText: 'Conflict' });
        http.expectNone('admin/workflows/txt2img');
        expect(component.errors()).toEqual([]);
        expect(component.saving()).toBe(false);
      });

      it('asks before activating a version anyway, then sends force', () => {
        answer(true);
        component.onActivate(1);
        http
          .expectOne('admin/workflows/txt2img/versions/1/activate')
          .flush(conflict, { status: 409, statusText: 'Conflict' });
        const retry = http.expectOne('admin/workflows/txt2img/versions/1/activate');
        expect(retry.request.body).toEqual({ force: true });
        retry.flush({});
        http.expectOne('admin/workflows/txt2img').flush(detail);
      });

      it('keeps a 409 without a task list (a delete refusal) as a plain error', () => {
        const confirm = answer(true);
        component.onActivate(1);
        http
          .expectOne('admin/workflows/txt2img/versions/1/activate')
          .flush({ message: 'busy' }, { status: 409, statusText: 'Conflict' });
        expect(confirm).not.toHaveBeenCalled();
        http.expectNone('admin/workflows/txt2img/versions/1/activate');
      });
    });
  });

  describe('new workflow', () => {
    beforeEach(() => setup(null));

    it('starts empty and does not load anything', () => {
      expect(component.isNew()).toBe(true);
      expect(component.loadedVersion()).toBeNull();
      expect(component.canTest()).toBe(false);
    });

    it('refuses an invalid key', () => {
      component.key.set('Bad Key');
      component.save();
      expect(component.errors()[0]).toMatch(/^Key:/);
      http.expectNone('admin/workflows/Bad%20Key');
    });

    it('creates the workflow and opens its editor page', () => {
      const router = TestBed.inject(Router);
      const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
      component.key.set('qwen-edit');
      component.graphText.set(JSON.stringify(definition.graph));
      component.outputs.set([{ name: 'image', kind: 'image', node: 'save_image' }]);
      component.save();

      const put = http.expectOne('admin/workflows/qwen-edit');
      expect(put.request.body.graph).toEqual(definition.graph);
      expect(put.request.body.params).toEqual({});
      expect(put.request.body.contextProviders).toBeUndefined();
      put.flush({ ...definition, key: 'qwen-edit', version: 1 });

      expect(navigate).toHaveBeenCalledWith(['/admin/workflows/edit', 'qwen-edit']);
    });
  });
});
