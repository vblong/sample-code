import { Component, inject, input, Input, OnInit, output } from '@angular/core';
import { VuiModule } from '../../modules/vui.module';
import { AuthService } from '../../services/auth.service';
import { SessionUserStore } from '../../stores/session.store';
import { FooterComponent } from '../footer/footer.component';
import { HeaderComponent } from '../header/header.component';
import { ToolSidebarComponent } from '../tool-side-bar/tool-side-bar.component';
import { SideMenuService } from '../../services/side-menu.service';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { LightBoxComponent } from '../lightbox/lightbox.component';
import {
  NavigationItem,
  USER_NAVIGATIONS,
} from '../../models/navigation-item.model';

@Component({
  selector: 'vui-base-page',
  standalone: true,
  imports: [
    VuiModule,
    HeaderComponent,
    FooterComponent,
    ToolSidebarComponent,
    LightBoxComponent,
  ],
  templateUrl: './base-page.component.html',
  styleUrl: './base-page.component.scss',
})
export class BasePageComponent implements OnInit {
  breakpointsObserver = inject(BreakpointObserver);

  navigations = input<NavigationItem[]>(USER_NAVIGATIONS);

  generateButtonShown = input(false);
  generateButtonEnabled = input(false);
  generateButtonText = input<string>('Generate');
  generateButtonIcon = input<string>('');
  generateButtonSpinnerShown = input(false);
  generateButtonSubbuttonShown = input(false);
  generateButtonSubbuttonText = input<string>('');
  generateButtonSublink = input<string>('');
  generateButtonClicked = output();
  generateHintShown = input(false);
  generateHintText = input<string>('');

  @Input() editorLayout = false;
  @Input() galleryLayout = false;
  @Input() enableSidebar = true;
  @Input() pageTitle: string | null = null;
  @Input() pageHeadline: string | null = null;
  @Input() fixedWidth = true;
  @Input() flexCenter = false;

  auth = inject(AuthService);
  sessionUserStore = inject(SessionUserStore);
  sidemenuService = inject(SideMenuService);
  get isAuthenticated() {
    return this.sessionUserStore.user.isLoggedIn();
  }

  constructor() {
    this.breakpointsObserver
      .observe([Breakpoints.Handset])
      .subscribe((result) => {
        if (result.matches) this.sidemenuService.close();
      });
    this.breakpointsObserver
      .observe([Breakpoints.Large, Breakpoints.Medium])
      .subscribe((result) => {
        if (result.matches) this.sidemenuService.open();
      });
  }

  ngOnInit(): void {
    this.sidemenuService.open$.subscribe((open: boolean) => {
      this.enableSidebar = open;
    });
  }
}
