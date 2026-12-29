import {
  MAX_TASK_NAME_LENGTH,
  suggestCopyKey,
  suggestCopyName,
  WORKFLOW_KEY_PATTERN,
} from './copy-names';

describe('WORKFLOW_KEY_PATTERN', () => {
  it('accepts the keys the backend accepts', () => {
    for (const key of ['ab', 'qwen-edit', 'a1_b-2', 'a'.repeat(64)]) {
      expect(WORKFLOW_KEY_PATTERN.test(key)).toBe(true);
    }
  });

  it('refuses everything else', () => {
    for (const key of ['', 'a', 'A', 'Qwen', '1abc', '-ab', 'a b', 'a/b', '../x', 'a'.repeat(65), 'é1']) {
      expect(WORKFLOW_KEY_PATTERN.test(key)).toBe(false);
    }
  });
});

describe('suggestCopyKey', () => {
  it('adds -copy', () => {
    expect(suggestCopyKey('qwen-edit', [])).toBe('qwen-edit-copy');
    expect(suggestCopyKey('qwen-edit', ['other'])).toBe('qwen-edit-copy');
  });

  it('counts up while the suggestion is taken', () => {
    expect(suggestCopyKey('qwen-edit', ['qwen-edit-copy'])).toBe('qwen-edit-copy-2');
    expect(suggestCopyKey('qwen-edit', ['qwen-edit-copy', 'qwen-edit-copy-2'])).toBe('qwen-edit-copy-3');
    expect(suggestCopyKey('qwen-edit', new Set(['qwen-edit-copy']))).toBe('qwen-edit-copy-2');
  });

  it('keeps a long key within 64 characters, so the suggestion is always a valid key', () => {
    const long = 'a'.repeat(64);
    const first = suggestCopyKey(long, []);
    expect(first).toHaveLength(64);
    expect(first.endsWith('-copy')).toBe(true);
    expect(WORKFLOW_KEY_PATTERN.test(first)).toBe(true);

    const second = suggestCopyKey(long, [first]);
    expect(second).toHaveLength(64);
    expect(second.endsWith('-copy-2')).toBe(true);
    expect(second).not.toBe(first);
    expect(WORKFLOW_KEY_PATTERN.test(second)).toBe(true);
  });

  it('always ends with a free key, however many are taken', () => {
    const taken = ['k-copy', ...Array.from({ length: 30 }, (_, i) => `k-copy-${i + 2}`)];
    const result = suggestCopyKey('k', taken);
    expect(taken).not.toContain(result);
    expect(result).toBe('k-copy-32');
  });
});

describe('suggestCopyName', () => {
  it('adds (copy)', () => {
    expect(suggestCopyName('Change clothes', [])).toBe('Change clothes (copy)');
  });

  it('counts up while the suggestion is taken, ignoring case and spaces around', () => {
    expect(suggestCopyName('Change clothes', ['change clothes (COPY)'])).toBe('Change clothes (copy 2)');
    expect(suggestCopyName('Change clothes', ['Change clothes (copy)', ' Change clothes (copy 2) '])).toBe(
      'Change clothes (copy 3)'
    );
  });

  it('keeps a long name within the limit', () => {
    const long = 'x'.repeat(MAX_TASK_NAME_LENGTH);
    const first = suggestCopyName(long, []);
    expect(first).toHaveLength(MAX_TASK_NAME_LENGTH);
    expect(first.endsWith(' (copy)')).toBe(true);
    const second = suggestCopyName(long, [first]);
    expect(second).toHaveLength(MAX_TASK_NAME_LENGTH);
    expect(second.endsWith(' (copy 2)')).toBe(true);
  });
});
