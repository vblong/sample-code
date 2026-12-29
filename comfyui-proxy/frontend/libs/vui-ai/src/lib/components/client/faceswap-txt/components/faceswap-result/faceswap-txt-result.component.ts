import { HttpClient } from '@angular/common/http';
import {
  Component,
  effect,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import {
  GenerateOrderStore,
  NotificationService,
  OrderService,
  VuiModule,
} from '@vui/ui';

/**
 * @deprecated Part of the legacy face swap page. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'lib-faceswap-result',
  imports: [VuiModule],
  templateUrl: './faceswap-txt-result.component.html',
  styleUrl: './faceswap-txt-result.component.scss',
})
export class FaceswapTxtResultComponent {
  @Input() expectedWidth = 512;
  @Input() expectedHeight = 512;
  @Input() expectedFrom = '30 seconds';
  @Input() expectedTo = '5 minutes';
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
  decline = false;
  declineReason = '';
  fileExt = 'jpg';

  @Output() resultBeingFetched: EventEmitter<boolean> = new EventEmitter();
  @Output() lightBoxRequested: EventEmitter<string> = new EventEmitter();
  @Output() statusChanged: EventEmitter<string> = new EventEmitter();

  emitStatusText() {
    const progresstask = this.generateOrderStore.progressTask();
    const progress = this.generateOrderStore.progress();
    let text = this.generating ? 'Generating' : 'Generate';
    if (this.generating) {
      if (progresstask?.length) text = progresstask;
      if (progress > 0.0 && progresstask !== 'Pending')
        text += ` ${(progress * 100).toFixed(0)}%`;
    }
    this.statusChanged.emit(text);
  }

  constructor() {
    effect(() => {
      this.orderId = this.generateOrderStore.orderId();
      this.decline = false;
      this.getPendingOrders();
    });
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

          if (order?.status === 'stage2')
            this.generateOrderStore.updateOrderProgressTask('Swapping');
          else if (order?.status === 'stage1')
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
                ).replace('data:image/jpeg;base64,', '');
                const objectURL = URL.createObjectURL(response);
                this.blobUrl = objectURL;
              });
            this.generating = false;
            this.generateOrderStore.updateOrderProgress(0);
            this.generateOrderStore.updateOrderProgressTask('');
          } else if (items?.[0]?.status === 'decline') {
            this.decline = true;
            const options = JSON.parse(order?.options ?? '');
            this.declineReason = options?.declineReason ?? '';
            this.generating = false;
          } else {
            this.generating = true;
            setTimeout(() => {
              this.getPendingOrders();
            }, 10000);
          }
          this.resultBeingFetched.emit(this.generating);
          this.emitStatusText();
        },
        (err) => {
          this.notification.showHttpErrorResponse(err);
        }
      );
  }

  openLightbox(image: string | null): void {
    if (!image) return;
    this.selectedImage = image;
    this.isLightboxOpen = true;
    this.lightBoxRequested.emit(image);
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

  onRemove() {
    this.blobUrl = null;
  }

  private blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string); // Base64 string
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(blob); // Convert Blob to Base64
    });
  }
}
