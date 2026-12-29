import { Component, DestroyRef, inject, OnInit } from '@angular/core';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterOutlet,
} from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import {
  ADMIN_NAVIGATIONS,
  AuthService,
  BasePageComponent,
  NavigationItem,
  NotificationService,
  USER_NAVIGATIONS,
} from '@vui/ui';

@Component({
  selector: 'lib-page-layout',
  standalone: true,
  imports: [BasePageComponent, RouterOutlet],
  template: `
    <vui-base-page
      [navigations]="navigations"
      [pageTitle]="pageTitle"
      [pageHeadline]="pageHeadline"
      [editorLayout]="editorLayout"
      [galleryLayout]="galleryLayout"
      [fixedWidth]="fixedWidth"
    >
      <router-outlet></router-outlet>
    </vui-base-page>
  `,
})
export class PageLayoutComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly noti = inject(NotificationService);

  navigations: NavigationItem[] =
    this.route.snapshot.data['navigationView'] === 'admin'
      ? ADMIN_NAVIGATIONS
      : USER_NAVIGATIONS;
  pageTitle: string | null = null;
  pageHeadline: string | null = null;
  editorLayout = false;
  galleryLayout = false;
  fixedWidth = true;

  ngOnInit(): void {
    this.updatePageData();
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.updatePageData());

    this.authService.user$.subscribe(async (user: any) => {
      // null for a visitor and after a logout: no free tokens to claim then.
      if (!user) return;
      const lastFreeCoinsAdded = new Date(user.lastFreeCoinsAdded);
      const freeTokensClaimedToday =
        new Date().toDateString() === lastFreeCoinsAdded.toDateString();
      if (!freeTokensClaimedToday) {
        try {
          await this.authService.claimFreeToken();
          this.noti.show(`Daily free tokens claimed. (Max 100 free tokens)`);
        } catch {
          console.error();
        }
      }
    });
  }

  private updatePageData(): void {
    let activeRoute = this.route;
    while (activeRoute.firstChild) {
      activeRoute = activeRoute.firstChild;
    }

    const data = activeRoute.snapshot.data;
    this.pageTitle = data['pageTitle'] ?? null;
    this.pageHeadline = data['pageHeadline'] ?? null;
    this.editorLayout = data['editorLayout'] ?? false;
    this.galleryLayout = data['galleryLayout'] ?? false;
    this.fixedWidth = data['fixedWidth'] ?? true;
  }
}
