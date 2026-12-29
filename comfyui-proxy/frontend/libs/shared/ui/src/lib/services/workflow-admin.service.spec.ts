import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { WorkflowDraft } from '../models/workflow.model';
import { WorkflowAdminService } from './workflow-admin.service';

describe('WorkflowAdminService', () => {
  let service: WorkflowAdminService;
  let http: HttpTestingController;

  const draft: WorkflowDraft = { graph: {}, params: {}, outputs: [] };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(WorkflowAdminService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('unwraps the workflow list', () => {
    let result: unknown;
    service.list().subscribe((r) => (result = r));
    const req = http.expectOne('admin/workflows');
    expect(req.request.method).toBe('GET');
    req.flush({ workflows: [{ key: 'a', activeVersion: 1, latestVersion: 2 }] });
    expect(result).toEqual([{ key: 'a', activeVersion: 1, latestVersion: 2 }]);
  });

  it('encodes the key in every url', () => {
    service.get('a b').subscribe();
    http.expectOne('admin/workflows/a%20b').flush({});
    service.getVersion('k', 3).subscribe();
    http.expectOne('admin/workflows/k/versions/3').flush({});
    service.activate('k', 3).subscribe();
    const activate = http.expectOne('admin/workflows/k/versions/3/activate');
    expect(activate.request.method).toBe('POST');
    activate.flush({});
    service.test('k', { version: 2 }).subscribe();
    http.expectOne('admin/workflows/k/test').flush({});
  });

  it('uses PUT to save and DELETE to remove', () => {
    service.save('k', { ...draft, note: 'n', activate: true }).subscribe();
    const put = http.expectOne('admin/workflows/k');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.activate).toBe(true);
    put.flush({});

    service.deleteVersion('k', 2).subscribe();
    const version = http.expectOne('admin/workflows/k/versions/2');
    expect(version.request.method).toBe('DELETE');
    version.flush({});

    service.deleteWorkflow('k').subscribe();
    const workflow = http.expectOne('admin/workflows/k');
    expect(workflow.request.method).toBe('DELETE');
    workflow.flush({});
  });

  it('manages the allowed node classes: list, allow with POST, remove with DELETE', () => {
    let list: unknown;
    service.listNodeClasses().subscribe((r) => (list = r));
    const get = http.expectOne('admin/workflows/node-classes');
    expect(get.request.method).toBe('GET');
    get.flush({ builtIn: ['KSampler'], fromEnvironment: [], custom: [] });
    expect(list).toEqual({ builtIn: ['KSampler'], fromEnvironment: [], custom: [] });

    let added: unknown;
    service
      .allowNodeClass({ className: 'Seed (rgthree)', loaderKind: null, note: 'n' })
      .subscribe((r) => (added = r));
    const post = http.expectOne('admin/workflows/node-classes');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ className: 'Seed (rgthree)', loaderKind: null, note: 'n' });
    post.flush({ id: 4, className: 'Seed (rgthree)' });
    expect(added).toEqual({ id: 4, className: 'Seed (rgthree)' });

    service.removeNodeClass(4).subscribe();
    const del = http.expectOne('admin/workflows/node-classes/4');
    expect(del.request.method).toBe('DELETE');
    del.flush({ message: 'success' });
  });

  it('uses the id, so no class name ever ends up in a url', () => {
    service.removeNodeClass(12).subscribe();
    http.expectOne('admin/workflows/node-classes/12').flush({});
  });

  it('duplicates with POST: the new key, and the version only when one is chosen', () => {
    let copy: unknown;
    service.duplicate('a b', 'a-b-copy').subscribe((r) => (copy = r));
    const active = http.expectOne('admin/workflows/a%20b/duplicate');
    expect(active.request.method).toBe('POST');
    expect(active.request.body).toEqual({ newKey: 'a-b-copy' });
    expect('version' in active.request.body).toBe(false);
    active.flush({ key: 'a-b-copy', version: 1 });
    expect(copy).toEqual({ key: 'a-b-copy', version: 1 });

    service.duplicate('k', 'k-v2', 2).subscribe();
    const chosen = http.expectOne('admin/workflows/k/duplicate');
    expect(chosen.request.body).toEqual({ newKey: 'k-v2', version: 2 });
    chosen.flush({});
  });

  describe('validate', () => {
    it('returns the result of a valid draft', () => {
      let result: unknown;
      service.validate(draft).subscribe((r) => (result = r));
      http
        .expectOne('admin/workflows/validate')
        .flush({ valid: true, errors: [] });
      expect(result).toEqual({ valid: true, errors: [] });
    });

    it('treats a 400 with errors as a result', () => {
      let result: unknown;
      let failed = false;
      service.validate(draft).subscribe({
        next: (r) => (result = r),
        error: () => (failed = true),
      });
      http
        .expectOne('admin/workflows/validate')
        .flush(
          { valid: false, errors: ['Graph must be a non-empty object'] },
          { status: 400, statusText: 'Bad Request' }
        );
      expect(failed).toBe(false);
      expect(result).toEqual({
        valid: false,
        errors: ['Graph must be a non-empty object'],
      });
    });

    it('still fails on other errors', () => {
      let failed = false;
      service.validate(draft).subscribe({ error: () => (failed = true) });
      http
        .expectOne('admin/workflows/validate')
        .flush({ message: 'x' }, { status: 403, statusText: 'Forbidden' });
      expect(failed).toBe(true);
    });
  });
});
