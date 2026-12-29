import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TaskAdminService } from './task-admin.service';
import { TaskOrderService } from './task-order.service';

describe('task services', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('TaskOrderService', () => {
    let service: TaskOrderService;
    beforeEach(() => (service = TestBed.inject(TaskOrderService)));

    it('unwraps the list of tasks', () => {
      let result: unknown;
      service.list().subscribe((r) => (result = r));
      const req = http.expectOne('tasks');
      expect(req.request.method).toBe('GET');
      req.flush({ tasks: [{ id: 1 }] });
      expect(result).toEqual([{ id: 1 }]);
    });

    it('sends the files by slot and the options as multipart', () => {
      const person = new File(['a'], 'me.jpg', { type: 'image/jpeg' });
      const clip = new Blob(['b'], { type: 'video/mp4' });
      service
        .createOrder(7, { person, clip }, { lighting: true })
        .subscribe();

      const req = http.expectOne('tasks/7/orders');
      expect(req.request.method).toBe('POST');
      const form = req.request.body as FormData;
      expect(form instanceof FormData).toBe(true);
      expect(form.has('person')).toBe(true);
      expect(form.has('clip')).toBe(true);
      expect(form.has('options')).toBe(true);
      expect(form.has('extra')).toBe(false);
      expect((form.get('person') as File).name).toBe('me.jpg');
      expect((form.get('clip') as File).name).toBe('clip');
      expect(JSON.parse(form.get('options') as string)).toEqual({
        lighting: true,
      });
      req.flush({ orderId: 'o1' });
    });

    it('sends empty options when there are none', () => {
      service.createOrder(1, {}).subscribe();
      const form = http.expectOne('tasks/1/orders').request.body as FormData;
      expect(form.get('options')).toBe('{}');
    });

    it('unwraps the outputs of an order', () => {
      let result: unknown;
      service.getOutputs('o1').subscribe((r) => (result = r));
      http.expectOne('order/o1/outputs').flush({ outputs: [{ name: 'image' }] });
      expect(result).toEqual([{ name: 'image' }]);
    });
  });

  describe('TaskAdminService', () => {
    let service: TaskAdminService;
    beforeEach(() => (service = TestBed.inject(TaskAdminService)));

    it('lists, reads and describes', () => {
      let list: unknown;
      service.list().subscribe((r) => (list = r));
      http.expectOne('admin/tasks').flush({ tasks: [{ id: 3 }] });
      expect(list).toEqual([{ id: 3 }]);

      service.get(3).subscribe();
      http.expectOne('admin/tasks/3').flush({});

      service.describeWorkflow('a b').subscribe();
      http.expectOne('admin/tasks/workflow-schema/a%20b').flush({});
    });

    it('creates with POST, updates with PUT and deletes with DELETE', () => {
      service.create({ name: 'x' }).subscribe();
      const post = http.expectOne('admin/tasks');
      expect(post.request.method).toBe('POST');
      expect(post.request.body).toEqual({ name: 'x' });
      post.flush({});

      service.update(3, { workflowKey: null }).subscribe();
      const put = http.expectOne('admin/tasks/3');
      expect(put.request.method).toBe('PUT');
      expect(put.request.body).toEqual({ workflowKey: null });
      put.flush({});

      service.delete(3).subscribe();
      const del = http.expectOne('admin/tasks/3');
      expect(del.request.method).toBe('DELETE');
      del.flush({ message: 'success', pendingOrders: 0 });
    });

    it('duplicates with POST: only the name, or the name and another workflow', () => {
      service.duplicate(3, 'Copy').subscribe();
      const same = http.expectOne('admin/tasks/3/duplicate');
      expect(same.request.method).toBe('POST');
      expect(same.request.body).toEqual({ name: 'Copy' });
      expect('workflowKey' in same.request.body).toBe(false);
      same.flush({});

      service.duplicate(3, 'Copy', 'animate').subscribe();
      const other = http.expectOne('admin/tasks/3/duplicate');
      expect(other.request.body).toEqual({ name: 'Copy', workflowKey: 'animate' });
      other.flush({});
    });

    it('puts the tasks in order with PUT admin/tasks/order, the ids first to last', () => {
      let result: unknown;
      service.reorder([3, 1, 2]).subscribe((r) => (result = r));
      const req = http.expectOne('admin/tasks/order');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ ids: [3, 1, 2] });
      req.flush({ updated: 2 });
      expect(result).toEqual({ updated: 2 });
    });

    it('sets and removes the picture of an option value, with the value encoded in the address', () => {
      const file = new File(['x'], 'a.webp', { type: 'image/webp' });
      service.uploadOptionImage(3, 'back ground', 'Night / Day', file).subscribe();
      const put = http.expectOne('admin/tasks/3/option-images/back%20ground/Night%20%2F%20Day');
      expect(put.request.method).toBe('PUT');
      expect((put.request.body as FormData).get('image')).toBeInstanceOf(File);
      put.flush({});

      service.removeOptionImage(3, 'glow', 'true').subscribe();
      const del = http.expectOne('admin/tasks/3/option-images/glow/true');
      expect(del.request.method).toBe('DELETE');
      del.flush({});
    });
  });
});
