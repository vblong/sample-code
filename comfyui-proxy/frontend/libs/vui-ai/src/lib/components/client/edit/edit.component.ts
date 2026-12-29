import { NgIf } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  Component,
  ElementRef,
  inject,
  OnInit,
  ViewChild,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import {
  AuthService,
  CustomizationStore,
  FileService,
  ImageLoaderComponent,
  LightBoxComponent,
  NotificationService,
  OrderService,
  SessionUserStore,
  SystemService,
  SystemStore,
  TutorialComponent,
  EditOrderStore,
  EditTask,
  VuiModule,
} from '@vui/ui';
/**
 * @deprecated Legacy page (image editor), no longer in the navigation. Delete it with the other legacy
 * frontend code (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'lib-vui-ai',
  standalone: true,
  imports: [VuiModule, ImageLoaderComponent, LightBoxComponent, NgIf],
  templateUrl: './edit.component.html',
  styleUrl: './edit.component.scss',
})
export class EditComponent implements OnInit {
  authService = inject(AuthService);
  notification = inject(NotificationService);
  orderService = inject(OrderService);
  http = inject(HttpClient);
  fileService = inject(FileService);
  systemService = inject(SystemService);
  systemStore = inject(SystemStore);
  sessionUserStore = inject(SessionUserStore);
  customizationStore = inject(CustomizationStore);
  editOrderStore = inject(EditOrderStore);

  dialog = inject(MatDialog);

  @ViewChild('generatedImage') generatedImageElement!: ElementRef;
  imageSize = { width: 0, height: 0 };
  imageBase64 = '';
  maskBase64 = '';
  maskBase64SAM = '';
  blobUrl: string | null = null;
  status = {
    isEditing: false,
    isFinetune: false,
  };
  generatedImageBase64: string | null = null;
  improveBlobUrl: string | null = null;
  orderId: string | null = null;
  options = {};

  selectedImage: string | null = null; // URL of the selected image
  isLightboxOpen = false; // Lightbox visibility state
  readonly fileExt = 'jpg';

  get subbuttonText() {
    return `${this.customizationStore.generator().tokenCost} ${this.customizationStore.generator().tokenType === 'free' ? '' : 'premium'
      } tokens`;
  }

  get buttonText() {
    const progresstask = this.editOrderStore.progressTask();
    const progress = this.editOrderStore.progress();
    let text = this.status.isEditing ? 'Generating' : 'Generate';
    if (progresstask?.length) text = progresstask;
    if (progress > 0.0 && progresstask !== 'Pending')
      text += ` ${(progress * 100).toFixed(0)}%`;
    return text;
  }

  get notEnoughToken() {
    if (this.customizationStore.generator().tokenType === 'free') {
      return (
        this.sessionUserStore.user.available_coins() +
        this.sessionUserStore.user.free_coins() <
        this.customizationStore.generator().tokenCost
      );
    }
    return (
      this.sessionUserStore.user.available_coins() <
      this.customizationStore.generator().tokenCost
    );
  }

  ngOnInit(): void {
    const showTutorial = localStorage.getItem('showTutorial');
    if (showTutorial === null) {
      this.dialog.open(TutorialComponent, {
        width: '70vh',
      });
    }
  }

  onImageSizeChanged(event: any) {
    this.imageSize = event;
  }
  onImageBase64(content: string) {
    this.imageBase64 = content;
    this.maskBase64 = '';
  }
  onMaskBase64(content: string) {
    this.maskBase64 = content;
  }
  onEdit() {
    if (this.imageSize.width * this.imageSize.height > 1024 * 1024) {
      this.notification.showWarnResponse(
        'Image is too big. Maximum resolution is 1024x1024',
      );
    } else {
      this.isBlackImage(this.maskBase64).then((isBlack) => {
        const autoMask = isBlack;
        const mask = autoMask
          ? this.createBlackMask(this.imageSize.width, this.imageSize.height)
          : this.maskBase64;
        this.authService.me().subscribe((user: any) => {
          const totalToken = user?.free_coins + user?.available_coins;
          if (totalToken < this.systemStore.img2ImgCost()) {
            this.notification.showWarnResponse('Not enough token');
          } else {
            // Free order
            if (
              this.customizationStore.generator().editType ===
              EditTask.FREE
            ) {
              this.orderService
                .editFree(
                  this.imageBase64,
                  mask,
                  this.imageSize.width,
                  this.imageSize.height,
                  autoMask,
                )
                .subscribe(
                  (response: any) => {
                    this.orderId = response?.orderId;
                    this.getPendingOrders();
                    this.authService.me().subscribe();
                  },
                  (err: any) => {
                    this.notification.showHttpErrorResponse(err);
                  },
                );
            } else if (
              this.customizationStore.generator().editType ===
              EditTask.PREVIEW
            ) {
              this.orderService
                .editPreview(
                  this.imageBase64,
                  mask,
                  this.imageSize.width,
                  this.imageSize.height,
                  autoMask,
                )
                .subscribe(
                  (response: any) => {
                    this.orderId = response?.orderId;
                    this.getPendingOrders();
                    this.authService.me().subscribe();
                  },
                  (err: any) => {
                    this.notification.showHttpErrorResponse(err);
                  },
                );
            } else {
              // Premium order
              this.orderService
                .createOrder(
                  this.imageBase64,
                  mask,
                  this.imageSize.width,
                  this.imageSize.height,
                  autoMask,
                  this.customizationStore.model(),
                )
                .subscribe(
                  (response: any) => {
                    this.orderId = response?.orderId;
                    this.getPendingOrders();
                    this.authService.me().subscribe();
                  },
                  (err: any) => {
                    this.notification.showHttpErrorResponse(err);
                  },
                );
            }
          }
        });
      });
    }
  }

  getPendingOrders() {
    if (this.orderId)
      this.orderService.getOrders([this.orderId]).subscribe(
        (response: any) => {
          const items = response?.orders ?? [];
          if (items?.length === 0) {
            this.notification.show(
              'An error occured, please refresh the site',
              '',
              5000,
              'vui-notification-error',
            );
            return;
          }
          const order = items?.[0];
          const options = JSON.parse(order?.options);

          if (order?.status === 'stage2')
            this.editOrderStore.updateOrderProgressTask('Touching up');
          else if (order?.status === 'stage1')
            this.editOrderStore.updateOrderProgressTask('Generating');
          else if (order?.status === 'open') {
            if (options?.sam === 'running')
              this.editOrderStore.updateOrderProgressTask(
                'Analyzing image',
              );
            else this.editOrderStore.updateOrderProgressTask('Pending');
          } else this.editOrderStore.updateOrderProgressTask('');

          if (options?.progress) {
            if (order?.type === 'edit') {
              if (order?.status === 'stage1') {
                this.editOrderStore.updateOrderProgress(
                  (options?.progress ?? 0) * 0.5,
                );
              } else
                this.editOrderStore.updateOrderProgress(
                  (options?.progress ?? 0) * 0.5 + 0.5,
                );
            } else {
              this.editOrderStore.updateOrderProgress(
                options?.progress ?? 0,
              );
            }
          }

          // Order is finished
          if (items?.[0]?.status === 'offer') {
            let url = `v1/protected/uploads/${this.orderId}_output_image.${this.fileExt}`;
            this.http
              .get(url, { responseType: 'blob' })
              .subscribe(async (response) => {
                this.generatedImageBase64 = (await this.blobToBase64(response))
                  .replace('data:image/png;base64,', '')
                  .replace('data:image/jpeg;base64,', '')
                  .replace('data:application/octet-stream;base64,', '');
                const objectURL = URL.createObjectURL(response);
                this.blobUrl = objectURL;
              });
            const options = JSON.parse(items?.[0]?.options ?? '{}');
            if (options?.sam === 'done') {
              url = `v1/protected/uploads/${this.orderId}_mask_image.jpg`;
              this.http
                .get(url, { responseType: 'blob' })
                .subscribe(async (response) => {
                  this.maskBase64 = (await this.blobToBase64(response)).replace(
                    'data:image/jpeg;base64,',
                    '',
                  );
                  this.maskBase64SAM = this.maskBase64;
                });
            }
            this.editOrderStore.updateOrderProgress(0);
            this.editOrderStore.updateOrderProgressTask('');
            this.status.isEditing = false;
          } else if (items?.[0]?.status === 'decline') {
            this.notification.show('Error');
            this.status.isEditing = false;
          } else {
            this.status.isEditing = true;
            setTimeout(() => {
              this.getPendingOrders();
            }, 10000);
          }
        },
        (err) => {
          this.notification.showHttpErrorResponse(err);
        },
      );
  }

  private blobToBase64(blob: Blob): Promise<string> {
    if (!(blob instanceof Blob) || blob.size === 0)
      return Promise.reject(new Error('Invalid image'));

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        const stripped = base64String.split(',')[1];
        resolve(stripped); // Base64 string
      };
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(blob); // Convert Blob to Base64
    });
  }

  base64ToBlob(base64: string, contentType = ''): Blob {
    const byteCharacters = atob(base64); // Decode the base64 string (ignore the prefix)
    const byteNumbers = new Array(byteCharacters.length).map((_, i) =>
      byteCharacters.charCodeAt(i),
    );
    const byteArray = new Uint8Array(byteNumbers);

    return new Blob([byteArray], { type: contentType });
  }

  onImprove() {
    this.improveBlobUrl = this.fileService.base64ToBlob(
      this.generatedImageBase64 ?? '',
    );
  }

  onDownload() {
    if (!this.generatedImageBase64) return;
    this.fileService.downloadImageFromBase64(
      this.generatedImageBase64,
      `image.${this.fileExt}`,
    );
  }

  openLightbox(image: string | null): void {
    if (!image) return;
    this.selectedImage = image;
    this.isLightboxOpen = true;
  }

  closeLightbox(): void {
    this.isLightboxOpen = false;
    this.selectedImage = null;
  }

  get insufficientTokens() {
    const cost = this.systemStore.img2ImgCost();
    const premiumTokens = this.sessionUserStore.user.available_coins();
    const freeTokens = this.sessionUserStore.user.free_coins();
    const isUsingOptions = this.customizationStore
      .options()
      .some((e) => e.selected);
    if (premiumTokens + freeTokens < cost) return true;
    if (isUsingOptions && premiumTokens < cost) return true;
    return false;
  }

  private createBlackMask(width: number, height: number) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not get canvas context');
    }

    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, width, height);

    return canvas.toDataURL('image/png');
  }

  private isBlackImage(base64String: string): Promise<boolean> {
    return new Promise((resolve, reject) => {
      if (!base64String) resolve(true);
      const img = new Image();
      img.src = base64String;
      img.crossOrigin = 'Anonymous'; // Handle cross-origin images

      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          reject(new Error('Canvas rendering context not supported'));
          return;
        }

        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0, img.width, img.height);

        const imageData = ctx.getImageData(0, 0, img.width, img.height).data;

        // Check if all pixels are black
        for (let i = 0; i < imageData.length; i += 4) {
          const [r, g, b, a] = [
            imageData[i],
            imageData[i + 1],
            imageData[i + 2],
            imageData[i + 3],
          ];

          // If any pixel is not fully black and opaque, return false
          if (r !== 0 || g !== 0 || b !== 0 || a !== 255) {
            resolve(false);
            return;
          }
        }

        resolve(true);
      };

      img.onerror = () => reject(new Error('Failed to load image'));
    });
  }
}
