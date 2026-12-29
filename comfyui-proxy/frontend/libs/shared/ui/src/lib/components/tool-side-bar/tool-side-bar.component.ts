import { NgFor } from '@angular/common';
import { Component, input } from '@angular/core';
import { VuiModule } from '../../modules/vui.module';
import {
  NavigationItem,
  USER_NAVIGATIONS,
} from '../../models/navigation-item.model';
import { CustomizationComponent } from './customization/customization.component';

@Component({
  selector: 'vui-tool-side-bar',
  standalone: true,
  imports: [VuiModule, NgFor, CustomizationComponent],
  templateUrl: './tool-side-bar.component.html',
  styleUrl: './tool-side-bar.component.scss',
})
export class ToolSidebarComponent {
  navigations = input<NavigationItem[]>(USER_NAVIGATIONS);
  showCustomization = false;

  onToggleCustomization() {
    this.showCustomization = !this.showCustomization;
  }
}
