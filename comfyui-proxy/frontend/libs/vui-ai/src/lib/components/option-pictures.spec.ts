import { optionChoices, optionPicture, optionValueKey } from './option-pictures';

describe('optionValueKey', () => {
  it('writes a switch as true or false, and nothing else', () => {
    expect(optionValueKey('bool', true)).toBe('true');
    expect(optionValueKey('bool', false)).toBe('false');
    for (const value of ['true', 1, 0, null, undefined]) {
      expect(optionValueKey('bool', value)).toBeNull();
    }
  });

  it('writes a number the way JavaScript prints it, so 0.50 and 1.0 meet 0.5 and 1', () => {
    expect(optionValueKey('int', 5)).toBe('5');
    expect(optionValueKey('int', '007')).toBe('7');
    expect(optionValueKey('float', 0.5)).toBe('0.5');
    expect(optionValueKey('float', '0.50')).toBe('0.5');
    expect(optionValueKey('float', ' 1.0 ')).toBe('1');
    expect(optionValueKey('float', '.25')).toBe('0.25');
    expect(optionValueKey('int', -3)).toBe('-3');
    expect(optionValueKey('int', 0)).toBe('0');
  });

  it('has no key for a number that is not there yet', () => {
    for (const value of ['', '  ', 'abc', Number.NaN, Infinity, null, undefined]) {
      expect(optionValueKey('float', value)).toBeNull();
      expect(optionValueKey('int', value)).toBeNull();
    }
  });

  it('keeps a choice or a text exactly as it is, and has none for an empty one', () => {
    expect(optionValueKey('enum', 'Night / Day')).toBe('Night / Day');
    expect(optionValueKey('enum', 2)).toBe('2');
    expect(optionValueKey('string', ' padded ')).toBe(' padded ');
    expect(optionValueKey('string', '')).toBeNull();
    expect(optionValueKey('enum', undefined)).toBeNull();
  });
});

describe('optionPicture', () => {
  const task = {
    optionImages: {
      background: { Beach: 'beach.webp', 'Night / Day': 'nd.webp' },
      glow: { true: 'on.webp' },
      intensity: { '0.5': 'half.webp' },
      constructor: { toString: 'x' },
    },
  };

  it('finds the picture of the chosen value, for every type', () => {
    expect(optionPicture(task, { name: 'background', type: 'enum' }, 'Beach')).toBe('beach.webp');
    expect(optionPicture(task, { name: 'background', type: 'enum' }, 'Night / Day')).toBe('nd.webp');
    expect(optionPicture(task, { name: 'glow', type: 'bool' }, true)).toBe('on.webp');
    expect(optionPicture(task, { name: 'intensity', type: 'float' }, 0.5)).toBe('half.webp');
    expect(optionPicture(task, { name: 'intensity', type: 'float' }, '0.50')).toBe('half.webp');
  });

  it('shows nothing for a value without a picture', () => {
    expect(optionPicture(task, { name: 'background', type: 'enum' }, 'Office')).toBeNull();
    expect(optionPicture(task, { name: 'glow', type: 'bool' }, false)).toBeNull();
    expect(optionPicture(task, { name: 'intensity', type: 'float' }, 0.6)).toBeNull();
  });

  it('shows nothing when no value is chosen, for an option without pictures, or for a task without any', () => {
    expect(optionPicture(task, { name: 'background', type: 'enum' }, undefined)).toBeNull();
    expect(optionPicture(task, { name: 'other', type: 'enum' }, 'Beach')).toBeNull();
    expect(optionPicture({}, { name: 'background', type: 'enum' }, 'Beach')).toBeNull();
    expect(optionPicture({ optionImages: {} }, { name: 'background', type: 'enum' }, 'Beach')).toBeNull();
  });

  it('is not fooled by a value that is the name of an object property', () => {
    expect(optionPicture(task, { name: 'background', type: 'string' }, 'constructor')).toBeNull();
    expect(optionPicture(task, { name: 'background', type: 'string' }, '__proto__')).toBeNull();
    expect(optionPicture(task, { name: 'constructor', type: 'string' }, 'toString')).toBe('x');
    expect(optionPicture(task, { name: 'constructor', type: 'string' }, 'valueOf')).toBeNull();
  });
});

describe('optionChoices', () => {
  it('tells a video from an image by the kinds, an image when a value has none', () => {
    const choices = optionChoices(
      { type: 'enum', values: ['Beach', 'Office', 'constructor'] },
      { Beach: 'b.mp4', Office: 'o.webp' },
      { Beach: 'video' }
    );
    expect(choices.map((c) => c.kind)).toEqual(['video', 'image', 'image']);
  });

  it('lists both values of a switch, with a picture or null', () => {
    expect(optionChoices({ type: 'bool', values: null }, { true: 'on.webp' })).toEqual([
      { value: true, label: 'On', key: 'true', picture: 'on.webp', kind: 'image' },
      { value: false, label: 'Off', key: 'false', picture: null, kind: 'image' },
    ]);
    expect(optionChoices({ type: 'bool', values: null }, undefined).map((c) => c.picture)).toEqual([null, null]);
  });

  it('lists every choice in the order of the option, keeping the type of the value', () => {
    const choices = optionChoices({ type: 'enum', values: ['Beach', 3, 'Office'] }, { Beach: 'b.webp', '3': 't.webp' });
    expect(choices.map((c) => [c.value, c.label, c.picture])).toEqual([
      ['Beach', 'Beach', 'b.webp'],
      [3, '3', 't.webp'],
      ['Office', 'Office', null],
    ]);
  });

  it('lists only the pictured values of a number, smallest first, as numbers', () => {
    const choices = optionChoices({ type: 'float', values: null }, { '10': 'c.webp', '0.5': 'a.webp', '2': 'b.webp' });
    expect(choices.map((c) => c.value)).toEqual([0.5, 2, 10]);
    expect(choices.map((c) => c.label)).toEqual(['0.5', '2', '10']);
  });

  it('lists only the pictured texts of a text, as typed', () => {
    const choices = optionChoices({ type: 'string', values: null }, { 'Night / Day': 'a.webp', Beach: 'b.webp' });
    expect(choices.map((c) => c.value)).toEqual(['Night / Day', 'Beach']);
  });

  it('lists nothing for a number or a text without pictures', () => {
    expect(optionChoices({ type: 'int', values: null }, undefined)).toEqual([]);
    expect(optionChoices({ type: 'string', values: null }, {})).toEqual([]);
  });

  it('is not fooled by a choice that is the name of an object property', () => {
    const choices = optionChoices({ type: 'enum', values: ['constructor', '__proto__'] }, { Beach: 'b.webp' });
    expect(choices.map((c) => c.picture)).toEqual([null, null]);
  });
});
