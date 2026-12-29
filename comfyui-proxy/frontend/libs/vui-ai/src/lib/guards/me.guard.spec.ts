import { TestBed } from '@angular/core/testing';
import { AuthService } from '@vui/ui';
import { Observable, of, throwError } from 'rxjs';
import { MeGuard } from './me.guard';

describe('MeGuard', () => {
  const auth = {
    isAuthenticated: jest.fn(),
    me: jest.fn(),
    logout: jest.fn(),
  };
  let guard: MeGuard;

  beforeEach(() => {
    auth.isAuthenticated.mockReset();
    auth.me.mockReset();
    auth.logout.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: auth }],
    });
    guard = TestBed.inject(MeGuard);
  });

  const result = async () => {
    const value = guard.canActivate();
    return typeof value === 'boolean'
      ? value
      : new Promise<boolean>((resolve) =>
          (value as Observable<boolean>).subscribe(resolve)
        );
  };

  it('lets a visitor without a token through without asking the server', async () => {
    auth.isAuthenticated.mockReturnValue(false);
    expect(await result()).toBe(true);
    expect(auth.me).not.toHaveBeenCalled();
  });

  it('loads the logged in user and lets them through', async () => {
    auth.isAuthenticated.mockReturnValue(true);
    auth.me.mockReturnValue(of({ email: 'a@b.c' }));
    expect(await result()).toBe(true);
    expect(auth.me).toHaveBeenCalledTimes(1);
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('drops a login that the server no longer accepts, and still lets the page open', async () => {
    auth.isAuthenticated.mockReturnValue(true);
    for (const status of [401, 403]) {
      auth.logout.mockReset();
      auth.me.mockReturnValue(throwError(() => ({ status })));
      expect(await result()).toBe(true);
      expect(auth.logout).toHaveBeenCalledTimes(1);
    }
  });

  it('keeps the login when the server could not be reached', async () => {
    auth.isAuthenticated.mockReturnValue(true);
    for (const status of [0, 500, 502]) {
      auth.me.mockReturnValue(throwError(() => ({ status })));
      expect(await result()).toBe(true);
    }
    expect(auth.logout).not.toHaveBeenCalled();
  });
});
