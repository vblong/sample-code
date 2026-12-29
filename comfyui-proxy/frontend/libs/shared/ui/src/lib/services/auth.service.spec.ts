import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SessionUserStore } from '../stores/session.store';
import { AuthService } from './auth.service';

describe('AuthService storage isolation', () => {
  let service: AuthService;
  let http: HttpTestingController;
  let store: InstanceType<typeof SessionUserStore>;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('token', 'other-app-token');
    localStorage.setItem('user', 'other-app-user');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuthService);
    store = TestBed.inject(SessionUserStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it("ignores another app's credentials and preserves them through login and logout", () => {
    expect(service.isAuthenticated()).toBe(false);
    expect(service.getToken()).toBeNull();

    service.login('user@example.com', 'password').subscribe();
    http.expectOne('login').flush({ token: 'vui-token' });
    expect(service.isAuthenticated()).toBe(true);
    expect(service.getToken()).toBe('vui-token');

    service.me().subscribe();
    http.expectOne('me').flush({ email: 'user@example.com', role: 'user' });
    expect(store.user.isLoggedIn()).toBe(true);
    expect(store.user.token()).toBe('vui-token');
    expect(localStorage.getItem('vui.user')).toContain('user@example.com');

    service.logout();
    expect(service.isAuthenticated()).toBe(false);
    expect(store.user.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('vui.user')).toBeNull();
    expect(localStorage.getItem('token')).toBe('other-app-token');
    expect(localStorage.getItem('user')).toBe('other-app-user');
  });

  it('restores a saved app token and clears only app credentials for an invalid token', () => {
    localStorage.setItem('vui.token', 'vui-token');
    service.me().subscribe();
    http.expectOne('me').flush({ email: 'user@example.com' });
    expect(store.user.token()).toBe('vui-token');
    expect(store.user.isLoggedIn()).toBe(true);

    service.me().subscribe();
    http.expectOne('me').flush({ message: 'Invalid token' });
    expect(service.isAuthenticated()).toBe(false);
    expect(store.user.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('vui.user')).toBeNull();
    expect(localStorage.getItem('token')).toBe('other-app-token');
    expect(localStorage.getItem('user')).toBe('other-app-user');
  });
});
