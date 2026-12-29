import { Component, ElementRef, inject, ViewChild } from '@angular/core';
import {
  AuthService,
  GenerateOrderService,
  GenerateOrderStore,
  LightBoxComponent,
  NotificationService,
  Option,
  OptionCatalog,
  SessionUserStore,
  SystemStore,
  VuiModule,
} from '@vui/ui';
import { GenerateOptionsComponent } from './components/generate-options/generate-options.component';
import { OPTION_CATALOGS } from './components/generate-options/option-catalogs';
import { GenerateResultsComponent } from './components/generate-results/generate-results.component';

/**
 * @deprecated Legacy page (image generator), no longer in the navigation. Delete it with the other
 * legacy frontend code (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'lib-generate',
  imports: [
    VuiModule,
    GenerateResultsComponent,
    GenerateOptionsComponent,
    LightBoxComponent,
  ],
  templateUrl: './generate.component.html',
  styleUrl: './generate.component.scss',
})
export class GenerateComponent {
  OptionCatalogs = OPTION_CATALOGS;

  generateOrderStore = inject(GenerateOrderStore);
  generateOrderService = inject(GenerateOrderService);
  authService = inject(AuthService);
  notification = inject(NotificationService);
  sessionUserStore = inject(SessionUserStore);
  systemStore = inject(SystemStore);

  @ViewChild('resultContainer') resultContainer!: ElementRef;

  orderId: string | null = null;
  generating = false;

  lightBoxImage: string | null = null;
  isLightboxOpen = false;

  get notEnoughToken() {
    return (
      this.sessionUserStore?.user?.available_coins() +
        this.sessionUserStore?.user?.free_coins() <
      (this.systemStore?.txt2ImgCost() ?? 25)
    );
  }

  get buttonText() {
    const progresstask = this.generateOrderStore.progressTask();
    const progress = this.generateOrderStore.progress();
    let text = this.generating ? 'Generating' : 'Generate';
    if (progresstask?.length) text = progresstask;
    if (progress > 0.0 && progresstask !== 'Pending')
      text += ` ${(progress * 100).toFixed(0)}%`;
    return text;
  }

  onGenerate() {
    this.resultContainer.nativeElement.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
    const selectedOptionCatalogs: OptionCatalog[] = [];
    this.generateOrderStore
      .optionCatalogs()
      .forEach((optionCatalog: OptionCatalog) => {
        const selectedOptions: Option[] =
          optionCatalog.options.filter((e) => e.selected) ?? [];
        if (selectedOptions.length) {
          selectedOptionCatalogs.push({
            ...optionCatalog,
            options: selectedOptions,
          });
        }
      });

    this.generateOrderService
      .createOrder(
        selectedOptionCatalogs,
        this.generateOrderStore.model(),
        this.generateOrderStore.prompt(),
        this.generateOrderStore.negativePrompt()
      )
      .subscribe(
        (response: any) => {
          this.orderId = response?.orderId;
          this.generateOrderStore.updateOrderId(response?.orderId ?? null);
          this.authService.me().subscribe();
        },
        (err) => {
          this.notification.showHttpErrorResponse(err);
        }
      );
  }

  onResultBeingFetched(generating: boolean) {
    this.generating = generating;
  }

  openLightbox(image: string): void {
    this.lightBoxImage = image;
    this.isLightboxOpen = true;
  }

  closeLightbox(): void {
    this.lightBoxImage = null;
    this.isLightboxOpen = false;
  }
}
