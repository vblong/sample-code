import { Component, inject, OnInit } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  AuthService,
  DeviceService,
  FlatRadio,
  FlatRadioButtonComponent,
  ImageUploaderComponent,
  MediaViewerComponent,
  NotificationService,
  Order,
  OrderService,
  OrderStatus,
  OrderType,
  SessionUserStore,
  SystemService,
  SystemStore,
  VideoGenerationService,
} from '@vui/ui';
import { TokenType } from '../../../enums/token-type.enum';
import { GenerationOptions } from '../../../models/generation-options.model';
import { RouterModule } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AsyncPipe } from '@angular/common';
import { getVideoGenerationOptions } from './video-edit-generation-options';
import { MatTabsModule } from '@angular/material/tabs';
import { MatChipsModule } from '@angular/material/chips';
/**
 * @deprecated Legacy page (video generation), no longer in the navigation. Delete it with the
 * other legacy frontend code (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'lib-video-edit',
  imports: [
    ImageUploaderComponent,
    MediaViewerComponent,
    MatButtonModule,
    FlatRadioButtonComponent,
    MatProgressSpinnerModule,
    RouterModule,
    AsyncPipe,
    MatTabsModule,
    MatChipsModule,
  ],
  templateUrl: './video-edit.component.html',
  styleUrl: './video-edit.component.scss',
})
export class VideoEditComponent implements OnInit {
  TokenType = TokenType;

  private readonly noti = inject(NotificationService);
  private readonly videoGenerationService = inject(VideoGenerationService);
  private readonly authService = inject(AuthService);
  private readonly sessionUserStore = inject(SessionUserStore);
  private readonly orderService = inject(OrderService);
  private readonly deviceService = inject(DeviceService);
  private readonly systemStore = inject(SystemStore);
  private readonly systemService = inject(SystemService);

  mobile$ = this.deviceService.isMobile$;

  imageUrl!: string;
  blobUrl!: string;
  buttonText = '';
  tokenCost = 0;
  tokenCostType: TokenType = TokenType.FREE;
  orderId!: string;
  orderGenerating = false;
  orderProgress = 0;
  orderResultPresignedUrl!: string;

  generationTasks!: FlatRadio<GenerationOptions>[];
  generationModes!: FlatRadio<GenerationOptions>[];
  generationAspectRatios!: FlatRadio<GenerationOptions>[];
  generationResolution!: FlatRadio<GenerationOptions>[];
  generationDurations!: FlatRadio<GenerationOptions>[];
  generationQuality!: FlatRadio<GenerationOptions>[];

  get generateButtonText() {
    if (this.orderGenerating) return `Generating ${this.orderProgress}%`;
    return 'Generate';
  }

  get resultHint(): string {
    const highQuality =
      this.generationQuality?.find((e) => e.active)?.title === 'HD';
    return `Result will appear here, generation takes about ${highQuality ? '5' : '3'
      } minutes`;
  }

  get generateHint(): string {
    if (!this.imageUrl?.length) return 'Please upload an image';
    if (!this.enoughTokens)
      return `Not enough tokens. <a class="buy-token" href="/pricing">Buy more tokens</a>`;
    return ``;
  }

  get generateSubButtonText(): string {
    // if (!this.imageUrl?.length) return 'Image required';
    return `${this.tokenCost} ${this.tokenCostType === TokenType.PREMIUM ? 'premium' : ''
      } tokens`;
  }

  get enoughTokens(): boolean {
    const { premiumTokens, freeTokens } = this.sessionUserStore.currentTokens();
    if (this.tokenCostType === TokenType.PREMIUM)
      return premiumTokens >= this.tokenCost;
    return freeTokens + premiumTokens >= this.tokenCost;
  }

  get canGenerate(): boolean {
    if (!this.imageUrl?.length) return false;
    if (!!this.orderId && this.orderGenerating) return false;
    return this.enoughTokens;
  }

  public ngOnInit(): void {
    // this.orderId = '84a9242f-d034-4c7b-a6b0-7dc42eb36b64';
    // this.getPendingOrders();
    this.getSystemInfo();
  }

  private async getSystemInfo() {
    try {
      const sysInfo = await lastValueFrom(this.systemService.getSystemInfo());
      const genOptions = getVideoGenerationOptions(sysInfo);
      this.generationTasks = genOptions.generationTasks;
      this.generationAspectRatios = genOptions.generationAspectRatios;
      this.generationDurations = genOptions.generationDurations;
      this.generationModes = genOptions.generationModes;
      this.generationQuality = genOptions.generationQuality;
      this.generationResolution = genOptions.generationResolution;
      this.validateCost();
    } catch (err: any) {
      this.noti.showHttpErrorResponse(err);
    }
  }

  onImageUploaded(value: string) {
    this.imageUrl = value;
  }

  onModeChanged(value: FlatRadio<GenerationOptions>) {
    for (const m of this.generationModes) {
      m.active = m.id === value.id;
    }
    this.validateCost();
  }

  onAspectRatioChanged(value: FlatRadio<GenerationOptions>) {
    for (const m of this.generationAspectRatios) {
      m.active = m.id === value.id;
    }
    this.validateCost();
  }

  onDurationChanged(value: FlatRadio<GenerationOptions>) {
    for (const m of this.generationDurations) {
      m.active = m.id === value.id;
    }
    this.validateCost();
  }

  onResolutionChanged(value: FlatRadio<GenerationOptions>) {
    for (const m of this.generationResolution) {
      m.active = m.id === value.id;
    }
    this.validateCost();
  }

  onQualityChanged(value: FlatRadio<GenerationOptions>) {
    for (const m of this.generationQuality) {
      m.active = m.id === value.id;
    }
    this.validateCost();
  }

  validateCost() {
    this.tokenCost = 0;
    this.tokenCostType = TokenType.FREE;

    const ar = this.generationAspectRatios.find((e) => e.active);
    const d = this.generationDurations.find((e) => e.active);
    const m = this.generationModes.find((e) => e.active);
    const r = this.generationResolution.find((e) => e.active);
    const q = this.generationQuality.find((e) => e.active);

    if (ar) this.tokenCost += ar.data.tokenCost;
    if (d) this.tokenCost += d.data.tokenCost;
    if (m) this.tokenCost += m.data.tokenCost;
    if (r) this.tokenCost += r.data.tokenCost;
    if (q) this.tokenCost += q.data.tokenCost;

    if (ar?.data.tokenCostType === TokenType.PREMIUM)
      this.tokenCostType = TokenType.PREMIUM;
    if (d?.data.tokenCostType === TokenType.PREMIUM)
      this.tokenCostType = TokenType.PREMIUM;
    if (m?.data.tokenCostType === TokenType.PREMIUM)
      this.tokenCostType = TokenType.PREMIUM;
    if (r?.data.tokenCostType === TokenType.PREMIUM)
      this.tokenCostType = TokenType.PREMIUM;
    if (q?.data.tokenCostType === TokenType.PREMIUM)
      this.tokenCostType = TokenType.PREMIUM;
  }

  async onGenerate() {
    try {
      const orderType =
        this.tokenCostType === TokenType.FREE
          ? OrderType.EDIT_VIDEO_FREE
          : OrderType.EDIT_VIDEO_PREMIUM;
      const highQuality =
        this.generationQuality.find((e) => e.active)?.title === 'HD';
      const mode =
        this.generationModes.find((e) => e.active)?.title ?? 'standard';

      // if (this.tokenCostType === TokenType.FREE) {
      const response: Order =
        await this.videoGenerationService.createImageToVideoOrder(
          this.imageUrl,
          480,
          480,
          orderType,
          mode,
          0,
          highQuality
        );
      this.orderId = response.id;
      this.getPendingOrders();
      this.authService.me().subscribe();
    } catch (err: any) {
      this.noti.showHttpErrorResponse(err);
    }
  }

  async getPendingOrders() {
    try {
      const response: any = await lastValueFrom(
        this.orderService.getOrders([this.orderId])
      );
      const items = response?.orders ?? [];
      if (items?.length === 0) {
        this.noti.show(
          'An error occured, please refresh the site',
          '',
          5000,
          'vui-notification-error'
        );
        return;
      }
      const order = items?.[0];
      const options = JSON.parse(order?.options);
      const declined = order?.status === OrderStatus.DECLINE;
      const finished = order?.status === OrderStatus.OFFER;
      this.orderGenerating = !declined && !finished;
      this.orderProgress = Math.round((options?.progress ?? 0) * 100);

      if (declined) {
        const reason = options?.declineReason;
        this.noti.show(
          typeof reason === 'string' && reason.length
            ? reason
            : 'The order could not be completed. Your tokens were refunded.',
          '',
          5000,
          'vui-notification-error'
        );
      } else if (this.orderGenerating) {
        setTimeout(() => {
          this.getPendingOrders();
        }, 10000);
      } else {
        this.getResultUrl();
      }
    } catch (err: any) {
      this.noti.showHttpErrorResponse(err);
    }
  }

  async getResultUrl() {
    try {
      const response: { url: string } =
        await this.orderService.getOrderPresignedUrl(this.orderId);
      if (response.url) this.orderResultPresignedUrl = response.url;
    } catch (err: any) {
      this.noti.showHttpErrorResponse(err);
    }
  }
}
