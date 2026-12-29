import {
  disallowedClassesFromErrors,
  loaderKindLabel,
  LOADER_KIND_OPTIONS,
  MAX_NODE_CLASS_LENGTH,
  MAX_NODE_CLASS_NOTE_LENGTH,
  nodeClassProblem,
  noteProblem,
} from './node-class.utils';

describe('nodeClassProblem', () => {
  it('accepts the names ComfyUI nodes really have', () => {
    for (const name of [
      'TextEncodeQwenImageEditPlus',
      'Seed (rgthree)',
      'PlaySound|pysssss',
      'easy anythingIndexSwitch',
      'SimpleMath+',
      '  KSampler  ',
      'a'.repeat(MAX_NODE_CLASS_LENGTH),
    ]) {
      expect(nodeClassProblem(name)).toBeNull();
    }
  });

  it('says what is wrong', () => {
    expect(nodeClassProblem('')).toBe('This is required');
    expect(nodeClassProblem('   ')).toBe('This is required');
    expect(nodeClassProblem('a'.repeat(MAX_NODE_CLASS_LENGTH + 1))).toBe('At most 128 characters');
  });

  it('refuses control characters inside the name, not around it', () => {
    for (const bad of ['a\nb', 'a\tb', 'a\u0000b', 'a\u007fb']) {
      expect(nodeClassProblem(bad)).toBe('Must not contain control characters');
    }
    expect(nodeClassProblem('KSampler\n')).toBeNull();
  });
});

describe('noteProblem', () => {
  it('only limits the length', () => {
    expect(noteProblem('')).toBeNull();
    expect(noteProblem('n'.repeat(MAX_NODE_CLASS_NOTE_LENGTH))).toBeNull();
    expect(noteProblem('n'.repeat(MAX_NODE_CLASS_NOTE_LENGTH + 1))).toBe('At most 255 characters');
    expect(noteProblem(' ' + 'n'.repeat(MAX_NODE_CLASS_NOTE_LENGTH) + ' ')).toBeNull();
  });
});

describe('loader kinds', () => {
  it('starts with the ordinary node and names every kind', () => {
    expect(LOADER_KIND_OPTIONS.map((o) => o.value)).toEqual(['', 'image', 'video', 'audio']);
    expect(loaderKindLabel(null)).toBe('Ordinary node');
    expect(loaderKindLabel('image')).toBe('Image loader');
    expect(loaderKindLabel('video')).toBe('Video loader');
    expect(loaderKindLabel('audio')).toBe('Audio loader');
  });
});

describe('disallowedClassesFromErrors', () => {
  it('finds the class in the messages of the validator', () => {
    expect(
      disallowedClassesFromErrors([
        'Graph: node "encode" uses a class that is not allowed: TextEncodeQwenImageEditPlus',
      ])
    ).toEqual(['TextEncodeQwenImageEditPlus']);
  });

  it('lists each class once, in order, and keeps names with spaces and symbols whole', () => {
    expect(
      disallowedClassesFromErrors([
        'Graph: node "a" uses a class that is not allowed: Seed (rgthree)',
        'Graph: node "b" uses a class that is not allowed: PlaySound|pysssss',
        'Graph: node "c" uses a class that is not allowed: Seed (rgthree)',
        'Graph: node "d" uses a class that is not allowed: CR Image Output',
      ])
    ).toEqual(['Seed (rgthree)', 'PlaySound|pysssss', 'CR Image Output']);
  });

  it('also finds it in the messages of a simulated variant', () => {
    expect(
      disallowedClassesFromErrors([
        'Param "glow" = true: node "x" uses a class that is not allowed: LoraThing',
      ])
    ).toEqual(['LoraThing']);
  });

  it('ignores every other message', () => {
    expect(
      disallowedClassesFromErrors([
        'Graph contains a cycle',
        'Param "x" has an invalid type',
        'node "a" uses a class that is allowed',
        '',
      ])
    ).toEqual([]);
    expect(disallowedClassesFromErrors([])).toEqual([]);
  });
});
