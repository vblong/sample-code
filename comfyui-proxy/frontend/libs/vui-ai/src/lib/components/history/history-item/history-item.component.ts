import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, effect, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import {
  MediaViewerComponent,
  NotificationService,
  Order,
  OrderService,
  OrderStatus,
  OrderType,
  TaskOrderOutput,
  TaskOrderService,
} from '@vui/ui';
import { lastValueFrom } from 'rxjs';
import { historyOutputs } from '../history-outputs';

@Component({
  selector: 'lib-history-item',
  imports: [
    CommonModule,
    MediaViewerComponent,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
  ],
  templateUrl: './history-item.component.html',
  styleUrl: './history-item.component.scss',
})
export class HistoryItemComponent {
  private readonly orderService = inject(OrderService);
  private readonly taskOrderService = inject(TaskOrderService);
  private readonly http = inject(HttpClient);
  private readonly noti = inject(NotificationService);

  orderId = input.required<string>();
  order = input.required<Order>();
  /** The admin list shows which task each order was made from, with a link to its editor. */
  showTask = input(false);

  fileExt = 'jpg';
  isVideo = false;
  isGenerating = false;
  isDeclined = false;
  canShowOriginal = false;
  url!: string;
  generatedUrl!: string;
  originalUrl!: string;
  showOriginal = false;
  orderProgress = 0;

  /** An order made from a task: what it produced is listed by the server, with the kind of each file. */
  isTask = false;
  taskOutputs: TaskOrderOutput[] = [];
  taskOutputsFailed = false;
  /** The order whose files were asked for, so a card that is updated again does not ask twice. */
  private taskOutputsFor: string | null = null;

  get declineReason() {
    const options = JSON.parse(this.order()?.options ?? '');
    return options?.declineReason ?? '';
  }

  constructor() {
    effect(() => {
      const order = this.order();
      this.isGenerating = order.status !== OrderStatus.OFFER;
      this.isDeclined = order.status === OrderStatus.DECLINE;
      this.isTask = order.type === OrderType.TASK;

      const options = JSON.parse(this.order()?.options);
      this.orderProgress = Math.round((options?.progress ?? 0) * 100);

      if (this.isDeclined || this.isGenerating) return;

      if (this.isTask) {
        this.getTaskOutputs(order.id);
        return;
      }

      this.isVideo = [
        OrderType.IMG2VID,
        OrderType.EDIT_VIDEO_FREE,
        OrderType.EDIT_VIDEO_PREMIUM,
      ].includes(order?.type);
      this.canShowOriginal = [
        OrderType.EDIT_FREE,
        OrderType.EDIT,
        OrderType.EDIT_PREVIEW,
      ].includes(order.type);

      if (this.isVideo) this.getVideoUrl();
      else this.getImageUrl();
    });
  }

  private async getImageUrl() {
    try {
      const url = `v1/protected/uploads/${this.order().id}_output_image.jpg`;
      let resp = await lastValueFrom(
        this.http.get(url, { responseType: 'blob' })
      );
      let objectURL = URL.createObjectURL(resp);
      this.generatedUrl = objectURL;

      if (this.canShowOriginal) {
        let protectedOriginalUrl = '';
        if (this.order()?.type.includes('edit'))
          protectedOriginalUrl = `v1/protected/uploads/${this.orderId()}_input_image.${this.fileExt
            }`;
        else if (this.order()?.type.includes('faceswap'))
          protectedOriginalUrl = `v1/protected/uploads/${this.orderId()}_face_image.${this.fileExt
            }`;

        resp = await lastValueFrom(
          this.http.get(protectedOriginalUrl, { responseType: 'blob' })
        );
        objectURL = URL.createObjectURL(resp);
        this.originalUrl = objectURL;
      }

      this.url = this.showOriginal ? this.originalUrl : this.generatedUrl;
    } catch (err: any) {
      this.noti.showHttpErrorResponse(err);
    }
  }

  private async getTaskOutputs(orderId: string) {
    if (this.taskOutputsFor === orderId) return;
    this.taskOutputsFor = orderId;
    this.taskOutputsFailed = false;
    try {
      const outputs = await lastValueFrom(
        this.taskOrderService.getOutputs(orderId)
      );
      // The card may have been given another order while the files were on their way.
      if (this.taskOutputsFor !== orderId) return;
      this.taskOutputs = historyOutputs(outputs);
    } catch (err: any) {
      if (this.taskOutputsFor !== orderId) return;
      // Asking again on the next update is allowed.
      this.taskOutputsFor = null;
      this.taskOutputsFailed = true;
      this.noti.showHttpErrorResponse(err);
    }
  }

  private async getVideoUrl() {
    try {
      const response: { url: string } =
        await this.orderService.getOrderPresignedUrl(this.orderId());
      if (response.url) this.url = response.url;
    } catch (err: any) {
      this.noti.showHttpErrorResponse(err);
    }
  }

  protected onSwitchClicked() {
    this.showOriginal = !this.showOriginal;
    this.url = this.showOriginal ? this.originalUrl : this.generatedUrl;
  }
}
