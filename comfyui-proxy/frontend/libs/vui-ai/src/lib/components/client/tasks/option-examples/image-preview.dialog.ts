import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

export interface ImagePreviewData {
  src: string;
  alt: string;
  /** Missing means an image. */
  kind?: 'image' | 'video';
}

/** An example picture shown large. A click on the picture, the backdrop or Esc closes it. */
@Component({
  selector: 'lib-image-preview-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <button
      mat-icon-button
      type="button"
      class="close"
      mat-dialog-close
      aria-label="Close"
    >
      <mat-icon>close</mat-icon>
    </button>
    @if (data.kind === 'video') {
      <video
        [src]="data.src"
        [attr.aria-label]="data.alt"
        autoplay
        muted
        loop
        playsinline
        mat-dialog-close
      ></video>
    } @else {
      <img [src]="data.src" [alt]="data.alt" mat-dialog-close />
    }
  `,
  styles: `
    :host {
      display: block;
      position: relative;
    }

    img,
    video {
      display: block;
      max-width: 100%;
      max-height: 85vh;
      margin: 0 auto;
      border-radius: 8px;
      cursor: zoom-out;
    }

    .close {
      position: absolute;
      top: 8px;
      right: 8px;
      z-index: 1;
      background: rgba(0, 0, 0, 0.6);
      color: #fff;
    }
  `,
})
export class ImagePreviewDialogComponent {
  data = inject<ImagePreviewData>(MAT_DIALOG_DATA);
}
