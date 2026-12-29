import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TransferBundle } from '../models/transfer.model';
import { TransferAdminService } from './transfer-admin.service';

const bundle: TransferBundle = {
  format: 'vui-transfer',
  formatVersion: 1,
  exportedAt: '2026-11-10T20:00:00.000Z',
  nodeClasses: [],
  workflows: [],
  tasks: [],
};

describe('TransferAdminService', () => {
  let service: TransferAdminService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(TransferAdminService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('exports with POST and returns the file contents', () => {
    const request = {
      workflows: ['qwen-edit'],
      tasks: [3],
      nodeClasses: [],
      withDependencies: true,
    };
    let result: unknown;
    service.exportBundle(request).subscribe((r) => (result = r));
    const req = http.expectOne('admin/transfer/export');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush(bundle);
    expect(result).toEqual(bundle);
  });

  it('previews with POST, the file wrapped in { bundle }', () => {
    service.preview(bundle).subscribe();
    const req = http.expectOne('admin/transfer/preview');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ bundle });
    req.flush({ exportedAt: '', nodeClasses: [], workflows: [], tasks: [] });
  });

  it('imports with POST: the file, the selection and the activation flag', () => {
    const request = {
      bundle,
      selection: { nodeClasses: ['A'], workflows: ['w'], tasks: ['t'] },
      activateWorkflows: true,
    };
    let results: unknown;
    service.importBundle(request).subscribe((r) => (results = r));
    const req = http.expectOne('admin/transfer/import');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush({ results: [{ kind: 'task', name: 't', outcome: 'created' }] });
    expect(results).toEqual({
      results: [{ kind: 'task', name: 't', outcome: 'created' }],
    });
  });
});
