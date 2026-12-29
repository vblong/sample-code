import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NotificationService, TaskOption } from '@vui/ui';
import { OptionPicturesComponent } from './option-pictures.component';

const option = (patch: Partial<TaskOption>): TaskOption => ({
  name: 'x', type: 'string', label: 'X', default: null, required: false,
  values: null, min: null, max: null, maxLength: null, extraTokenCost: null,
  ...patch,
});

const options: TaskOption[] = [
  option({ name: 'glow', type: 'bool', label: 'Glow', default: false }),
  option({ name: 'background', type: 'enum', label: 'Background', values: ['Beach', 'Office'] }),
  option({ name: 'intensity', type: 'float', label: 'Intensity', min: 0, max: 1 }),
  option({ name: 'note', type: 'string', label: 'Note', maxLength: 20 }),
];

const webp = () => new File(['x'], 'a.webp', { type: 'image/webp' });
const mp4 = () => new File(['x'], 'a.mp4', { type: 'video/mp4' });
const pdf = () => new File(['x'], 'a.pdf', { type: 'application/pdf' });

describe('OptionPicturesComponent', () => {
  let fixture: ComponentFixture<OptionPicturesComponent>;
  let component: OptionPicturesComponent;
  let http: HttpTestingController;
  const notification = {
    show: jest.fn(),
    showSaved: jest.fn(),
    showHttpErrorResponse: jest.fn(),
  };

  const setup = (images?: Record<string, Record<string, string>>) => {
    TestBed.configureTestingModule({
      imports: [OptionPicturesComponent],
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotificationService, useValue: notification },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OptionPicturesComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('taskId', 5);
    fixture.componentRef.setInput('options', options);
    fixture.componentRef.setInput('images', images);
    fixture.detectChanges();
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const row = (param: string, value: string) =>
    el().querySelector(`[data-option="${param}"] [data-value="${value}"]`) as HTMLElement | null;
  const valuesOf = (param: string) =>
    Array.from(el().querySelectorAll(`[data-option="${param}"] [data-value]`)).map((e) =>
      e.getAttribute('data-value')
    );
  const pickFile = (input: HTMLInputElement, file: File) => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
  };

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  it('lists true and false, every choice, and only the pictured numbers and texts', () => {
    setup({ intensity: { '0.5': 'https://s/h.webp' } });
    expect(valuesOf('glow')).toEqual(['true', 'false']);
    expect(valuesOf('background')).toEqual(['Beach', 'Office']);
    expect(valuesOf('intensity')).toEqual(['0.5']);
    expect(valuesOf('note')).toEqual([]);
    expect(el().querySelectorAll('.add')).toHaveLength(2);
  });

  it('shows the picture of a value and "No picture" for the others', () => {
    setup({ glow: { true: 'https://s/on.webp' } });
    expect(row('glow', 'true')?.querySelector('img')?.getAttribute('src')).toBe('https://s/on.webp');
    expect(row('glow', 'false')?.querySelector('img')).toBeNull();
    expect(row('glow', 'false')?.textContent).toContain('No picture');
    expect(row('glow', 'true')?.textContent).toContain('Replace');
    expect(row('glow', 'true')?.textContent).toContain('Remove');
    expect(row('glow', 'false')?.textContent).toContain('Upload');
    expect(row('glow', 'false')?.textContent).not.toContain('Remove');
  });

  it('shows a video as a video, from the kinds of the task', () => {
    setup({ glow: { true: 'https://s/on.mp4' }, background: { Beach: 'https://s/b.webp' } });
    fixture.componentRef.setInput('kinds', { glow: { true: 'video' } });
    fixture.detectChanges();
    expect(row('glow', 'true')?.querySelector('video')).not.toBeNull();
    expect(row('glow', 'true')?.querySelector('img')).toBeNull();
    expect(row('background', 'Beach')?.querySelector('img')).not.toBeNull();
  });

  it('uploads an mp4 for a value', () => {
    setup();
    pickFile(row('glow', 'true')!.querySelector('input[type=file]')!, mp4());
    const req = http.expectOne('admin/tasks/5/option-images/glow/true');
    expect(req.request.method).toBe('PUT');
    req.flush({ id: 5 });
    expect(notification.show).not.toHaveBeenCalled();
  });

  it('ignores a value that is the name of an object property', () => {
    setup({ glow: {} });
    expect(component.picture('glow', 'constructor')).toBeNull();
    expect(component.picture('missing', 'true')).toBeNull();
  });

  it('uploads the picked picture of a listed value and reports the updated task', () => {
    setup();
    const updated = jest.fn();
    component.updated.subscribe(updated);
    pickFile(row('background', 'Beach')!.querySelector('input[type=file]')!, webp());

    const req = http.expectOne('admin/tasks/5/option-images/background/Beach');
    expect(req.request.method).toBe('PUT');
    expect(component.busy()).toBe('background/Beach');
    req.flush({ id: 5, optionImages: { background: { Beach: 'https://s/b.webp' } } });

    expect(component.busy()).toBeNull();
    expect(updated).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }));
    expect(notification.showSaved).toHaveBeenCalled();
  });

  it('refuses a file that is not a picture without asking the server', () => {
    setup();
    pickFile(row('glow', 'true')!.querySelector('input[type=file]')!, pdf());
    expect(notification.show).toHaveBeenCalled();
    expect(component.busy()).toBeNull();
  });

  it('removes a picture', () => {
    setup({ glow: { true: 'https://s/on.webp' } });
    const remove = Array.from(row('glow', 'true')!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Remove')
    )!;
    remove.click();
    const req = http.expectOne('admin/tasks/5/option-images/glow/true');
    expect(req.request.method).toBe('DELETE');
    req.flush({ id: 5 });
    expect(notification.showSaved).toHaveBeenCalled();
  });

  it('reports a server error and lets the admin try again', () => {
    setup();
    pickFile(row('glow', 'true')!.querySelector('input[type=file]')!, webp());
    http
      .expectOne('admin/tasks/5/option-images/glow/true')
      .flush({ message: 'no' }, { status: 400, statusText: 'Bad Request' });
    expect(notification.showHttpErrorResponse).toHaveBeenCalled();
    expect(component.busy()).toBeNull();
  });

  describe('a number or a text that is typed', () => {
    const typedPicker = (param: string) =>
      el().querySelector(`[data-option="${param}"] .add input[type=file]`) as HTMLInputElement;

    it('is stored under its canonical text, and the box is cleared after it worked', () => {
      setup();
      component.setTyped('intensity', '0.50');
      pickFile(typedPicker('intensity'), webp());
      const req = http.expectOne('admin/tasks/5/option-images/intensity/0.5');
      req.flush({ id: 5 });
      expect(component.typed()['intensity']).toBe('');
    });

    it('keeps the text exactly as it was typed, and encodes it', () => {
      setup();
      component.setTyped('note', 'a b/c');
      pickFile(typedPicker('note'), webp());
      http.expectOne('admin/tasks/5/option-images/note/a%20b%2Fc').flush({ id: 5 });
    });

    it('asks for the value first when the box is empty or not a number', () => {
      setup();
      pickFile(typedPicker('note'), webp());
      expect(notification.show).toHaveBeenLastCalledWith('Type the text first.');

      component.setTyped('intensity', 'abc');
      pickFile(typedPicker('intensity'), webp());
      expect(notification.show).toHaveBeenLastCalledWith('Type a number first.');
    });

    it('keeps what was typed when the upload fails', () => {
      setup();
      component.setTyped('intensity', '0.7');
      pickFile(typedPicker('intensity'), webp());
      http
        .expectOne('admin/tasks/5/option-images/intensity/0.7')
        .flush({}, { status: 400, statusText: 'Bad Request' });
      expect(component.typed()['intensity']).toBe('0.7');
    });
  });
});
