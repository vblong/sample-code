import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Order, OrderStatus, OrderType, TaskOrderOutput } from '@vui/ui';
import { HistoryItemComponent } from './history-item.component';

const order = (patch: Partial<Order> = {}): Order =>
  ({
    id: 'abc',
    userId: 1,
    status: OrderStatus.OFFER,
    type: OrderType.TASK,
    options: '{}',
    ...patch,
  }) as Order;

const output = (patch: Partial<TaskOrderOutput> = {}): TaskOrderOutput => ({
  name: 'result',
  kind: 'video',
  role: 'final',
  index: 0,
  url: 'https://s3.example/result.mp4?sig=1',
  ...patch,
});

describe('HistoryItemComponent', () => {
  let fixture: ComponentFixture<HistoryItemComponent>;
  let component: HistoryItemComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HistoryItemComponent],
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

  const show = async (value: Order) => {
    fixture = TestBed.createComponent(HistoryItemComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('orderId', value.id);
    fixture.componentRef.setInput('order', value);
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const update = async (value: Order) => {
    fixture.componentRef.setInput('order', value);
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const outputsRequest = () => http.expectOne('order/abc/outputs');
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const viewers = () => Array.from(el().querySelectorAll('vui-media-viewer'));

  describe('the task of the order, in the admin list', () => {
    // A running order needs no request for its files.
    const running = (patch: Partial<Order> = {}) =>
      order({ status: OrderStatus.STAGE1, taskId: 7, taskName: 'Change clothes', taskDeleted: 0, ...patch });
    const showWithTask = async (value: Order, showTask = true) => {
      fixture = TestBed.createComponent(HistoryItemComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('orderId', value.id);
      fixture.componentRef.setInput('order', value);
      fixture.componentRef.setInput('showTask', showTask);
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const info = () => el().querySelector('.task-info');
    const link = () => el().querySelector('.task-info a') as HTMLAnchorElement | null;

    it('shows the name of the task and a button to its editor', async () => {
      await showWithTask(running());
      expect(info()?.textContent).toContain('Task: Change clothes');
      expect(link()?.getAttribute('href')).toBe('/admin/tasks/edit/7');
      expect(link()?.textContent).toContain('Edit task');
    });

    it('shows it for a finished order too', async () => {
      await showWithTask(order({ taskId: 7, taskName: 'Change clothes', taskDeleted: 0 }));
      outputsRequest().flush({ outputs: [output()] });
      await settle();
      expect(info()?.textContent).toContain('Change clothes');
      expect(link()?.getAttribute('href')).toBe('/admin/tasks/edit/7');
    });

    it('shows the name without a button when the task was deleted, since it has no editor', async () => {
      await showWithTask(running({ taskDeleted: 1 }));
      expect(info()?.textContent).toContain('Change clothes');
      expect(info()?.textContent).toContain('deleted');
      expect(link()).toBeNull();
    });

    it('has no button for a task that cannot be found', async () => {
      await showWithTask(running({ taskName: null }));
      expect(info()?.textContent).toContain('not found');
      expect(link()).toBeNull();
    });

    it('shows nothing for an order that was not made from a task', async () => {
      await showWithTask(
        running({ type: OrderType.EDIT, taskId: null, taskName: null }),
      );
      expect(info()).toBeNull();
    });

    it('shows nothing outside the admin list, which does not ask for it', async () => {
      await showWithTask(running(), false);
      expect(info()).toBeNull();
    });
  });

  describe('an order made from a task', () => {
    it('shows a video result as a video, and never asks for the fixed image file', async () => {
      await show(order());
      outputsRequest().flush({ outputs: [output()] });
      await settle();

      expect(viewers()).toHaveLength(1);
      expect(el().querySelector('video')).not.toBeNull();
      expect(el().querySelector('video source')?.getAttribute('src')).toBe(
        'https://s3.example/result.mp4?sig=1'
      );
      expect(el().querySelector('img')).toBeNull();
      http.expectNone((r) => r.url.includes('_output_image'));
      http.expectNone('order/abc/output');
    });

    it('shows an image result as an image', async () => {
      await show(order());
      outputsRequest().flush({
        outputs: [output({ kind: 'image', url: 'https://s3.example/r.png' })],
      });
      await settle();
      expect(el().querySelector('img')?.getAttribute('src')).toBe(
        'https://s3.example/r.png'
      );
      expect(el().querySelector('video')).toBeNull();
    });

    it('shows the final files and not the previews', async () => {
      await show(order());
      outputsRequest().flush({
        outputs: [
          output({ index: 0, kind: 'image', role: 'preview', url: 'https://s3/p.png' }),
          output({ index: 1, kind: 'video', role: 'final', url: 'https://s3/f.mp4' }),
        ],
      });
      await settle();
      expect(component.taskOutputs.map((o) => o.url)).toEqual(['https://s3/f.mp4']);
      expect(el().querySelector('img')).toBeNull();
      expect(el().querySelector('video')).not.toBeNull();
    });

    it('plays audio and offers any other file as a download', async () => {
      await show(order());
      outputsRequest().flush({
        outputs: [
          output({ index: 0, kind: 'audio', url: 'https://s3/a.mp3' }),
          output({ index: 1, kind: 'file', name: 'notes', url: 'https://s3/n.txt' }),
        ],
      });
      await settle();
      expect(el().querySelector('audio')?.getAttribute('src')).toBe('https://s3/a.mp3');
      const link = el().querySelector('a.file');
      expect(link?.getAttribute('href')).toBe('https://s3/n.txt');
      expect(link?.textContent).toContain('Download notes');
    });

    it('shows a spinner until the files arrive', async () => {
      await show(order());
      expect(el().querySelector('mat-spinner')).not.toBeNull();
      expect(viewers()).toHaveLength(0);
      outputsRequest().flush({ outputs: [output()] });
      await settle();
      expect(el().querySelector('mat-spinner')).toBeNull();
    });

    it('does not ask for files while the order is still running, and shows its progress', async () => {
      await show(order({ status: OrderStatus.STAGE1, options: '{"progress":0.4}' }));
      http.expectNone('order/abc/outputs');
      expect(el().textContent).toContain('Your generation is running 40%');
    });

    it('asks for the files once the running order is done', async () => {
      await show(order({ status: OrderStatus.STAGE1 }));
      http.expectNone('order/abc/outputs');
      await update(order({ status: OrderStatus.OFFER }));
      outputsRequest().flush({ outputs: [output()] });
      await settle();
      expect(el().querySelector('video')).not.toBeNull();
    });

    it('does not ask for files of an order that failed', async () => {
      await show(
        order({ status: OrderStatus.DECLINE, options: '{"declineReason":"Out of memory"}' })
      );
      http.expectNone('order/abc/outputs');
      expect(el().textContent).toContain('Your generation has failed');
      expect(el().textContent).toContain('Out of memory');
    });

    it('does not ask again when the same order is updated again', async () => {
      await show(order());
      outputsRequest().flush({ outputs: [output()] });
      await settle();
      await update(order({ options: '{"progress":1}' }));
      http.expectNone('order/abc/outputs');
      expect(viewers()).toHaveLength(1);
    });

    it('says so when the files cannot be loaded, and tries again on the next update', async () => {
      await show(order());
      const error = jest
        .spyOn(component['noti'], 'showHttpErrorResponse')
        .mockImplementation(() => undefined);
      outputsRequest().flush({ message: 'gone' }, { status: 404, statusText: 'Not Found' });
      await settle();
      expect(error).toHaveBeenCalledTimes(1);
      expect(el().textContent).toContain('The result could not be loaded');
      expect(viewers()).toHaveLength(0);

      await update(order({ options: '{"progress":1}' }));
      outputsRequest().flush({ outputs: [output()] });
      await settle();
      expect(el().querySelector('video')).not.toBeNull();
    });

    it('shows nothing broken for an order whose files are all gone', async () => {
      await show(order());
      outputsRequest().flush({ outputs: [] });
      await settle();
      expect(viewers()).toHaveLength(0);
      expect(el().querySelector('img')).toBeNull();
    });
  });

  describe('the older kinds of order', () => {
    it('still loads a video order through its presigned link', async () => {
      await show(order({ type: OrderType.IMG2VID }));
      http.expectOne('order/abc/output').flush({ url: 'https://s3/v.mp4' });
      await settle();
      expect(component.isVideo).toBe(true);
      expect(component.isTask).toBe(false);
      expect(el().querySelector('video source')?.getAttribute('src')).toBe('https://s3/v.mp4');
      http.expectNone('order/abc/outputs');
    });

    it('still loads an image order from its fixed file', async () => {
      await show(order({ type: OrderType.TXT2IMG }));
      http
        .expectOne('v1/protected/uploads/abc_output_image.jpg')
        .flush(new Blob(['x'], { type: 'image/jpeg' }));
      await settle();
      expect(component.isVideo).toBe(false);
      expect(component.isTask).toBe(false);
      http.expectNone('order/abc/outputs');
    });
  });
});
