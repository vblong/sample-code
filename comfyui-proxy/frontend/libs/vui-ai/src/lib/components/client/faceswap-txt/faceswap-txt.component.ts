import {
  Component,
  effect,
  ElementRef,
  inject,
  OnInit,
  ViewChild,
} from '@angular/core';
import {
  AuthService,
  FaceswapService,
  FaceUploaderComponent,
  GenerateOrderStore,
  LightBoxComponent,
  NotificationService,
  Option,
  OptionCatalog,
  SessionUserStore,
  SystemStore,
  VuiModule,
} from '@vui/ui';
import { FaceswapTxtResultComponent } from './components/faceswap-result/faceswap-txt-result.component';
import { GenerateOptionsComponent } from '../../generate/components/generate-options/generate-options.component';

export interface FaceswapGenerator {
  label: string;
  value: number;
  width: number;
  height: number;
  tokenType: 'free' | 'premium';
  tokenCost: number;
}

/**
 * @deprecated Legacy page (face swap), no longer in the navigation. Delete it with the other legacy
 * frontend code (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'lib-faceswap-txt',
  imports: [
    VuiModule,
    FaceUploaderComponent,
    FaceswapTxtResultComponent,
    LightBoxComponent,
    GenerateOptionsComponent,
  ],
  templateUrl: './faceswap-txt.component.html',
  styleUrl: './faceswap-txt.component.scss',
})
export class FaceswapTxtComponent implements OnInit {
  notification = inject(NotificationService);
  faceswapService = inject(FaceswapService);
  generateOrderStore = inject(GenerateOrderStore);
  sessionUserStore = inject(SessionUserStore);
  authService = inject(AuthService);
  systemStore = inject(SystemStore);
  showSample = true;

  @ViewChild('resultContainer') resultContainer!: ElementRef;

  faceImage = '';

  orderId: string | null = null;
  generating = false;
  buttonText = '';

  lightBoxImage: string | null = null;
  isLightboxOpen = false;

  generatorList: FaceswapGenerator[] = [
    {
      label: 'Basic (Free tokens)',
      width: 512,
      height: 512,
      tokenCost: 0,
      value: 0,
      tokenType: 'free',
    },
    {
      label: 'HD 512x512',
      width: 512,
      height: 512,
      tokenCost: 0,
      value: 1,
      tokenType: 'premium',
    },
    {
      label: 'HD 1024x1024',
      width: 1024,
      height: 1024,
      tokenCost: 0,
      value: 2,
      tokenType: 'premium',
    },
  ];
  selectedGeneratorIndex = 0;

  constructor() {
    effect(() => {
      this.generatorList[0].tokenCost = this.systemStore.faceswapBasicCost();
      this.generatorList[1].tokenCost =
        this.systemStore.faceswapPremium512Cost();
      this.generatorList[2].tokenCost =
        this.systemStore.faceswapPremium1024Cost();
    });
  }

  get notEnoughToken() {
    if (this.generatorList[this.selectedGeneratorIndex].tokenType === 'free') {
      return (
        this.sessionUserStore.user.available_coins() +
          this.sessionUserStore.user.free_coins() <
        this.generatorList[this.selectedGeneratorIndex].tokenCost
      );
    }
    return (
      this.sessionUserStore.user.available_coins() <
      this.generatorList[this.selectedGeneratorIndex].tokenCost
    );
  }

  ngOnInit() {
    if (this.notEnoughToken) this.selectedGeneratorIndex = 0;
    else this.selectedGeneratorIndex = this.generatorList.length - 1;
  }

  onFaceChange(faceBase64: string) {
    if (faceBase64?.length) this.faceImage = faceBase64;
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
    let obs = this.faceswapService.createOrderFree(
      selectedOptionCatalogs,
      this.faceImage,
      this.generatorList[this.selectedGeneratorIndex].width,
      this.generatorList[this.selectedGeneratorIndex].height
    );
    if (
      this.generatorList[this.selectedGeneratorIndex].tokenType === 'premium'
    ) {
      obs = this.faceswapService.createOrderPremium(
        selectedOptionCatalogs,
        this.faceImage,
        this.generatorList[this.selectedGeneratorIndex].width,
        this.generatorList[this.selectedGeneratorIndex].height,
        this.generateOrderStore.model(),
        this.generateOrderStore.prompt(),
        this.generateOrderStore.negativePrompt()
      );
    }
    if (this.faceImage?.length) {
      obs.subscribe(
        (response: any) => {
          this.orderId = response?.orderId;
          this.generateOrderStore.updateOrderId(response?.orderId ?? null);
          this.authService.me().subscribe();
        },
        (err) => {
          this.notification.showHttpErrorResponse(err);
        }
      );
    } else {
      this.notification.showWarnResponse('Error: no face image found');
    }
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

  onGeneratorSelected(selected: any) {
    this.selectedGeneratorIndex = selected.value;
  }

  onStatusChanged(status: string) {
    this.buttonText = status;
  }
}
