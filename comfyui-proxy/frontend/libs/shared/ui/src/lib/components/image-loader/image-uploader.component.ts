import { NgIf } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  Output,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { VuiModule } from '../../modules/vui.module';
import { NotificationService } from '../../services/notification.service';
import { CustomizationComponent } from '../tool-side-bar/customization/customization.component';
import { CustomizationStore } from '../../stores/customizations.store';
/**
 * @deprecated Only used by the legacy pages. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'vui-image-loader',
  standalone: true,
  imports: [VuiModule, FormsModule, NgIf, CustomizationComponent],
  templateUrl: './image-uploader.component.html',
  styleUrl: './image-uploader.component.scss',
})
export class ImageLoaderComponent implements AfterViewInit {
  notification = inject(NotificationService);
  customizationStore = inject(CustomizationStore);
  cdr = inject(ChangeDetectorRef);

  @ViewChild('fileInput', { static: false }) fileInput!: ElementRef;
  @ViewChild('maskElement', { static: true })
  maskElement!: ElementRef<HTMLCanvasElement>;
  @ViewChild('img') imgElement!: ElementRef;
  @ViewChild('sampleBrush') sampleBrush!: ElementRef;

  private maskCtx!: CanvasRenderingContext2D;
  imageUrl: string | ArrayBuffer | null = null;
  isDragging = false;
  private isDrawing = false;
  originalImageWidth = 0;
  originalImageHeight = 0;
  scaleFactors = [1, 1];
  top = '0px';
  left = '0px';
  resizeObserver!: ResizeObserver;
  eraserMode = false;
  eventHandled = false;
  customizationOpen = false;

  private _inputMask = '';
  @Input() get inputMask() {
    return this._inputMask;
  }
  set inputMask(param: string) {
    this._inputMask = param;
    this.onApplyMask();
  }

  private _inputBlob: string | null = null;
  @Input() get inputBlob() {
    return this._inputBlob;
  }
  set inputBlob(param: string | null) {
    if (param) {
      this._inputBlob = param;
      this.handleInputBlob();
    }
  }

  @Output() imageSizeChanged: EventEmitter<{ width: number; height: number }> =
    new EventEmitter();
  @Output() imageChanged: EventEmitter<string> = new EventEmitter();
  @Output() maskChanged: EventEmitter<string> = new EventEmitter();

  ngAfterViewInit(): void {
    const maskNativeElement = this.maskElement.nativeElement;
    this.maskCtx = maskNativeElement.getContext('2d')!;

    // Listen for size changes using ResizeObserver
    this.resizeObserver = new ResizeObserver(() => {
      this.onFit();
    });
    this.resizeObserver.observe(this.imgElement?.nativeElement);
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

  getMask() {
    // Get the canvas and its context
    const canvas = this.maskElement.nativeElement;
    const ctx = canvas.getContext('2d')!;

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;

    //  Turn on screen mask to a fully black/white mask
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      if (r === 0 && g === 0 && b === 0 && a === 0) {
        //make black
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 255;
      } else {
        // make white
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
      }
    }
    // Update the canvas with the modified pixel data
    ctx.putImageData(imageData, 0, 0);

    /** Resize to original W/H */
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = this.originalImageWidth;
    tempCanvas.height = this.originalImageHeight;

    const tempContext = tempCanvas.getContext('2d');
    tempContext?.drawImage(
      canvas,
      0,
      0,
      this.originalImageWidth,
      this.originalImageHeight
    );

    const jpgDataURL = tempCanvas.toDataURL('image/jpeg'); // Quality 1.0
    this.maskChanged.emit(jpgDataURL);

    // Turn black/white mask to original color
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      // is white
      if (r === 255 && g === 255 && b === 255 && a === 255) {
        // make 50% transparent
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 128;
      } else {
        // make transparent white
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 0;
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }

  onFit() {
    const img = this.imgElement.nativeElement;
    const newWidth = img.offsetWidth;
    const newHeight = img.offsetHeight;
    const canvas = this.maskElement.nativeElement;
    const ctx = canvas.getContext('2d')!;

    canvas.width = newWidth;
    canvas.height = newHeight;

    // Save current content as an image
    const tempCanvas = document.createElement('canvas');
    const tempContext = tempCanvas.getContext('2d');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    tempContext?.drawImage(canvas, 0, 0);

    this.top = `${img.offsetTop}px`;
    this.left = `${img.offsetLeft}px`;
    ctx.drawImage(tempCanvas, 0, 0, newWidth, newHeight);
    this.cdr.detectChanges();
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      this.handleFile(file);
    }
  }

  // Desktop/mouse event
  startDrawing(event: MouseEvent) {
    this.isDrawing = true;
    if (this.imageUrl) this.draw(event.clientX, event.clientY); // Start drawing immediately on mousedown
  }

  // Desktop/mouse event
  onMove(event: MouseEvent) {
    this.draw(event.clientX, event.clientY);
  }

  draw(clientX: number, clientY: number) {
    if (!this.isDrawing) return;
    const canvas = this.maskElement.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const radius = this.customizationStore.brushSize();
    if (this.eraserMode) {
      this.maskCtx.save();
      this.maskCtx.globalCompositeOperation = 'destination-out';
      this.maskCtx.beginPath();
      this.maskCtx.arc(x, y, radius, 0, Math.PI * 2); // Erase with a circular shape
      this.maskCtx.fill();
      this.maskCtx.restore();
    } else {
      this.maskCtx.save(); // Save the current canvas state
      this.maskCtx.globalCompositeOperation = 'destination-out'; // Prevent stacking effect
      this.maskCtx.beginPath();
      this.maskCtx.arc(x, y, radius, 0, 2 * Math.PI);
      this.maskCtx.closePath();
      this.maskCtx.fillStyle = 'rgba(255, 255, 255, 0.5)'; // Red with 50% transparency
      this.maskCtx.fill();
      this.maskCtx.globalCompositeOperation = 'source-over'; // Prevent stacking effect
      this.maskCtx.beginPath();
      this.maskCtx.arc(x, y, radius, 0, 2 * Math.PI);
      this.maskCtx.closePath();
      this.maskCtx.fill();
      this.maskCtx.restore(); // Restore the canvas state
    }
  }

  stopDrawing() {
    this.isDrawing = false;
    this.getMask();
  }

  // Phone/touch event
  @HostListener('touchstart', ['$event'])
  onTouchStart(event: TouchEvent) {
    if (this.imageUrl) {
      // event.preventDefault(); // Prevent screen dragging
      this.isDrawing = true;
      const touch = event.touches[0];
      this.draw(touch.clientX, touch.clientY);
    }
  }

  // Phone/touch event
  @HostListener('touchmove', ['$event'])
  onTouchMove(event: TouchEvent) {
    if (this.isDrawing) {
      // event.preventDefault(); // Prevent screen dragging
      const touch = event.touches[0];
      this.draw(touch.clientX, touch.clientY);
    }
  }

  // Phone/touch event
  @HostListener('touchend', ['$event'])
  onTouchEnd(event: TouchEvent) {
    if (this.isDrawing) {
      // event.preventDefault(); // Prevent default behavior
      this.stopDrawing();
    }
  }

  handleFile(file: File) {
    if (!file.type.startsWith('image/')) {
      alert('Please select an image file.');
      return;
    }
    const reader = new FileReader();
    const img = new Image();
    reader.onload = (e) => {
      img.src = reader.result as string;
      this.onFit();
    };
    img.onload = () => {
      let width = img.naturalWidth;
      let height = img.naturalHeight;

      // Automatically resize image when it is too big
      if (width + height > 2048) {
        if (width > height) {
          const aspectRatio = height / width;
          width = 1024;
          height = Math.round(1024 * aspectRatio);
        } else {
          const aspectRatio = width / height;
          height = 1024;
          width = Math.round(1024 * aspectRatio);
        }
        this.notification.show('Image resized to fit in memory');
      }

      // Create a canvas to resize the image
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      if (ctx) {
        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(img, 0, 0, width, height);

        // Generate a Base64 string for the resized image
        this.imageUrl = canvas.toDataURL('image/jpeg');
        this.imageChanged.emit(this.imageUrl as string);
        this.onFit();
      }

      this.originalImageWidth = width;
      this.originalImageHeight = height;
      this.imageSizeChanged.emit({
        width: this.originalImageWidth,
        height: this.originalImageHeight,
      });
      const maskNativeElement = this.maskElement.nativeElement;
      this.maskCtx = maskNativeElement.getContext('2d')!;
      this.maskCtx.canvas.width = width;
      this.maskCtx.canvas.height = height;
      this.maskCtx.clearRect(0, 0, width, height);
    };
    reader.readAsDataURL(file);
  }

  handleInputBlob() {
    if (!this.inputBlob) return;

    const getImageDimensions = (
      blobUrl: string
    ): Promise<{ width: number; height: number }> => {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.src = blobUrl;

        img.onload = () => {
          resolve({ width: img.naturalWidth, height: img.naturalHeight });
        };

        img.onerror = (error) => {
          reject(error);
        };
      });
    };

    const convertBlobUrlToBase64 = (blobUrl: string): Promise<string> => {
      return fetch(blobUrl)
        .then((response) => response.blob())
        .then(
          (blob) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => {
                const base64Data = reader.result as string;
                resolve(base64Data);
              };
              reader.onerror = reject;
              reader.readAsDataURL(blob); // Read blob as Base64
            })
        );
    };

    getImageDimensions(this.inputBlob as string).then((dimensions) => {
      const width = dimensions.width;
      const height = dimensions.height;
      this.originalImageWidth = width;
      this.originalImageHeight = height;
      this.imageSizeChanged.emit({
        width: this.originalImageWidth,
        height: this.originalImageHeight,
      });
      const maskNativeElement = this.maskElement.nativeElement;
      this.maskCtx = maskNativeElement.getContext('2d')!;
      this.maskCtx.canvas.width = width;
      this.maskCtx.canvas.height = height;
      this.maskCtx.clearRect(0, 0, width, height);
      this.onFit();
    });

    convertBlobUrlToBase64(this.inputBlob).then((base64) => {
      this.imageUrl = base64;
      this.imageChanged.emit(this.imageUrl as string);
    });
  }

  triggerFileInput() {
    if (!this.imageUrl) this.fileInput.nativeElement.click();
  }

  handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); // Prevent scrolling when the space key is pressed
      this.triggerFileInput();
    }
  }

  removeImage() {
    if (this.eventHandled) return;

    this.eventHandled = true;

    // Reset the flag after a short delay to allow other interactions
    setTimeout(() => {
      this.eventHandled = false;
    }, 300);

    this.imageUrl = null;
    this.maskCtx.clearRect(
      0,
      0,
      this.maskCtx.canvas.width,
      this.maskCtx.canvas.height
    );
    this.maskCtx.canvas.width = 1;
    this.maskCtx.canvas.height = 1;
  }

  onUndo() {
    this.notification.showWarnResponse('Noch nicht implementiert');
  }

  onApplyMask() {
    if (!this.maskElement) return;

    const canvasElement = this.maskElement.nativeElement;
    const ctx = canvasElement.getContext('2d');
    if (!ctx) return;

    const maskToApply = this.inputMask;

    const img = new Image();
    img.crossOrigin = 'Anonymous'; // Ensure CORS doesn't block access to pixel data
    img.onload = () => {
      ctx.drawImage(
        img,
        0,
        0,
        this.maskElement.nativeElement.width,
        this.maskElement.nativeElement.height
      );

      // Get image data
      const imageData = ctx.getImageData(
        0,
        0,
        this.maskElement.nativeElement.width,
        this.maskElement.nativeElement.height
      );
      const data = imageData.data;

      // Loop through each pixel (RGBA format: [R, G, B, A])
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i]; // Red
        const g = data[i + 1]; // Green
        const b = data[i + 2]; // Blue

        // If the pixel is white (R=255, G=255, B=255), set 50% transparency
        if (r === 255 && g === 255 && b === 255) {
          data[i + 3] = 128; // 50% transparency (Alpha: 0-255)
        }
        // If the pixel is black (R=0, G=0, B=0), set 100% opacity
        else if (r === 0 && g === 0 && b === 0) {
          data[i] = 255;
          data[i + 1] = 255;
          data[i + 2] = 255;
          data[i + 3] = 0; // Fully opaque
        }
      }

      // Put modified image data back on canvas
      ctx.putImageData(imageData, 0, 0);
    };
    img.src = 'data:image/png;base64,' + maskToApply;
  }

  onUnmask() {
    if (this.eventHandled) return;

    this.eventHandled = true;

    // Reset the flag after a short delay to allow other interactions
    setTimeout(() => {
      this.eventHandled = false;
    }, 300);

    // Get the canvas and its context
    const canvas = this.maskElement.nativeElement;
    const ctx = canvas.getContext('2d')!;

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;

    //  Make complete transparent black
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
    }
    // Update the canvas with the modified pixel data
    ctx.putImageData(imageData, 0, 0);
  }

  onEraser() {
    if (this.eventHandled) return;

    this.eventHandled = true;

    // Reset the flag after a short delay to allow other interactions
    setTimeout(() => {
      this.eventHandled = false;
    }, 300);

    this.eraserMode = true;
  }

  onBrush() {
    if (this.eventHandled) return;

    this.eventHandled = true;

    // Reset the flag after a short delay to allow other interactions
    setTimeout(() => {
      this.eventHandled = false;
    }, 300);

    this.eraserMode = false;
  }

  onSetting() {
    if (this.eventHandled) return;
    this.eventHandled = true;
    setTimeout(() => {
      this.eventHandled = false;
    }, 300);
    this.customizationOpen = !this.customizationOpen;
  }

  @HostListener('window:resize', ['$event'])
  onWindowResize(event: Event) {
    this.onFit();
  }
}
