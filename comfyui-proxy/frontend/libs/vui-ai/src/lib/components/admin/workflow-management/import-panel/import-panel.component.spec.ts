import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AllowedNodeClass, WorkflowImportResult } from '@vui/ui';
import { of } from 'rxjs';
import { AllowNodeClassDialogComponent } from '../node-classes/allow-node-class-dialog/allow-node-class-dialog.component';
import { WorkflowImportPanelComponent } from './import-panel.component';

const result = (disallowedClasses: string[]): WorkflowImportResult => ({
  graph: {
    loader: { class_type: 'LoadImage', inputs: { image: '' } },
    qwen: { class_type: 'TextEncodeQwenImageEditPlus', inputs: {} },
  },
  sourceIds: { loader: '1', qwen: '2' },
  idMap: { '1': 'loader', '2': 'qwen' },
  unmatched: [],
  disallowedClasses,
});

describe('WorkflowImportPanelComponent', () => {
  let fixture: ComponentFixture<WorkflowImportPanelComponent>;
  let component: WorkflowImportPanelComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WorkflowImportPanelComponent],
      providers: [provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(WorkflowImportPanelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  const convert = (value: WorkflowImportResult) => {
    component.rawText.set('{"1":{"class_type":"LoadImage","inputs":{}}}');
    component.convert();
    http.expectOne('admin/workflows/import').flush(value);
    fixture.detectChanges();
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const allowButtons = () =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('.disallowed button'));
  const answer = (added: AllowedNodeClass | undefined) =>
    jest
      .spyOn(component['dialog'], 'open')
      .mockReturnValue({ afterClosed: () => of(added) } as never);

  it('shows no allow list when every class is allowed', () => {
    convert(result([]));
    expect(el().querySelector('.disallowed')).toBeNull();
  });

  it('lists the classes that are not allowed, each with an Allow button', () => {
    convert(result(['TextEncodeQwenImageEditPlus', 'Other']));
    expect(el().querySelector('.disallowed')?.textContent).toContain('not allowed yet');
    expect(el().querySelectorAll('.disallowed code')).toHaveLength(2);
    expect(allowButtons()).toHaveLength(2);
  });

  it('copes with an answer without the list', () => {
    convert({ ...result([]), disallowedClasses: undefined } as unknown as WorkflowImportResult);
    expect(component.disallowed()).toEqual([]);
  });

  it('opens the dialog for the chosen class, and the class leaves the list once allowed', () => {
    convert(result(['TextEncodeQwenImageEditPlus', 'Other']));
    const open = answer({ id: 1, className: 'TextEncodeQwenImageEditPlus' } as AllowedNodeClass);
    allowButtons()[0]?.click();
    fixture.detectChanges();
    expect(open).toHaveBeenCalledWith(AllowNodeClassDialogComponent, {
      data: { className: 'TextEncodeQwenImageEditPlus' },
    });
    expect(component.disallowed()).toEqual(['Other']);
    expect(allowButtons()).toHaveLength(1);
  });

  it('keeps the class in the list when the dialog is cancelled', () => {
    convert(result(['Other']));
    answer(undefined);
    component.onAllow('Other');
    expect(component.disallowed()).toEqual(['Other']);
  });

  it('removes the list after the last class is allowed', () => {
    convert(result(['Other']));
    answer({ id: 2, className: 'Other' } as AllowedNodeClass);
    component.onAllow('Other');
    fixture.detectChanges();
    expect(el().querySelector('.disallowed')).toBeNull();
  });

  it('builds the list again after converting again', () => {
    convert(result(['Other']));
    answer({ id: 2, className: 'Other' } as AllowedNodeClass);
    component.onAllow('Other');
    convert(result(['Third']));
    expect(component.disallowed()).toEqual(['Third']);
  });
});
