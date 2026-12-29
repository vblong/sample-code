import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { WORKFLOW_KEY_HINT, WORKFLOW_KEY_PATTERN } from './copy-names';
import {
  DuplicateDialogComponent,
  DuplicateDialogData,
  duplicateProblem,
  failureMessage,
} from './duplicate-dialog.component';

describe('duplicateProblem', () => {
  const rules = { maxLength: 10, pattern: /^[a-z]+$/, patternHint: 'Letters only' };

  it('is null for a usable text, spaces around ignored', () => {
    expect(duplicateProblem('abc', rules)).toBeNull();
    expect(duplicateProblem('  abc  ', rules)).toBeNull();
    expect(duplicateProblem('a'.repeat(10), rules)).toBeNull();
  });

  it('says what is wrong', () => {
    expect(duplicateProblem('', rules)).toBe('This is required');
    expect(duplicateProblem('   ', rules)).toBe('This is required');
    expect(duplicateProblem('a'.repeat(11), rules)).toBe('At most 10 characters');
    expect(duplicateProblem('ab1', rules)).toBe('Letters only');
  });

  it('has a plain reason when the pattern gives none, and no pattern means anything goes', () => {
    expect(duplicateProblem('A', { maxLength: 5, pattern: /^[a-z]$/ })).toBe('This value is not allowed');
    expect(duplicateProblem('Any text (1)', { maxLength: 50 })).toBeNull();
  });
});

describe('failureMessage', () => {
  it('lists the reasons the API gave', () => {
    expect(failureMessage({ error: { errors: ['first', 'second'], message: 'x' } })).toBe('first\nsecond');
  });

  it('falls back to the message of the API, then of the error', () => {
    expect(failureMessage({ error: { errors: [], message: 'Already exists' } })).toBe('Already exists');
    expect(failureMessage({ error: {}, message: 'Http failure' })).toBe('Http failure');
  });

  it('never throws on something unexpected', () => {
    for (const odd of [null, undefined, 5, 'x', {}, { error: null }]) {
      expect(failureMessage(odd)).toBe('Something went wrong');
    }
  });
});

describe('DuplicateDialogComponent', () => {
  let fixture: ComponentFixture<DuplicateDialogComponent<{ key: string }>>;
  let component: DuplicateDialogComponent<{ key: string }>;
  const ref = { close: jest.fn(), disableClose: false };
  const submit = jest.fn<Observable<{ key: string }>, [string, string]>();

  const open = (patch: Partial<DuplicateDialogData<{ key: string }>> = {}) => {
    const data: DuplicateDialogData<{ key: string }> = {
      title: 'Duplicate workflow "qwen-edit"',
      description: 'Copies the active version.',
      label: 'Key of the new workflow',
      value: 'qwen-edit-copy',
      maxLength: 64,
      pattern: WORKFLOW_KEY_PATTERN,
      patternHint: WORKFLOW_KEY_HINT,
      submit,
      ...patch,
    };
    TestBed.configureTestingModule({
      imports: [DuplicateDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: ref },
      ],
    });
    fixture = TestBed.createComponent(DuplicateDialogComponent<{ key: string }>);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const submitButton = () => el().querySelector('button[type="submit"]') as HTMLButtonElement;
  const cancelButton = () => el().querySelector('button[type="button"]') as HTMLButtonElement;
  const type = (value: string) => {
    component.onValueChange(value);
    fixture.detectChanges();
  };

  beforeEach(() => {
    ref.close.mockReset();
    ref.disableClose = false;
    submit.mockReset();
  });

  it('shows the title, the explanation, the label and the suggested value', async () => {
    open();
    await fixture.whenStable();
    expect(text()).toContain('Duplicate workflow "qwen-edit"');
    expect(text()).toContain('Copies the active version.');
    expect(text()).toContain('Key of the new workflow');
    expect((el().querySelector('input') as HTMLInputElement).value).toBe('qwen-edit-copy');
    expect(text()).toContain(WORKFLOW_KEY_HINT);
    expect(submitButton().disabled).toBe(false);
  });

  it('does not show a workflow choice unless it is asked for', () => {
    open();
    expect(el().querySelector('mat-select')).toBeNull();
  });

  it('blocks the button and says why while the text cannot be used', () => {
    open();
    for (const [value, reason] of [
      ['', 'This is required'],
      ['   ', 'This is required'],
      ['Bad Key', WORKFLOW_KEY_HINT],
      ['a'.repeat(65), 'At most 64 characters'],
    ] as const) {
      type(value);
      expect(submitButton().disabled).toBe(true);
      expect(component.problem()).toBe(reason);
      expect(el().querySelector('mat-hint.problem')?.textContent).toContain(reason);
    }
    type('fine-key');
    expect(submitButton().disabled).toBe(false);
    expect(el().querySelector('mat-hint.problem')).toBeNull();
  });

  it('makes the copy with the trimmed text and closes with the result', () => {
    submit.mockReturnValue(of({ key: 'new-key' }));
    open();
    type('  new-key  ');
    component.onSubmit();
    expect(submit).toHaveBeenCalledWith('new-key', '');
    expect(ref.close).toHaveBeenCalledWith({ key: 'new-key' });
  });

  it('does not call the API for a text that cannot be used', () => {
    open();
    type('Bad Key');
    component.onSubmit();
    expect(submit).not.toHaveBeenCalled();
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('stays open and shows the reason when the API refuses, and the user can try again', () => {
    submit.mockReturnValueOnce(
      throwError(() => ({ error: { errors: ['Workflow "taken" already exists'] } }))
    );
    open();
    type('taken');
    component.onSubmit();
    fixture.detectChanges();

    expect(ref.close).not.toHaveBeenCalled();
    expect(component.busy()).toBe(false);
    expect(ref.disableClose).toBe(false);
    expect(el().querySelector('.error')?.textContent).toContain('Workflow "taken" already exists');
    expect(el().querySelector('.error')?.getAttribute('role')).toBe('alert');
    expect(submitButton().disabled).toBe(false);

    type('free');
    expect(el().querySelector('.error')).toBeNull();
    submit.mockReturnValueOnce(of({ key: 'free' }));
    component.onSubmit();
    expect(ref.close).toHaveBeenCalledWith({ key: 'free' });
  });

  it('is busy while the copy is being made: no second request, no closing', () => {
    const pending = new Subject<{ key: string }>();
    submit.mockReturnValue(pending);
    open();
    component.onSubmit();
    fixture.detectChanges();

    expect(component.busy()).toBe(true);
    expect(ref.disableClose).toBe(true);
    expect(submitButton().disabled).toBe(true);
    expect(cancelButton().disabled).toBe(true);
    expect(el().querySelector('mat-spinner')).toBeTruthy();

    component.onSubmit();
    component.onCancel();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(ref.close).not.toHaveBeenCalled();

    pending.next({ key: 'done' });
    expect(ref.close).toHaveBeenCalledWith({ key: 'done' });
  });

  it('closes without a result on cancel', () => {
    open();
    component.onCancel();
    expect(ref.close).toHaveBeenCalledWith();
    expect(submit).not.toHaveBeenCalled();
  });

  describe('with a workflow choice', () => {
    const select = {
      label: 'Workflow of the copy',
      value: '',
      hint: 'Same task params needed.',
      options: [
        { value: '', label: 'Same as the original (qwen-edit)' },
        { value: 'animate', label: 'animate (v2)' },
      ],
    };

    it('shows the choice with its hint, starting on the first option', () => {
      open({ select });
      expect(el().querySelector('mat-select')).toBeTruthy();
      expect(text()).toContain('Workflow of the copy');
      expect(text()).toContain('Same task params needed.');
      expect(component.selected()).toBe('');
    });

    it('sends the chosen option along with the text', () => {
      submit.mockReturnValue(of({ key: 'x' }));
      open({ select });
      component.selected.set('animate');
      type('copy-of-it');
      component.onSubmit();
      expect(submit).toHaveBeenCalledWith('copy-of-it', 'animate');
    });

    it('starts on the option the data names', () => {
      open({ select: { ...select, value: 'animate' } });
      expect(component.selected()).toBe('animate');
    });
  });
});
