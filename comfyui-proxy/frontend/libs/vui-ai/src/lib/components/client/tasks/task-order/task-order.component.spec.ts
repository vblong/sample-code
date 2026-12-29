import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { PublicTask, SessionUserStore } from '@vui/ui';
import { of } from 'rxjs';
import { TaskOrderComponent } from './task-order.component';

const task = (patch: Partial<PublicTask> = {}): PublicTask => ({
  id: 1,
  name: 'Change clothes',
  description: 'Put on a suit',
  category: 'people',
  sortOrder: 0,
  beforeImageUrl: null,
  afterImageUrl: null,
  isPremium: false,
  tokenCost: 20,
  estimatedMinutes: null,
  isTest: false,
  inputs: [
    { slot: 'photo', kind: 'image', label: 'Your photo', required: true },
  ],
  options: [
    {
      name: 'enhancedLighting',
      type: 'bool',
      label: 'Better lighting',
      default: false,
      required: false,
      values: null,
      min: null,
      max: null,
      maxLength: null,
      extraTokenCost: 5,
    },
  ],
  outputs: [{ name: 'result', kind: 'image', role: 'final' }],
  ...patch,
});

const JPEG = 'data:image/jpeg;base64,aGVsbG8=';
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('TaskOrderComponent', () => {
  let fixture: ComponentFixture<TaskOrderComponent>;
  let component: TaskOrderComponent;
  let http: HttpTestingController;

  const setup = (
    query: Record<string, string> = {},
    id = '1',
    loggedIn = true
  ) => {
    TestBed.configureTestingModule({
      imports: [TaskOrderComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id }),
              queryParamMap: convertToParamMap(query),
            },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    if (loggedIn) {
      TestBed.inject(SessionUserStore).updateUser({
        email: 'a@b.c',
        free_coins: 100,
        available_coins: 0,
        token: 't',
        isLoggedIn: true,
        role: 'user',
        lastFreeCoinsAdded: null,
      });
    }
    fixture = TestBed.createComponent(TaskOrderComponent);
    component = fixture.componentInstance;
    component['pollIntervalMs'] = 1;
    fixture.detectChanges();
  };

  const load = (tasks: PublicTask[]) => {
    http.expectOne('tasks').flush({ tasks });
    fixture.detectChanges();
  };
  const text = () => fixture.nativeElement.textContent as string;
  const firstInput = () => (component.task() as PublicTask).inputs[0];
  const button = () =>
    fixture.nativeElement.querySelector('button.generate') as HTMLButtonElement;

  afterEach(() => {
    fixture.destroy();
    http.match(() => true);
  });

  describe('shortcut to the task editor', () => {
    const editLink = () =>
      fixture.nativeElement.querySelector('a.edit-task') as HTMLAnchorElement | null;
    const asRole = (role: string, isLoggedIn = true) =>
      TestBed.inject(SessionUserStore).updateUser({
        email: 'a@b.c',
        free_coins: 100,
        available_coins: 0,
        token: 't',
        isLoggedIn,
        role,
        lastFreeCoinsAdded: null,
      });

    it('is offered to an admin, and leads to the editor of that task', () => {
      setup({}, '7');
      asRole('admin');
      load([task({ id: 7 })]);
      expect(component.isAdmin()).toBe(true);
      expect(editLink()?.getAttribute('href')).toBe('/admin/tasks/edit/7');
      expect(editLink()?.textContent).toContain('Edit task');
    });

    it('is not offered to a normal user, a moderator or a visitor', () => {
      for (const role of ['user', 'moderator', '']) {
        TestBed.resetTestingModule();
        setup({}, '7');
        asRole(role, role !== '');
        load([task({ id: 7 })]);
        expect(component.isAdmin()).toBe(false);
        expect(editLink()).toBeNull();
      }
    });

    it('appears when the admin is loaded after the page opened, and goes when they log out', () => {
      setup({}, '7', false);
      load([task({ id: 7 })]);
      expect(editLink()).toBeNull();
      asRole('admin');
      fixture.detectChanges();
      expect(editLink()).not.toBeNull();
      TestBed.inject(SessionUserStore).logoutSession();
      fixture.detectChanges();
      expect(editLink()).toBeNull();
    });

    it('is not shown for a task that does not exist', () => {
      setup({}, '9');
      asRole('admin');
      load([task({ id: 7 })]);
      expect(component.notFound()).toBe(true);
      expect(editLink()).toBeNull();
    });
  });

  it('renders the slots and options of the task', () => {
    setup();
    load([task()]);
    expect(text()).toContain('Your photo');
    expect(text()).toContain('Better lighting');
    expect(text()).toContain('(+5 tokens)');
    expect(fixture.nativeElement.querySelector('vui-image-uploader')).toBeTruthy();
  });

  describe('test tasks', () => {
    it('marks the page of a test task', () => {
      setup();
      load([task({ isTest: true })]);
      expect(fixture.nativeElement.querySelector('.header .test-badge').textContent.trim()).toBe('Test');
    });

    it('does not mark a live task', () => {
      setup();
      load([task()]);
      expect(fixture.nativeElement.querySelector('.test-badge')).toBeNull();
    });
  });

  describe('example pictures', () => {
    const shown = () =>
      fixture.nativeElement.querySelector('.example img') as HTMLImageElement | null;
    const toggles = () =>
      [...fixture.nativeElement.querySelectorAll('.example-toggle button')] as HTMLButtonElement[];

    it('shows nothing when the task has no pictures', () => {
      setup();
      load([task()]);
      expect(fixture.nativeElement.querySelector('.example')).toBeNull();
    });

    it('shows the after picture first and switches with the buttons', () => {
      setup();
      load([task({ beforeImageUrl: 'https://s/b.webp', afterImageUrl: 'https://s/a.webp' })]);
      expect(shown()?.getAttribute('src')).toBe('https://s/a.webp');
      expect(shown()?.getAttribute('alt')).toBe('Change clothes: after example');
      expect(toggles().map((b) => b.textContent?.trim())).toEqual(['Before', 'After']);
      expect(toggles().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);

      toggles()[0].click();
      fixture.detectChanges();
      expect(shown()?.getAttribute('src')).toBe('https://s/b.webp');
      expect(shown()?.getAttribute('alt')).toBe('Change clothes: before example');
      expect(toggles().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
      expect(toggles()[0].classList).toContain('on');
      expect(toggles()[1].classList).not.toContain('on');

      toggles()[1].click();
      fixture.detectChanges();
      expect(shown()?.getAttribute('src')).toBe('https://s/a.webp');
    });

    it('shows a single picture without buttons', () => {
      setup();
      load([task({ beforeImageUrl: 'https://s/b.webp' })]);
      expect(shown()?.getAttribute('src')).toBe('https://s/b.webp');
      expect(toggles()).toHaveLength(0);
    });

    it('shows a video example as a video, and switches between a video and an image', () => {
      jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
      setup();
      load([
        task({
          beforeImageUrl: 'https://s/b.webp',
          beforeMediaKind: 'image',
          afterImageUrl: 'https://s/a.mp4',
          afterMediaKind: 'video',
        }),
      ]);
      const video = () => fixture.nativeElement.querySelector('.example video') as HTMLVideoElement | null;
      expect(video()?.getAttribute('src')).toBe('https://s/a.mp4#t=0.001');
      expect(video()?.getAttribute('aria-label')).toBe('Change clothes: after example');
      expect(shown()).toBeNull();

      toggles()[0].click();
      fixture.detectChanges();
      expect(video()).toBeNull();
      expect(shown()?.getAttribute('src')).toBe('https://s/b.webp');

      toggles()[1].click();
      fixture.detectChanges();
      expect(video()?.muted).toBe(true);
    });
  });

  describe('pictures of option values', () => {
    const picturesTask = (patch: Partial<PublicTask> = {}) =>
      task({
        options: [
          {
            name: 'background', type: 'enum', label: 'Background', default: 'Beach', required: false,
            values: ['Beach', 'Office'], min: null, max: null, maxLength: null, extraTokenCost: null,
          },
          {
            name: 'glow', type: 'bool', label: 'Glow', default: false, required: false,
            values: null, min: null, max: null, maxLength: null, extraTokenCost: null,
          },
        ],
        optionImages: { background: { Beach: 'https://s/beach.webp' }, glow: { true: 'https://s/glow.webp' } },
        ...patch,
      });
    const infoButtons = () =>
      Array.from(fixture.nativeElement.querySelectorAll('.option button.info')) as HTMLButtonElement[];
    const tiles = () =>
      Array.from(document.querySelectorAll('.option-examples-menu .tile')) as HTMLButtonElement[];
    const open = async (optionName: string) => {
      (fixture.nativeElement.querySelector(`[data-option="${optionName}"] button.info`) as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(
        fixture.nativeElement.querySelector(`[data-option="${optionName}"] button.info`).getAttribute('aria-expanded')
      ).toBe('true');
    };

    it('has an info button only for the options that have a picture, and none without pictures', () => {
      setup();
      load([picturesTask({ options: [...picturesTask().options, { ...picturesTask().options[0], name: 'note', type: 'string', label: 'Note', values: null }] })]);
      expect(infoButtons()).toHaveLength(2);
      expect(fixture.nativeElement.querySelector('[data-option="note"] button.info')).toBeNull();
      expect(fixture.nativeElement.querySelector('img.option-picture')).toBeNull();
    });

    it('has no info button when the task has no pictures', () => {
      setup();
      load([task()]);
      expect(infoButtons()).toHaveLength(0);
    });

    it('lists every value in the popover, with a placeholder for a value without a picture', async () => {
      setup();
      load([picturesTask()]);
      await open('background');
      expect(tiles().map((t) => t.getAttribute('data-value'))).toEqual(['Beach', 'Office']);
      expect(tiles()[0].querySelector('img')?.getAttribute('src')).toBe('https://s/beach.webp');
      expect(tiles()[1].querySelector('img')).toBeNull();
      expect(tiles()[1].textContent).toContain('No sample picture');
      expect(tiles()[0].getAttribute('aria-checked')).toBe('true');
      expect(tiles()[1].getAttribute('aria-checked')).toBe('false');
    });

    it('lists On and Off for a switch', async () => {
      setup();
      load([picturesTask()]);
      await open('glow');
      expect(tiles().map((t) => t.getAttribute('data-value'))).toEqual(['true', 'false']);
      expect(tiles()[0].querySelector('img')?.getAttribute('src')).toBe('https://s/glow.webp');
      expect(tiles()[1].textContent).toContain('No sample picture');
      expect(tiles()[1].getAttribute('aria-checked')).toBe('true');
    });

    it('enlarges a picture without choosing it or closing the popover, and has no magnifier for a placeholder', async () => {
      setup();
      load([picturesTask()]);
      await open('background');
      const zooms = Array.from(document.querySelectorAll('.option-examples-menu .zoom')) as HTMLButtonElement[];
      expect(zooms).toHaveLength(1);
      expect(zooms[0].getAttribute('aria-label')).toBe('Enlarge Background: Beach');

      component.onOptionChanged('background', 'Office');
      zooms[0].click();
      fixture.detectChanges();
      await fixture.whenStable();
      const large = document.querySelector('lib-image-preview-dialog img');
      expect(large?.getAttribute('src')).toBe('https://s/beach.webp');
      expect(large?.getAttribute('alt')).toBe('Background: Beach');
      expect(component.values()['background']).toBe('Office');
      const trigger = fixture.nativeElement.querySelector('[data-option="background"] button.info') as HTMLButtonElement;
      expect(trigger.getAttribute('aria-expanded')).toBe('true');

      (document.querySelector('lib-image-preview-dialog button.close') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
    });

    it('chooses the value of the tapped picture and closes the popover', async () => {
      setup();
      load([picturesTask()]);
      await open('background');
      tiles()[1].click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(component.values()['background']).toBe('Office');
      const trigger = fixture.nativeElement.querySelector('[data-option="background"] button.info') as HTMLButtonElement;
      expect(trigger.getAttribute('aria-expanded')).toBe('false');

      await open('glow');
      tiles()[0].click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(component.values()['glow']).toBe(true);
    });

    it('follows the value chosen in the form', async () => {
      setup();
      load([picturesTask()]);
      component.onOptionChanged('background', 'Office');
      fixture.detectChanges();
      await open('background');
      expect(tiles()[1].getAttribute('aria-checked')).toBe('true');
    });
  });

  it('shows what is missing and enables the button once the photo is there', () => {
    setup();
    load([task()]);
    expect(component.hint()).toBe('Please add: Your photo');
    expect(button().disabled).toBe(true);

    component.onImagePicked(firstInput(), JPEG);
    fixture.detectChanges();
    expect(component.hint()).toBe('');
    expect(button().disabled).toBe(false);
  });

  it('adds the options to the price and checks the balance with it', () => {
    setup();
    load([task({ tokenCost: 98 })]);
    component.onImagePicked(firstInput(), JPEG);
    expect(component.cost()).toBe(98);
    expect(component.enoughTokens()).toBe(true);

    component.onOptionChanged('enhancedLighting', true);
    expect(component.cost()).toBe(103);
    expect(component.hint()).toBe('Not enough tokens');
  });

  it('needs premium tokens for a premium task', () => {
    setup();
    load([task({ isPremium: true })]);
    component.onImagePicked(firstInput(), JPEG);
    expect(component.hint()).toBe('Not enough premium tokens');
  });

  describe('for a visitor who is not logged in', () => {
    const answer = (confirmed: boolean | undefined) =>
      jest
        .spyOn(component['dialog'], 'open')
        .mockReturnValue({ afterClosed: () => of(confirmed) } as never);

    beforeEach(() => {
      setup({}, '1', false);
      load([task()]);
    });

    it('can look at the task and fill it in, without being held back by tokens', () => {
      expect(component.isLoggedIn()).toBe(false);
      expect(text()).toContain('Your photo');
      expect(component.enoughTokens()).toBe(true);
      expect(component.hint()).toBe('Please add: Your photo');
      component.onImagePicked(firstInput(), JPEG);
      expect(component.hint()).toBe('');
      fixture.detectChanges();
      expect(button().disabled).toBe(false);
      expect(text()).not.toContain('Not enough');
      expect(text()).not.toContain('Buy more tokens');
    });

    it('is told that a login comes when generating', () => {
      expect(text()).toContain('You will be asked to log in when you generate.');
    });

    it('is told nothing of the sort once logged in', () => {
      fixture.destroy();
      TestBed.resetTestingModule();
      setup();
      load([task()]);
      expect(text()).not.toContain('asked to log in');
    });

    it('is asked to log in when pressing Generate, and nothing is sent', () => {
      component.onImagePicked(firstInput(), JPEG);
      const open = answer(undefined);
      component.onSubmit();
      expect(open).toHaveBeenCalledTimes(1);
      const data = (open.mock.calls[0]?.[1] as { data: { title: string } }).data;
      expect(data.title).toBe('Log in to generate');
      expect(component.phase()).toBe('idle');
      http.expectNone('tasks/1/orders');
    });

    it('goes to the login page and comes back to this task afterwards', () => {
      component.onImagePicked(firstInput(), JPEG);
      answer(true);
      const navigate = jest.spyOn(component['router'], 'navigate').mockResolvedValue(true);
      jest.spyOn(component['router'], 'url', 'get').mockReturnValue('/app/tasks/1?order=abc');
      component.onSubmit();
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { returnUrl: '/app/tasks/1' },
      });
    });

    it('stays on the page when the question is answered with no', () => {
      component.onImagePicked(firstInput(), JPEG);
      answer(undefined);
      const navigate = jest.spyOn(component['router'], 'navigate').mockResolvedValue(true);
      component.onSubmit();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('is not asked before the form is filled in', () => {
      const open = jest.spyOn(component['dialog'], 'open');
      component.onSubmit();
      expect(open).not.toHaveBeenCalled();
    });
  });

  describe('when the login ran out while the page was open', () => {
    for (const status of [401, 403]) {
      it(`asks to log in again on a ${status}, without an error message`, async () => {
        setup();
        load([task()]);
        component.onImagePicked(firstInput(), JPEG);
        const open = jest
          .spyOn(component['dialog'], 'open')
          .mockReturnValue({ afterClosed: () => of(undefined) } as never);
        const error = jest.spyOn(component['notification'], 'showHttpErrorResponse');

        const submitting = component.onSubmit();
        http
          .expectOne('tasks/1/orders')
          .flush({ message: 'Invalid token' }, { status, statusText: 'Refused' });
        await submitting;

        expect(open).toHaveBeenCalledTimes(1);
        expect(error).not.toHaveBeenCalled();
        expect(component.phase()).toBe('idle');
      });
    }

    it('still reports any other failure as an error', async () => {
      setup();
      load([task()]);
      component.onImagePicked(firstInput(), JPEG);
      const open = jest.spyOn(component['dialog'], 'open');
      const error = jest.spyOn(component['notification'], 'showHttpErrorResponse');

      const submitting = component.onSubmit();
      http
        .expectOne('tasks/1/orders')
        .flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });
      await submitting;

      expect(error).toHaveBeenCalledTimes(1);
      expect(open).not.toHaveBeenCalled();
    });
  });

  it('sends the files and options, then follows the order to its result', async () => {
    setup();
    load([task()]);
    component.onImagePicked(firstInput(), JPEG);
    component.onOptionChanged('enhancedLighting', true);

    const submitted = component.onSubmit();
    const create = http.expectOne('tasks/1/orders');
    const form = create.request.body as FormData;
    expect(form.get('photo')).toBeInstanceOf(Blob);
    expect(JSON.parse(form.get('options') as string)).toEqual({
      enhancedLighting: true,
    });
    create.flush({
      orderId: 'o1',
      status: 'open',
      cost: { free: 25, premium: 0 },
      balance: { free_coins: 75, available_coins: 0 },
    });
    await submitted;
    expect(component.phase()).toBe('running');
    http.expectOne('me').flush({});

    await tick();
    http
      .expectOne((r) => r.url === 'get-orders')
      .flush({ orders: [{ status: 'stage1', options: '{"progress":0.4}' }] });
    await tick();
    expect(component.progress()).toBe(40);

    await tick();
    await tick();
    http
      .expectOne((r) => r.url === 'get-orders')
      .flush({ orders: [{ status: 'offer', options: '{}' }] });
    await tick();
    http.expectOne('order/o1/outputs').flush({
      outputs: [
        { name: 'result', kind: 'image', role: 'final', index: 0, url: 'https://s3/x.png' },
      ],
    });
    await tick();
    http.expectOne('me').flush({});
    fixture.detectChanges();

    expect(component.phase()).toBe('done');
    expect(component.finalOutputs().length).toBe(1);
    expect(fixture.nativeElement.querySelector('vui-media-viewer')).toBeTruthy();
  });

  describe('estimated time', () => {
    const estimate = () =>
      (fixture.nativeElement.querySelector('.estimate')?.textContent as string | undefined)?.trim() ?? null;

    it('tells the user how long the task takes, before the order starts', () => {
      setup();
      load([task({ estimatedMinutes: 10 })]);
      expect(estimate()).toBe('It should take about 10 minutes');
    });

    it('says hours and days instead of many minutes', () => {
      setup();
      load([task({ estimatedMinutes: 90 })]);
      expect(estimate()).toBe('It should take about 1 hour 30 minutes');
    });

    it('says nothing without an estimate, and keeps the general hint while running', () => {
      setup({ order: 'o9' });
      load([task()]);
      expect(estimate()).toBeNull();
      expect(text()).toContain('You can leave this page open, it can take a few minutes.');
    });

    it('stays the same while the order runs, whatever the progress, and goes with the result', async () => {
      setup({ order: 'o9' });
      load([task({ estimatedMinutes: 10 })]);
      expect(component.phase()).toBe('running');
      expect(estimate()).toBe('It should take about 10 minutes');
      expect(text()).toContain('Working on it');
      expect(text()).toContain('You can leave this page open.');
      expect(text()).not.toContain('it can take a few minutes');

      await tick();
      http
        .expectOne((r) => r.url === 'get-orders')
        .flush({ orders: [{ status: 'stage1', options: '{"progress":0.9}' }] });
      await tick();
      fixture.detectChanges();
      expect(text()).toContain('90%');
      expect(estimate()).toBe('It should take about 10 minutes');

      await tick();
      await tick();
      http
        .expectOne((r) => r.url === 'get-orders')
        .flush({ orders: [{ status: 'offer', options: '{}' }] });
      await tick();
      http.expectOne('order/o9/outputs').flush({
        outputs: [
          { name: 'result', kind: 'image', role: 'final', index: 0, url: 'https://s3/x.png' },
        ],
      });
      await tick();
      http.expectOne('me').flush({});
      fixture.detectChanges();
      expect(component.phase()).toBe('done');
      expect(estimate()).toBeNull();
    });
  });

  it('shows the reason when the order is declined', async () => {
    setup({ order: 'o9' });
    load([task()]);
    expect(component.phase()).toBe('running');

    await tick();
    http.expectOne((r) => r.url === 'get-orders').flush({
      orders: [
        { status: 'decline', options: '{"declineReason":"No face found"}' },
      ],
    });
    await tick();
    http.expectOne('me').flush({});
    fixture.detectChanges();

    expect(component.phase()).toBe('failed');
    expect(text()).toContain('No face found');
    expect(text()).toContain('Try again');
  });

  it('says so when the task does not exist', () => {
    setup({}, '99');
    load([task()]);
    expect(text()).toContain('does not exist');
  });

  it('renders video and audio slots, previews the pick and prices an enum option', () => {
    URL.createObjectURL = jest.fn(() => 'blob:preview');
    URL.revokeObjectURL = jest.fn();
    setup();
    load([
      task({
        isPremium: true,
        inputs: [
          { slot: 'clip', kind: 'video', label: 'Clip', required: true },
          { slot: 'voice', kind: 'audio', label: 'Voice', required: false },
        ],
        options: [
          {
            name: 'quality',
            type: 'enum',
            label: 'Quality',
            default: 'sd',
            required: false,
            values: ['sd', 'hd'],
            min: null,
            max: null,
            maxLength: null,
            extraTokenCost: { hd: 10 },
          },
        ],
      }),
    ]);
    expect(fixture.nativeElement.querySelector('vui-image-uploader')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[data-slot] input[type=file]').length).toBe(2);
    expect(text()).toContain('Voice');
    expect(text()).toContain('(optional)');

    const input = document.createElement('input');
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'c.mp4', { type: 'video/mp4' })],
    });
    component.onFilePicked(component.task()?.inputs[0] as never, { target: input } as never);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('video.preview')).toBeTruthy();
    expect(component.hint()).toBe('Not enough premium tokens');

    component.onOptionChanged('quality', 'hd');
    expect(component.cost()).toBe(30);
    expect(component.choiceLabel(component.task()?.options[0] as never, 'hd')).toBe(
      'hd (+10 tokens)'
    );
  });

  it('does not let a blocked file reach the order', () => {
    setup();
    load([
      task({
        inputs: [{ slot: 'clip', kind: 'video', label: 'Clip', required: true }],
      }),
    ]);
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'a.png', { type: 'image/png' })],
    });
    component.onFilePicked(firstInput(), { target: input } as never);
    expect(component.slotErrors()['clip']).toContain('not a video');
    expect(component.files()['clip']).toBeUndefined();
  });
});
