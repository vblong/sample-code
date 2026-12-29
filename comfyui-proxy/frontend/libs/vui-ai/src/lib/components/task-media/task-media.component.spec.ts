import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MediaKind } from '@vui/ui';
import { TaskMediaComponent } from './task-media.component';

type Observer = {
  callback: IntersectionObserverCallback;
  observed: Element[];
  disconnected: boolean;
};

describe('TaskMediaComponent', () => {
  let fixture: ComponentFixture<TaskMediaComponent>;
  let play: jest.SpyInstance;
  let pause: jest.SpyInstance;
  let observers: Observer[];
  let hoverDevice: boolean;
  let reducedMotion: boolean;

  const create = (inputs: { kind?: MediaKind | null; playOnHover?: boolean; alt?: string } = {}) => {
    fixture = TestBed.createComponent(TaskMediaComponent);
    fixture.componentRef.setInput('src', 'https://s/a.mp4?sig=1');
    if ('kind' in inputs) fixture.componentRef.setInput('kind', inputs.kind);
    if (inputs.playOnHover) fixture.componentRef.setInput('playOnHover', true);
    if (inputs.alt !== undefined) fixture.componentRef.setInput('alt', inputs.alt);
    fixture.detectChanges();
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const video = () => el().querySelector('video') as HTMLVideoElement;
  const show = (visible: boolean) => {
    const observer = observers[observers.length - 1];
    observer.callback([{ isIntersecting: visible } as IntersectionObserverEntry], {} as IntersectionObserver);
  };

  beforeEach(() => {
    play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    pause = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    observers = [];
    hoverDevice = true;
    reducedMotion = false;
    (globalThis as unknown as Record<string, unknown>)['IntersectionObserver'] = class {
      private readonly record: Observer;
      constructor(callback: IntersectionObserverCallback) {
        this.record = { callback, observed: [], disconnected: false };
        observers.push(this.record);
      }
      observe(target: Element) {
        this.record.observed.push(target);
      }
      disconnect() {
        this.record.disconnected = true;
      }
    };
    (globalThis as unknown as Record<string, unknown>)['matchMedia'] = (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reducedMotion : hoverDevice,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete (globalThis as unknown as Record<string, unknown>)['IntersectionObserver'];
    delete (globalThis as unknown as Record<string, unknown>)['matchMedia'];
  });

  it('shows an image by default, and when the kind is image or missing', () => {
    for (const inputs of [{}, { kind: 'image' as const }, { kind: null }, { kind: undefined }]) {
      TestBed.resetTestingModule();
      create({ ...inputs, alt: 'Example' });
      expect(el().querySelector('video')).toBeNull();
      expect(el().querySelector('img')?.getAttribute('src')).toBe('https://s/a.mp4?sig=1');
      expect(el().querySelector('img')?.getAttribute('alt')).toBe('Example');
    }
  });

  it('hides a picture without a description from screen readers', () => {
    create({ kind: 'image' });
    expect(el().querySelector('img')?.getAttribute('aria-hidden')).toBe('true');
    TestBed.resetTestingModule();
    create({ kind: 'video' });
    expect(video().getAttribute('aria-hidden')).toBe('true');
  });

  it('shows a video muted, looping and inline, starting at its first frame', () => {
    create({ kind: 'video', alt: 'Example' });
    expect(el().querySelector('img')).toBeNull();
    expect(video().getAttribute('src')).toBe('https://s/a.mp4?sig=1#t=0.001');
    expect(video().muted).toBe(true);
    expect(video().loop).toBe(true);
    expect(video().hasAttribute('playsinline')).toBe(true);
    expect(video().controls).toBe(false);
    expect(video().getAttribute('preload')).toBe('metadata');
    expect(video().getAttribute('aria-label')).toBe('Example');
    expect(video().hasAttribute('aria-hidden')).toBe(false);
  });

  it('plays only while it is on screen', () => {
    create({ kind: 'video' });
    expect(observers).toHaveLength(1);
    expect(observers[0].observed[0]).toBe(el());
    expect(play).not.toHaveBeenCalled();

    show(true);
    expect(play).toHaveBeenCalledTimes(1);
    show(false);
    expect(pause).toHaveBeenCalled();
  });

  it('plays at once where there is no way to tell what is on screen', () => {
    delete (globalThis as unknown as Record<string, unknown>)['IntersectionObserver'];
    create({ kind: 'video' });
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('does not play for a user who asked for reduced motion', () => {
    reducedMotion = true;
    create({ kind: 'video' });
    show(true);
    expect(play).not.toHaveBeenCalled();
  });

  it('plays again when the source is swapped for another video while it is on screen', () => {
    create({ kind: 'video' });
    show(true);
    expect(play).toHaveBeenCalledTimes(1);

    // A new source pauses the element; the new one is played once its metadata is there.
    fixture.componentRef.setInput('src', 'https://s/other.mp4');
    fixture.detectChanges();
    video().dispatchEvent(new Event('loadedmetadata'));
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('does not play a swapped video that is off screen', () => {
    create({ kind: 'video' });
    show(false);
    fixture.componentRef.setInput('src', 'https://s/other.mp4');
    fixture.detectChanges();
    video().dispatchEvent(new Event('loadedmetadata'));
    expect(play).not.toHaveBeenCalled();
  });

  it('survives a browser that refuses to start the video', () => {
    play.mockRejectedValue(new Error('NotAllowedError'));
    create({ kind: 'video' });
    expect(() => show(true)).not.toThrow();
  });

  describe('as the second picture of a card', () => {
    const card = () => {
      const root = document.createElement('a');
      root.setAttribute('data-media-root', '');
      document.body.appendChild(root);
      fixture = TestBed.createComponent(TaskMediaComponent);
      root.appendChild(fixture.nativeElement);
      fixture.componentRef.setInput('src', 'https://s/b.mp4');
      fixture.componentRef.setInput('kind', 'video');
      fixture.componentRef.setInput('playOnHover', true);
      fixture.detectChanges();
      return root;
    };

    afterEach(() => document.querySelectorAll('[data-media-root]').forEach((e) => e.remove()));

    it('waits for the pointer on a device that can hover, and stops when it leaves', () => {
      const root = card();
      show(true);
      expect(play).not.toHaveBeenCalled();

      root.dispatchEvent(new Event('mouseenter'));
      expect(play).toHaveBeenCalledTimes(1);
      root.dispatchEvent(new Event('mouseleave'));
      expect(pause).toHaveBeenCalled();
    });

    it('also starts on keyboard focus', () => {
      const root = card();
      show(true);
      root.dispatchEvent(new Event('focusin'));
      expect(play).toHaveBeenCalledTimes(1);
      root.dispatchEvent(new Event('focusout'));
      expect(pause).toHaveBeenCalled();
    });

    it('does not play for a hover while it is off screen', () => {
      const root = card();
      root.dispatchEvent(new Event('mouseenter'));
      expect(play).not.toHaveBeenCalled();
    });

    it('plays while visible on a touch screen, where there is no hover', () => {
      hoverDevice = false;
      card();
      show(true);
      expect(play).toHaveBeenCalledTimes(1);
    });
  });

  it('lets go of the observer when it goes away', () => {
    create({ kind: 'video' });
    fixture.destroy();
    expect(observers[0].disconnected).toBe(true);
  });
});
