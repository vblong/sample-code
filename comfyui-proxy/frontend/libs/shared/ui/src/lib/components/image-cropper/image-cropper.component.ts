import {
  Component,
  ElementRef,
  HostListener,
  inject,
  OnInit,
  ViewChild,
} from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { VuiModule } from '../../modules/vui.module';

@Component({
  selector: 'vui-image-cropper',
  imports: [VuiModule],
  templateUrl: './image-cropper.component.html',
  styleUrl: './image-cropper.component.scss',
})
export class ImageCropperComponent implements OnInit {
  dialogData = inject(MAT_DIALOG_DATA);
  dialog = inject(MatDialogRef);
  imageSrc = '';
  ngOnInit(): void {
    this.imageSrc = this.dialogData?.image ?? '';
  }

  @ViewChild('image') image!: ElementRef;
  @ViewChild('cropperContainer') cropperContainer!: ElementRef;
  @ViewChild('canvas') canvas!: ElementRef;

  cropX = 50;
  cropY = 50;
  cropWidth = 100;
  cropHeight = 100;
  imageX = 0;
  imageY = 0;
  isMoving = false;
  isResizing = false;
  startX = 0;
  startY = 0;

  centerCropRectangle() {
    const img = this.image.nativeElement;
    const container =
      this.cropperContainer.nativeElement.getBoundingClientRect();
    const imgRect = img.getBoundingClientRect();

    this.imageX = (container.width - imgRect.width) / 2;
    this.imageY = (container.height - imgRect.height) / 2;

    this.cropWidth = Math.min(100, imgRect.width / 2);
    this.cropHeight = Math.min(100, imgRect.height / 2);

    this.cropX = (imgRect.width - this.cropWidth) / 2;
    this.cropY = (imgRect.height - this.cropHeight) / 2;
  }

  startMove(event: MouseEvent | TouchEvent) {
    event.preventDefault();
    this.isMoving = true;
    const clientX =
      event instanceof MouseEvent ? event.clientX : event.touches[0].clientX;
    const clientY =
      event instanceof MouseEvent ? event.clientY : event.touches[0].clientY;
    this.startX = clientX - this.cropX;
    this.startY = clientY - this.cropY;
  }

  startResize(event: MouseEvent | TouchEvent) {
    event.preventDefault();
    this.isResizing = true;
    const clientX =
      event instanceof MouseEvent ? event.clientX : event.touches[0].clientX;
    const clientY =
      event instanceof MouseEvent ? event.clientY : event.touches[0].clientY;
    this.startX = clientX;
    this.startY = clientY;
    event.stopPropagation();
  }

  @HostListener('document:mousemove', ['$event'])
  @HostListener('document:touchmove', ['$event'])
  moveOrResize(event: MouseEvent | TouchEvent) {
    const imgRect = this.image.nativeElement.getBoundingClientRect();
    const clientX =
      event instanceof MouseEvent ? event.clientX : event.touches[0].clientX;
    const clientY =
      event instanceof MouseEvent ? event.clientY : event.touches[0].clientY;
    if (this.isMoving) {
      let newX = clientX - this.startX;
      let newY = clientY - this.startY;

      newX = Math.max(
        this.imageX,
        Math.min(newX, this.imageX + imgRect.width - this.cropWidth)
      );
      newY = Math.max(
        this.imageY,
        Math.min(newY, this.imageY + imgRect.height - this.cropHeight)
      );

      this.cropX = newX;
      this.cropY = newY;
    } else if (this.isResizing) {
      let newWidth = this.cropWidth + (clientX - this.startX);
      let newHeight = this.cropHeight + (clientY - this.startY);

      newWidth = Math.max(
        20,
        Math.min(newWidth, imgRect.width - this.cropX + this.imageX)
      );
      newHeight = Math.max(
        20,
        Math.min(newHeight, imgRect.height - this.cropY + this.imageY)
      );

      this.cropWidth = newWidth;
      this.cropHeight = newHeight;

      this.startX = clientX;
      this.startY = clientY;
    }
  }

  @HostListener('document:mouseup')
  @HostListener('document:touchend')
  endMoveOrResize() {
    this.isMoving = false;
    this.isResizing = false;
  }

  cropImage() {
    const img = this.image.nativeElement;
    const canvas: HTMLCanvasElement = this.canvas.nativeElement;
    const ctx = canvas.getContext('2d');

    const scaleX = img.naturalWidth / img.width;
    const scaleY = img.naturalHeight / img.height;

    canvas.width = this.cropWidth * scaleX;
    canvas.height = this.cropHeight * scaleY;

    ctx?.drawImage(
      img,
      this.cropX * scaleX,
      this.cropY * scaleY,
      this.cropWidth * scaleX,
      this.cropHeight * scaleY,
      0,
      0,
      canvas.width,
      canvas.height
    );

    const croppedImage = canvas.toDataURL('image/png');
    this.dialog.close({ image: croppedImage });
  }
}
