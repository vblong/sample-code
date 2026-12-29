import {
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Output,
  ViewChild,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { VuiModule } from '../../modules/vui.module';
import { ImageCropperComponent } from '../image-cropper/image-cropper.component';

/**
 * @deprecated Only used by the legacy pages. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'vui-face-uploader',
  imports: [VuiModule],
  templateUrl: './face-uploader.component.html',
  styleUrl: './face-uploader.component.scss',
})
export class FaceUploaderComponent {
  dialog = inject(MatDialog);

  @ViewChild('fileInput', { static: false })
  fileInput!: ElementRef;
  originalImageUrl = '';
  imageUrl = '';
  isDragging = false;

  @Output() faceSubmitted: EventEmitter<string> = new EventEmitter<string>();

  triggerFileInput() {
    this.fileInput?.nativeElement.click();
  }

  handleFile(file: File) {
    if (file) {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const image = e?.target?.result as string;
        if (image) {
          const resizedImage = await this.resizeImage(image);
          if (resizedImage?.length) {
            this.imageUrl = resizedImage as string;
            this.originalImageUrl = resizedImage;
            this.faceSubmitted.emit(resizedImage);
          }
        }
      };
      reader.readAsDataURL(file);
    }
  }

  onFileChange(event: any) {
    const file = event.target.files[0];
    this.handleFile(file);
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = true;
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;

    if (event.dataTransfer?.files.length) {
      const file = event.dataTransfer.files[0];
      this.handleFile(file);
    }
  }

  handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); // Prevent scrolling when the space key is pressed
      this.triggerFileInput();
    }
  }

  onOpenCrop() {
    const dialog = this.dialog.open(ImageCropperComponent, {
      data: {
        image: this.originalImageUrl,
      },
    });
    dialog.afterClosed().subscribe(async (result) => {
      if (result?.image) {
        this.imageUrl = result?.image;
        const resizedImage = await this.resizeImage(this.imageUrl);
        if (resizedImage?.length) {
          this.faceSubmitted.emit(resizedImage);
        }
      }
    });
  }

  private resizeImage(image: string): Promise<string> {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = image;
      img.onload = () => {
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w + h > 2028) {
          if (w > h) {
            const aspectRatio = h / w;
            w = 1024;
            h = Math.round(1024 * aspectRatio);
          } else {
            const aspectRatio = w / h;
            h = 1024;
            w = Math.round(1024 * aspectRatio);
          }
        }

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (ctx) {
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(img, 0, 0, w, h);
          const newImageUrl = canvas.toDataURL('image/jpeg');
          resolve(newImageUrl);
        }
      };
    });
  }
}
