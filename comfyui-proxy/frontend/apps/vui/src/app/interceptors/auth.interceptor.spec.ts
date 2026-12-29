import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let controller: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    controller.verify();
    localStorage.clear();
  });

  it("sends only this app's token, never a generic token from another app", () => {
    localStorage.setItem('token', 'other-app-token');
    http.get('first').subscribe();
    const first = controller.expectOne('first');
    expect(first.request.headers.has('authorization')).toBe(false);
    first.flush({});

    localStorage.setItem('vui.token', 'vui-token');
    http.get('second').subscribe();
    const second = controller.expectOne('second');
    expect(second.request.headers.get('authorization')).toBe('vui-token');
    second.flush({});
  });
});
