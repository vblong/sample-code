import { PublicTask, TaskOption } from '@vui/ui';
import {
  categoryFilters,
  dataUrlToBlob,
  defaultOptionValues,
  extraCost,
  fileProblem,
  groupByCategory,
  hasEnoughTokens,
  matchesSearch,
  MAX_FILE_BYTES,
  missingInput,
  totalCost,
} from './task-order.utils';

const option = (patch: Partial<TaskOption> = {}): TaskOption => ({
  name: 'enhancedLighting',
  type: 'bool',
  label: 'Better lighting',
  default: null,
  required: false,
  values: null,
  min: null,
  max: null,
  maxLength: null,
  extraTokenCost: null,
  ...patch,
});

const task = (patch: Partial<PublicTask> = {}): PublicTask => ({
  id: 1,
  name: 'Change clothes',
  description: 'Put on a suit',
  category: 'people',
  sortOrder: 0,
  beforeImageUrl: null,
  afterImageUrl: null,
  isPremium: false,
  tokenCost: 20,
  estimatedMinutes: null,
  isTest: false,
  inputs: [],
  options: [],
  outputs: [],
  ...patch,
});

describe('task order utils', () => {
  describe('defaultOptionValues', () => {
    it('uses defaults, false for bools and the first enum value', () => {
      const values = defaultOptionValues([
        option({ name: 'a', default: true }),
        option({ name: 'b' }),
        option({ name: 'c', type: 'enum', values: ['x', 'y'] }),
        option({ name: 'd', type: 'string' }),
      ]);
      expect(values).toEqual({ a: true, b: false, c: 'x' });
    });
  });

  describe('cost', () => {
    const options = [
      option({ extraTokenCost: 5 }),
      option({
        name: 'quality',
        type: 'enum',
        values: ['sd', 'hd'],
        extraTokenCost: { hd: 10 },
      }),
    ];

    it('charges a bool only when it is on', () => {
      expect(extraCost(options, { enhancedLighting: false })).toBe(0);
      expect(extraCost(options, { enhancedLighting: true })).toBe(5);
    });

    it('looks an enum up by value', () => {
      expect(extraCost(options, { quality: 'hd' })).toBe(10);
      expect(extraCost(options, { quality: 'sd' })).toBe(0);
    });

    it('adds the extras to the base cost', () => {
      expect(
        totalCost(task({ options }), { enhancedLighting: true, quality: 'hd' })
      ).toBe(35);
    });
  });

  describe('hasEnoughTokens', () => {
    const tokens = { premiumTokens: 10, freeTokens: 15 };
    it('lets normal tasks use both kinds', () => {
      expect(hasEnoughTokens(25, false, tokens)).toBe(true);
      expect(hasEnoughTokens(26, false, tokens)).toBe(false);
    });
    it('lets premium tasks use only premium tokens', () => {
      expect(hasEnoughTokens(10, true, tokens)).toBe(true);
      expect(hasEnoughTokens(11, true, tokens)).toBe(false);
    });
  });

  describe('missingInput', () => {
    const inputs = [
      { slot: 'photo', kind: 'image' as const, label: 'Your photo', required: true },
      { slot: 'extra', kind: 'image' as const, label: 'Extra', required: false },
    ];
    it('names the first required file that is missing', () => {
      expect(missingInput(inputs, {})).toBe('Please add: Your photo');
    });
    it('passes when required files are there', () => {
      expect(missingInput(inputs, { photo: new Blob(['x']) })).toBeNull();
    });
  });

  describe('fileProblem', () => {
    it('rejects the wrong kind and big files', () => {
      expect(fileProblem({ size: 10, type: 'video/mp4' }, 'image')).toContain(
        'not an image'
      );
      expect(
        fileProblem({ size: MAX_FILE_BYTES + 1, type: 'video/mp4' }, 'video')
      ).toContain('10 MB');
    });
    it('accepts a fitting file, and an unknown type is left to the server', () => {
      expect(fileProblem({ size: 10, type: 'video/mp4' }, 'video')).toBeNull();
      expect(fileProblem({ size: 10, type: '' }, 'video')).toBeNull();
    });
  });

  it('turns a data url into a blob', () => {
    const blob = dataUrlToBlob('data:image/jpeg;base64,aGVsbG8=');
    expect(blob.type).toBe('image/jpeg');
    expect(blob.size).toBe(5);
  });

  it('groups by category in the given order and names the empty one', () => {
    const groups = groupByCategory([
      task({ id: 1, category: 'people' }),
      task({ id: 2, category: '' }),
      task({ id: 3, category: 'people' }),
    ]);
    expect(groups.map((g) => [g.name, g.tasks.map((t) => t.id)])).toEqual([
      ['people', [1, 3]],
      ['Other', [2]],
    ]);
  });

  it('searches name, description and category', () => {
    expect(matchesSearch(task(), 'SUIT')).toBe(true);
    expect(matchesSearch(task(), 'people')).toBe(true);
    expect(matchesSearch(task(), 'zebra')).toBe(false);
    expect(matchesSearch(task(), '  ')).toBe(true);
  });

  it('lists the categories to filter by, with how many tasks match the search', () => {
    const tasks = [
      task({ id: 1, name: 'Change clothes', category: 'people' }),
      task({ id: 2, name: 'Make smile', category: 'people' }),
      task({ id: 3, name: 'Add sound', category: 'video' }),
      task({ id: 4, name: 'Remove fog', category: '' }),
    ];
    expect(categoryFilters(tasks, '')).toEqual([
      { name: 'people', count: 2 },
      { name: 'video', count: 1 },
      { name: 'Other', count: 1 },
    ]);
    expect(categoryFilters(tasks, 'smile')).toEqual([
      { name: 'people', count: 1 },
      { name: 'video', count: 0 },
      { name: 'Other', count: 0 },
    ]);
    expect(categoryFilters([], '')).toEqual([]);
  });
});
