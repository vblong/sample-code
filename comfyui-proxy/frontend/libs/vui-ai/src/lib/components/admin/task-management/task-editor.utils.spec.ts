import { AdminTask, PresetField } from '@vui/ui';
import {
  defaultPresetForm,
  emptyTaskForm,
  formToPresets,
  formToTaskInput,
  isVideoFile,
  MAX_TASK_IMAGE_BYTES,
  MAX_TASK_VIDEO_BYTES,
  presetsToForm,
  TASK_MEDIA_ACCEPT,
  taskImageProblem,
  taskMediaProblem,
  taskToForm,
  VISIBILITY_OPTIONS,
  visibilityLabel,
} from './task-editor.utils';

const field = (patch: Partial<PresetField> & { name: string }): PresetField => ({
  type: 'string',
  label: patch.name,
  default: null,
  required: false,
  values: null,
  min: null,
  max: null,
  maxLength: null,
  ...patch,
});

const schema: PresetField[] = [
  field({ name: 'editPrompt', label: 'Prompt', required: true }),
  field({ name: 'strength', type: 'int', default: 5, min: 1, max: 10 }),
  field({ name: 'creativity', type: 'float', min: 0, max: 1 }),
  field({ name: 'look', type: 'enum', values: ['plain', 'detailed', 3], default: 'plain' }),
  field({ name: 'sharpen', type: 'bool', default: true }),
  field({ name: 'extra', type: 'bool' }),
];

describe('task form', () => {
  it('turns a valid form into the input of the API', () => {
    const { input, errors } = formToTaskInput({
      ...emptyTaskForm(),
      name: '  Change clothes ',
      description: ' ',
      category: ' people ',
      sortOrder: '2',
      tokenCost: '40',
      estimatedMinutes: ' 90 ',
      workflowKey: 'qwen-edit',
      isPremium: true,
      visibility: 'test',
    });
    expect(errors).toEqual([]);
    expect(input).toEqual({
      name: 'Change clothes',
      description: null,
      category: 'people',
      sortOrder: 2,
      workflowKey: 'qwen-edit',
      isPremium: true,
      tokenCost: 40,
      estimatedMinutes: 90,
      visibility: 'test',
    });
  });

  it('starts a new task hidden and sends the chosen state', () => {
    expect(emptyTaskForm().visibility).toBe('hidden');
    for (const visibility of ['hidden', 'test', 'live'] as const) {
      const { input } = formToTaskInput({ ...emptyTaskForm(), name: 'x', visibility });
      expect(input?.visibility).toBe(visibility);
      expect(input).not.toHaveProperty('isActive');
    }
  });

  it('explains every state', () => {
    expect(VISIBILITY_OPTIONS.map((o) => o.value)).toEqual(['hidden', 'test', 'live']);
    expect(VISIBILITY_OPTIONS.every((o) => o.label && o.hint)).toBe(true);
    expect(VISIBILITY_OPTIONS[1].hint).toMatch(/Only admins/);
    expect(visibilityLabel('test')).toBe('Test (admins only)');
  });

  it('leaves the estimate empty when the field is empty, so it clears an old one', () => {
    for (const estimatedMinutes of ['', '   ']) {
      const { input, errors } = formToTaskInput({
        ...emptyTaskForm(),
        name: 'x',
        estimatedMinutes,
      });
      expect(errors).toEqual([]);
      expect(input?.estimatedMinutes).toBeNull();
    }
  });

  it('accepts only whole minutes from 1 to one year as the estimate', () => {
    const errorsFor = (estimatedMinutes: string) =>
      formToTaskInput({ ...emptyTaskForm(), name: 'x', estimatedMinutes }).errors;
    expect(errorsFor('1')).toEqual([]);
    expect(errorsFor('525600')).toEqual([]);
    for (const bad of ['0', '-5', '1.5', 'ten', '10 min', '525601']) {
      expect(errorsFor(bad)).toEqual([
        'Estimated running time must be a whole number between 1 and 525600',
      ]);
    }
  });

  it('sends no workflow when none is chosen', () => {
    const { input } = formToTaskInput({ ...emptyTaskForm(), name: 'x' });
    expect(input?.workflowKey).toBeNull();
  });

  it('never sends the pictures: they have their own upload', () => {
    const { input } = formToTaskInput({ ...emptyTaskForm(), name: 'x' });
    expect(Object.keys(input ?? {})).not.toEqual(
      expect.arrayContaining(['beforeImageUrl'])
    );
    expect(Object.keys(input ?? {})).not.toEqual(
      expect.arrayContaining(['afterImageUrl'])
    );
    expect(Object.keys(input ?? {})).not.toEqual(
      expect.arrayContaining(['thumbnailUrl'])
    );
  });

  it('reports every problem at once', () => {
    const { input, errors } = formToTaskInput({
      ...emptyTaskForm(),
      name: ' ',
      category: '',
      sortOrder: 'a',
      tokenCost: '-1',
      description: 'x'.repeat(2001),
    });
    expect(input).toBeNull();
    expect(errors).toHaveLength(5);
    expect(errors.join('|')).toMatch(/Name must be between 1 and 120/);
    expect(errors.join('|')).toMatch(/Token cost must be a whole number between 0 and 1000000/);
  });

  it('rejects fractions and text for numbers, and empty numbers', () => {
    for (const tokenCost of ['1.5', 'ten', '', ' ']) {
      expect(
        formToTaskInput({ ...emptyTaskForm(), name: 'x', tokenCost }).errors
      ).toHaveLength(1);
    }
  });

  it('round-trips a task through the form', () => {
    const task = {
      id: 1,
      name: 'Animate',
      description: 'moves',
      category: 'video',
      sortOrder: 3,
      beforeImageUrl: null,
      afterImageUrl: 'https://signed.example/a.webp?sig=1',
      workflowKey: 'animate',
      activeVersion: 2,
      presets: {},
      isPremium: true,
      tokenCost: 40,
      estimatedMinutes: 25,
      visibility: 'test',
      issues: [],
      isReady: false,
      createdAt: null,
      updatedAt: null,
    } satisfies AdminTask;
    expect(taskToForm(task).estimatedMinutes).toBe('25');
    expect(taskToForm(task).visibility).toBe('test');
    expect(taskToForm({ ...task, estimatedMinutes: null }).estimatedMinutes).toBe('');
    const { input } = formToTaskInput(taskToForm(task));
    expect(input).toEqual({
      name: 'Animate',
      description: 'moves',
      category: 'video',
      sortOrder: 3,
      workflowKey: 'animate',
      isPremium: true,
      tokenCost: 40,
      estimatedMinutes: 25,
      visibility: 'test',
    });
  });
});

describe('task picture check', () => {
  const file = (type: string, size: number) =>
    new File([new Uint8Array(size)], 'p', { type });

  it('accepts jpg, png, gif and webp', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/gif', 'image/webp']) {
      expect(taskImageProblem(file(type, 10))).toBeNull();
    }
  });

  it('rejects other types, empty files and files over the limit', () => {
    expect(taskImageProblem(file('image/svg+xml', 10))).toMatch(/jpg, png, gif or webp/);
    expect(taskImageProblem(file('application/pdf', 10))).toMatch(/jpg, png, gif or webp/);
    expect(taskImageProblem(file('video/mp4', 10))).toMatch(/jpg, png, gif or webp/);
    expect(taskImageProblem(file('', 10))).toMatch(/jpg, png, gif or webp/);
    expect(taskImageProblem(file('image/png', 0))).toMatch(/empty/);
    expect(taskImageProblem(file('image/png', MAX_TASK_IMAGE_BYTES + 1))).toMatch(
      /too large \(at most 8 MB\)/
    );
    expect(taskImageProblem(file('image/png', MAX_TASK_IMAGE_BYTES))).toBeNull();
  });
});

describe('task before/after file check', () => {
  const file = (type: string, size: number) =>
    new File([new Uint8Array(size)], 'p', { type });

  it('accepts the images and an mp4 or webm video', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm']) {
      expect(taskMediaProblem(file(type, 10))).toBeNull();
    }
    expect(TASK_MEDIA_ACCEPT.split(',')).toEqual([
      'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm',
    ]);
  });

  it('tells a video from an image by its type', () => {
    expect(isVideoFile(file('video/mp4', 1))).toBe(true);
    expect(isVideoFile(file('video/webm', 1))).toBe(true);
    expect(isVideoFile(file('video/quicktime', 1))).toBe(false);
    expect(isVideoFile(file('image/gif', 1))).toBe(false);
  });

  it('allows a video up to 15 MB but an image only up to 8 MB', () => {
    expect(taskMediaProblem(file('video/mp4', MAX_TASK_IMAGE_BYTES + 1))).toBeNull();
    expect(taskMediaProblem(file('video/mp4', MAX_TASK_VIDEO_BYTES))).toBeNull();
    expect(taskMediaProblem(file('video/mp4', MAX_TASK_VIDEO_BYTES + 1))).toMatch(
      /video is too large \(at most 15 MB\)/
    );
    expect(taskMediaProblem(file('image/gif', MAX_TASK_IMAGE_BYTES + 1))).toMatch(
      /picture is too large \(at most 8 MB\)/
    );
  });

  it('rejects other types, a quicktime movie and empty files, and says what is allowed', () => {
    for (const type of ['image/svg+xml', 'application/pdf', 'video/quicktime', 'video/x-matroska', '']) {
      expect(taskMediaProblem(file(type, 10))).toMatch(/jpg, png, gif or webp image, or an mp4 or webm video/);
    }
    expect(taskMediaProblem(file('video/mp4', 0))).toMatch(/empty/);
    expect(taskMediaProblem(file('image/png', 0))).toMatch(/empty/);
  });
});

describe('presets', () => {
  it('starts from the defaults of the workflow', () => {
    expect(defaultPresetForm(schema)).toEqual({
      editPrompt: '',
      strength: '5',
      creativity: '',
      look: 'plain',
      sharpen: true,
      extra: false,
    });
  });

  it('lays stored presets over the defaults and drops params that no longer exist', () => {
    expect(
      presetsToForm(schema, { editPrompt: 'a suit', strength: 7, sharpen: false, gone: 'x' })
    ).toEqual({
      editPrompt: 'a suit',
      strength: '7',
      creativity: '',
      look: 'plain',
      sharpen: false,
      extra: false,
    });
  });

  it('sends only what differs from the defaults', () => {
    const form = { ...defaultPresetForm(schema), editPrompt: 'a suit' };
    expect(formToPresets(schema, form)).toEqual({
      presets: { editPrompt: 'a suit' },
      errors: [],
    });
  });

  it('turns text into the right types', () => {
    const { presets, errors } = formToPresets(schema, {
      editPrompt: 'a suit',
      strength: ' 8 ',
      creativity: '0.25',
      look: '3',
      sharpen: false,
      extra: true,
    });
    expect(errors).toEqual([]);
    expect(presets).toEqual({
      editPrompt: 'a suit',
      strength: 8,
      creativity: 0.25,
      look: 3,
      sharpen: false,
      extra: true,
    });
  });

  it('requires a preset for a required param without default', () => {
    expect(formToPresets(schema, defaultPresetForm(schema)).errors).toEqual([
      'Prompt is required',
    ]);
    expect(
      formToPresets(schema, { ...defaultPresetForm(schema), editPrompt: '   ' }).errors
    ).toEqual(['Prompt is required']);
  });

  it('checks numbers, ranges, enums and length', () => {
    const errors = (patch: object) =>
      formToPresets(schema, { ...defaultPresetForm(schema), editPrompt: 'x', ...patch })
        .errors.join('|');
    expect(errors({ strength: '2.5' })).toBe('strength must be a whole number');
    expect(errors({ strength: '11' })).toBe('strength must be between 1 and 10');
    expect(errors({ strength: 'abc' })).toBe('strength must be a whole number');
    expect(errors({ creativity: '1.5' })).toBe('creativity must be between 0 and 1');
    expect(errors({ look: 'fancy' })).toBe('look must be one of its values');
    expect(errors({ editPrompt: 'x'.repeat(2001) })).toBe('Prompt is too long');
  });

  it('honours the maxLength of a field', () => {
    const short = [field({ name: 'p', maxLength: 5 })];
    expect(formToPresets(short, { p: '123456' }).errors).toEqual(['p is too long']);
    expect(formToPresets(short, { p: '12345' }).presets).toEqual({ p: '12345' });
  });
});
