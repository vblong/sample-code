import { HttpClient } from '@angular/common/http';
import { Component, effect, EventEmitter, inject, Output } from '@angular/core';
import {
  GenerateOrderStore,
  NotificationService,
  OrderService,
  OrderStatus,
  VuiModule,
} from '@vui/ui';

/**
 * @deprecated Part of the legacy image generator page. Delete it with the other legacy frontend
 * code (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'lib-generate-results',
  imports: [VuiModule],
  templateUrl: './generate-results.component.html',
  styleUrl: './generate-results.component.scss',
})
export class GenerateResultsComponent {
  http = inject(HttpClient);
  generateOrderStore = inject(GenerateOrderStore);
  orderService = inject(OrderService);
  notification = inject(NotificationService);

  blobUrl: string | null = null;
  orderId: string | null = null;

  generatedImageBase64: string | null = null;
  selectedImage: string | null = null;
  isLightboxOpen = false;
  generating = false;
  fileExt = 'jpg';
  @Output() resultBeingFetched: EventEmitter<boolean> = new EventEmitter();
  @Output() lightBoxRequested: EventEmitter<string> = new EventEmitter();

  constructor() {
    effect(() => {
      this.orderId = this.generateOrderStore.orderId();
      this.getPendingOrders();
    });
  }

  openLightbox(image: string | null): void {
    if (!image) return;
    this.selectedImage = image;
    this.isLightboxOpen = true;
    this.lightBoxRequested.emit(image);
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
              'vui-notification-error'
            );
            return;
          }
          const order = items?.[0];
          const options = JSON.parse(order?.options);

          if (order?.status === 'stage1')
            this.generateOrderStore.updateOrderProgressTask('Generating');
          else if (order?.status === 'open')
            this.generateOrderStore.updateOrderProgressTask('Pending');
          else this.generateOrderStore.updateOrderProgressTask('');

          if (options?.progress)
            this.generateOrderStore.updateOrderProgress(options?.progress ?? 0);

          if (items?.[0]?.status === 'offer') {
            const url = `v1/protected/uploads/${this.orderId}_output_image.${this.fileExt}`;
            this.http
              .get(url, { responseType: 'blob' })
              .subscribe(async (response) => {
                this.generatedImageBase64 = (
                  await this.blobToBase64(response)
                ).replace('data:image/png;base64,', '');
                const objectURL = URL.createObjectURL(response);
                this.blobUrl = objectURL;
              });
            this.generating = false;
            this.generateOrderStore.updateOrderProgress(0);
            this.generateOrderStore.updateOrderProgressTask('');
            this.resultBeingFetched.emit(this.generating);
          } else if (items?.[0]?.status === OrderStatus.DECLINE) {
            // A declined order will never finish: stop polling and tell the user why.
            this.generating = false;
            this.generateOrderStore.updateOrderProgress(0);
            this.generateOrderStore.updateOrderProgressTask('');
            this.resultBeingFetched.emit(this.generating);
            const reason = options?.declineReason;
            this.notification.show(
              typeof reason === 'string' && reason.length
                ? reason
                : 'The order could not be completed. Your tokens were refunded.',
              '',
              5000,
              'vui-notification-error'
            );
          } else {
            this.generating = true;
            this.resultBeingFetched.emit(this.generating);
            setTimeout(() => {
              this.getPendingOrders();
            }, 10000);
          }
        },
        (err) => {
          this.notification.showHttpErrorResponse(err);
        }
      );
  }

  onRemove() {
    this.blobUrl = null;
  }

  onDownload(id: string) {
    if (id?.length === 0) return;
    const url = `v1/protected/uploads/${id}_output_image.${this.fileExt}`;
    return this.http
      .get(url, { responseType: 'blob' })
      .subscribe((response) => {
        const objectURL = URL.createObjectURL(response);
        const anchor = document.createElement('a');
        anchor.href = objectURL;
        anchor.download = `image.${this.fileExt}`;
        anchor.click();
        anchor.remove();
      });
  }

  private blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string); // Base64 string
      reader.onerror = (_: ProgressEvent<FileReader>) => {
        const error = reader.error;
        if (error) {
          console.error('Error reading file:', error.name, error.message);
          reject(
            new Error(`Error reading file: ${error.name}, ${error.message}`)
          );
        } else {
          console.error('Unknown error occurred while reading file');
          reject(new Error('Unknown error occured while reading file'));
        }
      };
      reader.readAsDataURL(blob); // Convert Blob to Base64
    });
  }
}
