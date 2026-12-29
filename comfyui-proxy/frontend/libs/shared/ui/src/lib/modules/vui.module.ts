import { CommonModule } from '@angular/common';
import { inject, NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSidenavContent, MatSidenavModule } from '@angular/material/sidenav';
import { MatSliderModule } from '@angular/material/slider';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatInputModule } from '@angular/material/input';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatChipsModule } from '@angular/material/chips';
import { RouterModule } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { DomSanitizer } from '@angular/platform-browser';
import { MatStepperModule } from '@angular/material/stepper';
import { MatDialogModule } from '@angular/material/dialog';
import { MatSelectModule } from '@angular/material/select';
import { MatBadgeModule } from '@angular/material/badge';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

const components = [
  // ButtonComponent,
  // FooterComponent,
  // HeaderComponent,
  // BasePageComponent,
  // SidebarComponent,
];
const modules = [
  CommonModule,
  FormsModule,
  ReactiveFormsModule,
  RouterModule,

  // Material
  MatInputModule,
  MatIconModule,
  MatToolbarModule,
  MatSidenavModule,
  MatSidenavContent,
  MatListModule,
  MatButtonModule,
  MatTooltipModule,
  MatSliderModule,
  MatProgressSpinnerModule,
  MatCardModule,
  MatFormFieldModule,
  MatCheckboxModule,
  MatExpansionModule,
  MatChipsModule,
  MatTableModule,
  MatStepperModule,
  MatDialogModule,
  MatSelectModule,
  MatBadgeModule,
  MatSlideToggleModule,
];
const directives: never[] = [];
@NgModule({
  declarations: [],
  imports: [...modules],
  exports: [...directives, ...modules],
  providers: [],
})
export class VuiModule {
  matIconRegistry = inject(MatIconRegistry);
  sanitizer = inject(DomSanitizer);

  constructor() {
    this.matIconRegistry.addSvgIcon(
      'discord',
      this.sanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/discord_icon.svg'
      )
    );
    this.matIconRegistry.addSvgIcon(
      'eraser',
      this.sanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/eraser-svgrepo-com.svg'
      )
    );
  }
}
