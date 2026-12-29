import { CommonModule } from '@angular/common';
import {
  Component,
  effect,
  ElementRef,
  inject,
  input,
  output,
  ViewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { LightboxService } from '../../services/light-box.service';
import { FileService } from '../../services/file.service';

@Component({
  selector: 'vui-media-viewer',
  imports: [CommonModule, MatButtonModule, MatIconModule, MatCardModule],
  templateUrl: './media-viewer.component.html',
  styleUrl: './media-viewer.component.scss',
})
export class MediaViewerComponent {
  private readonly lightboxService = inject(LightboxService);
  private readonly fileService = inject(FileService);

  @ViewChild('videoPlayer') videoPlayer!: ElementRef<HTMLVideoElement>;

  type = input.required<'image' | 'video'>();
  switchEnabled = input<boolean>(false);
  source = input.required<string>();

  switchClicked = output();

  constructor() {
    effect(() => {
      const url = this.source();
      if (url && this.videoPlayer) {
        this.videoPlayer.nativeElement.load();
      }
    });
  }

  onDownload() {
    this.fileService.download(this.source(), this.type());
  }

  onImageClicked() {
    this.lightboxService.showImage(this.source());
  }
}
