import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { AuthService } from '@vui/ui';
import { of } from 'rxjs';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let component: LoginComponent;
  let router: Router;
  const auth = {
    isAuthenticated: jest.fn(),
    login: jest.fn(),
    user$: of(null),
    logout: jest.fn(),
  };

  const setup = (query: Record<string, string> = {}, loggedIn = false) => {
    auth.isAuthenticated.mockReturnValue(loggedIn);
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
        },
      ],
    });

    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const logIn = () => {
    component.loginForm.setValue({ email: 'a@b.c', password: 'secret' });
    component.onSubmit();
  };

  beforeEach(() => {
    auth.isAuthenticated.mockReset();
    auth.login.mockReset().mockReturnValue(of({ token: 't' }));
  });

  it('goes to the front page after logging in by default', () => {
    setup();
    logIn();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('goes back to the page the user came from', () => {
    setup({ returnUrl: '/app/tasks/3' });
    logIn();
    expect(auth.login).toHaveBeenCalledWith('a@b.c', 'secret');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/tasks/3');
  });

  it('never goes to another site, whatever the link says', () => {
    for (const returnUrl of ['https://evil.example', '//evil.example', '/\\evil.example']) {
      TestBed.resetTestingModule();
      setup({ returnUrl });
      logIn();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/');
    }
  });

  it('does not go anywhere when the login fails', () => {
    setup({ returnUrl: '/app/tasks/3' });
    auth.login.mockReturnValue({
      subscribe: (_ok: unknown, fail: (e: unknown) => void) => fail({ status: 400 }),
    });
    const show = jest.spyOn(component.notification, 'showHttpErrorResponse');
    logIn();
    expect(show).toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('sends a user who is logged in already to where they were heading', () => {
    setup({ returnUrl: '/app/tasks/3' }, true);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/tasks/3');
  });

  it('keeps the way back when the user goes to register, and only then', () => {
    setup({ returnUrl: '/app/tasks/3' });
    component.onRegister();
    expect(router.navigate).toHaveBeenCalledWith(['/register'], {
      queryParams: { returnUrl: '/app/tasks/3' },
    });

    TestBed.resetTestingModule();
    setup();
    component.onRegister();
    expect(router.navigate).toHaveBeenCalledWith(['/register'], { queryParams: {} });
  });
});

describe('LoginComponent with stored credentials', () => {
  afterEach(() => localStorage.clear());

  it('stays on login when only another app has a token', () => {
    localStorage.clear();
    localStorage.setItem('token', 'other-app-token');
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    expect(fixture.componentInstance.authService.isAuthenticated()).toBe(false);
    expect(localStorage.getItem('token')).toBe('other-app-token');
  });
});
