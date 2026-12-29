import { Component } from '@angular/core';
import { VuiModule } from '../../modules/vui.module';

@Component({
  selector: 'vui-footer',
  standalone: true,
  imports: [VuiModule],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.scss',
})
export class FooterComponent {}
