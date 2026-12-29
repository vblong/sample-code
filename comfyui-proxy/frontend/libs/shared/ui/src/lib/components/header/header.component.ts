import { NgIf } from '@angular/common';
import { Component, effect, inject, Input, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { VuiModule } from '../../modules/vui.module';
import { AuthService } from '../../services/auth.service';
import { SideMenuService } from '../../services/side-menu.service';
import { SessionUserStore } from '../../stores/session.store';

@Component({
  selector: 'vui-header',
  standalone: true,
  imports: [VuiModule, NgIf],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent implements OnInit {
  sideMenuService = inject(SideMenuService);
  authService = inject(AuthService);
  router = inject(Router);
  sessionUserStore = inject(SessionUserStore);

  user: any;
  @Input() fixed = false;
  @Input() collapse = true;
  @Input() pageTitle: string | null = null;
  @Input() pageHeadline: string | null = null;

  get isAuthenticated() {
    return this.sessionUserStore.user.isLoggedIn();
  }

  /** Log in and sign up for a visitor, except on the pages that are those two already. */
  get showGuestActions() {
    return (
      !this.isAuthenticated && !/^\/(login|register)(\/|\?|$)/.test(this.router.url)
    );
  }

  /** The page the visitor is on, so they come back to it after logging in. */
  get returnQuery(): { returnUrl?: string } {
    const url = this.router.url.split('#')[0] ?? '';
    // The same object while the page is the same: a new one on every check would make Angular
    // report the binding as changed.
    if (url !== this.returnQueryFor) {
      this.returnQueryFor = url;
      this.returnQueryValue = !url || url === '/' ? {} : { returnUrl: url };
    }
    return this.returnQueryValue;
  }
  private returnQueryFor: string | null = null;
  private returnQueryValue: { returnUrl?: string } = {};

  ngOnInit() {
    this.authService.user$.subscribe((user) => {
      this.user = user;
    });
  }

  onMenuClicked() {
    this.sideMenuService.toggle();
  }

  onLogout() {
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  get getTotalTokens() {
    return (
      this.sessionUserStore.user.free_coins() +
      this.sessionUserStore.user.available_coins()
    );
  }

  get getFreeTokens() {
    return this.user?.free_coins;
  }

  get getPremiumTokens() {
    return this.user?.available_coins;
  }

  get getTokenTooltip() {
    return `You have ${this.sessionUserStore.user.free_coins()} free tokens and ${this.sessionUserStore.user.available_coins()} premium tokens.`;
  }

  onPricing() {
    this.router.navigate(['/pricing']);
  }

  onAdmin() {
    this.router.navigate(['/admin']);
  }
}
