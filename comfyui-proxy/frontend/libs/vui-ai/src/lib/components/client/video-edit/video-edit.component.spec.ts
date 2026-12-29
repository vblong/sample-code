import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { NotificationService, OrderService, OrderStatus } from '@vui/ui';
import { of } from 'rxjs';
import { VideoEditComponent } from './video-edit.component';

describe('VideoEditComponent', () => {
  let component: VideoEditComponent;
  let fixture: ComponentFixture<VideoEditComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VideoEditComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(VideoEditComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('stops polling an order that was declined', async () => {
    jest.useFakeTimers();
    try {
      const orderService = TestBed.inject(OrderService);
      const notification = TestBed.inject(NotificationService);
      const show = jest
        .spyOn(notification, 'show')
        .mockReturnValue(undefined as never);
      const getOrders = jest
        .spyOn(orderService, 'getOrders')
        .mockReturnValue(
          of({
            orders: [
              {
                status: OrderStatus.DECLINE,
                options: '{"declineReason":"No face found"}',
              },
            ],
          }) as never
        );

      component.orderId = 'order-1';
      await component.getPendingOrders();

      expect(component.orderGenerating).toBe(false);
      expect(show).toHaveBeenCalledWith(
        'No face found',
        '',
        5000,
        'vui-notification-error'
      );

      jest.advanceTimersByTime(60_000);
      expect(getOrders).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
