import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it('keeps a path inside the app, with its query', () => {
    expect(safeReturnUrl('/app/tasks/3')).toBe('/app/tasks/3');
    expect(safeReturnUrl('/app/tasks?category=people')).toBe(
      '/app/tasks?category=people'
    );
    expect(safeReturnUrl('/')).toBe('/');
  });

  it('falls back to the home page when there is nothing', () => {
    for (const value of [null, undefined, '', 5, {}, []]) {
      expect(safeReturnUrl(value)).toBe('/');
    }
  });

  it('refuses anything that leaves the app', () => {
    for (const value of [
      'https://evil.example',
      'http://evil.example/app',
      '//evil.example',
      '///evil.example',
      '/\\evil.example',
      '\\\\evil.example',
      'javascript:alert(1)',
      'app/tasks',
      '/app/tasks\n//evil',
    ]) {
      expect(safeReturnUrl(value)).toBe('/');
    }
  });

  it('refuses an absurdly long value', () => {
    expect(safeReturnUrl('/' + 'a'.repeat(600))).toBe('/');
    expect(safeReturnUrl('/' + 'a'.repeat(499))).toBe('/' + 'a'.repeat(499));
  });
});
