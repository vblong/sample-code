import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  AllowNodeClassDialogComponent,
  AllowNodeClassDialogData,
} from './allow-node-class-dialog.component';

describe('AllowNodeClassDialogComponent', () => {
  let fixture: ComponentFixture<AllowNodeClassDialogComponent>;
  let component: AllowNodeClassDialogComponent;
  let http: HttpTestingController;
  const ref = { close: jest.fn(), disableClose: false };

  const open = (data: AllowNodeClassDialogData = {}) => {
    TestBed.configureTestingModule({
      imports: [AllowNodeClassDialogComponent],
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: ref },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AllowNodeClassDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const submitButton = () => el().querySelector('button[type="submit"]') as HTMLButtonElement;
  const cancelButton = () => el().querySelector('button[type="button"]') as HTMLButtonElement;
  const nameInput = () => el().querySelector('input[name="className"]') as HTMLInputElement;
  const type = (value: string) => {
    component.onNameChange(value);
    fixture.detectChanges();
  };

  beforeEach(() => {
    ref.close.mockReset();
    ref.disableClose = false;
  });
  afterEach(() => http.verify());

  it('warns that an allowed class can run on the ComfyUI machine', () => {
    open();
    expect(text()).toContain('Allow a node class');
    expect(text()).toContain('can run it on the ComfyUI machine');
    expect(text()).toContain('Only allow nodes you installed and trust');
  });

  describe('opened for a class that was refused', () => {
    beforeEach(async () => {
      open({ className: 'TextEncodeQwenImageEditPlus' });
      await fixture.whenStable();
    });

    it('shows the name and cannot change it', () => {
      expect(nameInput().value).toBe('TextEncodeQwenImageEditPlus');
      expect(nameInput().readOnly).toBe(true);
      expect(component.fixed).toBe(true);
      expect(submitButton().disabled).toBe(false);
    });

    it('allows it as an ordinary node by default and closes with the result', () => {
      component.onSubmit();
      const req = http.expectOne('admin/workflows/node-classes');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        className: 'TextEncodeQwenImageEditPlus',
        loaderKind: null,
        note: null,
      });
      const added = { id: 3, className: 'TextEncodeQwenImageEditPlus' };
      req.flush(added);
      expect(ref.close).toHaveBeenCalledWith(added);
    });

    it('sends the chosen type and the trimmed note', () => {
      component.loaderKind.set('video');
      component.note.set('  from the video pack  ');
      component.onSubmit();
      const req = http.expectOne('admin/workflows/node-classes');
      expect(req.request.body).toEqual({
        className: 'TextEncodeQwenImageEditPlus',
        loaderKind: 'video',
        note: 'from the video pack',
      });
      req.flush({ id: 1 });
    });

    it('offers an ordinary node and the three kinds of loader', () => {
      expect(component.kinds.map((k) => k.value)).toEqual(['', 'image', 'video', 'audio']);
      expect(component.loaderKind()).toBe('');
    });
  });

  describe('opened to type a name', () => {
    beforeEach(() => open());

    it('starts empty, with the button off, and the name can be typed', () => {
      expect(nameInput().value).toBe('');
      expect(nameInput().readOnly).toBe(false);
      expect(component.fixed).toBe(false);
      expect(submitButton().disabled).toBe(true);
    });

    it('says why a name cannot be used', () => {
      for (const [value, reason] of [
        ['', 'This is required'],
        ['   ', 'This is required'],
        ['a'.repeat(129), 'At most 128 characters'],
        ['a\nb', 'Must not contain control characters'],
      ] as const) {
        type(value);
        expect(component.nameProblem()).toBe(reason);
        expect(submitButton().disabled).toBe(true);
        expect(el().querySelector('mat-hint.problem')?.textContent).toContain(reason);
      }
      type('Seed (rgthree)');
      expect(submitButton().disabled).toBe(false);
      expect(el().querySelector('mat-hint.problem')).toBeNull();
    });

    it('limits the note', () => {
      type('Seed (rgthree)');
      component.note.set('n'.repeat(256));
      fixture.detectChanges();
      expect(component.notesProblem()).toBe('At most 255 characters');
      expect(submitButton().disabled).toBe(true);
    });

    it('sends the trimmed name', () => {
      type('  Seed (rgthree)  ');
      component.onSubmit();
      expect(http.expectOne('admin/workflows/node-classes').request.body.className).toBe('Seed (rgthree)');
    });

    it('does not call the API for a name that cannot be used', () => {
      type('');
      component.onSubmit();
      http.expectNone('admin/workflows/node-classes');
      expect(ref.close).not.toHaveBeenCalled();
    });
  });

  describe('when the API refuses', () => {
    beforeEach(() => open({ className: 'KSampler' }));

    it('stays open and shows the reason, then lets the user try again', () => {
      component.onSubmit();
      http.expectOne('admin/workflows/node-classes').flush(
        { message: 'x', errors: ['"KSampler" is already allowed (built in)'] },
        { status: 409, statusText: 'Conflict' }
      );
      fixture.detectChanges();

      expect(ref.close).not.toHaveBeenCalled();
      expect(component.busy()).toBe(false);
      expect(ref.disableClose).toBe(false);
      expect(el().querySelector('.error')?.textContent).toContain('is already allowed (built in)');
      expect(el().querySelector('.error')?.getAttribute('role')).toBe('alert');
      expect(submitButton().disabled).toBe(false);

      type('KSampler2');
      expect(el().querySelector('.error')).toBeNull();
    });
  });

  it('is busy while the request runs: no second request, no closing', () => {
    open({ className: 'Seed (rgthree)' });
    component.onSubmit();
    fixture.detectChanges();
    expect(component.busy()).toBe(true);
    expect(ref.disableClose).toBe(true);
    expect(submitButton().disabled).toBe(true);
    expect(cancelButton().disabled).toBe(true);
    expect(el().querySelector('mat-spinner')).toBeTruthy();

    component.onSubmit();
    component.onCancel();
    expect(ref.close).not.toHaveBeenCalled();
    http.expectOne('admin/workflows/node-classes').flush({ id: 1 });
    expect(ref.close).toHaveBeenCalledWith({ id: 1 });
  });

  it('closes without a result on cancel', () => {
    open({ className: 'Seed (rgthree)' });
    component.onCancel();
    expect(ref.close).toHaveBeenCalledWith();
    http.expectNone('admin/workflows/node-classes');
  });
});
