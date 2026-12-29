import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { OrderStatus, OrderType } from '@vui/ui';
import { HistoryComponent } from './history.component';

const row = (id: string, type: string, status = OrderStatus.OFFER) => ({
  id,
  type,
  status,
  options: '{}',
});

describe('HistoryComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HistoryComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    http.match(() => true);
  });

  it('lists the orders, one card each, and loads the files of the older kinds only', async () => {
    const fixture = TestBed.createComponent(HistoryComponent);
    fixture.detectChanges();
    http.expectOne('my-orders').flush({
      orders: [
        row('t1', OrderType.TASK),
        row('i1', OrderType.TXT2IMG),
        row('v1', OrderType.IMG2VID),
      ],
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('lib-history-item')).toHaveLength(3);
    // the older kinds are loaded as before (the list and the card each ask) ...
    expect(http.match('v1/protected/uploads/i1_output_image.jpg').length).toBeGreaterThan(0);
    expect(http.match('order/v1/output').length).toBeGreaterThan(0);
    // ... a task order has no fixed image file: only its own card asks, for its outputs
    expect(http.match('v1/protected/uploads/t1_output_image.jpg')).toHaveLength(0);
    expect(http.match('order/t1/output')).toHaveLength(0);
    expect(http.match('order/t1/outputs')).toHaveLength(1);
  });

  it('stops polling an order that was declined', () => {
    jest.useFakeTimers();
    try {
      const fixture = TestBed.createComponent(HistoryComponent);
      fixture.detectChanges();
      http
        .expectOne('my-orders')
        .flush({ orders: [row('d1', OrderType.TXT2IMG, OrderStatus.STAGE1)] });
      fixture.detectChanges();

      http
        .expectOne('get-orders')
        .flush({ orders: [row('d1', OrderType.TXT2IMG, OrderStatus.DECLINE)] });

      expect(fixture.componentInstance.pendingItems).toHaveLength(0);
      jest.advanceTimersByTime(10_000);
      http.expectNone('get-orders');
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows the task of each order, with a button to its editor, only in the admin list', async () => {
    const taskRow = { ...row('t1', OrderType.TASK, OrderStatus.STAGE1), taskId: 7, taskName: 'Change clothes', taskDeleted: 0 };

    const admin = TestBed.createComponent(HistoryComponent);
    admin.componentRef.setInput('all', true);
    admin.detectChanges();
    http.expectOne('get-all-orders').flush({ orders: [taskRow] });
    admin.detectChanges();
    expect(admin.nativeElement.querySelector('.task-info a')?.getAttribute('href')).toBe('/admin/tasks/edit/7');
    http.match(() => true);

    const user = TestBed.createComponent(HistoryComponent);
    user.detectChanges();
    http.expectOne('my-orders').flush({ orders: [taskRow] });
    user.detectChanges();
    expect(user.nativeElement.querySelector('.task-info')).toBeNull();
  });
});
