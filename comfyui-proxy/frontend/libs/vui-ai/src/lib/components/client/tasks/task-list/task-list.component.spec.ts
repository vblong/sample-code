import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { PublicTask } from '@vui/ui';
import { TaskListComponent } from './task-list.component';

const task = (patch: Partial<PublicTask> = {}): PublicTask => ({
  id: 1,
  name: 'Change clothes',
  description: null,
  category: 'people',
  sortOrder: 0,
  beforeImageUrl: null,
  afterImageUrl: null,
  isPremium: false,
  tokenCost: 20,
  estimatedMinutes: null,
  isTest: false,
  inputs: [],
  options: [],
  outputs: [],
  ...patch,
});

describe('TaskListComponent', () => {
  let fixture: ComponentFixture<TaskListComponent>;
  let component: TaskListComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TaskListComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TaskListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const load = (tasks: PublicTask[]) => {
    http.expectOne('tasks').flush({ tasks });
    fixture.detectChanges();
  };
  const text = () => fixture.nativeElement.textContent as string;

  it('groups cards by category and links to the order page', () => {
    load([
      task({ id: 1, name: 'Change clothes', category: 'people' }),
      task({ id: 2, name: 'Make smile', category: 'people', isPremium: true }),
      task({ id: 3, name: 'Add sound', category: 'video' }),
    ]);
    const headings = [...fixture.nativeElement.querySelectorAll('h3')].map(
      (h) => (h as HTMLElement).textContent
    );
    expect(headings).toEqual(['people', 'video']);
    const links = [...fixture.nativeElement.querySelectorAll('a.card')].map(
      (a) => (a as HTMLAnchorElement).getAttribute('href')
    );
    expect(links).toEqual(['/app/tasks/1', '/app/tasks/2', '/app/tasks/3']);
    expect(text()).toContain('Premium');
  });

  it('filters with the search box', () => {
    load([task({ id: 1, name: 'Change clothes' }), task({ id: 2, name: 'Make smile' })]);
    component.term.set('smile');
    fixture.detectChanges();
    expect(text()).toContain('Make smile');
    expect(text()).not.toContain('Change clothes');
  });

  it('says so when there are no tasks', () => {
    load([]);
    expect(text()).toContain('No tasks are available yet');
  });

  describe('category filter', () => {
    const catalogue = () =>
      load([
        task({ id: 1, name: 'Change clothes', category: 'people' }),
        task({ id: 2, name: 'Make smile', category: 'people' }),
        task({ id: 3, name: 'Add sound', category: 'video' }),
      ]);
    const chips = () =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('mat-chip-option')).map(
        (c) => c.textContent?.replace(/\s+/g, ' ').trim()
      );
    const headings = () =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('h3')).map(
        (h) => h.textContent
      );
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const choose = async (name: string | null) => {
      component.selectCategory(name);
      await settle();
    };

    it('offers All and every category, with the number of tasks in it', () => {
      catalogue();
      expect(chips()).toEqual(['All', 'people (2)', 'video (1)']);
      expect(component.selected()).toBeNull();
      expect(headings()).toEqual(['people', 'video']);
    });

    it('offers nothing to filter when there is one category or none', () => {
      load([task({ id: 1 }), task({ id: 2, category: 'people' })]);
      expect(fixture.nativeElement.querySelector('mat-chip-listbox')).toBeNull();
    });

    it('shows only the chosen category, and all again with All', async () => {
      catalogue();
      await choose('video');
      expect(component.selected()).toBe('video');
      expect(headings()).toEqual(['video']);
      expect(fixture.nativeElement.querySelectorAll('a.card')).toHaveLength(1);
      expect(chips()).toEqual(['All', 'people (2)', 'video (1)']);

      await choose(null);
      expect(component.selected()).toBeNull();
      expect(headings()).toEqual(['people', 'video']);
    });

    it('keeps the choice in the address, so it survives going back from a task', async () => {
      catalogue();
      await choose('people');
      expect(TestBed.inject(Router).url).toBe('/?category=people');
      await choose(null);
      expect(TestBed.inject(Router).url).toBe('/');
    });

    it('starts with the category of the address', async () => {
      await TestBed.inject(Router).navigateByUrl('/?category=video');
      catalogue();
      expect(component.selected()).toBe('video');
      expect(headings()).toEqual(['video']);
    });

    it('shows everything for a category that no task has', async () => {
      await TestBed.inject(Router).navigateByUrl('/?category=gone');
      catalogue();
      expect(component.selected()).toBeNull();
      expect(headings()).toEqual(['people', 'video']);
    });

    it('works together with the search, and the counts follow the search', async () => {
      catalogue();
      await choose('people');
      component.term.set('smile');
      fixture.detectChanges();
      expect(chips()).toEqual(['All', 'people (1)', 'video (0)']);
      expect(fixture.nativeElement.querySelectorAll('a.card')).toHaveLength(1);
      expect(text()).toContain('Make smile');

      component.term.set('sound');
      fixture.detectChanges();
      expect(text()).toContain('Nothing matches your search.');
    });

    it('marks the chosen chip, and picking a chip changes the address', async () => {
      catalogue();
      await settle();
      const selectedFlags = () =>
        Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('mat-chip-option')).map((o) =>
          o.classList.contains('mat-mdc-chip-selected')
        );
      const options = Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('mat-chip-option')
      );
      expect(selectedFlags()).toEqual([true, false, false]);

      options[2]?.querySelector<HTMLElement>('button')?.click();
      await settle();
      expect(component.selected()).toBe('video');
      expect(selectedFlags()).toEqual([false, false, true]);
    });

    it('turns a chip back on when it is clicked while already chosen as All, and goes to All from a category', async () => {
      catalogue();
      await settle();
      const chip = (i: number) =>
        fixture.nativeElement.querySelectorAll('mat-chip-option')[i].querySelector('button') as HTMLElement;
      const flags = () =>
        Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('mat-chip-option')).map((o) =>
          o.classList.contains('mat-mdc-chip-selected')
        );

      chip(0).click();
      await settle();
      expect(component.selected()).toBeNull();
      expect(flags()).toEqual([true, false, false]);

      await choose('video');
      expect(flags()).toEqual([false, false, true]);
      chip(2).click();
      await settle();
      expect(component.selected()).toBeNull();
      expect(flags()).toEqual([true, false, false]);
    });
  });

  it('uses the after picture as cover, or the before one when that is all there is', () => {
    load([]);
    expect(component.cover(task({ afterImageUrl: 'a' }))).toBe('a');
    expect(component.cover(task({ afterImageUrl: 'a', beforeImageUrl: 'b' }))).toBe('a');
    expect(component.cover(task({ beforeImageUrl: 'b' }))).toBe('b');
    expect(component.cover(task())).toBeNull();
  });

  it('only has a hover picture when there are two pictures to switch between', () => {
    load([]);
    expect(component.hoverCover(task({ afterImageUrl: 'a', beforeImageUrl: 'b' }))).toBe('b');
    expect(component.hoverCover(task({ afterImageUrl: 'a' }))).toBeNull();
    expect(component.hoverCover(task({ beforeImageUrl: 'b' }))).toBeNull();
    expect(component.hoverCover(task())).toBeNull();
  });

  it('puts the before picture on top of the after cover, hidden from screen readers', () => {
    load([
      task({ id: 1, afterImageUrl: 'https://s/a.webp', beforeImageUrl: 'https://s/b.webp' }),
      task({ id: 2, afterImageUrl: 'https://s/only-a.webp' }),
      task({ id: 3 }),
    ]);
    const cards = fixture.nativeElement.querySelectorAll('a.card');
    const main = cards[0].querySelector('lib-task-media.main img');
    const before = cards[0].querySelector('lib-task-media.before img');
    expect(main.getAttribute('src')).toBe('https://s/a.webp');
    expect(main.getAttribute('alt')).toBe('Change clothes');
    expect(before.getAttribute('src')).toBe('https://s/b.webp');
    expect(before.getAttribute('aria-hidden')).toBe('true');
    expect(cards[1].querySelector('lib-task-media.before')).toBeNull();
    expect(cards[2].querySelector('lib-task-media')).toBeNull();
  });

  it('shows a video cover as a muted looping video, and an image cover as an image', () => {
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    load([
      task({
        id: 1,
        afterImageUrl: 'https://s/a.mp4',
        afterMediaKind: 'video',
        beforeImageUrl: 'https://s/b.webp',
        beforeMediaKind: 'image',
      }),
      task({ id: 2, afterImageUrl: 'https://s/a.webp', beforeImageUrl: 'https://s/b.mp4', beforeMediaKind: 'video' }),
      task({ id: 3, beforeImageUrl: 'https://s/only.mp4', beforeMediaKind: 'video' }),
    ]);
    const cards = fixture.nativeElement.querySelectorAll('a.card');
    const video = cards[0].querySelector('lib-task-media.main video') as HTMLVideoElement;
    expect(video.getAttribute('src')).toBe('https://s/a.mp4#t=0.001');
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(cards[0].querySelector('lib-task-media.main img')).toBeNull();
    expect(cards[0].querySelector('lib-task-media.before img')).not.toBeNull();

    expect(cards[1].querySelector('lib-task-media.main img')).not.toBeNull();
    expect(cards[1].querySelector('lib-task-media.before video')).not.toBeNull();
    // with only a before picture, that one is the cover, and its kind is the one that counts
    expect(cards[2].querySelector('lib-task-media.main video')).not.toBeNull();
    expect(component.coverKind(task({ afterImageUrl: 'a', afterMediaKind: 'video', beforeMediaKind: 'image' }))).toBe('video');
    expect(component.coverKind(task({ beforeImageUrl: 'b', beforeMediaKind: 'video' }))).toBe('video');
  });

  it('marks the test tasks an admin can see, and no others', () => {
    load([
      task({ id: 1, name: 'Live one', afterImageUrl: 'a' }),
      task({ id: 2, name: 'Trial', isTest: true, afterImageUrl: 'a' }),
      task({ id: 3, name: 'Trial without picture', isTest: true }),
    ]);
    const cards = fixture.nativeElement.querySelectorAll('a.card');
    expect(cards[0].querySelector('.test')).toBeNull();
    expect(cards[1].querySelector('.test').textContent.trim()).toBe('Test');
    expect(cards[1].querySelector('.test').getAttribute('title')).toBe('Only admins can see this task');
    expect(cards[2].querySelector('.test').textContent.trim()).toBe('Test');
  });

  it('has no touch gesture on the cards, so a tap anywhere on a card, the pictures included, follows its link', () => {
    load([
      task({ id: 1, afterImageUrl: 'a', beforeImageUrl: 'b' }),
      task({ id: 2, afterImageUrl: 'a', beforeImageUrl: 'b' }),
    ]);
    const cards = fixture.nativeElement.querySelectorAll('a.card') as NodeListOf<HTMLElement>;
    // the pictures live inside the link, so the link gets the tap
    expect(cards[0]?.querySelector('lib-task-media.main')?.closest('a')).toBe(cards[0]);
    expect(cards[0]?.querySelector('lib-task-media.before')?.closest('a')).toBe(cards[0]);
    expect(cards[0]?.getAttribute('href')).toBe('/app/tasks/1');
    // holding a card changes nothing any more: no state for it, no class on it
    expect((component as unknown as Record<string, unknown>)['peeking']).toBeUndefined();
    cards[0]?.dispatchEvent(new Event('touchstart'));
    fixture.detectChanges();
    expect(cards[0]?.classList).not.toContain('peek');
  });
});
