import {
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { MediaKind } from '@vui/ui';

/**
 * An example picture of a task: an image, or a video that plays muted and in a loop, like a gif
 * but far smaller. It fills the element it is placed in; style the host to set its size. The
 * `--task-media-fit` custom property sets `object-fit` (cover by default) and
 * `--task-media-max-height` caps the height.
 *
 * A video plays only while it is on screen, so a long list does not play, or keep downloading,
 * dozens of videos. With `playOnHover` (the second picture of a card) it waits for the pointer
 * or the keyboard focus to enter the nearest `[data-media-root]`, but only on devices that can
 * hover; on a touch screen it plays while visible. It never plays when the user asked for
 * reduced motion; the first frame is shown instead.
 */
@Component({
  selector: 'lib-task-media',
  templateUrl: './task-media.component.html',
  styleUrl: './task-media.component.scss',
})
export class TaskMediaComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  src = input.required<string>();
  /** Null or missing is an image: that is what every picture was before videos. */
  kind = input<MediaKind | null | undefined>('image');
  alt = input('');
  playOnHover = input(false);

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  private visible = false;
  private hovered = false;
  private observer: IntersectionObserver | null = null;
  private cleanup: (() => void) | null = null;
  private refresh: (() => void) | null = null;

  /** The first frame is shown from the start (`#t`), also where autoplay is not allowed. */
  videoSrc = () => `${this.src()}#t=0.001`;

  /**
   * Changing the source of a video element pauses it, so when a new one has loaded the decision
   * to play is taken again.
   */
  protected onMetadata() {
    this.refresh?.();
  }

  constructor() {
    this.destroyRef.onDestroy(() => this.stopWatching());
    effect(() => {
      const element = this.video()?.nativeElement;
      this.stopWatching();
      if (element) this.watch(element);
    });
  }

  private canHover() {
    return typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches;
  }

  private reducedMotion() {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private watch(video: HTMLVideoElement) {
    // The `muted` attribute set by a template is not always honoured, and an unmuted video cannot
    // start by itself.
    video.muted = true;
    const waitsForHover = this.playOnHover() && this.canHover();

    const update = () => {
      const play = this.visible && (!waitsForHover || this.hovered) && !this.reducedMotion();
      if (play) video.play?.()?.catch(() => undefined);
      else video.pause?.();
    };

    if (typeof IntersectionObserver === 'function') {
      this.observer = new IntersectionObserver((entries) => {
        this.visible = entries.some((entry) => entry.isIntersecting);
        update();
      });
      this.observer.observe(this.host.nativeElement);
    } else {
      this.visible = true;
      update();
    }
    this.refresh = update;

    if (waitsForHover) {
      const root = this.host.nativeElement.closest('[data-media-root]') ?? this.host.nativeElement;
      const on = () => ((this.hovered = true), update());
      const off = () => ((this.hovered = false), update());
      root.addEventListener('mouseenter', on);
      root.addEventListener('mouseleave', off);
      root.addEventListener('focusin', on);
      root.addEventListener('focusout', off);
      this.cleanup = () => {
        root.removeEventListener('mouseenter', on);
        root.removeEventListener('mouseleave', off);
        root.removeEventListener('focusin', on);
        root.removeEventListener('focusout', off);
      };
    }
  }

  private stopWatching() {
    this.observer?.disconnect();
    this.observer = null;
    this.cleanup?.();
    this.cleanup = null;
    this.refresh = null;
    this.visible = false;
    this.hovered = false;
  }
}
