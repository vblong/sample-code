const MAX_LENGTH = 500;

/**
 * Where to go after logging in, taken from `?returnUrl=`. Only a path inside this app is accepted:
 * anything else (another site, a protocol-relative `//host`, a backslash trick, a script) means
 * the home page, so a crafted login link can never send a user somewhere else.
 */
export function safeReturnUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  if (value.includes('\\') || /[\u0000-\u001f]/.test(value)) return '/';
  return value;
}
