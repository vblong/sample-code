import { Component } from '@angular/core';
import { VuiModule } from '@vui/ui';
import { HistoryComponent } from '../history/history.component';

@Component({
  selector: 'lib-all-generated-images',
  standalone: true,
  imports: [VuiModule, HistoryComponent],
  templateUrl: './all-generated-images.component.html',
  styleUrl: './all-generated-images.component.scss',
})
export class AllGeneratedImagesComponent { }
