import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService, NotificationService, SessionUserStore } from '@vui/ui';
import { Observable } from 'rxjs';
import { AdminGuard } from './admin.guard';
import { AuthGuard } from './auth.guard';

describe('guard authentication failures', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  let store: InstanceType<typeof SessionUserStore>;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('token', 'other-app-token');
    localStorage.setItem('user', 'other-app-user');
    localStorage.setItem('vui.token', 'vui-token');
    localStorage.setItem('vui.user', 'vui-user');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotificationService, useValue: { showHttpErrorResponse: jest.fn() } },
      ],
    });
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth = TestBed.inject(AuthService);
    store = TestBed.inject(SessionUserStore);
    store.updateLoggedIn(true);
    auth.user$.next({ email: 'user@example.com' });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it.each([AuthGuard, AdminGuard])(
    'clears only this app and its in-memory session on %s failure',
    (guardType) => {
      const guard = TestBed.inject(guardType);
      let result: boolean | undefined;
      (guard.canActivate() as Observable<boolean>).subscribe((value) => (result = value));
      http.expectOne('me').flush(
        { message: 'Unauthorized' },
        { status: 401, statusText: 'Unauthorized' }
      );

      expect(result).toBe(false);
      expect(auth.isAuthenticated()).toBe(false);
      expect(auth.user$.value).toBeNull();
      expect(store.user.isLoggedIn()).toBe(false);
      expect(localStorage.getItem('vui.user')).toBeNull();
      expect(localStorage.getItem('token')).toBe('other-app-token');
      expect(localStorage.getItem('user')).toBe('other-app-user');
    }
  );
});
