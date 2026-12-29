import { HttpClient } from '@angular/common/http';
import { Component, inject, Input, OnInit } from '@angular/core';
import {
  AuthService,
  NotificationService,
  OrderService,
  OrderStatus,
  OrderType,
  VuiModule,
} from '@vui/ui';
import { HistoryItemComponent } from './history-item/history-item.component';

/** An order that will not change any more, so the history stops asking for it. */
const isSettled = (status: unknown): boolean =>
  status === OrderStatus.OFFER ||
  status === OrderStatus.DECLINE ||
  status === OrderStatus.COMPLETE;

@Component({
  selector: 'lib-history',
  standalone: true,
  imports: [
    VuiModule,
    HistoryItemComponent,
  ],
  templateUrl: './history.component.html',
  styleUrl: './history.component.scss',
})
export class HistoryComponent implements OnInit {
  OrderStatus = OrderStatus;
  OrderType = OrderType;

  private readonly orderService = inject(OrderService);
  private readonly notification = inject(NotificationService);
  private readonly authService = inject(AuthService);
  private readonly http = inject(HttpClient);

  @Input() all = false;
  @Input() showOriginalEnabled = false;
  fileExt = 'jpg';
  items: any[] = [];
  itemsImages: { [key: string]: string } = {};
  originalItemsImages: { [key: string]: string } = {};
  pendingItems: any[] = [];
  page = 1;
  canLoadMore = true;

  selectedImage: string | null = null; // URL of the selected image
  isLightboxOpen = false; // Lightbox visibility state

  dataSource$: any;

  ngOnInit(): void {
    this.loadOrders();
  }

  loadOrders() {
    this.dataSource$ = this.orderService.myOrders(this.page);
    if (this.all) this.dataSource$ = this.orderService.allOrders(this.page);
    this.dataSource$.subscribe(
      (response: any) => {
        if (response?.orders?.length === 0) {
          this.canLoadMore = false;
          return;
        }
        this.items = [
          ...this.items,
          ...(response?.orders ?? []).map((e: any) => {
            return {
              ...e,
              showOriginal: false,
            };
          }),
        ];

        this.items.forEach((item: any) => {
          if (item?.status === OrderStatus.OFFER) this.generateUrl(item?.id);
        });
        this.pendingItems = this.items?.filter((e) => !isSettled(e?.status));
        if (this.pendingItems?.length) {
          this.getPendingOrders();
        }
      },
      (err: any) => {
        this.notification.showHttpErrorResponse(err);
        this.authService.me().subscribe();
      }
    );
  }

  getPendingOrders() {
    this.orderService.getOrders(this.pendingItems.map((e) => e?.id)).subscribe(
      (response: any) => {
        const items = response?.orders ?? [];
        items.forEach((item: any) => {
          const idx = this.items.findIndex((e) => e?.id === item?.id);
          if (idx !== -1) this.items[idx] = { ...item };
          if (item?.status === 'offer') {
            this.generateUrl(item?.id);
          }
        });
        this.pendingItems = items?.filter((e: any) => !isSettled(e?.status));
        if (this.pendingItems?.length)
          setTimeout(() => {
            this.getPendingOrders();
          }, 10000);
      },
      (err) => {
        this.notification.showHttpErrorResponse(err);
      }
    );
  }

  private generateUrl(orderId: string) {
    // A task order's files are loaded by its own card (see HistoryItemComponent); the fixed file
    // name below does not exist for it.
    if (this.items.find((e) => e.id === orderId)?.type === OrderType.TASK) return;
    if (this.isVideoOrder(orderId)) {
      this.generateVideoUrl(orderId);
    } else {
      this.generateImageUrls(orderId);
    }
  }

  generateImageUrls(id: string) {
    const url = `v1/protected/uploads/${id}_output_image.${this.fileExt}`;
    this.http.get(url, { responseType: 'blob' }).subscribe((response) => {
      const objectURL = URL.createObjectURL(response);
      this.itemsImages[id] = objectURL;
    });

    const item = this.items.find((e) => e?.id === id);
    if (this.showOriginalEnabled) {
      let originalUrl = '';
      if (item?.type?.includes('edit'))
        originalUrl = `v1/protected/uploads/${id}_input_image.${this.fileExt}`;
      else if (item?.type?.includes('faceswap'))
        originalUrl = `v1/protected/uploads/${id}_face_image.${this.fileExt}`;
      this.http
        .get(originalUrl, { responseType: 'blob' })
        .subscribe((response) => {
          const objectURL = URL.createObjectURL(response);
          this.originalItemsImages[id] = objectURL;
        });
    }
  }

  isVideoOrder(orderId: string) {
    const item = this.items.find((e) => e.id === orderId);
    if (!item) return false;
    return [
      OrderType.EDIT_VIDEO_FREE,
      OrderType.IMG2VID,
      OrderType.EDIT_VIDEO_PREMIUM,
    ].includes(item?.type);
  }

  async generateVideoUrl(orderId: string) {
    try {
      const response: { url: string } =
        await this.orderService.getOrderPresignedUrl(orderId);
      if (response.url) {
        this.itemsImages[orderId] = response.url;
        this.originalItemsImages[orderId] = response.url;
      }
    } catch (err: any) {
      this.notification.showHttpErrorResponse(err);
    }
  }

  getOfferImageUrl(id: string) {
    return `v1/protected/uploads/${id}_output_image.${this.fileExt}`;
  }

  onNextPage() {
    this.page += 1;
    this.loadOrders();
  }

  onImageLightBox(id: string) {
    this.openLightbox(this.itemsImages[id]);
  }
  onOriginalImageLightBox(id: string) {
    this.openLightbox(this.originalItemsImages[id]);
  }

  openLightbox(image: string): void {
    this.selectedImage = image;
    this.isLightboxOpen = true;
  }

  closeLightbox(): void {
    this.isLightboxOpen = false;
    this.selectedImage = null;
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

  orderDeclineReason(order: any) {
    const options = JSON.parse(order?.options ?? '');
    return options?.declineReason ?? '';
  }
}
