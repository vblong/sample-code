import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AdminPriceBundle, AppSettings } from '@vui/ui';
import { PricingManagementComponent } from './pricing-management.component';

const bundle = (
  patch: Partial<AdminPriceBundle> = {}
): AdminPriceBundle => ({
  id: 1,
  code: 'starter',
  name: 'Starter',
  priceCents: 500,
  currency: 'USD',
  tokens: 1500,
  isActive: true,
  sortOrder: 10,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...patch,
});

const settings: AppSettings = { free_tokens_amount: 100, signup_bonus: 50 };

describe('PricingManagementComponent', () => {
  let fixture: ComponentFixture<PricingManagementComponent>;
  let component: PricingManagementComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PricingManagementComponent],
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PricingManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const load = (
    bundles: AdminPriceBundle[],
    values: AppSettings = settings
  ) => {
    http.expectOne('admin/price-bundles').flush({ bundles });
    http.expectOne('admin/settings').flush({ settings: values });
    fixture.detectChanges();
  };

  const rows = () =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('tr[mat-row]')
    ).map((row) => row.textContent?.replace(/\s+/g, ' ').trim());

  it('lists the bundles in order and shows the settings', () => {
    load([
      bundle(),
      bundle({ id: 2, code: 'plus', name: 'Plus', sortOrder: 20 }),
    ]);

    expect(rows().length).toBe(2);
    expect(rows()[0]).toContain('Starter');
    expect(rows()[1]).toContain('Plus');
    expect(component.freeTokens()).toBe(100);
    expect(component.signupBonus()).toBe(50);
  });

  it('saves the new order when a bundle is moved', () => {
    load([
      bundle(),
      bundle({ id: 2, code: 'plus', name: 'Plus', sortOrder: 20 }),
    ]);

    component.move(0, 1);
    const request = http.expectOne('admin/price-bundles/order');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ ids: [2, 1] });
    request.flush({ changes: [] });
    fixture.detectChanges();

    expect(rows()[0]).toContain('Plus');
    expect(component.saving()).toBe(false);
  });

  it('does not move past the ends of the list', () => {
    load([
      bundle(),
      bundle({ id: 2, code: 'plus', name: 'Plus', sortOrder: 20 }),
    ]);

    component.move(0, -1);
    component.move(1, 1);

    expect(component.bundles().map((item) => item.id)).toEqual([1, 2]);
  });

  it('turns a bundle on or off', () => {
    load([bundle()]);

    component.onActiveChange(component.bundles()[0]!, false);
    const request = http.expectOne('admin/price-bundles/1');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ isActive: false });
    request.flush(bundle({ isActive: false }));
    fixture.detectChanges();

    expect(component.bundles()[0]?.isActive).toBe(false);
  });

  it('saves the free-token settings', () => {
    load([bundle()]);

    component.freeTokens.set(25);
    component.signupBonus.set(0);
    component.saveSettings();
    const request = http.expectOne('admin/settings');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({
      free_tokens_amount: 25,
      signup_bonus: 0,
    });
    request.flush({
      settings: { free_tokens_amount: 25, signup_bonus: 0 },
    });

    expect(component.savingSettings()).toBe(false);
    expect(component.freeTokens()).toBe(25);
  });

  it('refuses a negative amount without calling the API', () => {
    load([bundle()]);

    component.freeTokens.set(-1);

    expect(component.settingsProblem()).toMatch(/free tokens/);
    component.saveSettings();
    http.expectNone('admin/settings');
  });
});
