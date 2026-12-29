import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AdminPayment } from '@vui/ui';
import { PaymentManagementComponent } from './payment-management.component';

const payment = (patch: Partial<AdminPayment> = {}): AdminPayment => ({
  id: 'pay-1',
  bundleId: 1,
  provider: 'paypal',
  amountCents: 500,
  currency: 'USD',
  tokens: 1500,
  status: 'completed',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  userId: 7,
  providerOrderId: 'order-1',
  providerPaymentId: 'capture-1',
  metadata: null,
  ...patch,
});

describe('PaymentManagementComponent', () => {
  let fixture: ComponentFixture<PaymentManagementComponent>;
  let component: PaymentManagementComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PaymentManagementComponent],
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PaymentManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const firstPage = (payments: AdminPayment[]) => {
    http.expectOne((request) => request.url === 'admin/payments').flush({
      payments,
    });
    fixture.detectChanges();
  };

  const rows = () =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('tr[mat-row]')
    ).map((row) => row.textContent?.replace(/\s+/g, ' ').trim());

  it('lists the payments it reads on start', () => {
    firstPage([
      payment(),
      payment({ id: 'pay-2', status: 'failed', userId: 8 }),
    ]);

    expect(rows().length).toBe(2);
    expect(rows()[0]).toContain('7');
    expect(rows()[0]).toContain('completed');
    expect(rows()[1]).toContain('failed');
  });

  it('asks for the first page with a limit', () => {
    const request = http.expectOne(
      (item) => item.url === 'admin/payments' && item.params.get('offset') === '0'
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('limit')).toBe('50');
    expect(request.request.params.has('provider')).toBe(false);
    request.flush({ payments: [] });
  });

  it('sends the filters and goes back to the first page', () => {
    firstPage([payment()]);

    component.provider.set('paypal');
    component.status.set('completed');
    component.userId.set(7);
    component.applyFilters();

    const request = http.expectOne(
      (item) => item.url === 'admin/payments' && item.params.has('provider')
    );
    expect(request.request.params.get('provider')).toBe('paypal');
    expect(request.request.params.get('status')).toBe('completed');
    expect(request.request.params.get('userId')).toBe('7');
    expect(request.request.params.get('offset')).toBe('0');
    request.flush({ payments: [payment()] });
  });

  it('clears the filters', () => {
    firstPage([payment()]);

    component.provider.set('paypal');
    component.status.set('failed');
    component.userId.set(7);
    component.clearFilters();

    const request = http.expectOne(
      (item) => item.url === 'admin/payments' && !item.params.has('provider')
    );
    expect(request.request.params.has('status')).toBe(false);
    expect(request.request.params.has('userId')).toBe(false);
    expect(component.hasFilters()).toBe(false);
    request.flush({ payments: [] });
  });

  it('pages forward only while the page is full', () => {
    firstPage([payment()]);
    expect(component.canGoNext()).toBe(false);

    component.next();
    http.expectNone((item) => item.params.has('offset'));
  });

  it('reads the next page and can go back', () => {
    firstPage(
      Array.from({ length: 50 }, (_, index) =>
        payment({ id: `pay-${index}` })
      )
    );
    expect(component.canGoNext()).toBe(true);

    component.next();
    const next = http.expectOne((item) => item.params.get('offset') === '50');
    next.flush({ payments: [payment({ id: 'pay-51' })] });
    fixture.detectChanges();

    expect(component.offset()).toBe(50);
    expect(component.canGoNext()).toBe(false);
    expect(component.payments().length).toBe(1);

    component.previous();
    const back = http.expectOne((item) => item.params.get('offset') === '0');
    back.flush({ payments: [] });
    expect(component.offset()).toBe(0);
  });
});
