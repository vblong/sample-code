import { DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  effect,
  ElementRef,
  Inject,
  inject,
  signal,
  ViewChild,
} from '@angular/core';
import { loadScript } from '@paypal/paypal-js';
import {
  AuthService,
  BasePageComponent,
  NotificationService,
  SessionUserStore,
  SystemStore,
  VuiModule,
} from '@vui/ui';

export interface Package {
  id: number;
  price: number;
  save: number;
  tokens: number;
  totalImages: number;
  totalImagesMax: number;
  usdPerImage: number;
  usdPerImageMax: number;
  selected: boolean;
}

@Component({
  selector: 'lib-pricing',
  standalone: true,
  imports: [VuiModule, BasePageComponent, DecimalPipe],
  templateUrl: './pricing.component.html',
  styleUrl: './pricing.component.scss',
})
export class PricingComponent {
  @ViewChild('paypal') paypal!: ElementRef;
  notification = inject(NotificationService);
  authService = inject(AuthService);
  sessionUserStore = inject(SessionUserStore);
  systemStore = inject(SystemStore);

  /** A signal, so the list appears when `/system` answers, without another event. */
  bundles = signal<Package[]>([]);
  /** The bundle list is read once, as soon as `/system` has answered. */
  private bundlesLoaded = false;

  /** The bundle the PayPal button will charge for, if any. */
  readonly selectedBundle = computed(
    () => this.bundles().find((bundle) => bundle.selected) ?? null
  );

  /** The bundle with the largest discount; null when they all cost the same per token. */
  readonly bestValueId = computed(() => {
    const list = this.bundles();
    if (!list.length) return null;
    const best = list.reduce((a, b) => (b.save > a.save ? b : a));
    return best.save > 0 ? best.id : null;
  });

  constructor(@Inject('environment') private environment: any) {
    // The resolver only starts the request, so the bundles can arrive after this page is built.
    effect(() => {
      const list = this.systemStore.priceList();
      if (this.bundlesLoaded || !list.length) return;
      this.bundlesLoaded = true;
      this.bundles.set(list.map((bundle) => ({ ...bundle, selected: false })));
    });
  }

  get atLeastOneBundleSelected() {
    return this.bundles().some((e) => e.selected);
  }

  onSelectBundle(id: number) {
    this.bundles.update((bundles) =>
      bundles.map((e) => {
        return { ...e, selected: e.id === id };
      })
    );
    this.removeExistingPaypalButton();
    this.loadPaypalScript();
  }

  removeExistingPaypalButton() {
    const buttonContainer = document.getElementById('paypal-button-container');
    if (buttonContainer) buttonContainer.innerHTML = '';
  }

  scrollToPaypal() {
    this.paypal.nativeElement.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  async loadPaypalScript() {
    // The backend says whether it has PayPal credentials; without them the order would fail.
    if (!this.systemStore.paypalEnabled()) {
      this.notification.showWarnResponse(
        'Checkout is not available right now. Please try again later.'
      );
      return;
    }

    let paypal;
    try {
      paypal = await loadScript({
        clientId: this.environment.paypalClientId,
      });
    } catch (error) {
      console.error('failed to load the PayPal JS SDK script', error);
    }
    const token = this.authService.getToken() ?? '';
    if (token?.length === 0) {
      this.authService.logout();
      return;
    }
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      authorization: token,
    };
    if (paypal) {
      try {
        await paypal
          .Buttons?.({
            createOrder: (data: any, actions: any) => {
              return fetch(`${this.environment.apiUrl}paypal/create-order`, {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({
                  // The server reads the price from the bundle; an amount is never sent.
                  bundleId: this.bundles().find((e) => e.selected)?.id,
                }),
              })
                .then((response) => response.json())
                .then((order) => order.id);
            },
            onApprove: (data: any, actions: any) => {
              return fetch(`${this.environment.apiUrl}paypal/capture-order`, {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({ orderID: data.orderID }),
              })
                .then((response) => response.json())
                .then((details) => {
                  this.notification.show(
                    'Thank you for your purchase!',
                    '',
                    10000,
                    'vui-notification-success'
                  );
                  this.authService.me().subscribe();
                });
            },
            onError: (err: any) => {
              console.error(err);
              this.notification.showHttpErrorResponse(err);
            },
          })
          .render('#paypal-button-container')
          .then(() => {
            this.scrollToPaypal();
          });
      } catch (error) {
        console.error('failed to render the PayPal Buttons', error);
      }
    }
  }
}
