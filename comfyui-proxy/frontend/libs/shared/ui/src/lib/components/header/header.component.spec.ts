import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { SessionUserStore } from '../../stores/session.store';
import { HeaderComponent } from './header.component';

describe('HeaderComponent', () => {
  let fixture: ComponentFixture<HeaderComponent>;
  let router: Router;

  const links = () =>
    Array.from<HTMLAnchorElement>(
      fixture.nativeElement.querySelectorAll('.guest a')
    );

  const visit = async (url: string) => {
    await router.navigateByUrl(url);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'app/tasks', children: [] },
          { path: 'login', children: [] },
          { path: 'register', children: [] },
        ]),
      ],
    });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
  });

  it('offers a visitor Log in and Sign up, which bring them back to the page they are on', async () => {
    await visit('/app/tasks?category=people');
    expect(links().map((a) => a.textContent?.trim())).toEqual(['Log in', 'Sign up']);
    expect(links().map((a) => a.getAttribute('href'))).toEqual([
      '/login?returnUrl=%2Fapp%2Ftasks%3Fcategory%3Dpeople',
      '/register?returnUrl=%2Fapp%2Ftasks%3Fcategory%3Dpeople',
    ]);
  });

  it('does not add a way back from the front page', async () => {
    await visit('/');
    expect(links().map((a) => a.getAttribute('href'))).toEqual(['/login', '/register']);
  });

  it('does not repeat itself on the login and sign up pages', async () => {
    for (const url of ['/login', '/register', '/login?returnUrl=%2Fapp%2Ftasks']) {
      await visit(url);
      expect(links()).toHaveLength(0);
    }
  });

  it('keeps the same object between checks, so Angular does not see a change', async () => {
    await visit('/app/tasks');
    const header = fixture.componentInstance;
    expect(header.returnQuery).toBe(header.returnQuery);
    const before = header.returnQuery;
    await visit('/app/tasks');
    expect(header.returnQuery).toBe(before);
  });

  it('shows the tokens and no guest buttons for a logged in user', async () => {
    TestBed.inject(SessionUserStore).updateLoggedIn(true);
    await visit('/app/tasks');
    expect(links()).toHaveLength(0);
    expect(fixture.nativeElement.querySelector('.user-navigation')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Sign up');
  });
});
